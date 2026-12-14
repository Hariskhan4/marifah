// Tafsir: a reading screen for one ayah's explanation. Al-Sa'di (Arabic) and Ibn Kathir abridged (English), kept on
// the phone through the Quran Foundation's Content Sync (data/tools/qf_sync.py, tafsir.py -> table tafsir).
// The ayah at the top, the tafsir under it as a page to read, the text size kept, and the ayah before / after by the
// buttons at the foot or a swipe sideways. Ibn Kathir explains several ayahs at once: all of them are shown.
import { q, one } from './db.js';
import { el, esc, icon, screen } from './ui.js';
import { SURAHS, INFO } from './data.js';
import { lensify, lensBraces } from './quote.js';

const NAMES = { 91: { name: "Al-Sa'di", lang: 'Arabic', ar: true }, 169: { name: 'Ibn Kathir', lang: 'English, abridged', ar: false } };
const SIZES = [0.88, 1, 1.12, 1.26, 1.42];

export function tafsirScreen(s0, a0) {
  let t = +(localStorage.getItem('tafsir') || 91);
  if (!NAMES[t]) t = 91;
  let size = Math.min(SIZES.length - 1, Math.max(0, +(localStorage.getItem('tafsir_size') ?? 1)));
  let at = { s: s0, a: a0 };

  const sc = screen({ title: 'Tafsir', sub: '', right: `<div class="tfsize"><button data-sz="-1" aria-label="Smaller text">A</button><button data-sz="1" aria-label="Bigger text">A</button></div>` });
  sc.node.classList.add('tafsir');
  const tabs = el(`<div class="tabs">${Object.entries(NAMES).map(([id, n]) => `<button data-t="${id}"><b>${n.name}</b><small>${n.lang}</small></button>`).join('')}</div>`);
  sc.head.after(tabs);
  const foot = el(`<div class="tffoot"><button data-go="-1">${icon('back')}<span></span></button><button data-go="1"><span></span>${icon('back', 'transform:scaleX(-1)')}</button></div>`);
  sc.node.append(foot);
  sc.body.classList.add('tfbody');

  const setSize = () => sc.body.style.setProperty('--tfs', SIZES[size]);
  // the ayah before this passage and the one after it (across surahs)
  const before = (s, a) => a > 1 ? { s, a: a - 1 } : s > 1 ? { s: s - 1, a: SURAHS[s - 1].ayahs } : null;
  const after = (s, a) => a < SURAHS[s].ayahs ? { s, a: a + 1 } : s < 114 ? { s: s + 1, a: 1 } : null;
  let prev = null, next = null, seq = 0;

  async function draw() {
    const me = ++seq;
    const { s, a } = at;
    const row = await one('SELECT a, upto, html FROM tafsir WHERE t=? AND s=? AND a<=? AND upto>=? ORDER BY a DESC LIMIT 1', [t, s, a, a]);
    const from = row ? row.a : a, to = row ? row.upto : a;
    const ayahs = await q('SELECT a, uthmani, en FROM ayah WHERE s=? AND a BETWEEN ? AND ? ORDER BY a', [s, from, to]);
    if (me !== seq) return;
    const n = NAMES[t];
    sc.head.querySelector('h1').innerHTML = `Tafsir<small>${esc(SURAHS[s].name)} · ${s}:${from}${to > from ? '–' + to : ''}</small>`;
    tabs.querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.t === t));
    sc.body.innerHTML = `
      <div class="tfayahs">${ayahs.map(x => `<div class="tfayah"><div class="ar">${endTogether(x.uthmani, x.a)}</div>
        <p class="sel">${esc(x.en || '')}</p></div>`).join('')}
        <small class="tftr">${esc(INFO.translation || '')}</small></div>
      <article class="tftext sel${n.ar ? ' arab' : ''}" ${n.ar ? 'dir="rtl" lang="ar"' : 'lang="en"'}>
        ${row ? (n.ar ? lensBraces(row.html) : row.html) : `<p class="tfnone">${n.ar ? 'لم يفرد السعدي لهذه الآية كلامًا، وتفسيرها مع ما قبلها أو ما بعدها.' : 'No comment on this ayah alone; see the ayahs around it.'}</p>`}
      </article>
      <div class="tfsrc">${esc(n.name === "Al-Sa'di" ? "Tafsir al-Sa'di (Taysir al-Karim ar-Rahman)" : 'Tafsir Ibn Kathir, abridged English')} · Quran Foundation</div>`;
    // a magnifier in front of each verse (al-Sa'di's {quotes} and marked words of the Quran) and each Arabic passage Ibn Kathir quotes
    const art = sc.body.querySelector('.tftext');
    lensify(art, 'i.tq', 'verse');
    lensify(art, '.tar');
    sc.body.scrollTop = 0;
    prev = before(s, from);
    next = after(s, to);
    const [pb, nb] = foot.querySelectorAll('button');
    pb.disabled = !prev; nb.disabled = !next;
    pb.querySelector('span').textContent = prev ? `${prev.s}:${prev.a}` : '';
    nb.querySelector('span').textContent = next ? `${next.s}:${next.a}` : '';
  }

  tabs.onclick = e => {
    const b = e.target.closest('[data-t]');
    if (!b || +b.dataset.t === t) return;
    t = +b.dataset.t;
    localStorage.setItem('tafsir', t);
    draw();
  };
  sc.head.querySelector('.tfsize').onclick = e => {
    const b = e.target.closest('[data-sz]');
    if (!b) return;
    size = Math.min(SIZES.length - 1, Math.max(0, size + +b.dataset.sz));
    localStorage.setItem('tafsir_size', size);
    setSize();
  };
  const go = d => { const to = d < 0 ? prev : next; if (to) { at = to; draw(); } };
  foot.onclick = e => { const b = e.target.closest('[data-go]'); if (b && !b.disabled) go(+b.dataset.go); };
  // a swipe sideways: to the next ayah as a book turns (the right edge pulled left), back the other way
  let x0 = null, y0 = 0;
  sc.body.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  sc.body.addEventListener('touchend', e => {
    if (x0 == null || getSelection().toString()) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 80 && Math.abs(dy) < Math.abs(dx) * 0.5) go(dx < 0 ? 1 : -1);
  });

  setSize();
  draw();
  return sc;
}

// the ayah's last word and its end mark kept on one line (the mark had wrapped onto a line alone)
const endTogether = (ar, a) => { const i = ar.trimEnd().lastIndexOf(' '); return `${esc(ar.slice(0, i + 1))}<span class="tfend">${esc(ar.slice(i + 1).trim())} <i>${arNum(a)}</i></span>`; };
const arNum = n => '۝' + String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
