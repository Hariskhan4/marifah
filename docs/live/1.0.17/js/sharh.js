// Commentary: a hadith's explanation by the scholars, read as the tafsir is (tafsir.js): Ibn Hajar's Fath al-Bari on
// Sahih al-Bukhari, al-Nawawi's al-Minhaj on Sahih Muslim (OpenITI's text of Shamela's edition; data/tools/sharh.py).
// Not in the app: a hundred hadith's commentary at a time is fetched from Marifah's site the first time one of them is
// opened (Bukhari's whole is 30 MB), then kept on the phone for reading offline. Verses it quotes have a magnifier
// (quote.js). In Arabic: a passage selected can be translated by the phone's own translator.
import { q } from './db.js';
import { el, esc, icon, screen, hno } from './ui.js';
import { bookName } from './data.js';
import { lensify, lensBraces } from './quote.js';

export const SHARH = {
  bukhari: { name: 'Fath al-Bari', by: 'Ibn Hajar al-Asqalani (d. 852 AH)', ar: 'فتح الباري', col: 'n' },
  muslim: { name: 'Sharh Sahih Muslim', by: 'al-Nawawi (d. 676 AH)', ar: 'المنهاج شرح صحيح مسلم', col: 'arnum' },
};
const SITE = 'https://hariskhan4.github.io/marifah/sharh/';
// on the PC (devserve.py) from release-repo/docs/sharh, not yet on the site
const BASE = window.Capacitor?.isNativePlatform?.() || !/^(localhost|127\.)/.test(location.hostname) ? SITE : '/sharh/';
const SIZES = [0.88, 1, 1.12, 1.26, 1.42];

const got = new Map();   // 'book/k' -> the file's promise, this visit
async function part(book, k) {
  const key = `${book}/${k}`;
  if (!got.has(key)) got.set(key, (async () => {
    const url = `${BASE}${book}/${k}.json?v=1`;
    const c = await caches.open('sharh-v1').catch(() => null);
    const kept = await c?.match(url);
    if (kept) return kept.json();
    const r = await fetch(url);
    // every hundred with a commentary has its file: one not found is not on the site yet (or the site's address
    // failed), said so and not kept, never taken for "no commentary"
    if (!r.ok) throw new Error('HTTP ' + r.status);
    await c?.put(url, r.clone()).catch(() => {});
    return r.json();
  })());
  const p = got.get(key);
  p.catch(() => got.delete(key));   // no connection: tried again next time
  return p;
}
/** The commentary a hadith (by the book's number for it) is in: { at: N, html, all: [n, ...] the hadith it covers } or null. */
async function commentaryOf(book, n) {
  const d = await part(book, Math.floor(n / 100));
  const at = d.of[n];
  if (at == null) return null;
  const all = Object.keys(d.of).map(Number).filter(x => d.of[x] === at).sort((a, b) => a - b);
  return { at, html: d.seg[at], all };
}

/** The Commentary screen for hadith h (a row of the hadith table: Bukhari or Muslim). */
export function sharhScreen(h) {
  const book = h.book, B = SHARH[book];
  let n = Math.floor(+h[B.col]), cur = null, seq = 0;   // Muslim's sub-narrations: 8.01, 8.02 -> 8
  let size = Math.min(SIZES.length - 1, Math.max(0, +(localStorage.getItem('tafsir_size') ?? 1)));
  const sc = screen({ title: 'Commentary', sub: '', right: `<div class="tfsize"><button data-sz="-1" aria-label="Smaller text">A</button><button data-sz="1" aria-label="Bigger text">A</button></div>` });
  sc.node.classList.add('tafsir', 'sharh');
  const foot = el(`<div class="tffoot"><button data-go="-1">${icon('back')}<span></span></button><button data-go="1"><span></span>${icon('back', 'transform:scaleX(-1)')}</button></div>`);
  sc.node.append(foot);
  sc.body.classList.add('tfbody');
  const setSize = () => sc.body.style.setProperty('--tfs', SIZES[size]);
  // the commentary before and after this one: the nearest hadith (by the book's number) explained elsewhere
  const near = async (from, d) => {
    for (let x = from + d, i = 0; x > 0 && x < 7600 && i < 400; x += d, i++) {
      const c = await commentaryOf(book, x).catch(() => null);
      if (c && c.at !== cur?.at) return c.all[0];
    }
    return null;
  };
  let prev = null, next = null;

  async function draw() {
    const me = ++seq;
    sc.body.innerHTML = `<div class="sharhwait">Getting the commentary…</div>`;
    let c;
    try { c = await commentaryOf(book, n); }
    catch (e) {
      if (me !== seq) return;
      const missing = /HTTP 404/.test(e.message);
      sc.body.innerHTML = `<div class="sharhwait"><b>${missing ? 'Not available yet' : 'No connection'}</b>${missing ? 'The commentary on this hadith is not on Marifah\'s site yet. Try again later.' : 'The commentary on this hadith comes from Marifah\'s site the first time it is opened, then stays on your phone.'}<button class="btn gold" data-again>Try again</button></div>`;
      sc.body.querySelector('[data-again]').onclick = draw;
      return;
    }
    if (me !== seq) return;
    cur = c;
    const nums = c ? c.all : [n];
    const rows = await q(`SELECT * FROM hadith WHERE book=? AND CAST(${B.col} AS INT) IN (${nums.map(() => '?').join(',')}) ORDER BY n LIMIT 6`, [book, ...nums]);
    if (me !== seq) return;
    const first = rows[0] || h, last = rows[rows.length - 1] || h;
    const label = `${bookName(book)} ${hno(first.n, first.label)}${rows.length > 1 ? '–' + hno(last.n, last.label) : ''}`;
    sc.head.querySelector('h1').innerHTML = `Commentary<small>${esc(label)} · ${esc(B.name)}</small>`;
    sc.body.innerHTML = `
      <div class="tfayahs">${rows.slice(0, 3).map(r => `<div class="tfayah"><div class="ar sel sharhmatn">${lensBraces(esc(r.matn || r.ar))}</div>
        <p class="sel">${esc((r.en || '').slice(0, 400))}${(r.en || '').length > 400 ? '…' : ''}</p></div>`).join('')}
        ${rows.length > 1 ? `<small class="tftr">${esc(B.name)} explains ${nums.length} hadith together here${rows.length > 3 ? ' (the first 3 shown)' : ''}</small>` : ''}</div>
      <div class="sharhtr"><svg viewBox="0 0 24 24" class="ico" style="width:16px;height:16px"><path d="M3 5h10M8 3v2M5 5c0 4 3 7 7 8M11 5c0 4-4 8-8 9M13 21l4-9 4 9M14.5 18h5"/></svg><span>In Arabic. Hold a word and drag to select a passage, then <b>Translate</b> for your phone's translation (a machine's, check it).</span></div>
      ${c ? `<article class="tftext sel arab" dir="rtl" lang="ar">${c.html.replace(/^<p>\[\d+\]\s*/, '<p>')}</article>`
        : `<p class="tftext tfnone" lang="en">${esc(B.name)} has no comment of its own on this hadith in this edition.</p>`}
      <div class="tfsrc">${esc(B.ar)} · ${esc(B.by)} · OpenITI (Shamela's text), CC BY-NC-SA 4.0</div>`;
    // a magnifier on each verse and each hadith the commentator quotes (data/tools/sharh.py found them by their words)
    const art = sc.body.querySelector('article.tftext');
    if (art) { lensify(art, 'i.tq', 'verse'); lensify(art, 'i.th', 'hadith'); }
    sc.body.scrollTop = 0;
    const [pb, nb] = foot.querySelectorAll('button');
    pb.disabled = nb.disabled = true;
    [prev, next] = await Promise.all([near(nums[0], -1), near(nums[nums.length - 1], 1)]);
    if (me !== seq) return;
    pb.disabled = prev == null; nb.disabled = next == null;
    // labelled by our numbering (Muslim's commentary goes by Abd al-Baqi's; its hadith are shown by ours)
    const ours = async x => x == null ? '' : book === 'bukhari' ? x
      : hno((await q(`SELECT n FROM hadith WHERE book=? AND CAST(arnum AS INT)=? ORDER BY n LIMIT 1`, [book, x]))[0]?.n ?? x);
    const [pl, nl] = await Promise.all([ours(prev), ours(next)]);
    if (me !== seq) return;
    pb.querySelector('span').textContent = pl;
    nb.querySelector('span').textContent = nl;
  }

  sc.head.querySelector('.tfsize').onclick = e => {
    const b = e.target.closest('[data-sz]');
    if (!b) return;
    size = Math.min(SIZES.length - 1, Math.max(0, size + +b.dataset.sz));
    localStorage.setItem('tafsir_size', size);
    setSize();
  };
  const go = d => { const to = d < 0 ? prev : next; if (to != null) { n = to; draw(); } };
  foot.onclick = e => { const b = e.target.closest('[data-go]'); if (b && !b.disabled) go(+b.dataset.go); };
  let x0 = null, y0 = 0;
  sc.body.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  sc.body.addEventListener('touchend', e => {
    if (x0 == null || getSelection().toString()) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    // Arabic reads right to left: the right edge pulled left goes on, as in the tafsir
    if (Math.abs(dx) > 80 && Math.abs(dy) < Math.abs(dx) * 0.5) go(dx < 0 ? 1 : -1);
  });
  setSize();
  draw();
  return sc;
}
