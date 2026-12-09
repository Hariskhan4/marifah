// Where a recitation is in the Quran, from the words heard (recite.js gets them from the phone's listener; no screen here,
// so tools/recitesim.mjs can try it on what the phone heard). The Quran is one long run of words, from the word table
// (so each place is a word button on the surah's screen). Words are compared by their letters alone: no marks, the
// alifs left out (the Uthmani script writes سَمَٰوَٰت where a recitation is written سماوات), a letter off allowed in long words.

const MARKS = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g;
export const letters = t => t.normalize('NFC').replace(MARKS, '').replace(/[ٱأإآ]/g, 'ا').replace(/ى/g, 'ي')
  .replace(/ة/g, 'ه').replace(/[ؤ]/g, 'و').replace(/[ئ]/g, 'ي').replace(/[^ء-ي\s]/g, ' ')
  .split(/\s+/).filter(Boolean).map(w => w.replace(/[اء]/g, '')).filter(Boolean);

/** rows: [s, a, w, ar] in order. */
export function build(rows) {
  const sk = [], s = [], a = [], w = [], at = new Map();
  for (const [ss, aa, ww, ar] of rows) {
    const k = letters(ar).join('');
    if (!k) continue;
    if (!at.has(k)) at.set(k, []);
    at.get(k).push(sk.length);
    sk.push(k); s.push(ss); a.push(aa); w.push(ww);
  }
  return { sk, s, a, w, at };
}

// two words alike: the same, or one letter off when both are long
function same(x, y, loose = false) {
  if (x === y) return true;
  // one letter off in words of 4 letters; following (loose: only near where the reciter is), a letter more or less on
  // one of 3 too (أحسن heard محسن). Searching the whole Quran so loosely found the isti'adha's garble in 17:86
  if (Math.min(x.length, y.length) < (loose ? 3 : 4) || Math.max(x.length, y.length) < 4 || Math.abs(x.length - y.length) > 1) return false;
  let i = 0, j = 0, d = 0;
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) { i++; j++; continue; }
    if (++d > 1) return false;
    if (x.length > y.length) i++; else if (y.length > x.length) j++; else { i++; j++; }
  }
  return d + (x.length - i) + (y.length - j) <= 1;
}

// The last word repeated over and over (the model looping on a piece cut mid-word): kept once.
export function heard(text) {
  const h = letters(text);
  const out = [];
  for (const x of h) if (!(out.length >= 2 && out.at(-1) === x && out.at(-2) === x)) out.push(x);
  // a phrase looping (abc abc abc): cut at its second time round
  for (let n = 1; n <= 4; n++) for (let i = 0; i + 3 * n <= out.length; i++) {
    const p = out.slice(i, i + n).join(' ');
    if (out.slice(i + n, i + 2 * n).join(' ') === p && out.slice(i + 2 * n, i + 3 * n).join(' ') === p) return out.slice(0, i + n);
  }
  return out;
}

/**
 * Where in the whole Quran these words are: the heard words laid along it from each place one of their first words
 * occurs. { pos (the run index of the last word heard), score, sure, places (run indexes as good as the best) }.
 * sure: at least 3 words fit and no other place fits as well, or every place as good is in one surah (Ar-Rahman's refrain).
 */
export function find(q, h) {
  if (h.length < 2) return null;
  const tried = new Set();
  let best = [];
  let top = 0;
  // any heard word may begin it (the first few may be words before the ayah: أعوذ بالله, a word misheard)
  for (let k = 0; k < h.length; k++) for (const j of (q.at.get(h[k]) || [])) {
    const st = j - k;
    if (st < 0 || tried.has(st)) continue;
    tried.add(st);
    let m = 0, last = -1;
    // each heard word may sit one place either way of where it should (a word missed or one heard twice)
    for (let x = 0, off = 0; x < h.length; x++) {
      const p = st + x + off;
      if (p < q.sk.length && same(q.sk[p], h[x])) { m++; last = p; }
      else if (p + 1 < q.sk.length && same(q.sk[p + 1], h[x])) { m++; off++; last = p + 1; }
      else if (p - 1 >= 0 && p - 1 < q.sk.length && same(q.sk[p - 1], h[x])) { m++; off--; last = p - 1; }
    }
    if (m > top) { top = m; best = [[st, last]]; } else if (m === top) best.push([st, last]);
  }
  if (!best.length) return null;
  const surahs = new Set(best.map(([st]) => q.s[st]));
  const sure = top >= Math.min(3, h.length) && top >= h.length * 0.5 && (best.length === 1 || surahs.size === 1);
  return { pos: best[0][1], score: top, sure, places: best.map(b => b[1]) };
}

/**
 * Following on from pos (the last word placed): the heard words lined up with the words just before and after it,
 * a word missed or added allowed (a local alignment). The new place is where the last heard words land.
 * null when they fit nowhere near (recited elsewhere, or not heard well).
 */
export function follow(q, h, pos) {
  if (!h.length) return null;
  const from = Math.max(0, pos - 25), to = Math.min(q.sk.length, pos + 40);
  const R = q.sk.slice(from, to), n = h.length, m = R.length;
  // score[i][j]: best alignment of h[..i] ending at R[j-1]; matches +2, a skip -1
  let prev = new Float32Array(m + 1), best = { v: 0, i: 0, j: 0, hits: 0, near: 1e9 };
  let prevHits = new Int16Array(m + 1);
  for (let i = 1; i <= n; i++) {
    const cur = new Float32Array(m + 1), hits = new Int16Array(m + 1);
    for (let j = 1; j <= m; j++) {
      const eq = same(h[i - 1], R[j - 1], true);
      const opts = [[0, 0], [prev[j - 1] + (eq ? 2 : -1), prevHits[j - 1] + (eq ? 1 : 0)], [prev[j] - 1, prevHits[j]], [cur[j - 1] - 1, hits[j - 1]]];
      let k = 0;
      for (let o = 1; o < 4; o++) if (opts[o][0] > opts[k][0]) k = o;
      cur[j] = opts[k][0]; hits[j] = opts[k][1];
      // the place is where the last (or the one before the last: it may be cut off) heard word lands, on a match
      // as good twice (the same words open two ayahs): the one nearest on from where the reciter was
      const near = Math.abs(from + j - 1 - (pos + 1));
      if (eq && i >= n - 1 && (cur[j] > best.v || (cur[j] === best.v && near < best.near))) best = { v: cur[j], i, j, hits: hits[j], near };
    }
    prev = cur; prevHits = hits;
  }
  // one word only: taken if it is a word of 3 letters or more, just on from where the reciter was, and the only one
  // like it there (most hearings in a misheard stretch still get one word right)
  if (best.hits === 1 && n >= 2) {
    const k = from + best.j - 1, w = R[best.j - 1];
    if (w.length >= 3 && k > pos && k <= pos + 12 && R.filter((x, i) => from + i > pos && from + i <= pos + 12 && same(x, w, true)).length === 1) return { pos: k, hits: 1 };
  }
  if (best.hits < Math.min(2, n)) return null;
  const at = from + best.j - 1;
  // never far back on little: a recitation goes forward (a phrase said again goes back a little)
  if (at < pos - 3 && best.hits < 4) return null;
  return { pos: at, hits: best.hits };
}

/** The place in one surah (the one open on the screen: most who recite open it first): the heard words laid along the
 *  whole surah, words before it (أعوذ بالله, the basmala, a word misheard) let go. Sure when most of what was heard
 *  is there, in order, and nowhere else in the surah as well. */
export function findIn(q, h, surah, start = -1) {
  if (h.length < 2) return null;
  let from = -1, to = -1;
  for (let i = 0; i < q.s.length; i++) if (q.s[i] === surah) { if (from < 0) from = i; to = i + 1; } else if (from >= 0) break;
  if (from < 0) return null;
  const R = q.sk.slice(from, to), n = h.length, m = R.length;
  let prev = new Float32Array(m + 1), prevHits = new Int16Array(m + 1);
  // the best place each heard-word count ends at, and the best elsewhere (more than 3 words away)
  const ends = [];
  for (let i = 1; i <= n; i++) {
    const cur = new Float32Array(m + 1), hits = new Int16Array(m + 1);
    for (let j = 1; j <= m; j++) {
      const eq = same(h[i - 1], R[j - 1]);
      let v = 0, hv = 0;
      const d = prev[j - 1] + (eq ? 2 : -1); if (d > v) { v = d; hv = prevHits[j - 1] + (eq ? 1 : 0); }
      const u = prev[j] - 1; if (u > v) { v = u; hv = prevHits[j]; }
      const l = cur[j - 1] - 1; if (l > v) { v = l; hv = hits[j - 1]; }
      cur[j] = v; hits[j] = hv;
      if (eq && i >= n - 1) ends.push({ v, at: from + j - 1, hits: hv });
    }
    prev = cur; prevHits = hits;
  }
  if (!ends.length) return null;
  ends.sort((a, b) => b.v - a.v || b.at - a.at);
  const best = ends[0], other = ends.find(e => Math.abs(e.at - best.at) > 3);
  // two words are enough at the start of the ayah where the reader is (the top one on the screen): most begin there
  const atStart = start >= 0 && best.at >= start && best.at - start < 5 && best.hits >= 2 && (!other || other.v < best.v);
  const sure = atStart || (best.hits >= Math.min(3, n) && best.hits >= n * 0.4 && (!other || other.v < best.v));
  return { pos: best.at, score: best.hits, sure };
}
