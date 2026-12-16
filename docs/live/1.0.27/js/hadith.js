// The hadith books (the six, Muwatta Malik, the Forties): the books, a book's chapters, a chapter's hadith, and a hadith's similar narrations.
import { q, one } from './db.js';
import { el, esc, icon, num, hno, screen, push, sheet, closeSheet, drip, toast, VERIFY } from './ui.js';
import { BOOKS, SPINE, SIX, gradePill, gradesLine, bookName } from './data.js';
import { isMarked, markSheet } from './bookmarks.js';
import { chainScreen, treeScreen, verifyNote } from './chain.js';
import { chainOff } from './narrfix.js';
import { exportScreen } from './export.js';
import { benefitSheet, hasBenefit } from './benefits.js';
import { searchScreen, FIND_PILL } from './search.js';
import { lensBraces } from './quote.js';
// the books with a commentary (sharh.js: Fath al-Bari, al-Nawawi's): its button on their hadith
const SHARH = { bukhari: 1, muslim: 1 };
const SHARH_ICO = '<svg viewBox="0 0 24 24" class="ico" style="width:17px;height:17px"><path d="M5 4.5h10.5a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h10.5M9 8.5h6M9 11h4"/></svg>';

/** A book opened: its chapters, or (a Forty is one chapter) straight to its hadith. */
export async function openBook(id) {
  const b = BOOKS[id];
  push(b.chapters > 1 ? chapterList(id) : chapterScreen(id, (await one('SELECT n FROM chapter WHERE book=? ORDER BY n', [id]))?.n ?? 1));
}

export function bookList() {
  const s = screen({ title: 'Hadith', right: FIND_PILL });
  s.head.querySelector('[data-search]').onclick = () => push(searchScreen('hadith', { title: 'Search the hadith' }));
  const all = Object.values(BOOKS);
  const rowOf = b => {
    const row = el(`<button class="book"><div class="spine" style="background:${SPINE[b.id] || 'var(--soft)'}"></div>
      <div class="t"><b>${esc(b.name)}</b><span>${b.chapters > 1 ? `${b.chapters} books · ` : ''}${num(b.hadiths)} hadith</span></div>
      <div class="arn">${esc(b.ar)}</div></button>`);
    row.onclick = () => openBook(b.id);
    return row;
  };
  s.body.append(el('<div class="sec">The six books</div>'));
  for (const b of all.filter(b => SIX.includes(b.id))) s.body.append(rowOf(b));
  const MORE = ['riyadussalihin', 'adab', 'bulugh', 'mishkat', 'nawawi', 'qudsi', 'dehlawi', 'shamail', 'hisn', 'malik', 'ahmad', 'virtues'];
  const at = id => (MORE.indexOf(id) + 1 || 99);
  const more = all.filter(b => !SIX.includes(b.id)).sort((a, b) => at(a.id) - at(b.id));
  if (more.length) {
    s.body.append(el('<div class="sec">More collections</div>'));
    for (const b of more) s.body.append(rowOf(b));
  }
  return s;
}

function chapterList(book) {
  const b = BOOKS[book];
  const s = screen({ title: b.name, sub: `${b.chapters} books · ${num(b.hadiths)} hadith`, right: FIND_PILL });
  s.head.querySelector('[data-search]').onclick = () => push(searchScreen('hadith', { book, title: `Search ${b.name}` }));
  q('SELECT * FROM chapter WHERE book=? ORDER BY n', [book]).then(rows => {
    for (const c of rows) {
      const r = el(`<button class="row"><div class="n">${c.n}</div><div class="t"><b>${esc(c.title)}</b>
        <span>Hadith ${hno(c.first)}–${hno(c.last)}</span></div></button>`);
      r.onclick = () => push(chapterScreen(book, c.n));
      s.body.append(r);
    }
  });
  return s;
}

export function chapterScreen(book, ch, at = null) {
  const s = screen({ title: bookName(book), sub: '' });
  (async () => {
    const c = await one('SELECT * FROM chapter WHERE book=? AND n=?', [book, ch]);
    if (BOOKS[book]?.chapters <= 1 && !s.head.querySelector('[data-search]')) {
      s.head.insertAdjacentHTML('beforeend', FIND_PILL);
      s.head.querySelector('[data-search]').onclick = () => push(searchScreen('hadith', { book, title: `Search ${bookName(book)}` }));
    }
    s.head.querySelector('h1 small')?.remove();
    s.head.querySelector('h1').insertAdjacentHTML('beforeend', `<small>${ch} · ${esc(c?.title || '')}</small>`);
    const rows = await q(`SELECT h.*, (SELECT count(*) FROM similar x WHERE x.h=h.id) AS sims FROM hadith h
      WHERE book=? AND chapter=? ORDER BY n`, [book, ch]);
    const W = await simWords();
    for (const h of rows) h.sims = (h.sims || 0) + (W[h.id]?.length || 0);
    const keys = rows.map(h => `${book}:${h.n}`);
    const [marks, bens] = await Promise.all([isMarked('hadith', keys), hasBenefit('hadith', keys)]);
    const list = drip(s.body, rows, h => hadithCard(h, marks.has(`${book}:${h.n}`), bens.has(`${book}:${h.n}`)));
    if (at != null) {
      const i = rows.findIndex(h => h.n === at);
      list.upTo(i + 1);
      requestAnimationFrame(() => s.body.querySelector(`[data-n="${at}"]`)?.scrollIntoView({ block: 'start' }));
    }
    let t;
    s.body.addEventListener('scroll', () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const top = [...s.body.querySelectorAll('[data-n]')].find(v => v.getBoundingClientRect().bottom > 140);
        if (top) localStorage.setItem('last', JSON.stringify({ kind: 'hadith', book, chapter: ch, title: c?.title || '', n: +top.dataset.n }));
      }, 400);
    });
  })();
  return s;
}

// a verse the hadith quotes ({...}) with a magnifier in front (quote.js); not in Bulugh al-Maram, whose {} hold the
// hadith's own words
const quoted = (h, t) => h.book === 'bulugh' ? esc(t) : lensBraces(esc(t));

/** One hadith: its number and grade, the chain soft and small, the text, the English, what can be done with it. */
export function hadithCard(h, marked, ben = false) {
  const hasSplit = h.isnad && h.matn;
  const v = el(`<div class="hadith" data-n="${h.n}">
    <div class="ref"><b>${esc(bookName(h.book))} ${hno(h.n, h.label)}</b>${gradePill(h)}</div>
    ${hasSplit ? `<div class="isnad arn sel">${esc(h.isnad)}</div><div class="matn arn sel">${quoted(h, h.matn)}</div>`
               : `<div class="matn arn sel">${quoted(h, h.ar)}</div>`}
    <p class="sel">${esc(h.en)}</p>
    ${gradesLine(h) ? `<div class="grades">${gradesLine(h)}</div>` : ''}
    ${h.sref ? `<a class="sunlink" href="https://sunnah.com/${esc(h.sref)}" target="_blank" rel="noopener">Sunnah.com · ${esc(h.sref.replace(':', ' '))}</a>` : ''}
    <div class="acts"><button class="mk${marked ? ' on' : ''}" data-mark>${icon('mark')}</button>
      ${h.sims ? `<button class="simpill" data-sim>Similar narrations <b>${h.sims}</b></button>` : ''}
      <button class="btn ben-btn${ben ? ' has' : ''}" data-ben>${icon('benefit', 'width:17px;height:17px')}Benefit</button>
      ${SHARH[h.book] && (h.book !== 'muslim' || h.arnum) ? `<button class="btn" data-sharh>${SHARH_ICO}Commentary</button>` : ''}
      ${chainOff(h.book) ? '' : `<button class="btn" data-chain>${icon('chain', 'width:17px;height:17px')}Chain</button>`}
      <button class="btn" data-share>${icon('share', 'width:17px;height:17px')}</button></div></div>`);
  const mk = v.querySelector('[data-mark]');
  mk.onclick = () => markSheet('hadith', `${h.book}:${h.n}`, `${bookName(h.book)} ${hno(h.n, h.label)}`, on => mk.classList.toggle('on', on));
  const bb = v.querySelector('[data-ben]');
  bb.onclick = () => benefitSheet('hadith', `${h.book}:${h.n}`, kept => bb.classList.toggle('has', kept));
  v.querySelector('[data-sim]')?.addEventListener('click', () => similarSheet(h));
  v.querySelector('[data-chain]')?.addEventListener('click', () => push(chainScreen(h.id)));
  v.querySelector('[data-sharh]')?.addEventListener('click', async () => push((await import('./sharh.js')).sharhScreen(h)));
  v.querySelector('[data-share]').onclick = () => push(exportScreen('hadith', `${h.book}:${h.n}`));
  return v;
}

// More similar narrations: the same hadith in other words, which the shared runs of words miss (data/tools/
// similar_words.py: shared rare words). A file in the app, not in the database, so it came in a live update.
let simw = null;
function simWords() {
  return simw ??= fetch(new URL('./simw.json', import.meta.url)).then(r => r.ok ? r.json() : {}).catch(() => ({}));
}

/** Hadith with the same wording elsewhere (data/tools/similar.py: shared rare runs of words), Compare chains at the foot. */
async function similarSheet(h) {
  const rows = await q(`SELECT x.score, o.* FROM similar x JOIN hadith o ON o.id=x.other WHERE x.h=? ORDER BY x.score DESC`, [h.id]);
  const more = (await simWords())[h.id] || [];
  if (more.length) {
    const got = await q(`SELECT * FROM hadith WHERE id IN (${more.map(() => '?').join(',')})`, more.map(([o]) => o));
    const by = new Map(got.map(o => [o.id, o]));
    for (const [o] of more) if (by.has(o)) rows.push({ ...by.get(o), score: 0, words: true });
  }
  // How much of the wording they share (the score of data/tools/similar.py), not whether it is the same hadith
  const close = (sc, words) => words ? '<span class="close rel">Alike, in other words</span>' : sc >= 0.75 ? '<span class="close same">Nearly the same</span>' : sc >= 0.45 ? '<span class="close near">Much alike</span>'
    : '<span class="close rel">Partly alike</span>';
  const box = sheet(`<div class="wtop"><div><b>Similar narrations</b><span>${rows.length} in these books</span></div>${VERIFY}</div>
    <div class="vslot"></div>
    <div class="list" style="display:flex;flex-direction:column;gap:9px"></div>
    <button class="goldbtn" data-tree>${icon('tree', 'width:18px;height:18px;vertical-align:-4px;margin-right:6px')}Compare chains</button>`);
  const list = box.querySelector('.list');
  for (const o of rows) {
    const g = gradePill(o);
    const c = el(`<button class="sim"><div class="top"><b>${esc(bookName(o.book))} ${hno(o.n, o.label)}</b>${close(o.score, o.words)}</div>
      <p>${esc((o.en || '').replace(/^Narrated [^:]{1,80}:\s*/, '').slice(0, 160))}…</p>${g ? `<div>${g}</div>` : ''}</button>`);
    c.onclick = () => { push(chapterScreen(o.book, o.chapter, o.n)); };
    list.append(c);
  }
  box.querySelector('[data-verify]').onclick = () => verifyNote(box.querySelector('.vslot'),
    'Marifah finds these by comparing the wording of the hadith: runs of words they share, and ("in other words") the rare words they share. It can miss some, or show one only partly alike.');
  box.querySelector('[data-tree]').onclick = () => { push(treeScreen([h.id, ...rows.map(o => o.id)])); };
}
