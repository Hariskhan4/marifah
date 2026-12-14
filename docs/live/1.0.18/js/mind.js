// Search by meaning: a question turned into numbers by Snowflake Arctic Embed L v2 (1024 numbers, on the phone, no internet), compared
// with the numbers of every hadith and verse worked out beforehand (data/tools/embed.py -> ai/vec.bin, vec.json).
// Arabic questions find English texts too. All of it runs in its own thread (mindworker.js), loaded the first time Ask
// opens (about 2 s), then kept; the screen never waits on it.
import { el } from './ui.js';
let worker = null, n = 0;
const waiting = new Map();
function ask(msg, onProgress) {
  if (!worker) {
    // always the installed app's copy (/js/), never a live update's (live.js): on Android a thread started from the
    // phone's own storage can fetch nothing at all, not even a file beside it, so it could never load its model
    worker = new Worker('/js/mindworker.js', { type: 'module' });
    worker.onmessage = ({ data: d }) => {
      const w = waiting.get(d.n);
      if (d.progress) return w?.[2]?.(d.progress);
      waiting.delete(d.n); if (w) d.err ? w[1](new Error(d.err)) : w[0](d.ok);
    };
    worker.onerror = e => { for (const [, w] of waiting) w[1](new Error(e.message || 'meaning model')); waiting.clear(); worker = null; };
  }
  return new Promise((ok, no) => { waiting.set(++n, [ok, no, onProgress]); worker.postMessage({ n, ...msg }); });
}

// Downloaded (mindworker.js): kept as 'mind_v1' once it is. Not downloaded: Ask goes by words alone, and says so.
const MIND_MB = 587;
export const MIND_SIZE = `${MIND_MB} MB`;
export const mindReady = () => localStorage.getItem('mind_v1') === 'ok';
// an app from before carries the model inside it (www/ai/arctic): ready without a download
fetch('/ai/arctic/config.json').then(r => { if (r.ok && !mindReady()) { localStorage.setItem('mind_v1', 'ok'); tell({ state: 'ready' }); } }).catch(() => {});
let ready = null, fetching = null;
const watchers = new Set();
/** Told how the download goes: { state: 'down', loaded, total } | { state: 'ready' } | { state: 'failed', err } */
export const watchMind = fn => { watchers.add(fn); return () => watchers.delete(fn); };
const tell = x => watchers.forEach(f => { try { f(x); } catch {} });
export const mindFetching = () => !!fetching;
export function loadMind() {
  if (!mindReady()) return Promise.reject(new Error('meaning search not downloaded'));
  ready ||= ask({ op: 'load' });
  ready.catch(e => {
    ready = null;
    if (/not downloaded/.test(e.message)) { localStorage.removeItem('mind_v1'); tell({ state: 'gone' }); }   // the phone cleared it
  });
  return ready;
}
/** Downloads the model (once; asked again while it goes, the same download). */
export function downloadMind() {
  fetching ||= ask({ op: 'download' }, p => tell({ state: 'down', ...p })).then(r => {
    localStorage.setItem('mind_v1', 'ok');
    navigator.storage?.persist?.().catch(() => {});   // kept, not cleared when the phone is short of space
    ready = Promise.resolve(r);
    tell({ state: 'ready' });
    return r;
  }, e => { tell({ state: 'failed', err: String(e?.message || e) }); throw e; }).finally(() => { fetching = null; });
  return fetching;
}
/** Takes the model off the phone (Settings). */
export async function removeMind() {
  localStorage.removeItem('mind_v1');
  ready = null;
  try { const c = await caches.open('transformers-cache'); for (const k of await c.keys()) if (k.url.includes('snowflake-arctic')) await c.delete(k); } catch {}
  worker?.terminate(); worker = null;
  tell({ state: 'gone' });
}

/** The nearest texts to a question: [{ kind: 'h'|'a', id, score }], best first. kind '' for both. */
export async function nearest(text, kind = '', k = 30) {
  await loadMind();
  return ask({ op: 'nearest', text, kind, k });
}

/** A question's meaning, ready to score texts: await sc([[kind, id], ...]) -> scores (about 0.3-0.7), kind 'h' (a hadith's
 *  id) or 'a' (s*1000+a). */
export async function scorer(text) {
  await loadMind();
  return keys => keys.length ? ask({ op: 'scores', text, keys }) : Promise.resolve([]);
}

/** The card that offers the download and shows it going (Ask's first screen, Settings). Removes itself when done, if
 *  `gone` (Ask); else says it is ready. */
export function mindCard({ gone = true } = {}) {
  const c = el(`<div class="mindcard"><div class="mt"><b>Search by meaning</b><span></span></div>
    <div class="mbar" hidden><i></i></div><div class="mrow"><small></small><button class="btn gold" data-get>Download</button></div></div>`);
  const say = c.querySelector('.mt span'), small = c.querySelector('small'), btn = c.querySelector('[data-get]'), bar = c.querySelector('.mbar');
  const mobile = () => navigator.connection?.type === 'cellular';
  const idle = () => {
    say.textContent = `Finds hadith and verses even when your words are not the translation's. A one-time download of ${MIND_SIZE}; until then Ask searches by words.`;
    small.textContent = mobile() ? 'You are on mobile data: Wi-Fi is better' : '';
    btn.hidden = false; btn.textContent = 'Download'; bar.hidden = true;
  };
  const show = x => {
    if (x.state === 'down') {
      bar.hidden = false; btn.hidden = true;
      bar.querySelector('i').style.width = `${Math.round(100 * x.loaded / x.total)}%`;
      small.textContent = `Downloading… ${Math.round(x.loaded / 1e6)} of ${Math.round(x.total / 1e6)} MB`;
    } else if (x.state === 'ready') {
      if (gone) { c.classList.add('done'); small.textContent = 'Ready: Ask now searches by meaning too'; bar.hidden = true; setTimeout(() => c.remove(), 2500); }
      else ready_();
    } else if (x.state === 'failed') { idle(); small.textContent = 'The download stopped. Try again (it goes on from what it has kept, if it can).'; btn.textContent = 'Try again'; }
    else if (x.state === 'gone') idle();
  };
  const ready_ = () => {
    say.textContent = `On this phone (${MIND_SIZE}): Ask finds texts by their meaning, not only their words.`;
    bar.hidden = true; small.textContent = ''; btn.hidden = false; btn.textContent = 'Remove'; btn.classList.remove('gold');
  };
  btn.onclick = () => {
    if (mindReady()) { removeMind().then(() => { btn.classList.add('gold'); idle(); }); return; }
    small.textContent = 'Starting…'; btn.hidden = true;
    downloadMind().catch(() => {});
  };
  mindReady() ? ready_() : idle();
  if (fetching) { btn.hidden = true; small.textContent = 'Downloading…'; bar.hidden = false; }
  const off = watchMind(show);
  // stops listening once the card is off the page
  const mo = new MutationObserver(() => { if (!c.isConnected) { off(); mo.disconnect(); } });
  setTimeout(() => mo.observe(document.body, { childList: true, subtree: true }), 0);
  return c;
}
