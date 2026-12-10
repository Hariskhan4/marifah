// Home: Marifah's name, today's Hijri date, a box that asks Ask, Last read and Bookmarks, the verse and hadith of the
// day, the hadith books as a shelf, and the Quran.
import { one, q } from './db.js';
import { el, esc, icon, hno, screen, push } from './ui.js';
import { SURAHS, BOOKS, SPINE, SIX, bookName, gradePill } from './data.js';
import { surahList, surahScreen } from './quran.js';
import { bookList, chapterScreen, openBook } from './hadith.js';
import { settingsScreen } from './settings.js';

// Short verses that stand alone, one a day in turn
const DAILY = ['94:5', '2:152', '13:28', '65:3', '2:286', '3:139', '39:53', '29:69', '2:186', '40:60', '8:46', '93:5',
  '20:114', '3:173', '9:51', '64:11', '2:45', '16:128', '47:7', '49:13', '55:13', '67:2', '3:159', '17:80', '25:63',
  '28:24', '33:41', '57:4', '59:18', '73:8', '99:7'];

// The Hijri date: Umm al-Qura (Saudi Arabia's calendar, worked out by the phone), moved by a number of days. Countries that
// start the month by their own moon sighting are often a day behind it: set from the phone's time zone (no location
// asked, nothing sent), or by hand (Settings > Hijri date). Sighting varies month to month, so the days stay adjustable.
const BEHIND = { 'Asia/Karachi': 'Pakistan', 'Asia/Kolkata': 'India', 'Asia/Calcutta': 'India', 'Asia/Dhaka': 'Bangladesh',
  'Asia/Colombo': 'Sri Lanka', 'Asia/Kathmandu': 'Nepal', 'Africa/Casablanca': 'Morocco' };
export const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } };
export const hijriAuto = () => localStorage.getItem('hijri_auto') !== '0';
export const hijriShift = () => hijriAuto() ? (BEHIND[zone()] ? -1 : 0) : parseInt(localStorage.getItem('hijri_off') || '0') || 0;
export const hijriWhere = () => BEHIND[zone()] || '';
export const hijri = (shift = hijriShift()) => {
  try {
    // Numbers only, the month named here: Android's WebView knows the calendar but not its month names
    const MONTHS = ['Muharram', 'Safar', 'Rabi al-Awwal', 'Rabi al-Thani', 'Jumada al-Ula', 'Jumada al-Akhirah', 'Rajab',
      'Shaban', 'Ramadan', 'Shawwal', 'Dhul Qadah', 'Dhul Hijjah'];
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'numeric', year: 'numeric' })
      .formatToParts(new Date(Date.now() + shift * 864e5)).map(x => [x.type, x.value]));
    const y = parseInt(p.year), m = parseInt(p.month), d = parseInt(p.day);
    return y > 1300 && m >= 1 && m <= 12 ? `${d} ${MONTHS[m - 1]} ${y} AH` : '';
  } catch { return ''; }
};

export function homeScreen() {
  const s = screen({ title: '', back: false, right: `<button class="iconbtn" data-settings>${icon('gear')}</button>` });
  s.node.classList.add('homescr');
  s.head.querySelector('h1').innerHTML = '<span class="brandar">معرفة</span>';
  s.head.querySelector('[data-settings]').onclick = () => push(settingsScreen());
  draw(s.body);
  s.shown = () => { s.body.innerHTML = ''; draw(s.body); };
  return s;
}

// The hadith of the day: a short one graded Sahih or Hasan (Bukhari and Muslim are Sahih by their book), the same all
// day, a different one each day, kept so the home page does not look for it again
async function hadithOfDay(day) {
  const kept = JSON.parse(localStorage.getItem('hod3') || 'null');
  if (kept?.day === day) return one('SELECT * FROM hadith WHERE id=?', [kept.id]);
  // the Prophet's words alone (matn, the chain left off), short enough to read at a glance
  // (owner 2026-12-10: short enough to be shown whole on the card, and the Prophet's own words: no "reported with the
  // same chain" notes)
  const WHERE = `length(en) BETWEEN 50 AND 190 AND length(matn) BETWEEN 20 AND 150
    AND (en LIKE '%Prophet said%' OR en LIKE '%Prophet ﷺ said%' OR en LIKE '%of Allah said%' OR en LIKE '%of Allah ﷺ said%' OR en LIKE '%of Allah (ﷺ) said%')
    AND en NOT LIKE '%same chain%' AND en NOT LIKE '%similar%' AND en NOT LIKE '%this hadith%' AND en NOT LIKE '%narrated by%'
    AND (book IN ('bukhari', 'muslim') OR grades LIKE '%sahih%' OR grades LIKE '%hasan%')
    AND grades NOT LIKE '%da_if%' AND grades NOT LIKE '%weak%' AND grades NOT LIKE '%munkar%' AND grades NOT LIKE '%mawdu%'
    AND grades NOT LIKE '%shadh%' AND book NOT IN ('hisn', 'mishkat', 'riyadussalihin', 'bulugh')`;
  const n = (await one(`SELECT count(*) AS k FROM hadith WHERE ${WHERE}`))?.k || 0;
  if (!n) return null;
  const h = await one(`SELECT * FROM hadith WHERE ${WHERE} ORDER BY id LIMIT 1 OFFSET ?`, [(day * 7919) % n]);
  if (h) localStorage.setItem('hod3', JSON.stringify({ day, id: h.id }));
  return h;
}

const SHORT = { bukhari: 'Bukhari', muslim: 'Muslim', abudawud: 'Abu Dawud', tirmidhi: 'Tirmidhi', nasai: "Nasa'i", ibnmajah: 'Ibn Majah' };

// The words said, without the narrators before them: from a quote mark if there is one, else after the last
// "he said / she said" in the first half
const saying = t => {
  const q = t.search(/["«“]/);
  if (q >= 0 && q < t.length * 0.6) return t.slice(q + 1).replace(/["»”]\s*\.?\s*$/, '').trim();
  const said = [...t.matchAll(/قَالَ(?:تْ)?[:،]?\s*|قال(?:ت)?[:،]?\s+/g)].filter(m => m.index < t.length / 2).pop();
  const out = said ? t.slice(said.index + said[0].length).trim() : t;
  // "the Messenger of Allah, peace be upon him: ..." before the words, taken off (وسلم found whatever its marks)
  const M = '[ً-ٰٟ]*', sal = new RegExp(`و${M}س${M}ل${M}م${M}\s*(?:ق${M}ا${M}ل${M}[:،]?\s*)?`).exec(out.slice(0, 90));
  return sal ? out.slice(sal.index + sal[0].length).trim() || out : out;
};

// The same in English: what the Prophet said, from "the Prophet (ﷺ) said" on, its quote marks taken off; the whole
// line if it has no such words
const sayingEn = t => {
  const m = [...t.matchAll(/(?:Prophet|Messenger of Allah)\s*(?:\(?ﷺ\)?\s*)?said[:,]?\s*/g)].pop();
  if (!m) return t.replace(/^Narrated [^:]{2,60}:\s*/, '');
  const said = t.slice(m.index + m[0].length).trim().replace(/^["'“‘`]+|["'”’`]+\.?["'”’`]*$/g, '').replace(/\(\d+\)$/, '').trim();
  return `“${said}”`;
};

// The box at the top: what is typed goes to Ask as a question
function askBox() {
  const f = el(`<form class="homeask">${icon('find')}<input placeholder="Search or ask: a verse, hadith, word…" enterkeyhint="search" autocapitalize="off"></form>`);
  f.onsubmit = async e => {
    e.preventDefault();
    const input = f.querySelector('input'), text = input.value.trim();
    if (!text) return;
    input.value = ''; input.blur();
    (await import('./main.js')).goTab('ask');
    for (let i = 0; i < 40 && !globalThis.__askSend; i++) await new Promise(r => setTimeout(r, 50));
    globalThis.__askSend?.(text);
  };
  return f;
}

async function draw(body) {
  const day = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);
  // the verses of the list short enough to be read whole on the card (asked once, kept)
  let fit = JSON.parse(localStorage.getItem('daily_fit') || 'null');
  if (!fit || fit.n !== DAILY.length) {
    const ks = DAILY.map(k => k.split(':').map(Number));
    const rows = await q(`SELECT s, a FROM ayah WHERE length(en) <= 170 AND length(uthmani) <= 130 AND (${ks.map(() => '(s=? AND a=?)').join(' OR ')})`, ks.flat());
    fit = { n: DAILY.length, list: DAILY.filter(k => rows.some(r => `${r.s}:${r.a}` === k)) };
    if (!fit.list.length) fit.list = DAILY;
    localStorage.setItem('daily_fit', JSON.stringify(fit));
  }
  const [sn, an] = fit.list[day % fit.list.length].split(':').map(Number);
  body.append(el(`<div class="homedate">${esc(hijri())} · ${new Date().toLocaleDateString('en-GB', { weekday: 'long' })}</div>`), askBox());
  // Last read and Bookmarks
  const chips = el('<div class="homechips"></div>');
  const last = JSON.parse(localStorage.getItem('last') || 'null');
  if (last) {
    const c = el(`<button>${icon('clock')}Last read · ${esc(last.kind === 'quran' ? `${SURAHS[last.s].name} ${last.s}:${last.a}` : `${BOOKS[last.book].name} ${last.n}`)}</button>`);
    c.onclick = () => push(last.kind === 'quran' ? surahScreen(last.s, last.a) : chapterScreen(last.book, last.chapter, last.n));
    chips.append(c);
  }
  const bm = el(`<button>${icon('mark')}Bookmarks</button>`);
  bm.onclick = async () => (await import('./main.js')).goTab('bookmarks');
  chips.append(bm);
  body.append(chips);
  const [v, h] = await Promise.all([one('SELECT uthmani, en FROM ayah WHERE s=? AND a=?', [sn, an]), hadithOfDay(day)]);
  const vc = el(`<button class="daycard"><div class="dtop">Verse of the day</div>
    <div class="ar">${esc(v.uthmani)}</div><i class="orn">✦</i><p>${esc(v.en)}</p>
    <div class="dfoot"><span class="ref">${esc(SURAHS[sn].name)} ${sn}:${an}</span></div></button>`);
  vc.onclick = () => push(surahScreen(sn, an));
  body.append(vc);
  if (h) {
    const hc = el(`<button class="daycard hd"><div class="dtop">Hadith of the day</div>
      <div class="arn">${esc(saying(h.matn))}</div><i class="orn">✦</i><p>${esc(sayingEn(h.en))}</p>
      <div class="dfoot"><span class="ref">${esc(bookName(h.book))} ${hno(h.n, h.label)}</span>${gradePill(h, true)}</div></button>`);
    hc.onclick = () => push(chapterScreen(h.book, h.chapter, h.n));
    body.append(hc);
  }
  // the hadith books as a shelf, then the Quran
  const head = el(`<div class="lblrow"><div class="lbl">Hadith books</div><button>All ${Object.keys(BOOKS).length} ›</button></div>`);
  head.querySelector('button').onclick = () => push(bookList());
  const shelf = el(`<div class="shelf">${SIX.filter(b => BOOKS[b]).map(b => `<button class="cover" data-b="${b}" style="background:${SPINE[b]}">
    <span class="arn">${esc(BOOKS[b].ar)}</span><b>${SHORT[b]}</b></button>`).join('')}
    <button class="cover more" data-all>All ${Object.keys(BOOKS).length}<span>books</span></button></div>`);
  shelf.onclick = e => { const c = e.target.closest('[data-b]'); if (c) openBook(c.dataset.b); else if (e.target.closest('[data-all]')) push(bookList()); };
  body.append(head, shelf);
  const qc = el(`<button class="qcard"><div><b>The Quran</b><span>114 surahs · tajweed · tafsir</span></div><span class="ar">القرآن</span></button>`);
  qc.onclick = () => push(surahList());
  body.append(qc);
}
