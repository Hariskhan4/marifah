// Listening to a reciter: a surah from an ayah to another, or one ayah alone (its play button). The mic bubble held
// becomes a play bubble (recite.js); tapped, it opens the panel here: the reciter, from (the ayah at the top of the
// screen) and till (the surah's end). While it plays, a bar above the bubble: the ayah, the previous and next ayah, stop;
// the bubble tapped pauses and resumes from the same place. The word being recited is sent out ('playword': recite.js
// puts its lens on it and keeps the screen on it).
// Sources, fetched when played (nothing kept for now):
// - Quran.com (api.qurancdn.com, qdc): a file a surah with each word's start and end (Afasy, al-Dosari, Sudais, Shuraim,
//   Husary, Minshawi, Abdul Basit, al-Shatri, Rifai): the lens follows the reciter word by word
// - everyayah.com: a file an ayah (Ayyub, al-Muaiqly, al-Hudhaify, al-Qatami): the word guessed from how far into the
//   ayah's file it is, by the words' letters
// - mp3quran.net: a file a surah, with each ayah's start and end (ayat_timing; Bandar Baleela): the word guessed the same
//   way inside the ayah. Reciters there without timings (Luhaidan, Badr al-Turki, Waleed al-Shamsan) play whole surahs
//   only: no ayah to start from or to mark (back and on by 10 seconds instead). For those, each ayah's and word's times
//   were found on the PC by Tilawa listening to their files (tools/aligntimes.mjs -> www/timings/<reciter>/<surah>.json,
//   in Quran.com's shape): followed word by word as Quran.com's reciters are
import { el, esc, sheet, closeSheet, toast } from './ui.js';
import { SURAHS } from './data.js';
import { q } from './db.js';

export const RECITERS = [
  { id: 'ayyub', name: 'Muhammad Ayyub', ea: 'Muhammad_Ayyoub_128kbps' },
  { id: 'dosari', name: 'Yasser al-Dosari', ea: 'Yasser_Ad-Dussary_128kbps', qdc: 97 },
  { id: 'afasy', name: 'Mishary al-Afasy', ea: 'Alafasy_128kbps', qdc: 7 },
  { id: 'sudais', name: 'Abdur-Rahman as-Sudais', ea: 'Abdurrahmaan_As-Sudais_192kbps', qdc: 3 },
  { id: 'shuraim', name: "Sa'ud ash-Shuraim", ea: 'Saood_ash-Shuraym_128kbps', qdc: 10 },
  { id: 'husary', name: 'Mahmoud Khalil al-Husary', ea: 'Husary_128kbps', qdc: 6 },
  { id: 'minshawi', name: 'Muhammad Siddiq al-Minshawi', ea: 'Minshawy_Murattal_128kbps', qdc: 9 },
  { id: 'basit', name: 'Abdul Basit Abdus-Samad', ea: 'Abdul_Basit_Murattal_192kbps', qdc: 2 },
  { id: 'shatri', name: 'Abu Bakr al-Shatri', ea: 'Abu_Bakr_Ash-Shaatree_128kbps', qdc: 4 },
  { id: 'rifai', name: 'Hani ar-Rifai', ea: 'Hani_Rifai_192kbps', qdc: 5 },
  { id: 'muaiqly', name: 'Maher al-Muaiqly', ea: 'MaherAlMuaiqly128kbps' },
  { id: 'hudhaify', name: 'Ali al-Hudhaify', ea: 'Hudhaify_128kbps' },
  { id: 'qatami', name: 'Nasser al-Qatami', ea: 'Nasser_Alqatami_128kbps' },
  { id: 'baleela', name: 'Bandar Baleela', mp3q: 'https://cdn.mp3quran.net/audio/bandar-baleela/r1/', read: 217 },
  { id: 'luhaidan', name: 'Muhammad al-Luhaidan', mp3q: 'https://cdn.mp3quran.net/audio/muhammad-luhaidan/r1/', tl: 1 },
  { id: 'badr', name: 'Badr al-Turki', mp3q: 'https://cdn.mp3quran.net/audio/badr-turki/r1/', tl: 1 },
  { id: 'shamsan', name: 'Waleed al-Shamsan', mp3q: 'https://cdn.mp3quran.net/audio/waleed-shamsan/r1/', tl: 1,
    only: [1, 8, 17, 19, 20, 24, 25, 26, 29, 30, 31, 32, 33, 35, 36, 37, 41, 42, 43, 44, 45, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 62, 63, 64, 65, 66, 67, 68, 70, 75, 76, 81, 82, 85, 86, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114] },
];
const byId = id => RECITERS.find(r => r.id === id) || RECITERS[0];
// a surah file with no ayah times (tl: times found on the PC, www/timings/; a surah without its file plays whole)
const wholeOnly = r => r.mp3q && !r.read && !r.tl;
export const reciter = () => byId(localStorage.getItem('reciter'));
const p3 = n => String(n).padStart(3, '0');

// now, while playing: { r, s, a, w, from, to, times, segs, lens, kind ('qdc' | 'ea' | 'mp3q'), paused }
let au = null, now = null, bar = null, raf = 0;
const tell = () => dispatchEvent(new CustomEvent('player', { detail: now ? { s: now.s, a: now.a, paused: !!now.paused } : null }));
export const playing = () => !!now;
export const paused = () => !!now?.paused;

export const playingKey = () => now ? `${now.s}:${now.a}` : '';

// The ayah being heard: marked on the open surah's screen. The screen is kept on it by the lens (recite.js) word by
// word; only a reciter with no words to follow (none) scrolls it here, a card at a time.
function mark(scroll = true) {
  document.querySelectorAll('.verse.playing').forEach(v => v.classList.remove('playing'));
  document.querySelectorAll('.aplay.on').forEach(b => b.classList.remove('on'));
  tell();
  drawBar();
  if (!now || !now.a) return;
  const scr = [...document.querySelectorAll('#stack .screen')].filter(x => !x.hidden && x.offsetParent).pop();
  const v = scr?._verse?.(now.s, now.a);
  if (!v) return;
  v.classList.add('playing');
  v.querySelector('.aplay')?.classList.add('on');
  if (scroll && !now.lens) {
    const body = scr.querySelector('.body'), b = body.getBoundingClientRect(), r = v.getBoundingClientRect();
    if (r.top < b.top + 40 || r.top > b.top + b.height * 0.45) body.scrollTo({ top: body.scrollTop + r.top - b.top - 12, behavior: 'smooth' });
  }
}

// the word being recited, sent out when it changes (null: none any more)
let saidKey = '';
function sayWord(w) {
  const k = now && now.a && w ? `${now.s}:${now.a}:${w}` : '';
  if (k === saidKey) return;
  saidKey = k;
  if (now) now.w = w || 0;
  dispatchEvent(new CustomEvent('playword', { detail: k ? { s: now.s, a: now.a, w } : null }));
}

async function viaApp(url) {
  const http = window.Capacitor?.Plugins?.CapacitorHttp;
  if (!http) throw new Error('unreachable');
  const r = await http.request({ url, method: 'GET', responseType: 'blob', connectTimeout: 6000, readTimeout: 60000 });
  if (r.status !== 200) throw new Error('status ' + r.status);
  return URL.createObjectURL(new Blob([Uint8Array.from(atob(r.data), c => c.charCodeAt(0))], { type: 'audio/mpeg' }));
}
// JSON from an address: through Android's own networking in the app, else fetch
async function getJson(url) {
  const http = window.Capacitor?.Plugins?.CapacitorHttp;
  if (http) {
    const x = await http.request({ url, method: 'GET', connectTimeout: 6000, readTimeout: 20000 });
    if (x.status !== 200) throw new Error('status ' + x.status);
    return typeof x.data === 'string' ? JSON.parse(x.data) : x.data;
  }
  const x = await fetch(url);
  if (!x.ok) throw new Error('status ' + x.status);
  return x.json();
}

// Each ayah's start and end in a timed surah file (ms), asked once a surah and kept on the phone
async function timesOf(r, s) {
  const key = `times:${r.read}:${s}`;
  const kept = localStorage.getItem(key);
  if (kept) return JSON.parse(kept);
  const list = await getJson(`https://www.mp3quran.net/api/v3/ayat_timing?surah=${s}&read=${r.read}`);
  const t = {};
  for (const x of list) if (x.ayah > 0) t[x.ayah] = [x.start_time, x.end_time];
  localStorage.setItem(key, JSON.stringify(t));
  return t;
}

// Quran.com's surah file and each ayah's and word's start and end (ms), asked once a surah and kept on the phone
// (Cache "qdc": a long surah's words are a few hundred KB, too much for localStorage)
async function qdcOf(r, s) {
  const url = `https://api.qurancdn.com/api/qdc/audio/reciters/${r.qdc}/audio_files?chapter=${s}&segments=true`;
  let data = null, box = null;
  try { box = await caches.open('qdc'); const hit = await box.match(url); if (hit) data = await hit.json(); } catch { box = null; }
  if (!data) {
    const f = (await getJson(url)).audio_files?.[0];
    if (!f?.audio_url) throw new Error('no file');
    data = { url: f.audio_url, times: {}, segs: {} };
    for (const v of f.verse_timings || []) {
      const a = +v.verse_key.split(':')[1];
      data.times[a] = [v.timestamp_from, v.timestamp_to];
      data.segs[a] = (v.segments || []).filter(x => x.length >= 3).map(x => [x[0], Math.round(x[1]), Math.round(x[2])]);
    }
    box?.put(url, new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } })).catch(() => {});
  }
  return data;
}

// The times found on the PC for a surah of a reciter with none of its own (null: none). In the app built with them
// (www/timings/); an app built before, running newer code from a live update, asks the download page for them (live
// updates carry js/ and css/ only), kept on the phone after (Cache "qdc")
const SITE_TIMES = 'https://hariskhan4.github.io/marifah/timings/';
async function tlOf(r, s) {
  const path = `${r.id}/${s}.json`;
  try { const x = await fetch('timings/' + path); if (x.ok) return await x.json(); } catch {}
  let box = null;
  try { box = await caches.open('qdc'); const hit = await box.match(SITE_TIMES + path); if (hit) return await hit.json(); } catch { box = null; }
  try {
    const d = await getJson(SITE_TIMES + path);
    box?.put(SITE_TIMES + path, new Response(JSON.stringify(d), { headers: { 'content-type': 'application/json' } })).catch(() => {});
    return d;
  } catch { return null; }
}

// A surah's words' lengths in letters, to guess the word from how far into an ayah the sound is
const lensOf = {};
async function letterLens(s) {
  if (lensOf[s]) return lensOf[s];
  const rows = await q('SELECT a, w, ar FROM word WHERE s=? ORDER BY a, w', [s]);
  const out = {};
  for (const x of rows) (out[x.a] ||= []).push([x.w, x.ar.replace(/[ً-ٰٟۖ-ۭـ\s]/g, '').length + 1]);
  return (lensOf[s] = out);
}
// the word at fraction f (0..1) of an ayah, by letters
function wordAt(a, f) {
  const ws = now.lens?.[a];
  if (!ws?.length) return 0;
  const all = ws.reduce((k, x) => k + x[1], 0);
  let t = Math.max(0, Math.min(0.999, f)) * all;
  for (const [w, n] of ws) { if (t < n) return w; t -= n; }
  return ws.at(-1)[0];
}

// Reciters with a file an ayah play seamlessly by having the next ayahs' files whole, in audio elements of their own,
// before the one playing ends: when it ends the next is already there and starts at once (setting a new address then
// fetching it is what left a gap of silence between ayahs). Two ahead, so a slow moment on the line does not show.
// ready: ayah -> { el (an Audio on the file, once it is in), p (till then), dead }
const ready = new Map();
const AHEAD = 2;
async function blobOf(url) {
  if (window.Capacitor?.Plugins?.CapacitorHttp) { try { return await viaApp(url); } catch {} }
  const x = await fetch(url);
  if (!x.ok) throw new Error('status ' + x.status);
  return URL.createObjectURL(await x.blob());
}
function free(e) {
  if (!e) return;
  e.onended = e.ontimeupdate = e.onerror = e.onplay = e.onpause = null;
  e.pause(); e.removeAttribute('src'); e.load();
  if (e._blob) { URL.revokeObjectURL(e._blob); e._blob = null; }
}
function dropReady(keep = () => false) {
  for (const [a, x] of ready) if (!keep(a)) { x.dead = true; free(x.el); ready.delete(a); }
}
// the ayahs after `a` (up to what was asked for), fetched; the ones passed, let go
function prefetch(a) {
  if (!now || now.kind !== 'ea') return;
  const last = Math.min(now.to, SURAHS[now.s].ayahs);
  dropReady(k => k > a && k <= a + AHEAD);
  for (let k = a + 1; k <= Math.min(a + AHEAD, last); k++) {
    if (ready.has(k)) continue;
    const x = { el: null, p: null, dead: false }, me = now;
    x.p = blobOf(eaUrl(me.r, me.s, k)).then(u => {
      if (x.dead || now !== me) { URL.revokeObjectURL(u); return null; }
      const e = new Audio();
      e._blob = u; e.preload = 'auto'; e.src = u; e.load();
      return (x.el = e);
    }).catch(() => { if (ready.get(k) === x) ready.delete(k); return null; });
    ready.set(k, x);
  }
}
// the audio element of the playing ayah is another now: the handlers move to it, the old one goes
function swapTo(e) {
  const old = au;
  au = e;
  wire(au);
  au.onended = onEaEnd;
  if (old !== e) free(old);
}
function wire(e) {
  e.onerror = null;
  e.onplay = () => { if (now && now.paused) { now.paused = false; tell(); drawBar(); loop(); } };
  e.onpause = () => { if (now && !now.paused && !e.ended) { now.paused = true; tell(); drawBar(); } };
  e.ontimeupdate = tick;
}
function onEaEnd() {
  if (!now) return;
  if (now.a >= now.to) { stop(); return; }
  goAyah(now.a + 1);
}

export function stop() {
  cancelAnimationFrame(raf); raf = 0;
  dropReady();
  if (au) { au.onended = au.ontimeupdate = au.onerror = au.onplay = au.onpause = null; au.pause(); au.removeAttribute('src'); au.load(); if (au._blob) { URL.revokeObjectURL(au._blob); au._blob = null; } }
  sayWord(0);
  now = null;
  mark();
}

async function begin(url, at = 0) {
  au ||= new Audio();
  au.onerror = null;
  if (au._blob) { URL.revokeObjectURL(au._blob); au._blob = null; }
  au.src = url;
  try {
    if (at) au.currentTime = at;
    await au.play();
  } catch (e) {
    if (e?.name === 'AbortError') return;   // another ayah asked for meanwhile
    // not reached from the web view: once more through the app's own networking
    au.src = await viaApp(url);
    if (at) au.currentTime = at;
    await au.play();
  }
  // (a file whose place could not be set before it started)
  if (at && Math.abs(au.currentTime - at) > 1) au.currentTime = at;
}

// Where the sound is: the ayah (a surah file), the word, the end of what was asked for. Each frame while it plays, and
// on each timeupdate (frames stop when the screen is off; the end must still be kept)
function tick() {
  if (!now || !au) return;
  const ms = au.currentTime * 1000;
  if (now.kind === 'ea') {
    if (au.duration > 0) sayWord(wordAt(now.a, au.currentTime / au.duration));
    return;
  }
  const t = now.times;
  if (!t) return;
  if (t[now.to] && ms >= t[now.to][1] - 60 && now.to < SURAHS[now.s].ayahs) { stop(); return; }
  let a = now.a || now.from;
  while (a > 1 && t[a] && ms < t[a][0] - 100) a--;
  while (t[a + 1] && ms >= t[a + 1][0]) a++;
  if (a !== now.a) { now.a = a; mark(); }
  const sg = now.segs?.[a];
  if (sg?.length) {
    let w = 0;
    for (const [x, st] of sg) { if (ms >= st - 40) w = x; else break; }
    sayWord(w || sg[0][0]);
  } else if (t[a]) sayWord(wordAt(a, (ms - t[a][0]) / Math.max(1, t[a][1] - t[a][0])));
}
function loop() {
  cancelAnimationFrame(raf);
  const f = () => { if (!now || now.paused) { raf = 0; return; } tick(); raf = requestAnimationFrame(f); };
  raf = requestAnimationFrame(f);
}

/** Plays surah s from ayah `from` to ayah `to` (both whole), with the chosen reciter. */
let playTok = 0;
export async function play(s, from, to, r = reciter()) {
  stop();
  if (r.only && !r.only.includes(s)) { toast(`${r.name} has not recorded ${SURAHS[s].name} there`); return; }
  // the times found on the PC for this surah, if there are (none: the surah plays whole, from its start)
  let tl = null;
  const tok = ++playTok;
  if (r.tl) tl = await tlOf(r, s);
  if (tok !== playTok) return;   // something else asked for meanwhile
  const whole = wholeOnly(r) || (r.tl && !tl);
  if (whole) from = 1;
  const kind = r.qdc ? 'qdc' : r.ea ? 'ea' : 'mp3q';
  const me = now = { r, s, a: whole ? 0 : from, to, from, kind, paused: false };
  mark();
  try {
    au ||= new Audio();
    wire(au);
    if (!whole) letterLens(s).then(l => { if (now === me) { me.lens = l; if (me.a) mark(); } }).catch(() => {});
    if (kind === 'qdc') {
      let d = null;
      try { d = await qdcOf(r, s); } catch (e) { console.warn('qdc', e); }
      if (now !== me) return;
      if (d) {
        now.times = d.times; now.segs = d.segs;
        au.onended = () => stop();
        au.ontimeupdate = tick;
        await begin(d.url, from > 1 && d.times[from] ? Math.max(0, d.times[from][0] - 100) / 1000 : 0);
        loop();
        return;
      }
      now.kind = 'ea';   // Quran.com not reached: the same reciter a file an ayah
    }
    if (now.kind === 'ea') {
      au.onended = onEaEnd;
      au.ontimeupdate = tick;
      await begin(eaUrl(r, s, from));
      if (now !== me) return;
      prefetch(from);
      loop();
    } else {
      const t = tl ? tl.times : r.read ? await timesOf(r, s) : null;
      if (now !== me) return;
      now.times = t;
      if (tl) now.segs = tl.segs;
      au.onended = () => stop();
      au.ontimeupdate = tick;
      await begin(`${r.mp3q}${p3(s)}.mp3`, t?.[from] && from > 1 ? Math.max(0, t[from][0] - 150) / 1000 : 0);
      loop();
    }
  } catch (e) { if (now === me) failed(e); }
}
const eaUrl = (r, s, a) => `https://everyayah.com/data/${r.ea}/${p3(s)}${p3(a)}.mp3`;
function failed(e) {
  console.warn('play', e);
  stop();
  toast(navigator.onLine ? 'Could not play the recitation' : 'Playing needs the internet');
}

// To another ayah of the surah playing (the previous or next one): the file an ayah, or the place in the surah's file
let goTok = 0;
function goAyah(a) {
  if (!now || !now.a) return;
  const n = SURAHS[now.s].ayahs;
  a = Math.max(1, Math.min(n, a));
  now.to = Math.max(now.to, a);
  now.from = Math.min(now.from, a);
  now.a = a;
  sayWord(0);
  mark();
  const wasPaused = now.paused;
  now.paused = false;
  if (now.kind === 'ea') {
    const x = ready.get(a), me = now, tok = ++goTok;
    const cold = () => begin(eaUrl(me.r, me.s, a)).then(() => { if (now === me && tok === goTok) { prefetch(a); loop(); } }).catch(failed);
    const warm = e => {
      // the file is in: its element takes over and starts at once
      if (now !== me || tok !== goTok) return;
      ready.delete(a);
      swapTo(e);
      e.play().then(() => { if (now === me && tok === goTok) { prefetch(a); loop(); } }).catch(failed);
    };
    if (x?.el) warm(x.el);
    else if (x?.p) x.p.then(e => e ? warm(e) : (now === me && tok === goTok && cold()));
    else cold();
  } else if (now.times?.[a]) {
    au.currentTime = Math.max(0, now.times[a][0] - 100) / 1000;
    if (wasPaused) au.play().catch(failed);
    loop();
  }
}

/** The bubble tapped while playing: paused, or on again from where it was. */
export function togglePause() {
  if (!now || !au) return;
  if (now.paused) { now.paused = false; au.play().catch(failed); loop(); }
  else { now.paused = true; au.pause(); }
  tell(); drawBar();
}

// ---- the bar above the bubble while playing: where it is, the previous and next ayah, stop ----
const PREV = '<svg class="sol" viewBox="0 0 24 24"><path d="M6.5 5.5v13M18 5.5v13l-9.5-6.5z"/></svg>';
const NEXT = '<svg class="sol" viewBox="0 0 24 24"><path d="M17.5 5.5v13M6 5.5v13l9.5-6.5z"/></svg>';
const BACK10 = '<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5"/><text x="12" y="15.5" text-anchor="middle">10</text></svg>';
const ON10 = '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.4-5.7M20 4v4.5h-4.5"/><text x="12" y="15.5" text-anchor="middle">10</text></svg>';
const STOP = '<svg viewBox="0 0 24 24"><rect x="6.5" y="6.5" width="11" height="11" rx="2"/></svg>';
function drawBar() {
  if (!now) { bar?.remove(); bar = null; return; }
  const whole = !now.a;
  if (!bar) {
    bar = el(`<div class="rpill plbar"><div class="rpt"><b></b><span></span></div>
      <button class="plb" data-p aria-label="Previous ayah"></button><button class="plb" data-n aria-label="Next ayah"></button>
      <button class="plb" data-x aria-label="Stop">${STOP}</button></div>`);
    bar.querySelector('[data-p]').onclick = () => !now ? 0 : now.a ? goAyah(now.a - 1) : (au.currentTime = Math.max(0, au.currentTime - 10));
    bar.querySelector('[data-n]').onclick = () => !now ? 0 : now.a ? (now.a < SURAHS[now.s].ayahs ? goAyah(now.a + 1) : toast('The surah\'s last ayah')) : (au.currentTime = Math.min(au.duration || 1e9, au.currentTime + 10));
    bar.querySelector('[data-x]').onclick = stop;
    bar.hidden = !!document.querySelector('.rbubble[hidden]');
    document.getElementById('app').append(bar);
  }
  const p = bar.querySelector('[data-p]'), n = bar.querySelector('[data-n]');
  if (p.dataset.whole !== String(whole)) {
    p.dataset.whole = n.dataset.whole = String(whole);
    p.innerHTML = whole ? BACK10 : PREV; n.innerHTML = whole ? ON10 : NEXT;
    p.setAttribute('aria-label', whole ? 'Back 10 seconds' : 'Previous ayah');
    n.setAttribute('aria-label', whole ? 'On 10 seconds' : 'Next ayah');
  }
  const title = `${SURAHS[now.s].name}${now.a ? ` ${now.s}:${now.a}` : ''}${now.paused ? ' · paused' : ''}`;
  if (bar.querySelector('b').textContent !== title) bar.querySelector('b').textContent = title;
  bar.querySelector('span').textContent = now.r.name;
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
      <span>${wholeOnly(x) ? 'Whole surahs only' + (x.only ? `, ${x.only.length} surahs` : '') : x.qdc || x.tl ? 'Any ayah · followed word by word' : 'Any ayah'}</span></div>${tick}</button>`).join('')}</div>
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
