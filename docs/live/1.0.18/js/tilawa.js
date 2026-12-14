// Tilawa (github.com/yazinsai/tilawa; code MIT, model CC BY 4.0, Tanzil's text): a streaming Quran recitation model
// that follows word by word, and (2.4) says where a word may have been missed, changed or added. Its small model and the
// Quran reference are packed in the app (www/tilawa/, nothing fetched from tilawa.dev, its usage counts switched off),
// run by onnxruntime-web in its own thread (tilawaworker.js), so the screen never waits on it.
// load() -> { checks, startFreeRecitation() -> { subscribe(fn), onCheck(fn), pushB64(pcm), end() -> mistakes } }.
// checks: false on an app installed before 2.4 (its thread sends no checks), so recite.js offers none.
let worker = null, ready = null, listener = null, checker = null, ended = null;
export function load() {
  ready ??= new Promise((ok, no) => {
    // always the installed app's copy (/js/), never a live update's (live.js): on Android a thread started from the
    // phone's own storage can fetch nothing at all, not even a file beside it, so it could never load its model
    worker = new Worker('/js/tilawaworker.js', { type: 'module' });
    worker.onmessage = ({ data: d }) => {
      if (d.op === 'ready') { api.checks = !!d.checks; ok(api); }
      else if (d.op === 'failed') { no(new Error(d.err)); console.warn('tilawa', d.err); ended?.([]); ended = null; }
      else if (d.op === 'pos') listener?.(d.e);
      else if (d.op === 'chk') checker?.(d.e);
      else if (d.op === 'ended') { ended?.(d.mistakes || []); ended = null; }
    };
    worker.onerror = e => { e.preventDefault?.(); no(new Error(e.message || 'its thread did not start')); };
    worker.postMessage({ op: 'load' });
  });
  ready.catch(() => { ready = null; worker?.terminate(); worker = null; });
  return ready;
}
const api = {
  checks: false,
  startFreeRecitation() {
    worker.postMessage({ op: 'start' });
    return {
      subscribe(fn) { listener = fn; },
      onCheck(fn) { checker = fn; },
      pushB64(b64) { worker.postMessage({ op: 'pcm', b64 }); },
      // the session's confirmed mistakes once the last of the sound is worked ([] from an older thread, at once)
      end() {
        listener = null;
        worker.postMessage({ op: 'end' });
        if (!api.checks) { checker = null; return Promise.resolve([]); }
        return new Promise(res => {
          const t = setTimeout(() => { ended = null; checker = null; res([]); }, 8000);
          ended = m => { clearTimeout(t); checker = null; res(m); };
        });
      },
    };
  },
};
