// Commentary: a hadith's explanation by the scholars, read as the tafsir is (tafsir.js): Ibn Hajar's Fath al-Bari on
// Sahih al-Bukhari, al-Nawawi's al-Minhaj on Sahih Muslim (OpenITI's text of Shamela's edition; data/tools/sharh.py).
// Not in the app: a hundred hadith's commentary at a time is fetched from Marifah's site the first time one of them is
// opened (Bukhari's whole is 30 MB), then kept on the phone for reading offline. Verses it quotes have a magnifier
// (quote.js). English under each passage (Claude's translation, sharh-en/ on the site) when the reader turns it on.
import { q } from './db.js';
import { el, esc, icon, screen, hno, push } from './ui.js';
import { bookName, SURAHS } from './data.js';
import { lensify, lensBraces } from './quote.js';

export const SHARH = {
  bukhari: { name: 'Fath al-Bari', by: 'Ibn Hajar al-Asqalani (d. 852 AH)', ar: 'فتح الباري', col: 'n' },
  muslim: { name: 'Sharh Sahih Muslim', by: 'al-Nawawi (d. 676 AH)', ar: 'المنهاج شرح صحيح مسلم', col: 'arnum' },
};
const SITE = 'https://hariskhan4.github.io/marifah/sharh/';
// on the PC (devserve.py) from release-repo/docs/sharh, not yet on the site
const BASE = window.Capacitor?.isNativePlatform?.() || !/^(localhost|127\.)/.test(location.hostname) ? SITE : '/sharh/';
const SIZES = [0.88, 1, 1.12, 1.26, 1.42];

// v2: the files rebuilt after a fix (each commentary on its own hadith; v1 had many on a neighbour's). Copies kept
// from v1 are deleted, never shown.
const VER = 3, CACHE = 'sharh-v3';   // v3: Ibn Hajar's references made links (refs, data/tools/sharh_refs.py)
for (const k of ['sharh-v1', 'sharh-v2']) globalThis.caches?.delete(k).catch(() => {});
const got = new Map();   // 'book/k' -> the file's promise, this visit
async function part(book, k, dir = 'sharh') {
  const key = `${dir}/${book}/${k}`;
  if (!got.has(key)) got.set(key, (async () => {
    const url = `${BASE.replace(/sharh\/$/, dir + '/')}${book}/${k}.json?v=${VER}`;
    const c = await caches.open(CACHE).catch(() => null);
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
  return { at, html: d.seg[at], all, refs: d.refs?.[at] || [] };
}

/** The Commentary screen for hadith h (a row of the hadith table: Bukhari or Muslim). */
// English: Claude's translation of every piece of the commentary (data/tools/sharh_en.py, sharh_batch.py), on the site
// as sharh-en/<book>/<k>.json { marker: [[arabic piece, english], ...] }, fetched and kept like the Arabic, only when
// the reader turns English on. The pieces are plain text with the quotes marked: ⟪verse⟫ (s:a), «hadith».
const TR_ICO = '<svg viewBox="0 0 24 24" class="ico" style="width:16px;height:16px"><path d="M3 5h10M8 3v2M5 5c0 4 3 7 7 8M11 5c0 4-4 8-8 9M13 21l4-9 4 9M14.5 18h5"/></svg>';
const arMarked = t => esc(t)
  .replace(/⟪(.*?)⟫ \((\d+:\d+)\)/g, '<i class="tq" data-v="$2">$1</i>').replace(/⟪(.*?)⟫/g, '<i class="tq">$1</i>')
  .replace(/«(.*?)»/g, '<i class="th">$1</i>');
const enMarked = t => esc(t).replace(/⟪(.*?)⟫/g, '<span class="tqe">$1</span>').replace(/\n+/g, '<br>');
function piecesHtml(list) {
  return list.map(([a, e], k) => {
    if (k === 0) { a = a.replace(/^\[\d+\]\s*/, ''); e = (e || '').replace(/^\[\d+\]\s*/, ''); }
    return `<p>${arMarked(a)}</p>${e ? `<p class="trn" dir="ltr" lang="en">${enMarked(e)}</p>` : ''}`;
  }).join('');
}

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
    // English, when the reader chose it: this commentary's pieces with their translation (Arabic alone if it fails)
    let enList = null, enErr = '';
    const wantEn = localStorage.getItem('sharh_en') === '1';
    if (c && wantEn) {
      try {
        enList = (await part(book, Math.floor(c.at / 100), 'sharh-en'))[c.at] || null;
        if (!enList?.some(([, e]) => e)) { enList = null; enErr = 'No English for this one yet.'; }
      }
      catch (e) { enErr = /HTTP 404/.test(e.message) ? 'The English is not on Marifah\'s site yet.' : 'No connection for the English: try again.'; }
      if (me !== seq) return;
    }
    const first = rows[0] || h, last = rows[rows.length - 1] || h;
    const label = `${bookName(book)} ${hno(first.n, first.label)}${rows.length > 1 ? '–' + hno(last.n, last.label) : ''}`;
    sc.head.querySelector('h1').innerHTML = `Commentary<small>${esc(label)} · ${esc(B.name)}</small>`;
    sc.body.innerHTML = `
      <div class="tfayahs">${rows.slice(0, 3).map(r => `<div class="tfayah"><div class="ar sel sharhmatn">${lensBraces(esc(r.matn || r.ar))}</div>
        <p class="sel">${esc((r.en || '').slice(0, 400))}${(r.en || '').length > 400 ? '…' : ''}</p></div>`).join('')}
        ${rows.length > 1 ? `<small class="tftr">${esc(B.name)} explains ${nums.length} hadith together here${rows.length > 3 ? ' (the first 3 shown)' : ''}</small>` : ''}</div>
      ${c ? `<div class="sharhtr mt">${TR_ICO}<span>${enList ? '<b>English</b> under each passage: Claude\'s machine translation, check it against the Arabic.' : enErr ? `<b>${enErr}</b>` : 'In Arabic, with an English translation.'}</span><button class="btn" data-enbtn>${wantEn ? 'Arabic only' : 'English'}</button></div>` : ''}
      ${c ? `<article class="tftext sel arab${enList ? ' withtr' : ''}" dir="rtl" lang="ar">${enList ? piecesHtml(enList) : c.html.replace(/^<p>\[\d+\]\s*/, '<p>')}</article>`
        : `<p class="tftext tfnone" lang="en">${esc(B.name)} has no comment of its own on this hadith in this edition.</p>`}
      <div class="tfsrc">${esc(B.ar)} · ${esc(B.by)} · OpenITI (Shamela's text), CC BY-NC-SA 4.0</div>`;
    // a magnifier on each verse and each hadith the commentator quotes (data/tools/sharh.py found them by their words)
    const art = sc.body.querySelector('article.tftext');
    if (art) { refLinks(art, c.refs, book); cards(art); lensify(art, 'i.tq', 'verse'); lensify(art, 'i.th', 'hadith'); lensify(art, '.sqcard', ''); }
    const eb = sc.body.querySelector('[data-enbtn]');
    if (eb) eb.onclick = () => { localStorage.setItem('sharh_en', wantEn ? '0' : '1'); draw(); };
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

// "Its explanation comes in the Book of Clothing" (سيأتي شرحه في كتاب اللباس): a link to the commentary on that
// hadith there, opened over this one (back returns). refs: [[i, n]], the i-th match of REF in the commentary's text
// goes to hadith n (data/tools/sharh_refs.py found which, by the same pattern: keep the two together).
const REF = /(?:سيأتي|يأتي|تقدم|مضى)\s+(?:شرحه|الكلام عليه|بيانه|البحث فيه)(?:\s+مستوفى)?\s+في\s+\S+(?:\s+\S+)?/gu;
// Nawawi (Muslim) points to a chapter: "in the chapter before", "in the chapter on ...", "at the start of the Book of
// Hajj": refs [[i, arnum, our number]] open the commentary holding that heading (sharh_refs.py muslim(), MREF).
const MREF = /(?:سبق|تقدم|سيأتي|يأتي)\s+(?:(?:شرحه|شرحها|بيانه|بيانها|بيانهما|إيضاحه|إيضاحها|ذكره|ذكرهما|الكلام عليه)\s+)?(?:واضحا\s+)?في\s+(?:الباب\s+(?:الذي\s+)?قبل(?:ه|\s+هذا)|باب\s*\S+(?:\s+\S+){0,2}|أول\s+(?:كتاب\s+\S+|الكتاب|مقدمة\s+الكتاب)|أوائل\s+(?:كتاب\s+\S+|الكتاب)|مقدمة\s+الكتاب)/gu;
// the same in Claude's English: "its explanation will come in the Book of Clothing", "the discussion of it has already
// passed at the beginning of the chapters on Witr", "this was discussed in the chapter before"
const EREF = /\b(?:its|the|this|whose|it|which)\b[^.;:"<]{0,45}?\b(?:will\s+(?:come|follow|be\s+\w+)|has\s+(?:already\s+)?(?:been\s+\w+|passed|preceded|come)|had\s+(?:already\s+)?(?:been\s+\w+|passed)|was\s+(?:already\s+)?\w+|already\s+(?:passed|preceded|came)|passed|preceded|came|comes)\b[^.;:"<]{0,45}?\b(?:in|at|under)\s+(?:the\s+)?(?:(?:very\s+)?(?:beginning|start|end|opening|last\s+part)\s+of\s+(?:the\s+)?)?(?:Book|chapters?|commentary|story|section|kitab|introduction|virtues|merits|biography|tafsir|explanation\s+of\s+Sura|Sura|al-|[A-Z][a-z'-]+\s+(?:of|on)\b)[^.;,:"(<\u2014]{0,70}/gi;
function refLinks(art, refs, book) {
  if (!refs.length) return;
  const pat = book === 'muslim' ? MREF : REF;
  const to = new Map(refs.map(([i, a, o]) => [i, [a, o ?? a]])), walk = document.createTreeWalker(art, NodeFilter.SHOW_TEXT), nodes = [];
  while (walk.nextNode()) if (!walk.currentNode.parentElement.closest('.trn')) nodes.push(walk.currentNode);
  let i = 0;
  for (const t of nodes) {
    const parts = [], s = t.data;
    let last = 0;
    for (const m of s.matchAll(pat)) {
      const t = to.get(i++);
      if (t == null) {      // no link: marked, so the English's phrases still pair up with the Arabic's in order
        parts.push(s.slice(last, m.index), el(`<span class="srefx">${esc(m[0])}</span>`));
        last = m.index + m[0].length;
        continue;
      }
      const [n, ours] = t;
      // the place's name only: not a word of the next sentence ("in al-Riqaq, God willing": إن)
      const txt = m[0].replace(/\s+(?:إن|وقد|قد|قوله|وقوله|ومضى|وفيه|في|من|مع|والغرض|ومناسبته|قال|و\S*)$/u, '');
      parts.push(s.slice(last, m.index), el(`<a class="sref" data-to="${n}" data-ours="${ours}">${esc(txt)}<small dir="ltr">${book === 'muslim' ? 'Muslim' : 'Bukhari'} ${ours}</small></a>`));
      last = m.index + txt.length;
    }
    if (parts.length) { parts.push(s.slice(last)); t.replaceWith(...parts); }
  }
  // the English under each passage: each link of its Arabic goes to the English phrase "its explanation will come in
  // ..." at the same place in the paragraph (the translation keeps the order; the Arabic has more such phrases than
  // REF catches, so counting them would not pair them up); a link with no phrase near goes at the paragraph's end
  for (const tr of art.querySelectorAll('p.trn')) {
    const ar = tr.previousElementSibling;
    const links = [...(ar?.querySelectorAll('a.sref') || [])];
    if (!links.length) continue;
    const alen = ar.textContent.length || 1;
    const at = a => { const r = document.createRange(); r.setStart(ar, 0); r.setEndBefore(a); return r.toString().length / alen; };
    const html = tr.innerHTML, found = [...html.matchAll(EREF)];
    const use = new Map(), left = [];
    for (const a of links) {
      const x = at(a);
      let best = -1, d = 0.2;
      found.forEach((m, k) => { const dd = Math.abs(m.index / html.length - x); if (!use.has(k) && dd < d) { best = k; d = dd; } });
      best >= 0 ? use.set(best, a) : left.push(a);
    }
    const tag = a => `<a class="sref" data-to="${a.dataset.to}" data-ours="${a.dataset.ours}">`;
    let k = 0;
    tr.innerHTML = html.replace(EREF, m => {
      const a = use.get(k++);
      if (!a) return m;
      const cut = m.search(/\s+(?:that|where|and|which|from|with|because|as|when|so)\s/);   // the place's name only
      const [link, rest] = cut > 25 ? [m.slice(0, cut), m.slice(cut)] : [m, ''];
      return `${tag(a)}${link}${a.querySelector('small').outerHTML}</a>${rest}`;
    })
      + left.map(a => ` ${tag(a)}${a.querySelector('small').outerHTML}</a>`).join('');
  }
  art.addEventListener('click', e => {
    const a = e.target.closest('a.sref');
    if (a && !getSelection().toString()) push(sharhScreen({ book, n: +a.dataset.ours, arnum: +a.dataset.to }));
  });
}

// A verse or hadith quoted at length (5 words or more) set apart in a card, as the tafsir's quotes are: the paragraph
// broken round it, the card named (the surah and ayah, or "Hadith"), its magnifier in front. A short quote (a phrase
// being explained) stays in its sentence, coloured, with its own magnifier.
function cards(art) {
  for (const q of [...art.querySelectorAll('p > i.tq, p > i.th')]) {
    if (q.textContent.trim().split(/\s+/).length < 5) continue;
    const p = q.parentNode, verse = q.classList.contains('tq');
    const v = verse && q.dataset.v ? q.dataset.v.split(':').map(Number) : null;
    const card = document.createElement('div');
    card.className = `sqcard ${verse ? 'sqv' : 'sqh'}`;
    card.dataset.qk = verse ? 'verse' : 'hadith';
    card.innerHTML = `<small>${verse ? (v && SURAHS[v[0]] ? `${esc(SURAHS[v[0]].name)} ${v[0]}:${v[1]}` : 'Quran') : 'Hadith'}</small><span class="${verse ? 'tq' : 'th'}">${esc(q.textContent.trim())}</span>`;
    // what follows the quote: a paragraph of its own after the card (none if nothing but punctuation is left)
    const after = document.createElement('p');
    while (q.nextSibling) after.append(q.nextSibling);
    q.remove();
    p.after(card);
    if (after.textContent.replace(/[\s.،؛:()]+/g, '')) card.after(after);
    if (!p.textContent.replace(/[\s.،؛:()]+/g, '')) p.remove();
  }
}
