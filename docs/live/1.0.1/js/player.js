// Listening to a reciter: a surah from an ayah to another, or one ayah alone (its play button). The mic bubble held
// becomes a play bubble (recite.js); tapped, it opens the panel here: the reciter, from (the ayah at the top of the
// screen) and till (the surah's end). The ayah being recited is marked and kept on the screen.
// Sources, fetched when played (nothing kept for now):
// - everyayah.com: a file an ayah (Ayyub, al-Dosari, Afasy, Sudais, Shuraim, Husary, Minshawi, Abdul Basit, al-Shatri,
//   Rifai, al-Muaiqly, al-Hudhaify, al-Qatami)
// - mp3quran.net: a file a surah, with each ayah's start and end (ayat_timing; Bandar Baleela). Reciters there without
//   timings (Luhaidan, Badr al-Turki, Waleed al-Shamsan) play whole surahs only: no ayah to start from or to mark.
import { el, esc, sheet, closeSheet, toast } from './ui.js';
import { SURAHS } from './data.js';

export const RECITERS = [
  { id: 'ayyub', name: 'Muhammad Ayyub', ea: 'Muhammad_Ayyoub_128kbps' },
  { id: 'dosari', name: 'Yasser al-Dosari', ea: 'Yasser_Ad-Dussary_128kbps' },
  { id: 'afasy', name: 'Mishary al-Afasy', ea: 'Alafasy_128kbps' },
  { id: 'sudais', name: 'Abdur-Rahman as-Sudais', ea: 'Abdurrahmaan_As-Sudais_192kbps' },
  { id: 'shuraim', name: "Sa'ud ash-Shuraim", ea: 'Saood_ash-Shuraym_128kbps' },
  { id: 'husary', name: 'Mahmoud Khalil al-Husary', ea: 'Husary_128kbps' },
  { id: 'minshawi', name: 'Muhammad Siddiq al-Minshawi', ea: 'Minshawy_Murattal_128kbps' },
  { id: 'basit', name: 'Abdul Basit Abdus-Samad', ea: 'Abdul_Basit_Murattal_192kbps' },
  { id: 'shatri', name: 'Abu Bakr al-Shatri', ea: 'Abu_Bakr_Ash-Shaatree_128kbps' },
  { id: 'rifai', name: 'Hani ar-Rifai', ea: 'Hani_Rifai_192kbps' },
  { id: 'muaiqly', name: 'Maher al-Muaiqly', ea: 'MaherAlMuaiqly128kbps' },
  { id: 'hudhaify', name: 'Ali al-Hudhaify', ea: 'Hudhaify_128kbps' },
  { id: 'qatami', name: 'Nasser al-Qatami', ea: 'Nasser_Alqatami_128kbps' },
  { id: 'baleela', name: 'Bandar Baleela', mp3q: 'https://cdn.mp3quran.net/audio/bandar-baleela/r1/', read: 217 },
  { id: 'luhaidan', name: 'Muhammad al-Luhaidan', mp3q: 'https://cdn.mp3quran.net/audio/muhammad-luhaidan/r1/' },
  { id: 'badr', name: 'Badr al-Turki', mp3q: 'https://cdn.mp3quran.net/audio/badr-turki/r1/' },
  { id: 'shamsan', name: 'Waleed al-Shamsan', mp3q: 'https://cdn.mp3quran.net/audio/waleed-shamsan/r1/',
    only: [1, 8, 17, 19, 20, 24, 25, 26, 29, 30, 31, 32, 33, 35, 36, 37, 41, 42, 43, 44, 45, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 62, 63, 64, 65, 66, 67, 68, 70, 75, 76, 81, 82, 85, 86, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114] },
];
const byId = id => RECITERS.find(r => r.id === id) || RECITERS[0];
const wholeOnly = r => r.mp3q && !r.read;          // a surah file with no ayah times
export const reciter = () => byId(localStorage.getItem('reciter'));
const p3 = n => String(n).padStart(3, '0');

let au = null, now = null;   // now: { r, s, a, to, times } while playing
const tell = () => dispatchEvent(new CustomEvent('player', { detail: now ? { s: now.s, a: now.a } : null }));
export const playing = () => !!now;

export const playingKey = () => now ? `${now.s}:${now.a}` : '';

// The ayah being heard: marked on the open surah's screen, and its card brought to the top as it begins
function mark(scroll = true) {
  document.querySelectorAll('.verse.playing').forEach(v => v.classList.remove('playing'));
  document.querySelectorAll('.aplay.on').forEach(b => b.classList.remove('on'));
  tell();
  if (!now || !now.a) return;
  const scr = [...document.querySelectorAll('#stack .screen')].filter(x => !x.hidden && x.offsetParent).pop();
  const v = scr?._verse?.(now.s, now.a);
  if (!v) return;
  v.classList.add('playing');
  v.querySelector('.aplay')?.classList.add('on');
  if (scroll) {
    const body = scr.querySelector('.body'), b = body.getBoundingClientRect(), r = v.getBoundingClientRect();
    if (r.top < b.top + 40 || r.top > b.top + b.height * 0.45) body.scrollTo({ top: body.scrollTop + r.top - b.top - 12, behavior: 'smooth' });
  }
}

// An audio file: straight from its address; if the web view cannot reach it (some networks reset its connections),
// through Android's own networking
async function srcOf(url) {
  return url;
}
async function viaApp(url) {
  const http = window.Capacitor?.Plugins?.CapacitorHttp;
  if (!http) throw new Error('unreachable');
  const r = await http.request({ url, method: 'GET', responseType: 'blob', connectTimeout: 6000, readTimeout: 60000 });
  if (r.status !== 200) throw new Error('status ' + r.status);
  return URL.createObjectURL(new Blob([Uint8Array.from(atob(r.data), c => c.charCodeAt(0))], { type: 'audio/mpeg' }));
}

// Each ayah's start and end in a timed surah file (ms), asked once a surah and kept on the phone
async function timesOf(r, s) {
  const key = `times:${r.read}:${s}`;
  const kept = localStorage.getItem(key);
  if (kept) return JSON.parse(kept);
  const url = `https://www.mp3quran.net/api/v3/ayat_timing?surah=${s}&read=${r.read}`;
  const http = window.Capacitor?.Plugins?.CapacitorHttp;
  const list = http ? await http.request({ url, method: 'GET', connectTimeout: 6000, readTimeout: 15000 }).then(x => typeof x.data === 'string' ? JSON.parse(x.data) : x.data)
    : await fetch(url).then(x => x.json());
  const t = {};
  for (const x of list) if (x.ayah > 0) t[x.ayah] = [x.start_time, x.end_time];
  localStorage.setItem(key, JSON.stringify(t));
  return t;
}

export function stop() {
  if (au) { au.onended = au.ontimeupdate = au.onerror = null; au.pause(); au.removeAttribute('src'); au.load(); }
  now = null;
  mark();
}

async function begin(url) {
  au ||= new Audio();
  au.onerror = null;
  au.src = await srcOf(url);
  try { await au.play(); }
  catch (e) {
    // not reached from the web view: once more through the app's own networking
    au.src = await viaApp(url);
    await au.play();
  }
}

/** Plays surah s from ayah `from` to ayah `to` (both whole), with the chosen reciter. */
export async function play(s, from, to, r = reciter()) {
  stop();
  if (r.only && !r.only.includes(s)) { toast(`${r.name} has not recorded ${SURAHS[s].name} there`); return; }
  now = { r, s, a: wholeOnly(r) ? 0 : from, to, from };
  mark();
  try {
    if (r.ea) {
      // a file an ayah, one after another; the next one asked for while this plays
      const url = a => `https://everyayah.com/data/${r.ea}/${p3(s)}${p3(a)}.mp3`;
      const next = () => {
        if (!now) return;
        if (now.a >= now.to) { stop(); return; }
        now.a++;
        mark();
        new Audio().src = now.a < now.to ? url(now.a + 1) : '';
        begin(url(now.a)).catch(failed);
      };
      au ||= new Audio();
      au.onended = next;
      await begin(url(from));
      if (from < to) new Audio().src = url(from + 1);
    } else {
      const t = r.read ? await timesOf(r, s) : null;
      if (!now) return;
      now.times = t;
      au ||= new Audio();
      au.onended = () => stop();
      au.ontimeupdate = () => {
        if (!now?.times) return;
        const ms = au.currentTime * 1000;
        if (now.times[now.to] && ms >= now.times[now.to][1] - 60) { stop(); return; }
        let a = now.a;
        while (now.times[a + 1] && ms >= now.times[a + 1][0]) a++;
        if (a !== now.a) { now.a = a; mark(); }
      };
      await begin(`${r.mp3q}${p3(s)}.mp3`);
      if (t?.[from] && from > 1) au.currentTime = Math.max(0, t[from][0] - 150) / 1000;
    }
  } catch (e) { failed(e); }
}
function failed(e) {
  console.warn('play', e);
  stop();
  toast(navigator.onLine ? 'Could not play the recitation' : 'Playing needs the internet');
}

/** An ayah's own play button: that ayah alone, with the reciter chosen in the panel. Tapped again while it plays: stop. */
export function playAyah(s, a) {
  if (now && now.s === s && now.a === a) { stop(); return; }
  let r = reciter();
  if (wholeOnly(r)) { r = RECITERS[0]; toast(`${reciter().name} has whole surahs only: ${r.name} recites this ayah`); }
  play(s, a, a, r);
}

/** The play bubble tapped: the panel (reciter, from, till, Play). s: the open surah, top: the ayah at the top. */
export function playPanel(s, top) {
  if (!s) { toast('Open a surah to play it'); return; }
  const n = SURAHS[s].ayahs;
  let from = Math.max(1, Math.min(top || 1, n)), to = n, r = reciter();
  const tick = '<svg class="tk" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const box = sheet(`<div class="wtop"><div><b>Play</b><span>${esc(SURAHS[s].name)}</span></div></div>
    <div class="colist plrec">${RECITERS.map(x => `<button class="colrow${x.id === r.id ? ' on' : ''}" data-r="${x.id}"><div class="t"><b>${esc(x.name)}</b>
      <span>${wholeOnly(x) ? 'Whole surahs only' + (x.only ? `, ${x.only.length} surahs` : '') : 'Any ayah'}</span></div>${tick}</button>`).join('')}</div>
    <div class="plrange">
      <div class="plstep" data-k="from"><span>From</span><button data-d="-1">−</button><b></b><button data-d="1">+</button></div>
      <div class="plstep" data-k="to"><span>Till</span><button data-d="-1">−</button><b></b><button data-d="1">+</button></div>
    </div>
    <div class="tnote plwhole" hidden>This reciter's recordings are whole surahs: it plays from the surah's start to its end.</div>
    <div class="bar2"><button class="btn gold" data-go>${PLAY_ICON}Play</button></div>`);
  const show = () => {
    const whole = wholeOnly(r);
    box.querySelector('[data-k="from"] b').textContent = whole ? '1' : `${s}:${from}`;
    box.querySelector('[data-k="to"] b').textContent = whole ? 'End' : to === n ? `${s}:${to} · end` : `${s}:${to}`;
    box.querySelector('.plrange').classList.toggle('off', whole);
    box.querySelector('.plwhole').hidden = !whole;
    box.querySelectorAll('[data-r]').forEach(b => b.classList.toggle('on', b.dataset.r === r.id));
  };
  box.querySelector('.plrec').onclick = e => { const b = e.target.closest('[data-r]'); if (!b) return; r = byId(b.dataset.r); localStorage.setItem('reciter', r.id); show(); };
  box.querySelector('.plrange').onclick = e => {
    const b = e.target.closest('[data-d]');
    if (!b || wholeOnly(r)) return;
    const d = +b.dataset.d;
    if (b.closest('[data-k]').dataset.k === 'from') { from = Math.max(1, Math.min(n, from + d)); to = Math.max(to, from); }
    else to = Math.max(from, Math.min(n, to + d));
    show();
  };
  box.querySelector('[data-go]').onclick = () => { closeSheet(true); wholeOnly(r) ? play(s, 1, n, r) : play(s, from, to, r); };
  show();
}
const PLAY_ICON = '<svg viewBox="0 0 24 24" style="width:16px;height:16px;fill:currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>';
