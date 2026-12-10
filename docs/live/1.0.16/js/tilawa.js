// Tilawa (github.com/yazinsai/tilawa; code MIT, model CC BY 4.0, Tanzil's text): a streaming Quran recitation model
// that follows word by word. Its small model and the Quran reference are packed in the app (www/tilawa/, nothing fetched
// from tilawa.dev), run by onnxruntime-web in its own thread (tilawaworker.js), so the screen never waits on it.
// load() -> { startFreeRecitation() -> { subscribe(fn), pushB64(pcm), end() } }, as recite.js uses it.
let worker = null, ready = null, listener = null;
export function load() {
  ready ??= new Promise((ok, no) => {
    // always the installed app's copy (/js/), never a live update's (live.js): on Android a thread started from the
    // phone's own storage can fetch nothing at all, not even a file beside it, so it could never load its model
    worker = new Worker('/js/tilawaworker.js', { type: 'module' });
    worker.onmessage = ({ data: d }) => {
      if (d.op === 'ready') ok(api);
      else if (d.op === 'failed') { no(new Error(d.err)); console.warn('tilawa', d.err); }
      else if (d.op === 'pos') listener?.(d.e);
    };
    worker.onerror = e => { e.preventDefault?.(); no(new Error(e.message || 'its thread did not start')); };
    worker.postMessage({ op: 'load' });
  });
  ready.catch(() => { ready = null; worker?.terminate(); worker = null; });
  return ready;
}
const api = {
  startFreeRecitation() {
    worker.postMessage({ op: 'start' });
    return {
      subscribe(fn) { listener = fn; },
      pushB64(b64) { worker.postMessage({ op: 'pcm', b64 }); },
      end() { listener = null; worker.postMessage({ op: 'end' }); return Promise.resolve(); },
    };
  },
};
