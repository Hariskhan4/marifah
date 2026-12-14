// Recite: a glass mic bubble on the Quran's screens (the surah list and a surah, nowhere else). Tapped, it listens (the
// phone's own listener, RecitePlugin: Tarteel's Quran Whisper, nothing sent anywhere), finds the ayah being recited,
// opens it, and follows along: the word being recited sits in a glass lens, the words recited bright, those to come dim.
// recitecore.js finds and follows from what was heard. A hearing takes about 1.4 s and ends on the last whole word, so
// the lens would trail the voice by 2 s and jump: instead it moves on with the voice itself (the microphone's level, ten
// times a second), at the reciter's own pace (letters a second while sounding, learnt as they go), and each hearing only
// corrects it.
import { q } from './db.js';
import { el, esc, push, toast, sheet, closeSheet } from './ui.js';
import { SURAHS } from './data.js';
import { build, heard, find, follow, findIn } from './recitecore.js';
import { playPanel, playing, paused, togglePause, stop as stopPlay } from './player.js';

const PLAYB = '<svg viewBox="0 0 24 24" class="rplay"><path d="M8.5 5.5v13l10.5-6.5z"/></svg>';
const PAUSEB = '<svg viewBox="0 0 24 24" class="rpause"><path d="M8 5.5h3v13H8zM13 5.5h3v13h-3z"/></svg>';
const MIC = '<svg viewBox="0 0 24 24" class="rmic"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6"/></svg>';
let quran = null, plugin = null, bubble = null, pill = null, lens = null, openSurah = null;
let state = 'off';        // off, ready (getting the model ready), find, follow
let conf = -1;            // the place the last hearing gave (a run index: the last word heard)
let shown = -1;           // the word the lens is on
let quietAt = 0, resumeV = -1, resumeAyah = -1, resumeAt = 0;
let elsewhere = -1;       // a place found sure elsewhere by the last hearing (two words: waits for a second)
let miss = 0, saidEls = [];
// the voice: seconds sounding so far, logged against ms after start, to tell how much was recited after the sound a
// hearing ended on
let voiced = 0, startedAt = 0, noise = 0.01;
const vlog = [];          // [ms after start, voiced seconds then]
let confAt = 0;           // ms after start that conf was recited by (the hearing's sound's end)
let rate = 6;           // letters a second while sounding (learnt; starts slow: running ahead is worse than lagging)
let lastConf = null;      // { pos, v } the last hearing's place and the voiced seconds by its end, for the rate

// each hearing and what it did, in the phone's log (adb logcat | grep recite), to tune it to a real reciter
// the session's log, kept on the phone with its sound when it stops (files/recite-last.json, .wav): each level, each
// hearing, each move of the lens, by ms since start (t: the screen's time, at: the sound's), to see the lag on the PC
// Kept only on a phone that asks for it (localStorage recite_keep = '1', the owner's, for tuning): never for others
const KEEP = () => localStorage.getItem('recite_keep') === '1';
let slog = { levels: [], events: [] };
const log = (what, o) => slog.events.push({ e: what, t: Math.round(performance.now() - startedAt), voiced: +voiced.toFixed(1), ...o });
const P = () => window.Capacitor?.Plugins?.Recite || globalThis.__reciteFake;
const topScreen = () => [...document.querySelectorAll('#stack .screen')].filter(x => !x.hidden && x.offsetParent).pop();
const onQuran = () => { const t = topScreen(); return !!(t && (t.dataset.quran || t.dataset.surah)); };

/** Puts the bubble in the app (only where the phone's listener is). */
export function mountRecite(surahScreen) {
  plugin = P();
  if (!plugin) return;
  openSurah = surahScreen;
  bubble = el(`<button class="rbubble" aria-label="Recite" hidden>${MIC}${PLAYB}${PAUSEB}</button>`);
  // held half a second: the bubble turns from the mic (recite, followed) to play (a reciter recites) and back
  let held = null, wasHeld = false;
  const mode = () => localStorage.getItem('bubble') === 'play' ? 'play' : 'mic';
  const showMode = () => {
    bubble.classList.toggle('pmode', mode() === 'play'); bubble.classList.toggle('playing', playing() && !paused());
    document.documentElement.classList.toggle('micmode', mode() === 'mic');   // the ayahs' play buttons only in play mode
  };
  showMode();
  addEventListener('player', showMode);
  addEventListener('playword', onPlayWord);
  bubble.addEventListener('pointerdown', () => {
    wasHeld = false;
    held = setTimeout(() => {
      wasHeld = true;
      if (state !== 'off') end();
      if (playing()) stopPlay();
      localStorage.setItem('bubble', mode() === 'play' ? 'mic' : 'play');
      showMode();
      navigator.vibrate?.(20);
      toast(mode() === 'play' ? 'Play: tap to choose a reciter. Hold for the mic again.' : 'Recite: tap to recite. Hold for play again.');
    }, 500);
  });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) bubble.addEventListener(ev, () => clearTimeout(held));
  bubble.oncontextmenu = e => e.preventDefault();
  bubble.onclick = () => {
    if (wasHeld) { wasHeld = false; return; }
    if (mode() === 'play') {
      if (playing()) return togglePause();   // paused, and on again from the same place (stop: the bar's button)
      const scr = topScreen(), sn = +scr?.dataset.surah || 0;
      const top = sn ? [...scr.querySelectorAll('.verse[data-a]')].find(v => v.getBoundingClientRect().bottom > 140) : null;
      return playPanel(top ? +top.dataset.s : sn, top ? +top.dataset.a : 1);
    }
    state === 'off' ? begin() : end();
  };
  document.getElementById('app').append(bubble);
  plugin.addListener('heard', onHeard);
  plugin.addListener('level', onLevel);
  // shown on the Quran's screens only; leaving them stops listening
  setInterval(() => {
    const here = onQuran();
    // hidden too while a panel is up over the surah (bookmark, benefit...), listening or not
    bubble.hidden = !here || !!topScreen()?.querySelector(':scope > .sheet');
    if (!bubble.hidden && !localStorage.getItem('bubble_tip')) bubbleTip(mode());
    if (pill) pill.hidden = bubble.hidden;
    const pb = document.querySelector('.plbar'); if (pb) pb.hidden = bubble.hidden;
    if (!here && state !== 'off') { log('left', { top: topScreen()?.className || '' }); end(); }
    // Tilawa made ready the first time a Quran screen shows (5 s or so), so the bubble starts at once
    if (here && !twLoading) twLoading = loadTw();
  }, 300);
}

// Once a phone, the first time the bubble shows: that holding it switches reciting (mic) and listening (play)
function bubbleTip(m) {
  localStorage.setItem('bubble_tip', '1');
  const tip = el(`<div class="rtip" role="status"><b>${m === 'play' ? 'Listen' : 'Recite'}</b>
    ${m === 'play' ? 'Tap to hear a reciter. Hold the button to switch to the mic and recite yourself.'
      : 'Tap and recite: Marifah follows you. Hold the button to switch to play and hear a reciter.'}</div>`);
  document.getElementById('app').append(tip);
  const gone = () => { tip.classList.add('out'); setTimeout(() => tip.remove(), 300); removeEventListener('pointerdown', gone, true); };
  setTimeout(() => addEventListener('pointerdown', gone, true), 400);
  setTimeout(gone, 9000);
}

// Tilawa loaded once (when a Quran screen first shows, or at a tap); why it did not, kept to say so
let twErr = '';
const loadTw = () => import('./tilawa.js').then(m => m.load()).then(t => { twErr = ''; return (tw = t); })
  .catch(e => { twErr = String(e?.message || e || 'tilawa'); return null; });

async function begin() {
  state = 'ready';
  bubble.classList.add('on');
  showPill('Getting ready…', '');
  try {
    if (!quran) quran = build((await q('SELECT s, a, w, ar FROM word ORDER BY s, a, w')).map(r => [r.s, r.a, r.w, r.ar]));
    // Tilawa if it loads (it follows as the sound comes, word by word); else Whisper's hearings every second or so
    twLoading ||= loadTw();
    await twLoading;
    if (!tw) twLoading = null;   // a failed load is tried again at the next tap, not remembered
    if (state === 'off') return;
    if (tw) {
      mode = 'tilawa';
      sess = tw.startFreeRecitation();
      // handled after Tilawa's own step (what the screen does never holds up its work), any slip logged
      sess.subscribe(e => setTimeout(() => { try { onPos(e); } catch (err) { log('poserr', { m: String(err?.message || err).slice(0, 160) }); } }, 0));
      // possible mistakes (Tilawa 2.4), when "Check my recitation" is on (Reading settings) and this app's Tilawa can
      checking = checkOn() && !!tw.checks;
      if (checking) sess.onCheck?.(e => setTimeout(() => { try { onCheck(e); } catch (err) { log('chkerr', { m: String(err?.message || err).slice(0, 160) }); } }, 0));
      await plugin.start({ hear: false, pcm: true, keep: KEEP() });
    } else {
      // Whisper's model (qasr.bin, 82 MB) no longer comes with the app (owner 2026-12-10: lighter): without Tilawa, no listening
      throw new Error('tilawa did not load');
    }
  } catch (e) {
    end();
    if (twErr) console.warn('tilawa', twErr);
    toast(/microphone/.test(e.message || '') ? 'Marifah needs the microphone to hear you' : 'Could not start listening');
    return;
  }
  state = 'find';
  clearMistakes(); fromP = -1; followed.clear();
  conf = shown = -1; miss = 0; voiced = 0; vlog.length = 0; lastConf = null; rate = 6;
  quietAt = 0; resumeV = -1; resumeAyah = -1; elsewhere = -1; want = -1; otherAt = -1; aheadAt = -1; backAt = -1; goalUntil = 0;
  startedAt = performance.now();
  slog = { levels: [], events: [] };
  showPill('Listening…', 'Recite any ayah');
}

function end() {
  if (state !== 'off') {
    plugin.stop?.();
    const s0 = sess, wasChecking = checking && fromP >= 0;
    sess = null; checking = false;
    s0?.end().then(m => { if (wasChecking) endList(m || []); }).catch(() => {});
    if (KEEP() && slog.levels.length > 20) plugin.keepLog?.({ text: JSON.stringify(slog) }).catch(() => {});
  }
  state = 'off';
  bubble.classList.remove('on');
  pill?.remove(); pill = null;
  unpaint();
}
// the lens taken off and the words all bright again
function unpaint() {
  lens?.remove(); lens = null;
  document.querySelectorAll('.reciting').forEach(x => x.classList.remove('reciting'));
  for (const e of saidEls) e.classList.remove('rsaid', 'rnow');
  saidEls = [];
}

// ---- a reciter playing (player.js): the lens on the word they are reciting, the screen kept on it, as for the mic ----
let playTicket = 0;
async function onPlayWord(e) {
  if (state !== 'off') return;
  const d = e.detail, ticket = ++playTicket;
  if (!d) { unpaint(); return; }
  const scr = topScreen();
  if (!scr?._verse || !scr.dataset.surah) return;
  let btn = null;
  for (let i = 0; i < 20 && !btn; i++) {
    btn = scr._verse(d.s, d.a)?.querySelector(`.w[data-w="${d.w}"]`);
    if (!btn) await new Promise(f => setTimeout(f, 50));
  }
  if (!btn || ticket !== playTicket || state !== 'off') return;
  paint(scr, btn, d.w);
}

function showPill(title, line) {
  if (!pill) {
    pill = el(`<div class="rpill"><div class="rpt"><b></b><span></span></div><button class="rstop">Stop</button></div>`);
    pill.querySelector('.rstop').onclick = end;
    document.getElementById('app').append(pill);
  }
  if (pill.querySelector('b').textContent !== title) pill.querySelector('b').textContent = title;
  const sp = pill.querySelector('span');
  if (sp.textContent !== line) { sp.textContent = line; sp.className = /[؀-ۿ]/.test(line) ? 'ar' : ''; }
}

// ---- the voice ----
function onLevel(e) {
  if (state === 'off') return;
  if (e.pcm && sess) sess.pushB64(e.pcm);   // worked in Tilawa's own thread
  bubble.style.setProperty('--lv', Math.min(1, e.v * 12).toFixed(2));
  // the room's own sound: follows quiet quickly, loud slowly; sounding is well over it
  noise = e.v < noise ? noise * 0.7 + e.v * 0.3 : noise * 0.995 + e.v * 0.005;
  const t = performance.now() - startedAt;
  const loud = e.v > Math.max(0.002, noise * 3);
  if (loud) voiced += 0.1;
  // the breath between ayahs: the lens on an ayah's last word, the voice quiet a moment, then sounding again: the next
  // ayah has begun (ahead() takes the lens into it from then, not waiting for a hearing to say so)
  if (!loud) { if (!quietAt) quietAt = t; }
  else {
    if (mode === 'whisper' && quietAt && t - quietAt >= 250 && shown >= 0 && quran.a[shown + 1] !== quran.a[shown] && quran.s[shown + 1] === quran.s[shown]) {
      resumeV = voiced - 0.1; resumeAyah = quran.a[shown]; resumeAt = e.at;
      log('breath', { quiet: Math.round(t - quietAt) });
    }
    quietAt = 0;
  }
  if (slog.levels.length < 20000) slog.levels.push([Math.round(t), e.at, +e.v.toFixed(4), +voiced.toFixed(1)]);
  vlog.push([t, voiced]);
  if (vlog.length > 600) vlog.splice(0, 100);
  if (state === 'follow' && mode === 'whisper') ahead();
}
// voiced seconds by ms after start
const voicedBy = ms => { let v = 0; for (const [t, x] of vlog) { if (t > ms) break; v = x; } return v; };

// The lens moved on from the last hearing's place by what has been recited since: letters at the learnt pace, never
// more than 2 words ahead of what was heard (so it waits when the reciter stops, slows or repeats).
function ahead() {
  if (conf < 0) return;
  // the hearing's last word is often half said and left out: half a word on from it
  let letters = (voiced - voicedBy(confAt)) * rate + quran.sk[conf].length * 0.5;
  let p = conf;
  // never on into the next ayah: reciters stop at an ayah's end, and it is moved on when the next is heard
  while (letters > 0 && p < conf + 7 && p + 1 < quran.sk.length && quran.a[p + 1] === quran.a[conf]) { p++; letters -= quran.sk[p].length; }
  if (letters < 0 && p > conf) p--;
  // on into the next ayah after a breath at this one's end, by what has been recited since the voice came back
  if (resumeV >= 0 && quran.a[p] === resumeAyah && quran.a[p + 1] !== quran.a[p] && quran.s[p + 1] === quran.s[p]) {
    // the next ayah taken as begun when the voice came back: from now on paced from its first word, as if heard there
    if ((voiced - resumeV) * rate > 1) {
      conf = p + 1; confAt = resumeAt; resumeV = -1;
      log('crossed', { to: conf });
      return ahead();
    }
  }
  if (p > shown) goTo(p);
}

// the first word of the ayah at the top of the surah's screen (where the reader most likely begins), as a run index
function topAyahStart(sn) {
  const scr = topScreen(), body = scr?.querySelector('.body');
  if (!body) return -1;
  const top = body.getBoundingClientRect().top;
  const v = [...scr.querySelectorAll(`.verse[data-s="${sn}"]`)].find(x => x.getBoundingClientRect().bottom > top + 40);
  const a = v ? +v.dataset.a : 1;
  for (let i = 0; i < quran.s.length; i++) if (quran.s[i] === sn && quran.a[i] === a) return i;
  return -1;
}

// ---- Tilawa: where the reciter is, as it hears (an event each time the word changes) ----
let tw = null, twLoading = null, sess = null, mode = 'whisper', otherAt = -1, runOf = null;
const runIdx = (s, a, w) => {
  if (!runOf) { runOf = new Map(); quran.s.forEach((x, i) => runOf.set(`${x}:${quran.a[i]}:${quran.w[i]}`, i)); }
  return runOf.get(`${s}:${a}:${w}`) ?? -1;
};
function onPos(e) {
  if (e.type !== 'position' || (state !== 'find' && state !== 'follow')) return;
  if (!e.observed?.length) return;
  // Tilawa's first choice, unless a choice as sure (within 0.05) is in the surah being followed, or the one open:
  // Tabarak's start is also Al-Furqan's (25:1), the two tied till the third word
  const here = shown >= 0 ? quran.s[shown] : +topScreen()?.dataset.surah || 0;
  const c = e.observed.find(o => o.word.surah === here && o.confidence >= e.observed[0].confidence - 0.05) || e.observed[0];
  const w = c.word, p = runIdx(w.surah, w.ayah, w.word);
  log('tpos', { ms: e.timeMs, p: `${w.surah}:${w.ayah}:${w.word}`, st: e.state, c: +c.confidence.toFixed(2) });
  if (p < 0) return;
  const open = +topScreen()?.dataset.surah || 0;
  if (state === 'find') {
    // what many say first is not a place: the isti'adha's ayah (16:98), the basmala (1:1, 27:30), unless that surah is open
    if ((w.surah === 16 && w.ayah === 98) || (w.surah === 1 && w.ayah === 1 && open !== 1) || (w.surah === 27 && w.ayah === 30 && open !== 27)) return;
    // locked; or, in the surah open, anything but lost
    if (e.state === 'locked' || (open && w.surah === open && e.state !== 'lost')) {
      state = 'follow';
      showPill(`${SURAHS[w.surah].name} ${w.surah}:${w.ayah}`, 'Following your recitation');
      jump(p);
    }
    return;
  }
  if (e.state !== 'locked' && quran.s[p] !== quran.s[shown]) return;
  // somewhere else (another surah, or far): only when it says so twice running
  if (quran.s[p] !== quran.s[shown] || Math.abs(p - shown) > 40) {
    if (otherAt >= 0 && Math.abs(p - otherAt) <= 8) { otherAt = -1; log('moved', { to: p }); jump(p); } else otherAt = p;
    return;
  }
  otherAt = -1;
  // On a fast reciter Tilawa wavers: a word or two back, then on again, or a guess a few words ahead it takes back. The
  // lens had followed each, back and forth (in mushaf mode the screen with it). Now:
  // - on by up to 4 words: at once (walked there quickly)
  // - on further: when it is locked, or says so twice running (near the same place)
  // - back: only when it says so twice running (a phrase said again is said for a while; a waver is one event)
  if (p > shown) {
    backAt = -1;
    if (p - shown <= 4 || e.state === 'locked' || (aheadAt >= 0 && Math.abs(p - aheadAt) <= 2)) { aheadAt = -1; goTo(p); }
    else aheadAt = p;
    return;
  }
  aheadAt = -1;
  if (p >= shown - 1) { backAt = -1; return; }
  if (backAt >= 0 && Math.abs(p - backAt) <= 2) { backAt = -1; log('back', { to: p }); jump(p); } else backAt = p;
}
let aheadAt = -1, backAt = -1;

// ---- hearings ----
function onHeard(e) {
  if (mode === 'tilawa') return;
  if (state !== 'find' && state !== 'follow') return;
  const h = heard(e.text || '');
  log('hear', { at: e.at, ms: e.ms, text: e.text, state });
  if (state === 'find') {
    showPill('Listening…', h.length ? (e.text || '').split(/\s+/).slice(-5).join(' ') : 'Recite any ayah');
    // the surah open on the screen first (its words alone), else the whole Quran
    const open = +topScreen()?.dataset.surah || 0;
    const fi = open ? findIn(quran, h, open, topAyahStart(open)) : null;
    const r = (fi?.sure ? fi : null) || find(quran, h);
    if (!r?.sure) return;
    state = 'follow'; miss = 0;
    // following, the last 3 s are heard (less to write out: each hearing sooner); finding, 5
    plugin.win?.({ window: 3 }).catch(() => {});
    log('found', { text: e.text, at: `${quran.s[r.pos]}:${quran.a[r.pos]}:${quran.w[r.pos]}` });
    placed(r.pos, e.at);
    jump(conf);
    return;
  }
  // near the last place heard, else near where the lens has got to (a stretch misheard leaves the last place behind),
  // else anywhere in the surah open (only if sure)
  const open = +topScreen()?.dataset.surah || 0;
  let r = follow(quran, h, conf) || (shown > conf + 2 ? follow(quran, h, shown) : null);
  if (!r && open && h.length >= 3) { const f = findIn(quran, h, open); if (f?.sure) r = { pos: f.pos }; }
  if (r) {
    miss = 0;
    placed(r.pos, e.at);
    // the lens behind what was heard: on to it. Ahead of it: it waits there for the voice to catch up (no jump back),
    // unless it is 5 or more words ahead, which is wrong, not early
    log('heard', { text: e.text, conf, shown, rate: +rate.toFixed(2), took: e.ms });
    if (shown >= conf + 5) jump(conf); else if (shown < conf) goTo(conf); else ahead();
    return;
  }
  // not placed: a few misheard words never lose the place (the lens goes on at the reciter's pace meanwhile). Only a
  // place found sure somewhere else (another surah, or far on) moves it there; a long while of nothing, looked for again
  if (h.length < 2) return;
  // two words are enough to see the reciter has gone on to another surah (إذا وقعت), not enough to count as lost
  if (h.length >= 3) miss++;
  // somewhere else, sure: three words or more found there, or two words found there twice running (two misheard
  // words can sit anywhere: وبئس المصير heard as بسلم سنين had moved it to 15:46)
  const f = find(quran, h);
  const far = f?.sure && (quran.s[f.pos] !== quran.s[conf] || Math.abs(f.pos - conf) > 40);
  const twice = far && elsewhere >= 0 && f.pos >= elsewhere && f.pos - elsewhere <= 8;
  elsewhere = far ? f.pos : -1;
  if (far && (f.score >= 3 || twice)) {
    elsewhere = -1;
    log('moved', { from: conf, to: f.pos });
    miss = 0; lastConf = null;
    placed(f.pos, e.at);
    jump(f.pos);
    return;
  }
  if (miss >= 8) {
    state = 'find';
    plugin.win?.({ window: 5 }).catch(() => {});
    lens?.classList.add('gone');
    showPill('Listening…', 'Lost the place: keep reciting');
  }
}

// a hearing placed the reciter at pos by the sound's end (ms after start): the pace learnt from how far they went
function placed(pos, at) {
  const when = at ?? performance.now() - startedAt;
  const v = voicedBy(when);
  if (lastConf && pos > lastConf.pos && v - lastConf.v > 1.2) {
    let letters = 0;
    for (let i = lastConf.pos + 1; i <= pos; i++) letters += quran.sk[i].length;
    const r = letters / (v - lastConf.v);
    if (r > 1.5 && r < 14) rate = rate * 0.8 + r * 0.2;
  }
  if (!lastConf || pos !== lastConf.pos) lastConf = { pos, v };
  conf = pos;
  confAt = when;
}

// ---- the screen ----
// On from where the lens is to p one word at a time, quickly (the further behind, the quicker), never in a jump: a
// hearing that puts the reciter 3 words on walks the lens there in a third of a second. Back, far, or into another
// surah: at once.
let want = -1, stepping = null;
const jump = p => { want = p; clearTimeout(stepping); stepping = null; show(p); };
function goTo(p) {
  if (shown < 0 || p < shown || p - shown > 8 || quran.s[p] !== quran.s[shown]) return jump(p);
  want = Math.max(want, p);
  if (stepping) return;
  const step = () => {
    stepping = null;
    if (state !== 'follow' || shown >= want) return;
    show(shown + 1);
    const gap = want - shown;
    // quick enough to keep up with a fast reciter (3 to 4 words a second): the further behind, the quicker
    if (gap > 0) stepping = setTimeout(step, gap >= 3 ? 55 : gap === 2 ? 90 : 130);
  };
  step();
}
let showing = 0;
async function show(p) {
  shown = p;
  if (fromP < 0) fromP = p;
  followed.add(quran.s[p]);   // a surah followed (not one only guessed while finding the place)
  log('lens', { p: `${quran.s[p]}:${quran.a[p]}:${quran.w[p]}`, conf, rate: +rate.toFixed(2) });
  const ticket = ++showing;
  const s = quran.s[p], a = quran.a[p], w = quran.w[p];
  showPill(`${SURAHS[s].name} ${s}:${a}`, 'Following your recitation');
  let scr = topScreen();
  // the surah may be on this screen already (surahs flow into each other there); if not, it is opened
  if (!scr?._verse?.(s, a)) {
    lens?.remove(); lens = null;
    push(openSurah(s, a));
    scr = topScreen();
  }
  // the verse drawn (a long surah is drawn as it is scrolled), then the word
  let btn = null;
  for (let i = 0; i < 40 && !btn; i++) {
    btn = scr._verse?.(s, a)?.querySelector(`.w[data-w="${w}"]`);
    if (!btn) await new Promise(f => setTimeout(f, 50));
  }
  if (!btn || ticket !== showing || state !== 'follow') return;
  paint(scr, btn, w);
}
// the word btn (word w of its verse) recited now: the words before it bright, those after dim, the lens on it
function paint(scr, btn, w) {
  scr.classList.add('reciting');
  // every word before it in the verses shown: recited; it and after: not
  const v = btn.closest('.verse');
  for (const x of saidEls) x.classList.remove('rnow');
  for (const x of v.querySelectorAll('.w')) mark(x, +x.dataset.w < w);
  // (the verses only: a page's line may sit between two)
  const vs = [...v.parentElement.querySelectorAll('.verse[data-a]')], at = vs.indexOf(v);
  for (let i = at - 1; i >= 0; i--) {
    if (!vs[i].querySelector('.w:not(.rsaid)')) break;
    for (const x of vs[i].querySelectorAll('.w')) mark(x, true);
  }
  for (let i = at + 1; i < vs.length; i++) {
    if (!vs[i].querySelector('.w.rsaid')) break;
    for (const x of vs[i].querySelectorAll('.w')) mark(x, false);
  }
  btn.classList.add('rnow');
  if (!saidEls.includes(btn)) saidEls.push(btn);
  placeLens(scr, btn);
  keepInView(scr, btn, v);
}

// ---- the screen kept on the words: one rule, moving only when it must ----
// What must be seen: the line being recited, and after it the next line; near an ayah's end (its last line of words,
// word by word) the start of the next ayah too, so it can be read on. All of that between a little under the header
// and above the bubble and pill at the foot. When it is not, the screen moves once so the line sits near the top,
// leaving the most room ahead. While that scroll is still moving, where it is going counts, not where it is (measuring
// mid-way had sent it back and forth); a scroll by hand is taken as it is.
let goal = 0, goalUntil = 0;
function keepInView(scr, btn, v) {
  const body = scr.querySelector('.body'), b = body.getBoundingClientRect(), H = body.clientHeight;
  const now = performance.now();
  const at = now < goalUntil ? goal : body.scrollTop;
  const y = r => r - b.top + body.scrollTop;           // a screen position as a place in the scrolled page
  const mushaf = scr.classList.contains('mushaf');
  const row = (mushaf ? btn.querySelector('.ar') || btn : btn).getBoundingClientRect();
  const rowTop = y(row.top);
  let need = y(row.bottom) + (mushaf ? row.height : 30);   // the line after it
  if (!mushaf) {
    // in this ayah's last two lines of words: the next ayah's first line of words too
    const ws = [...v.querySelectorAll('.w')], tops = [...new Set(ws.map(x => Math.round(x.getBoundingClientRect().top)))].sort((p, q) => p - q);
    if (tops.length && Math.round(row.top) >= tops[Math.max(0, tops.length - 2)] - 4) {
      const vs = [...scr.querySelectorAll('.verse')], nx = vs[vs.indexOf(v) + 1];
      const first = nx?.querySelector('.w')?.getBoundingClientRect();
      if (first) need = Math.max(need, y(first.bottom) + 8);
    }
  }
  const top = H * 0.08, foot = H - 150;                 // the bubble and the pill cover the foot
  if (rowTop >= at + top && need <= at + foot) return;
  // the line still wholly on the screen, only near its top: left there (moving the page up for it, then down again for
  // the next word, had sent the screen back and forth)
  if (rowTop >= at - 2 && rowTop < at + top && need <= at + foot) return;
  // the line near the top (a fifth down), unless the next ayah's first words need it higher; never the line out of sight
  const hi = rowTop - top, lo = need - foot;
  let to = Math.min(Math.max(rowTop - H * 0.2, lo), hi);
  to = Math.max(0, Math.min(to, body.scrollHeight - H));
  if (Math.abs(to - at) < 4) return;
  goal = to; goalUntil = now + 700;
  log('scroll', { to: Math.round(to), from: Math.round(at) });
  body.scrollTo({ top: to, behavior: 'smooth' });
}
function mark(x, said) {
  x.classList.toggle('rsaid', said);
  if (said && !saidEls.includes(x)) saidEls.push(x);
}

// ---- the lens: frosted glass, as Apple's Liquid Glass buttons (the owner's reference): a capsule wider than the word,
// what is under it (the words either side) softly blurred and brightened, a fine bright rim, the word itself crisp on
// top of it. Plain CSS: cheap to draw, so the phone's power stays with hearing.
// the lens round the word's Arabic (not its English), a capsule a little wider than the word
function placeLens(scr, btn) {
  const body = scr.querySelector('.body');
  let first = false;
  if (!lens || !body.contains(lens)) {
    lens?.remove();
    lens = el('<div class="rlens first"></div>');
    body.style.position = 'relative';
    body.append(lens);
    first = true;
  }
  lens.classList.remove('gone');
  const ar = btn.querySelector('.ar') || btn;
  const b = body.getBoundingClientRect(), r = ar.getBoundingClientRect();
  // the word is drawn 1.12 times its size while in the lens; measured from its middle, the lens fits that
  const cx = r.left + r.width / 2 - b.left + body.scrollLeft, cy = r.top + r.height / 2 - b.top + body.scrollTop;
  // (in mushaf mode the lines are close: a ring just round the word, not over the lines either side)
  const tight = scr.classList.contains('mushaf');
  const h = Math.round(tight ? Math.min(r.height, 44) + 6 : Math.min(r.height, 70) + 18), w = Math.round(tight ? Math.max(r.width + 12, h * 1.1) : Math.max(r.width + h * 0.55, h * 1.3));   // always a capsule
  lens.style.width = `${w}px`;
  lens.style.height = `${h}px`;
  // Arabic's letters sit low in their line: the glass's middle a little under the box's
  lens.style.transform = `translate(${cx - w / 2}px, ${cy + r.height * 0.06 - h / 2}px)`;
  if (first) requestAnimationFrame(() => requestAnimationFrame(() => lens?.classList.remove('first')));
}

// ---- possible mistakes (Tilawa 2.4's checker), with "Check my recitation" on ----
// Shown only once Tilawa confirms one (it first suspects, then confirms, or takes it back: resolved or uncertain), and
// only in what was followed this time: the surahs followed, from the first word followed to just past the lens (the
// isti'adha before a surah had been taken for a skipped 16:99). Each marked on its word (red underline, wavy for a
// word said differently); listed when the recitation stops. Worded "possible": it is a model's hearing, not a teacher.
export const checkOn = () => localStorage.getItem('recite_check') === '1';
export const checksReady = () => !!tw?.checks;
globalThis.__reciteChecks = () => !!plugin && checksReady();   // the Reading sheet (quran.js) offers the switch only then
let checking = false, fromP = -1;
const followed = new Set();
const marks = new Map();   // checker id -> { e, btn }
const KIND = {
  wrong_word: ['Said differently', 'A word may have been said differently'],
  omitted_word: ['Missed', 'A word may have been missed'],
  added_word: ['Added', 'A word may have been added'],
  skipped_passage: ['Skipped', 'Words may have been skipped from here'],
};
const inRange = l => {
  const i = runIdx(l.surah, l.ayah, l.word);
  return i >= 0 && fromP >= 0 && followed.has(l.surah) && i >= fromP - 1 && i <= Math.max(shown, conf) + 3;
};
function onCheck(e) {
  log('chk', { id: e.id, st: e.state, k: e.errorClass, at: `${e.location.surah}:${e.location.ayah}:${e.location.word}`, c: +e.confidence.toFixed(2) });
  if (e.state === 'resolved' || e.state === 'uncertain') { unmark(e.id); return; }
  if (e.state !== 'confirmed' || !KIND[e.errorClass] || !inRange(e.location)) return;
  marks.set(e.id, { e, btn: null });
  markWord(e.id);
  if (state === 'follow') {
    const l = e.location;
    showPill('Possible mistake', `${KIND[e.errorClass][1]} · ${l.surah}:${l.ayah}`);
    setTimeout(() => { if (state === 'follow' && shown >= 0) showPill(`${SURAHS[quran.s[shown]].name} ${quran.s[shown]}:${quran.a[shown]}`, 'Following your recitation'); }, 3500);
  }
}
async function markWord(id) {
  const m = marks.get(id); if (!m) return;
  const { surah: s, ayah: a, word: w } = m.e.location;
  const scr = topScreen();
  const btn = scr?._verse?.(s, a)?.querySelector(`.w[data-w="${w}"]`);
  if (!btn) return;
  m.btn = btn;
  btn.classList.add('rmiss');
  btn.classList.toggle('rchg', m.e.errorClass === 'wrong_word');
  btn.title = KIND[m.e.errorClass][1];
}
function unmark(id) {
  const m = marks.get(id); if (!m) return;
  marks.delete(id);
  if (m.btn && ![...marks.values()].some(x => x.btn === m.btn)) m.btn.classList.remove('rmiss', 'rchg');
}
function clearMistakes() { for (const id of [...marks.keys()]) unmark(id); }
// the recitation stopped: what Tilawa confirmed in the end (in what was followed), listed; tapped, its ayah opens
async function endList(ms) {
  const seen = new Set(), list = [];
  for (const e of ms) {
    if (!KIND[e.errorClass] || !inRange(e.location)) continue;
    const k = `${e.errorClass}:${e.location.surah}:${e.location.ayah}:${e.location.word}`;
    if (seen.has(k)) continue;
    seen.add(k); list.push(e);
    if (!marks.has(e.id)) { marks.set(e.id, { e, btn: null }); markWord(e.id); }
  }
  // marks Tilawa took back by the end come off
  for (const [id, m] of [...marks]) if (!ms.some(e => e.id === id)) unmark(id);
  if (!list.length) { toast('No mistakes heard'); return; }
  list.sort((x, y) => runIdx(x.location.surah, x.location.ayah, x.location.word) - runIdx(y.location.surah, y.location.ayah, y.location.word));
  const words = await Promise.all(list.map(e => q('SELECT ar FROM word WHERE s=? AND a=? AND w=?', [e.location.surah, e.location.ayah, e.location.word]).then(r => r[0]?.ar || '')));
  const box = sheet(`<div class="wtop"><div><b>Possible mistakes · ${list.length}</b><span>What the listener may have heard wrong. Check them against the text; it can be mistaken.</span></div></div>
    <div class="colist rmlist">${list.map((e, i) => `<button class="colrow" data-i="${i}"><i class="cdot" style="background:${e.errorClass === 'wrong_word' ? '#d9a24a' : '#d9654a'}"></i>
      <div class="t"><b>${KIND[e.errorClass][0]} <span class="arn">${esc(words[i])}</span></b><span>${esc(SURAHS[e.location.surah].name)} ${e.location.surah}:${e.location.ayah}, word ${e.location.word}</span></div></button>`).join('')}</div>
    <div class="bar2"><button class="btn gold" data-done>Done</button></div>`);
  box.querySelector('[data-done]').onclick = () => closeSheet(true);
  box.querySelector('.rmlist').onclick = e => {
    const b = e.target.closest('[data-i]'); if (!b) return;
    const l = list[+b.dataset.i].location;
    closeSheet(true);
    const scr = topScreen();
    const v = scr?._verse?.(l.surah, l.ayah);
    if (v) v.scrollIntoView({ block: 'center', behavior: 'smooth' }); else push(openSurah(l.surah, l.ayah));
  };
}

export const reciteLog = () => slog;
export const reciteState = () => ({ state, conf, shown, rate: +rate.toFixed(2),
  at: shown >= 0 && quran ? `${quran.s[shown]}:${quran.a[shown]}:${quran.w[shown]}` : '' });
