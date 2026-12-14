// The Quran: the surahs, a surah's verses word by word, and a word's sheet (root, lemma, grammar, how often, its family).
import { q, one } from './db.js';
import { el, esc, icon, num, screen, push, sheet, closeSheet, drip, toast } from './ui.js';
import { searchScreen, FIND_PILL } from './search.js';
import { SURAHS, INFO, grammar, rootLatin, rootSpaced, placeIcon, placeName } from './data.js';
import { isMarked, markSheet } from './bookmarks.js';
import { exportScreen } from './export.js';
import { benefitSheet, hasBenefit } from './benefits.js';
import { PAGE, JUZ, SAJDA } from './quranmeta.js';
import { playAyah, playingKey } from './player.js';
import { tajweedOn, loadTajweed, colourWord, groups, tajweedStyle } from './tajweed.js';
import { tafsirScreen } from './tafsir.js';

// Where an ayah (s*1000+a) falls among the starts of Tanzil's pages or juz (quranmeta.js): 1-based
const placeIn = (starts, k) => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (starts[m] <= k) lo = m; else hi = m - 1; } return lo + 1; };
export const pageOf = (s, a) => placeIn(PAGE, s * 1000 + a);
export const juzOf = (s, a) => placeIn(JUZ, s * 1000 + a);
const at = k => ({ s: Math.floor(k / 1000), a: k % 1000 });

export function surahList() {
  const s = screen({ title: 'Quran', right: FIND_PILL });
  s.head.querySelector('[data-search]').onclick = () => push(searchScreen('quran', { title: 'Search the Quran' }));
  s.node.dataset.quran = '1';   // Recite's mic shows here and inside a surah only
  // Surah | Juz | Page: the same Quran listed three ways (Tanzil's Madani pages and juz, quranmeta.js)
  const tabs = el('<div class="tabs"><button data-k="surah">Surah</button><button data-k="juz">Juz</button><button data-k="page">Page</button></div>');
  s.head.after(tabs);
  let kind = localStorage.getItem('quran_tab') || 'surah';
  const find = el(`<div class="search">${icon('find')}<input></div>`);
  const input = find.querySelector('input');
  const list = el('<div style="display:flex;flex-direction:column;gap:10px"></div>');
  s.body.append(find, list);
  const surahRow = r => {
    const b = el(`<button class="row"><div class="n">${String(r.n).padStart(2, '0')}</div>
      <div class="t"><b>${esc(r.name)}</b><span class="sline">${placeIcon(r.place)}<em>${esc(r.meaning)}</em><i>· ${r.ayahs} verses</i></span></div>
      <div class="ar">${esc(r.ar)}</div></button>`);
    b.onclick = () => push(surahScreen(r.n));
    return b;
  };
  // a juz or page: its number, where it starts and ends; opens the surah at its first ayah
  const spanRow = (label, n, k0, k1) => {
    const f = at(k0), l = at(k1), same = f.s === l.s;
    const b = el(`<button class="row"><div class="n">${n}</div>
      <div class="t"><b>${label} ${n}</b><span class="sline"><em>${esc(SURAHS[f.s].name)} ${f.s}:${f.a}</em><i>· to ${same ? '' : esc(SURAHS[l.s].name) + ' '}${l.s}:${l.a}</i></span></div>
</button>`);
    b.onclick = () => push(surahScreen(f.s, f.a));
    return b;
  };
  const lastOf = (starts, i) => { const nx = starts[i + 1]; if (!nx) return 114006; const t = at(nx); return t.a > 1 ? nx - 1 : (t.s - 1) * 1000 + SURAHS[t.s - 1].ayahs; };
  const draw = () => {
    tabs.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.k === kind));
    input.placeholder = kind === 'surah' ? 'Find a surah by name or number' : kind === 'juz' ? 'Juz number' : 'Page number, 1 to 604';
    const k = input.value.trim().toLowerCase().replace(/[^a-z0-9؀-ۿ]/g, '');
    const rows = [];
    if (kind === 'surah') {
      for (const r of SURAHS.slice(1)) {
        const hay = (r.n + r.name + r.meaning).toLowerCase().replace(/[^a-z0-9]/g, '') + r.ar;
        if (!k || hay.includes(k)) rows.push(() => surahRow(r));
      }
    } else {
      const starts = kind === 'juz' ? JUZ : PAGE;
      starts.forEach((k0, i) => { if (!k || String(i + 1) === k || (kind === 'page' && String(i + 1).startsWith(k))) rows.push(() => spanRow(kind === 'juz' ? 'Juz' : 'Page', i + 1, k0, lastOf(starts, i))); });
    }
    list.replaceChildren();
    drip(s.body, rows, f => f(), 40, 40, list);
  };
  input.oninput = draw;
  tabs.onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; kind = b.dataset.k; localStorage.setItem('quran_tab', kind); input.value = ''; draw(); s.body.scrollTop = 0; };
  draw();
  return s;
}

// A surah, flowing into the ones either side: scrolled to its end, the next surah follows below; scrolled to its
// start, the one before comes in above. Each surah is a block (.sura) drawing only the ayahs near the screen, growing
// both ways as it is scrolled (lo..hi drawn). The header names the surah at the top of the screen, and so does
// node.dataset.surah (recite.js follows that). node._verse(s, a): that ayah's card, drawn if its surah is here; null
// if not.
export function surahScreen(n, at = 0) {
  const s = screen({ title: '', sub: '', right: `<button class="iconbtn mushbtn" data-mushaf aria-label="Reading">${MUSHAF}</button>` });
  s.node.dataset.surah = n;   // from the start: recite.js stops listening on any screen not marked so
  s.body.style.overflowAnchor = 'none';   // kept in place by hand as ayahs come in above (keep)
  const blocks = [];          // in order, top to bottom
  const setMushaf = on => { s.node.classList.toggle('mushaf', on); s.head.querySelector('[data-mushaf]').classList.toggle('on', on); };
  setMushaf(localStorage.getItem('mushaf') === '1');
  // the English under each word, and the ayah's translation: each may be turned off (the Reading panel)
  s.node.classList.toggle('nowbw', localStorage.getItem('wbw') === '0');
  s.node.classList.toggle('notr', localStorage.getItem('trans') === '0');
  s.head.querySelector('[data-mushaf]').onclick = () => readingSheet(s, setMushaf);
  let headOf = 0;
  const setHead = sn => {
    if (headOf === sn) return;
    headOf = sn;
    const r = SURAHS[sn], h1 = s.head.querySelector('h1');
    h1.innerHTML = `${sn}. ${esc(r.name)}<small>${esc(r.meaning)} · ${r.ayahs} verses · ${placeIcon(r.place)}${placeName(r.place)}</small>`;
  };
  setHead(n);
  // the first card on the screen, and where it sits: what stays put as things are put in above it
  const topCard = () => { const t = s.body.getBoundingClientRect().top; return [...s.body.querySelectorAll('.verse')].find(v => v.getBoundingClientRect().bottom > t + 60); };
  const keep = fn => {
    const v = topCard(), y = v?.getBoundingClientRect().top;
    fn();
    if (v) { const d = v.getBoundingClientRect().top - y; if (Math.abs(d) > 1) s.body.scrollTop += d; }
  };
  const loadBlock = async sn => {
    const [ayahs, words, notes] = await Promise.all([
      q('SELECT a, uthmani, en FROM ayah WHERE s=? ORDER BY a', [sn]),
      q('SELECT a, w, ar, en FROM word WHERE s=? ORDER BY a, w', [sn]),
      q('SELECT a, n, text FROM ayah_note WHERE s=? ORDER BY a, n', [sn]),
      tajweedOn() ? loadTajweed() : null]);
    const byA = {}, notesOf = {};
    for (const w of words) (byA[w.a] ||= []).push(w);
    for (const x of notes) (notesOf[x.a] ||= []).push(x.text);
    const keys = ayahs.map(x => `${sn}:${x.a}`);
    const [marks, bens] = await Promise.all([isMarked('ayah', keys), hasBenefit('ayah', keys)]);
    const node = el(`<div class="sura" data-s="${sn}"></div>`);
    // an ayah's card, after a line where a page of the Madani mushaf starts (the juz too)
    const card = x => {
      const c = verseCard(sn, x, byA[x.a] || [], notesOf[x.a] || [], marks.has(`${sn}:${x.a}`), bens.has(`${sn}:${x.a}`));
      const k = sn * 1000 + x.a, pg = placeIn(PAGE, k);
      if (PAGE[pg - 1] !== k && x.a !== 1) return [c];
      const jz = placeIn(JUZ, k);
      return [el(`<div class="pgline" data-page="${pg}"><span>Page ${pg} · Juz ${jz}${JUZ[jz - 1] === k ? ' begins' : ''}</span></div>`), c];
    };
    const blk = { sn, node, n: ayahs.length, lo: 1, hi: 0 };
    const opening = () => {
      const r = SURAHS[sn];
      const f = [el(`<div class="surhead"><b>${sn}. ${esc(r.name)}</b><span class="ar">${esc(r.ar)}</span></div>`)];
      if (sn !== 1 && sn !== 9) f.push(el('<div class="ar bism">بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ</div>'));
      return f;
    };
    blk.down = k => {
      const f = document.createDocumentFragment();
      if (blk.hi === 0 && blk.lo === 1) f.append(...opening());
      for (; k > 0 && blk.hi < blk.n; k--) f.append(...card(ayahs[blk.hi++]));
      node.append(f);
    };
    blk.up = k => keep(() => {
      const f = document.createDocumentFragment();
      const from = Math.max(1, blk.lo - k);
      if (from === 1) f.append(...opening());
      for (let x = from; x < blk.lo; x++) f.append(...card(ayahs[x - 1]));
      node.prepend(f);
      blk.lo = from;
    });
    return blk;
  };
  // grows what is near the screen's edges: more ayahs, or the next or previous surah
  let busy = false;
  const fill = async () => {
    if (busy || !s.node.isConnected && blocks.length) return;
    busy = true;
    try {
      for (let i = 0; i < 30; i++) {
        const b = s.body, first = blocks[0], last = blocks[blocks.length - 1];
        if (b.scrollHeight - b.scrollTop - b.clientHeight < 1500) {
          if (last.hi < last.n) { last.down(12); continue; }
          if (last.sn < 114) { const nb = await loadBlock(last.sn + 1); blocks.push(nb); b.append(nb.node); nb.down(8); continue; }
        }
        if (b.scrollTop < 1200) {
          if (first.lo > 1) { first.up(8); continue; }
          if (first.sn > 1) {
            const nb = await loadBlock(first.sn - 1);
            nb.lo = nb.hi = nb.n; nb.lo++;   // nothing drawn yet: grows up from the surah's end
            blocks.unshift(nb); b.prepend(nb.node); nb.up(8); continue;
          }
        }
        break;
      }
    } finally { busy = false; }
  };
  s.node._verse = (sn, a) => {
    const blk = blocks.find(x => x.sn === sn);
    if (!blk) return null;
    if (a > blk.hi) blk.down(a - blk.hi + 4);
    if (a < blk.lo) blk.up(blk.lo - a + 2);
    return blk.node.querySelector(`.verse[data-a="${a}"]`);
  };
  // on scroll: grown where needed, the header and the place reading stopped (the ayah at the top) kept up
  let t, raf = 0;
  s.body.addEventListener('scroll', () => {
    if (!raf) raf = requestAnimationFrame(() => {
      raf = 0;
      fill();
      const v = topCard();
      if (!v) return;
      const sn = +v.dataset.s;
      s.node.dataset.surah = sn;
      setHead(sn);
      clearTimeout(t);
      t = setTimeout(() => localStorage.setItem('last', JSON.stringify({ kind: 'quran', s: sn, a: +v.dataset.a })), 400);
    });
  }, { passive: true });
  (async () => {
    s.body.append(el('<div class="loading">…</div>'));
    const blk = await loadBlock(n);
    s.body.replaceChildren(blk.node);
    blocks.push(blk);
    const start = Math.max(1, Math.min(at || 1, blk.n));
    blk.lo = start; blk.hi = start - 1;
    if (start === 1) blk.lo = 1;
    blk.down(14);
    if (start > 1) blk.node.querySelector(`.verse[data-a="${start}"]`)?.scrollIntoView({ block: 'start' });
    await fill();
  })();
  return s;
}

// The mushaf icon's panel: Arabic only (mushaf mode), tajweed colours, and what each colour means, with a word read
// for each
// the Arabic letters in an English line, in the Arabic font and big enough to read
const arIn = t => esc(t).replace(/[؀-ۿ](?:[؀-ۿ ]*[؀-ۿ])?/g, m => `<bdi class="al">${m}</bdi>`);
function readingSheet(s, setMushaf) {
  const mush = s.node.classList.contains('mushaf');
  const box = sheet(`<div class="wtop"><div><b>Reading</b><span>How the Quran is shown</span></div></div>
    <label class="kcard swrow" style="margin:12px 0 8px;flex-direction:row"><div class="t"><b>Mushaf</b><span>The Arabic alone, flowing as on a page</span></div>
      <input type="checkbox" class="sw" data-k="mushaf"${mush ? ' checked' : ''}></label>
    <label class="kcard swrow" style="margin:0 0 8px;flex-direction:row"><div class="t"><b>Word by word</b><span>The meaning under each Arabic word</span></div>
      <input type="checkbox" class="sw" data-k="wbw"${s.node.classList.contains('nowbw') ? '' : ' checked'}></label>
    <label class="kcard swrow" style="margin:0 0 8px;flex-direction:row"><div class="t"><b>Translation</b><span>The ayah in English under it</span></div>
      <input type="checkbox" class="sw" data-k="trans"${s.node.classList.contains('notr') ? '' : ' checked'}></label>
    <label class="kcard swrow" style="margin:0 0 14px;flex-direction:row"><div class="t"><b>Tajweed colours</b><span>Letters coloured by how they are recited</span></div>
      <input type="checkbox" class="sw" data-k="tajweed"${tajweedOn() ? ' checked' : ''}></label>
    ${globalThis.__reciteChecks?.() ? `<label class="kcard swrow" style="margin:0 0 14px;flex-direction:row"><div class="t"><b>Check my recitation</b><span>While you recite with the mic: words that may have been missed, changed or skipped, marked and listed at the end. A listener's guess, not a teacher.</span></div>
      <input type="checkbox" class="sw" data-k="rcheck"${localStorage.getItem('recite_check') === '1' ? ' checked' : ''}></label>` : ''}
    <div class="tjstyle seg2"><button data-st="simple">Simple<small>6 rules of ن, م and the bounce</small></button><button data-st="full">Full<small>14, with the stretches and silent letters</small></button></div>
    <div class="tjhead">What the colours mean</div>
    <div class="tjkey"></div>
    <div class="tnote" style="margin-top:12px">Marked by a program (cpfair/quran-tajweed). Learn tajweed from a teacher.</div>`);
  // the key: a card a rule, its colour, its Arabic name, how it is said with its letters in its colour, a word to show it
  const key = () => {
    box.querySelectorAll('[data-st]').forEach(b => b.classList.toggle('on', b.dataset.st === tajweedStyle()));
    box.querySelector('.tjkey').innerHTML = groups().map(g => `<div class="tjcard" style="--c:${g.c}">
      <div class="tjh"><i></i><b>${arIn(g.name)}</b><span class="ar">${esc(g.ar || '')}</span></div>
      <p>${esc(g.how).replace(/[؀-ۿ](?:[؀-ۿ ]*[؀-ۿ])?/g, m => `<bdi class="al">${m}</bdi>`)}</p>
      <div class="tjeg"><div class="ar" dir="rtl">${esc(g.ex[0])}<tj>${esc(g.ex[1])}</tj>${esc(g.ex[2])}</div><small>${esc(g.say)}</small></div></div>`).join('');
  };
  key();
  // the words drawn so far coloured again (or plain) in place
  const recolour = on => {
    for (const w of s.body.querySelectorAll('.verse .w')) {
      const v = w.closest('.verse'), ar = w.querySelector('.ar');
      ar.innerHTML = on ? colourWord(+v.dataset.s, +v.dataset.a, +w.dataset.w, ar.textContent) : esc(ar.textContent);
    }
  };
  box.querySelector('.tjstyle').onclick = e => {
    const b = e.target.closest('[data-st]');
    if (!b) return;
    localStorage.setItem('tajweed_style', b.dataset.st);
    key();
    if (tajweedOn()) recolour(true);
  };
  const rc = box.querySelector('[data-k="rcheck"]');
  if (rc) rc.onchange = e => localStorage.setItem('recite_check', e.target.checked ? '1' : '0');
  box.querySelector('[data-k="mushaf"]').onchange = e => {
    const v = [...s.body.querySelectorAll('.verse')].find(x => x.getBoundingClientRect().bottom > 120);
    localStorage.setItem('mushaf', e.target.checked ? '1' : '0');
    setMushaf(e.target.checked);
    v?.scrollIntoView({ block: 'start' });
  };
  // the place reading kept while the cards grow or shrink
  const keepPlace = fn => {
    const v = [...s.body.querySelectorAll('.verse')].find(x => x.getBoundingClientRect().bottom > 120);
    const y = v?.getBoundingClientRect().top;
    fn();
    if (v) s.body.scrollTop += v.getBoundingClientRect().top - y;
  };
  for (const [k, cls] of [['wbw', 'nowbw'], ['trans', 'notr']]) box.querySelector(`[data-k="${k}"]`).onchange = e => {
    localStorage.setItem(k, e.target.checked ? '1' : '0');
    keepPlace(() => document.querySelectorAll('.screen[data-surah]').forEach(x => x.classList.toggle(cls, !e.target.checked)));
  };
  box.querySelector('[data-k="tajweed"]').onchange = async e => {
    const on = e.target.checked;
    localStorage.setItem('tajweed', on ? '1' : '0');
    if (on && !(await loadTajweed())) { toast('Could not load the colours'); e.target.checked = false; localStorage.setItem('tajweed', '0'); return; }
    recolour(on);
  };
}

const MUSHAF = '<svg viewBox="0 0 24 24" class="ico"><path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5c-3.5-.5-6.5 0-8.5 1.5zM12 6.5v13"/></svg>';
const TAFSIR = '<svg viewBox="0 0 24 24" class="ico" style="width:17px;height:17px"><path d="M5 4.5h10.5a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h10.5M9 8.5h6M9 11h4"/></svg>';
const PLAY = '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>';
// the ayah's number in Arabic digits, in the mark that closes it (shown in mushaf mode)
const arNum = n => '\u06DD' + String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);

function verseCard(n, a, words, notes, marked, ben = false) {
  const v = el(`<div class="verse" data-s="${n}" data-a="${a.a}">
    <div class="num"><span>${n}:${a.a}</span>${SAJDA[n * 1000 + a.a] ? `<b class="sajda" title="An ayah of prostration">۩ Sajdah</b>` : ''}
      <button class="aplay${playingKey() === `${n}:${a.a}` ? ' on' : ''}" data-play aria-label="Play this ayah">${PLAY}</button></div>
    <div class="words">${words.map((w, i) => {
      const b = `<button class="w" data-w="${w.w}"><div class="ar">${tajweedOn() ? colourWord(n, a.a, w.w, w.ar) : esc(w.ar)}</div><span>${esc(w.en || '')}</span></button>`;
      // the last word and the ayah's end mark kept on one line in mushaf mode (the mark had wrapped onto a line alone)
      return i === words.length - 1 ? `<b class="wend">${b}<i class="aend">${arNum(a.a)}</i></b>` : b;
    }).join(' ')} </div>
    <div class="tr sel"><small>${esc(INFO.translation || '')}</small><p>${esc(a.en)}</p></div>
    ${notes.length ? `<details class="fnote"><summary>Translator's notes (${notes.length})</summary>${notes.map(t => `<p style="margin-top:6px">${esc(t)}</p>`).join('')}</details>` : ''}
    <div class="acts"><button class="mk${marked ? ' on' : ''}" data-mark>${icon('mark')}</button>
      <button class="btn ben-btn${ben ? ' has' : ''}" data-ben>${icon('benefit', 'width:17px;height:17px')}Benefit</button>
      <button class="btn" data-share>${icon('share', 'width:17px;height:17px')}Share</button>
      <button class="btn" data-tafsir>${TAFSIR}Tafsir</button></div></div>`);
  v.querySelector('.words').onclick = e => {
    const b = e.target.closest('[data-w]');
    if (!b) return;
    v.querySelectorAll('.w.tap').forEach(x => x.classList.remove('tap'));
    b.classList.add('tap');
    wordSheet(n, a.a, +b.dataset.w, () => b.classList.remove('tap'));
  };
  const mk = v.querySelector('[data-mark]');
  mk.onclick = () => markSheet('ayah', `${n}:${a.a}`, `${SURAHS[n].name} ${n}:${a.a}`, on => mk.classList.toggle('on', on));
  const bb = v.querySelector('[data-ben]');
  bb.onclick = () => benefitSheet('ayah', `${n}:${a.a}`, kept => bb.classList.toggle('has', kept));
  v.querySelector('[data-share]').onclick = () => push(exportScreen('ayah', `${n}:${a.a}`));
  v.querySelector('[data-play]').onclick = () => playAyah(n, a.a);
  v.querySelector('[data-tafsir]').onclick = () => push(tafsirScreen(n, a.a));
  return v;
}

// ---- A word said aloud ----
// Quran.com's word-by-word recordings (Quran Foundation, audio.qurancdn.com/wbw/SSS_AAA_WWW.mp3, ~50 KB each): fetched
// when the speaker is tapped, kept on the phone after (Cache "wbw"), so a word heard once plays offline. In the app the
// file comes through Android's own networking (the web view's connection to some hosts is reset on some networks).
let saying = null;
async function sayWord(s, a, w, btn) {
  const p3 = n => String(n).padStart(3, '0');
  const url = `https://audio.qurancdn.com/wbw/${p3(s)}_${p3(a)}_${p3(w)}.mp3`;
  saying?.pause();
  btn.classList.add('on');
  try {
    const kept = await caches.open('wbw');
    let res = await kept.match(url);
    if (!res) {
      const http = window.Capacitor?.Plugins?.CapacitorHttp;
      let blob;
      if (http) {
        const r = await http.request({ url, method: 'GET', responseType: 'blob', connectTimeout: 5000, readTimeout: 10000 });
        if (r.status !== 200) throw new Error('status ' + r.status);
        blob = new Blob([Uint8Array.from(atob(r.data), c => c.charCodeAt(0))], { type: 'audio/mpeg' });
      } else {
        const r = await fetch(url);
        if (!r.ok) throw new Error('status ' + r.status);
        blob = await r.blob();
      }
      await kept.put(url, new Response(blob, { headers: { 'content-type': 'audio/mpeg' } }));
      res = await kept.match(url);
    }
    const au = saying = new Audio(URL.createObjectURL(await res.blob()));
    au.onended = au.onerror = () => btn.classList.remove('on');
    await au.play();
  } catch (e) {
    console.warn('word sound', e);
    btn.classList.remove('on');
    toast(navigator.onLine ? 'Could not play this word' : 'Online the first time, then it plays offline');
  }
}

// ---- The word's sheet ----
// Opens on the word itself: its meaning, root, dictionary form and grammar. A list (where the root or the word
// comes, the words made from the root) opens only when its row is tapped, with a way back to the word.
/** The same sheet for a root or a word asked about in Ask (no word tapped): the word's first place in the Quran stands
 *  for it (its form, meaning and sound), the place and its grammar left out. lemma: the dictionary form, if known. */
export async function rootWordSheet(root, lemma) {
  const x = (lemma && await one('SELECT s, a, w FROM word WHERE lemma=? ORDER BY s, a, w LIMIT 1', [lemma]))
    || await one(`SELECT s, a, w FROM word WHERE lemma=(SELECT lemma FROM lemma WHERE root=? ORDER BY words DESC LIMIT 1) ORDER BY s, a, w LIMIT 1`, [root])
    || await one('SELECT s, a, w FROM word WHERE root=? ORDER BY s, a, w LIMIT 1', [root]);
  if (!x) { toast('Not found in the Quran'); return; }
  return wordSheet(x.s, x.a, x.w, () => {}, true);
}

async function wordSheet(s, a, w, done, asked = false) {
  const wd = await one('SELECT * FROM word WHERE s=? AND a=? AND w=?', [s, a, w]);
  const [rt, lm, fam] = await Promise.all([
    wd.root ? one('SELECT * FROM root WHERE root=?', [wd.root]) : null,
    wd.lemma ? one('SELECT * FROM lemma WHERE lemma=?', [wd.lemma]) : null,
    wd.root ? q(`SELECT l.lemma, l.words,
        (SELECT ar FROM word x WHERE x.lemma=l.lemma LIMIT 1) AS form,
        (SELECT en FROM word x WHERE x.lemma=l.lemma GROUP BY en ORDER BY count(*) DESC LIMIT 1) AS en,
        (SELECT grammar FROM word x WHERE x.lemma=l.lemma LIMIT 1) AS g
      FROM lemma l WHERE l.root=? ORDER BY l.words DESC`, [wd.root]) : []]);
  const gloss = t => (t || '').replace(/[()\[\]]/g, '').replace(/^(and|so|then|the|a|of|to|in|by|for|with|from|indeed|surely)\s+/i, '').trim();
  const lemmaMeaning = wd.lemma ? (fam.find(f => f.lemma === wd.lemma)?.en
    || (await one('SELECT en FROM word WHERE lemma=? GROUP BY en ORDER BY count(*) DESC LIMIT 1', [wd.lemma]))?.en) : '';
  const lane = wd.root ? await one('SELECT short, more, groups FROM root_mean WHERE root=?', [wd.root]) : null;
  // A word's meaning as the Quran's translation gives it, its commonest first: "heavens · sky · name". Lane's old
  // English ("The moon near the change rose") reads oddly as a line, so it stays inside the root's page.
  const FN = new Set('the a an of to and is are was were be been will shall for but besides by with from in on at his her their its my your our those who whose whom which that this these he she they it we you i me him them us not no indeed surely then so or as than belongs belong'.split(' '));
  const meaningsOf = async (col, val, n = 3) => {
    const rows = await q(`SELECT en, count(*) AS k FROM word WHERE ${col}=? GROUP BY en ORDER BY k DESC LIMIT 40`, [val]);
    const seen = new Map();
    for (const r of rows) {
      // the word alone: "is Allah", "for Allah", "their names" are Allah and names
      const ws = gloss(r.en).toLowerCase().split(/\s+/).filter(Boolean);
      while (ws.length > 1 && FN.has(ws[0])) ws.shift();
      while (ws.length > 1 && FN.has(ws.at(-1))) ws.pop();
      const g = ws.join(' ');
      if (!g || g.length > 28) continue;
      const key = g.replace(/(ies|es|s|ed|ing)$/, '');
      if (!seen.has(key)) seen.set(key, { g, k: 0 });
      seen.get(key).k += r.k;
    }
    // "allah wills" is Allah in a phrase: counted with Allah, not shown apart
    const all = [...seen.values()].sort((x, y) => y.k - x.k), kept = [];
    for (const x of all) {
      const xs = x.g.split(' ');
      const into = kept.find(y => { const ys = y.g.split(' '); return ys.length < xs.length && ys.every(w => xs.includes(w)); });
      if (into) into.k += x.k; else kept.push(x);
    }
    return kept.slice(0, n);
  };
  const rootGl = wd.root ? await meaningsOf('root', wd.root, 12) : [];
  const rootMeaning = rootGl.slice(0, 3).map(x => x.g).join(' · ');
  const chev = '<svg class="chev" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>';
  const box = sheet('<div class="wpane"></div>');
  const pane = box.querySelector('.wpane');
  const overview = () => {
    box.onBack = null;
    box.classList.remove('full');
    pane.innerHTML = `
      <div class="wbig"><div class="ar">${esc(wd.ar)}</div><b>${esc(wd.en || '')}</b><span>${asked ? `First in the Quran at ${s}:${a}` : `${s}:${a} · word ${w}`}</span>
        <button class="wsay" aria-label="Hear the word"><svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path class="w1" d="M16 9.5a3.5 3.5 0 0 1 0 5"/><path class="w2" d="M18.5 7a7 7 0 0 1 0 10"/></svg></button></div>
      <div class="wcard">
        ${wd.root ? `<button class="wrow" data-k="root"><div class="l"><small>Root</small>
            <div><span class="arn rootl">${esc(rootSpaced(wd.root))}</span><span class="lat">${esc(rootLatin(wd.root))}</span></div>
            ${rootMeaning ? `<em class="wmean">${esc(rootMeaning)}</em>` : ''}</div>
            <div class="r"><b>${num(rt.words)}</b><span>times</span></div>${chev}</button>` : ''}
        ${wd.lemma ? `<button class="wrow" data-k="word"><div class="l"><small>Dictionary form</small>
            <div><span class="arn">${esc(wd.lemma)}</span></div>
            ${lemmaMeaning ? `<em class="wmean">${esc(gloss(lemmaMeaning))}</em>` : ''}</div>
            <div class="r"><b>${num(lm?.words || 0)}</b><span>times</span></div>${chev}</button>` : ''}
        ${fam.length > 1 ? `<button class="wrow" data-k="fam"><div class="l"><small>From the same root</small>
            <div class="fampeek">${fam.slice(0, 3).map(f => `<span class="arn">${esc(f.form)}</span>`).join('')}</div></div>
            <div class="r"><b>${fam.length}</b><span>words</span></div>${chev}</button>` : ''}
        ${asked ? '' : `<div class="wrow"><div class="l"><small>Grammar</small><div class="gram">${esc(grammar(wd.grammar, wd.pos))}</div></div></div>`}
        ${wd.root ? '' : '<div class="wrow"><div class="l"><small>Root</small><div class="gram">None: a particle or a name</div></div></div>'}
      </div>
      <div class="tnote">Roots and grammar: Quranic Arabic Corpus. Word meanings and recitation: Quran Foundation (Quran.com).</div>`;
    pane.querySelectorAll('button.wrow').forEach(b => b.onclick = () => open(b.dataset.k));
    pane.querySelector('.wsay').onclick = e => sayWord(s, a, w, e.currentTarget);
  };
  const head = (title, sub) => {
    pane.innerHTML = `<div class="whd"><button class="iconbtn" data-up>${icon('back')}</button><div><b>${title}</b><span>${sub}</span></div></div>
      <div class="list" style="display:flex;flex-direction:column;gap:8px"><div class="loading">…</div></div>`;
    pane.querySelector('[data-up]').onclick = overview;
    box.onBack = () => { overview(); return true; };
    box.classList.add('full');
    box.scrollTop = 0;
    return pane.querySelector('.list');
  };
  // "Its meanings in the Quran": each translation of this word and how often, above the verses it comes in
  const meaningCard = async (list, lemma) => {
    const ms = await meaningsOf('lemma', lemma, 6);
    if (!ms.length || !list.isConnected) return;
    list.before(el(`<div class="lane lmean"><small>Its meaning in the Quran</small>
      <div class="lm">${ms.map(x => `<span>${esc(x.g)}<i>${x.k}</i></span>`).join('')}</div></div>`));
  };
  const open = (k, lemma) => {
    if (k === 'root') {
      const list = head(`Root <span class="arn">${esc(rootSpaced(wd.root))}</span>`, `${num(rt.words)} times in the Quran`);
      if (lane) {
        // Lane's meanings under his own words from this root (اِسْمٌ name, سَمَآءٌ sky): the Quran's words first, each
        // with how often it comes; Lane's other words from the root behind a button
        const gs = lane.groups ? JSON.parse(lane.groups) : [];
        // the word tapped first, then the root's other words in the Quran, then Lane's own first two (his order starts
        // nearest the root: the plain verb, the plain noun); his others behind the button
        const inQ = gs.filter(g => g.l).sort((x, y) => (y.l === wd.lemma) - (x.l === wd.lemma)), other = gs.filter(g => !g.l);
        inQ.push(...other.splice(0, 2));
        const group = g => `<div class="lg${g.l && g.l === wd.lemma ? ' here' : ''}"><div class="lgh"><span class="arn">${esc(g.l || g.w.replace(/[ً-ِْ]/g, ''))}</span>${g.l === wd.lemma ? '<b class="lghere">This word</b>' : ''}${g.n ? `<i>${g.n === 1 ? 'Once' : g.n === 2 ? 'Twice' : num(g.n) + ' times'} in the Quran</i>` : '<i>Not in the Quran</i>'}</div>
          <ul>${g.m.slice(0, 4).map(m => `<li>${esc(m)}</li>`).join('')}</ul>
          ${g.m.length > 4 ? `<button class="lgmore" data-g="${esc(g.w)}">${g.m.length - 4} more</button>` : ''}</div>`;
        const card = el(`<div class="lane"><small>In Lane's Lexicon</small>
          ${inQ.map(group).join('')}
          ${other.length ? `<button class="more">Other words from this root in Lane (${other.length})</button><div class="lgrest" hidden>${other.map(group).join('')}</div>` : ''}
          <span class="src">E. W. Lane, An Arabic-English Lexicon (text from Perseus)</span></div>`);
        card.addEventListener('click', e => {
          const t = e.target.closest('button'); if (!t) return;
          if (t.classList.contains('lgmore')) {
            const g = gs.find(x => x.w === t.dataset.g);
            t.previousElementSibling.innerHTML = g.m.map(m => `<li>${esc(m)}</li>`).join('');
            t.remove();
          } else if (t.classList.contains('more')) {
            card.querySelector('.lgrest').hidden = false; t.remove();
          }
        });
        list.before(card);
      }
      occurrences(list, 'root', wd.root);
    }
    if (k === 'word') { const list = head(`<span class="arn">${esc(wd.lemma)}</span>`, `${num(lm.words)} times in the Quran`); meaningCard(list, wd.lemma); occurrences(list, 'lemma', wd.lemma); }
    if (k === 'fam') {
      const list = head('From the same root', `${fam.length} words from <span class="arn">${esc(rootSpaced(wd.root))}</span>`);
      list.innerHTML = '';
      for (const f of fam) {
        const b = el(`<button class="fam"><div class="ar">${esc(f.form)}</div><div class="t">${esc(f.en || '')}<span>${esc(grammar(f.g, 'N'))}</span></div><i>${f.words}</i></button>`);
        b.onclick = () => {
          const list = head(`<span class="arn">${esc(f.form)}</span>`, `${num(f.words)} times in the Quran`);
          meaningCard(list, f.lemma);
          occurrences(list, 'lemma', f.lemma);
          pane.querySelector('[data-up]').onclick = () => open('fam');
          box.onBack = () => { open('fam'); return true; };
        };
        list.append(b);
      }
    }
  };
  overview();
  new MutationObserver((m, o) => { if (!box.isConnected) { done(); o.disconnect(); } }).observe(box.parentNode, { childList: true });
}

/** Every verse where a root or lemma comes, its words marked; a tap opens the verse. The verse is drawn from the
 *  corpus's own words, so the word numbers line up (the printed text splits some words apart at pause marks). */
/** Every verse where a root (col 'root') or a dictionary form (col 'lemma') comes, on its own screen. */
export function wordUseScreen(col, val, title) {
  const s = screen({ title, sub: col === 'root' ? 'Every verse with its words' : 'Every verse with it' });
  const list = el('<div style="display:flex;flex-direction:column;gap:8px"></div>');
  s.body.append(list);
  occurrences(list, col, val);
  return s;
}

async function occurrences(list, col, val) {
  const words = await q(`SELECT s, a, w, ar, ${col}=? AS hit FROM word WHERE s*1000+a IN (SELECT s*1000+a FROM word WHERE ${col}=?)
    ORDER BY s, a, w`, [val, val]);
  const verses = [];
  for (const x of words) {
    const last = verses.at(-1);
    if (!last || last.s !== x.s || last.a !== x.a) verses.push({ s: x.s, a: x.a, ws: [] });
    verses.at(-1).ws.push(x.hit ? `<mark>${esc(x.ar)}</mark>` : esc(x.ar));
  }
  if (!list.isConnected) return;   // gone back before it came
  list.innerHTML = '';
  list.append(el(`<div class="tnote">In ${verses.length} ${verses.length === 1 ? 'verse' : 'verses'}</div>`));
  drip(list.closest('.sheet') || list.closest('.body'), verses, r => {
    const b = el(`<button class="occ"><small>${r.s}:${r.a} · ${esc(SURAHS[r.s].name)}</small><div class="ar">${r.ws.join(' ')}</div></button>`);
    b.onclick = () => { push(surahScreen(r.s, r.a)); };
    return b;
  }, 25, 25, list);
}
