// Search: verses and hadith, in Arabic (marks and letter shapes do not matter) or English, as typed, typos forgiven.
// Each word typed is looked up in the books' own words (table vocab); one not found there is put right to the
// nearest words that are, and the results say so. The words found are marked in what is shown.
import { q } from './db.js';
import { plain } from './db.js';
import { el, esc, icon, hno, screen, push } from './ui.js';
import { SURAHS, bookName, gradePill } from './data.js';
import { surahScreen } from './quran.js';
import { chapterScreen } from './hadith.js';

const AR = /[؀-ۿ]/;

/** Letters apart: changes, adds, drops, and two letters swapped count one each. */
export function distance(a, b, most) {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let prev2 = null, prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, prev2[j - 2] + 1);
      cur.push(d);
      low = Math.min(low, d);
    }
    if (low > most) return most + 1;
    prev2 = prev; prev = cur;
  }
  return prev[b.length];
}

/** What each typed word is taken as: itself when the books have it (or, for the last, a word starting with it),
 *  else the nearest words they have, the most used first. */
export async function readWords(text) {
  const ws = plain(text).split(' ').filter(w => w.length > 1 || AR.test(w));
  const out = [];
  for (const [i, w] of ws.entries()) {
    const last = i === ws.length - 1;
    const has = await q(last ? `SELECT w FROM vocab WHERE w >= ? AND w < ? LIMIT 1` : `SELECT w FROM vocab WHERE w=?`,
      last ? [w, w + '￿'] : [w]);
    if (has.length || w.length < 3) { out.push({ typed: w, as: [w], prefix: last, fixed: false }); continue; }
    const most = w.length <= 4 ? 1 : 2;
    const cands = await q(`SELECT w, n FROM vocab WHERE (f=? OR e=?) AND l BETWEEN ? AND ?`, [w[0], w.slice(-2), w.length - most, w.length + most]);
    const near = cands.map(c => ({ ...c, d: distance(w, c.w, most) })).filter(c => c.d <= most)
      .sort((a, b) => a.d - b.d || b.n - a.n);
    // as near as each other: those starting with the letter typed first, the others let go when there are any (naimah
    // had been read as namimah and qaimah, the second bringing the adhan's dua with it)
    const tie = near.filter(c => c.d === near[0]?.d), same = tie.filter(c => c.w[0] === w[0]);
    const best = (same.length ? same : tie).slice(0, 3).map(c => c.w);
    out.push(best.length ? { typed: w, as: best, prefix: false, fixed: true } : { typed: w, as: [w], prefix: last, fixed: false });
  }
  return out;
}

/** The FTS4 query: every word must be there (OR between a word's readings binds first). */
function matchOf(words, col) {
  return words.map(x => x.as.map(a => `${col}:${a}${x.prefix ? '*' : ''}`).join(' OR ')).join(' ');
}

// Marking: a word in Arabic matches whatever its marks and letter shapes; in English any ending after it
const MARKS = '[\\u064B-\\u065F\\u0670\\u06D6-\\u06ED\\u0640]*';
const SHAPES = { 'ا': '[اأإآٱ]', 'ي': '[يىئ]', 'ه': '[هة]', 'و': '[وؤ]' };
const lit = c => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function markerOf(words) {
  const alts = words.flatMap(x => x.as).map(w => AR.test(w)
    ? [...w].map(ch => (SHAPES[ch] || lit(ch)) + MARKS).join('')
    : lit(w) + '[\\p{L}\\p{M}]*');
  if (!alts.length) return null;
  return new RegExp(`(${alts.sort((a, b) => b.length - a.length).join('|')})`, 'giu');
}

/** Text marked where it matched, cut to a window around the first match when long. */
export function marked(text, re, room = 220) {
  text = text || '';
  if (!re) return esc(text.slice(0, room)) + (text.length > room ? '…' : '');
  re.lastIndex = 0;
  const m = re.exec(text);
  let from = 0;
  if (m && text.length > room && m.index > room * 0.4) from = text.lastIndexOf(' ', m.index - Math.round(room * 0.3)) + 1;
  const part = text.slice(from, from + room);
  const out = (from ? '…' : '') + part + (from + room < text.length ? '…' : '');
  re.lastIndex = 0;
  return out.split(re).map((s, i) => i % 2 ? `<mark>${esc(s)}</mark>` : esc(s)).join('');
}

/** The "Search keywords" pill for a screen's header (the screen wires [data-search] to searchScreen). */
export const FIND_PILL = `<button class="pill srchpill" data-search>${icon('find')}Search keywords</button>`;

// What a search may show when it is kept to the person's bookmarks or benefits: the verses' numbers (s*1000+a) and
// the hadith ids, from their keys ("2:255", "bukhari:13")
async function idsOf(set) {
  const rows = await q(`SELECT DISTINCT kind, key FROM ${set === 'benefits' ? 'benefit' : 'bookmark'}`, [], 'user');
  const a = rows.filter(r => r.kind === 'ayah').map(r => { const [x, y] = r.key.split(':').map(Number); return x * 1000 + y; });
  const hk = rows.filter(r => r.kind === 'hadith').map(r => { const i = r.key.lastIndexOf(':'); return [r.key.slice(0, i), Number(r.key.slice(i + 1))]; });
  const h = [];
  for (let i = 0; i < hk.length; i += 400) {
    const part = hk.slice(i, i + 400);
    h.push(...(await q(`SELECT id FROM hadith WHERE ${part.map(() => '(book=? AND n=?)').join(' OR ')}`, part.flat())).map(r => r.id));
  }
  return { a, h };
}

/** Search by words. only: 'quran' or 'hadith' to start there; scope: { book } kept to one hadith book, { set: 'bookmarks'
 *  | 'benefits' } kept to those, { title } the screen's. */
export function searchScreen(only = '', scope = {}) {
  const s = screen({ title: scope.title || 'Search' });
  const hint = scope.book ? `A word in ${bookName(scope.book)}` : scope.set ? `A word in your ${scope.set}` : 'A word, in Arabic or English';
  const box = el(`<div class="search">${icon('find')}<input placeholder="${esc(hint)}" enterkeyhint="search" autocapitalize="off" spellcheck="false"></div>`);
  const tabs = el(`<div class="tabs2"><button data-k="" class="${only ? '' : 'on'}">Both</button><button data-k="quran" class="${only === 'quran' ? 'on' : ''}">Quran</button><button data-k="hadith" class="${only === 'hadith' ? 'on' : ''}">Hadith</button></div>`);
  const out = el('<div class="results"></div>');
  if (scope.book) only = 'hadith';
  s.body.append(box, ...(scope.book ? [] : [tabs]), out);
  const allowed = scope.set ? idsOf(scope.set) : null;
  // the limits, as SQL after each MATCH: one book, or the ids kept
  const limits = async () => {
    const ids = allowed ? await allowed : null;
    return { aq: ids ? ` AND f.docid IN (${ids.a.join(',') || 0})` : '',
      hq: (ids ? ` AND f.docid IN (${ids.h.join(',') || 0})` : '') + (scope.book ? ' AND h.book=?' : ''), hp: scope.book ? [scope.book] : [] };
  };
  const input = box.querySelector('input');
  let which = only, seq = 0, t;
  const go = async () => {
    const mine = ++seq;
    const text = input.value.trim();
    if (!text) { out.innerHTML = ''; return; }
    const words = await readWords(text);
    if (mine !== seq) return;
    if (!words.length) { out.innerHTML = ''; return; }
    const col = AR.test(text) ? 'ar' : 'en';
    const m = matchOf(words, col);
    const { aq, hq, hp } = await limits();
    const [ay, hs] = await Promise.all([
      which === 'hadith' ? [] : q(`SELECT a.s, a.a, a.uthmani, a.en FROM ayah_fts f JOIN ayah a ON a.s*1000+a.a=f.docid WHERE ayah_fts MATCH ?${aq} LIMIT 60`, [m]),
      which === 'quran' ? [] : q(`SELECT h.* FROM hadith_fts f JOIN hadith h ON h.id=f.docid WHERE hadith_fts MATCH ?${hq} LIMIT 60`, [m, ...hp])]);
    if (mine !== seq) return;
    // Many words: few texts hold every one, so the ones holding the most of them come after, most first
    let ayMore = [], hsMore = [];
    if (words.length >= 2 && ay.length + hs.length < 10) {
      const any = words.map(x => x.as.map(a => `${col}:${a}${x.prefix ? '*' : ''}`).join(' OR ')).join(' OR ');
      const has = (text, x) => { const ts = ` ${text} `; return x.as.some(a => x.prefix ? ts.includes(' ' + a) : ts.includes(` ${a} `)); };
      const need = Math.max(2, Math.ceil(words.length / 2));
      const rank = (rows, seen) => rows.filter(r => !seen.has(r.docid)).map(r => ({ ...r, k: words.filter(x => has(r.ftxt, x)).length }))
        .filter(r => r.k >= need && r.k < words.length + 1).sort((a, b) => b.k - a.k).slice(0, 40);
      const [a2, h2] = await Promise.all([
        which === 'hadith' ? [] : q(`SELECT f.docid, a.s, a.a, a.uthmani, a.en FROM ayah_fts f JOIN ayah a ON a.s*1000+a.a=f.docid WHERE ayah_fts MATCH ?${aq} LIMIT 400`, [any]).then(r => r.map(x => ({ ...x, ftxt: plain(col === 'ar' ? x.uthmani : x.en) }))),
        which === 'quran' ? [] : q(`SELECT f.docid, h.* FROM hadith_fts f JOIN hadith h ON h.id=f.docid WHERE hadith_fts MATCH ?${hq} LIMIT 400`, [any, ...hp]).then(r => r.map(x => ({ ...x, ftxt: plain(x[col]) })))]);
      if (mine !== seq) return;
      ayMore = rank(a2, new Set(ay.map(a => a.s * 1000 + a.a)));
      hsMore = rank(h2, new Set(hs.map(h => h.id)));
    }
    out.innerHTML = '';
    const re = markerOf(words);
    const fixed = words.filter(x => x.fixed);
    if (fixed.length) out.append(el(`<div class="fixnote">Showing results for <b>${esc(words.map(x => x.as[0]).join(' '))}</b>
      <span>${fixed.map(x => `“${esc(x.typed)}” read as ${x.as.map(a => `“${esc(a)}”`).join(' or ')}`).join(' · ')}</span></div>`));
    if (!ay.length && !hs.length && !ayMore.length && !hsMore.length) { out.append(el('<div class="empty">Nothing found. Try fewer words, or another word for it.</div>')); return; }
    if (ay.length) out.append(el(`<div class="sec">Quran · ${ay.length}${ay.length === 60 ? '+' : ''} ${ay.length === 1 ? 'verse' : 'verses'}</div>`));
    const verseRow = a => {
      const b = el(`<button class="bm"><div class="top"><b>${esc(SURAHS[a.s].name)} ${a.s}:${a.a}</b></div>
        <div class="ar">${col === 'ar' ? marked(a.uthmani, re, 400) : esc(a.uthmani)}</div><p>${col === 'en' ? marked(a.en, re) : esc(a.en)}</p></button>`);
      b.onclick = () => push(surahScreen(a.s, a.a));
      if (a.k) b.querySelector('.top').insertAdjacentHTML('beforeend', `<span class="most">${a.k} of ${words.length} words</span>`);
      out.append(b);
    };
    ay.forEach(verseRow);
    if (hs.length) out.append(el(`<div class="sec">Hadith · ${hs.length}${hs.length === 60 ? '+' : ''}</div>`));
    const hadithRow = h => {
      const b = el(`<button class="bm"><div class="top"><b>${esc(bookName(h.book))} ${hno(h.n, h.label)}</b>${gradePill(h)}</div>
        <div class="arn">${col === 'ar' ? marked(h.ar, re, 260) : esc((h.matn || h.ar).slice(0, 200))}</div><p>${col === 'en' ? marked(h.en, re) : esc(h.en)}</p></button>`);
      b.onclick = () => push(chapterScreen(h.book, h.chapter, h.n));
      if (h.k) b.querySelector('.top b').insertAdjacentHTML('afterend', `<span class="most">${h.k} of ${words.length} words</span>`);
      out.append(b);
    };
    hs.forEach(hadithRow);
    if (ayMore.length || hsMore.length) {
      out.append(el(`<div class="sec">With most of your words</div>`));
      ayMore.forEach(verseRow);
      hsMore.forEach(hadithRow);
    }
  };
  input.oninput = () => { clearTimeout(t); t = setTimeout(go, 250); };
  tabs.onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; which = b.dataset.k; tabs.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); go(); };
  setTimeout(() => input.focus(), 250);
  return s;
}
