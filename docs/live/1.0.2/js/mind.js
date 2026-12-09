// Search by meaning: a question turned into numbers by Snowflake Arctic Embed L v2 (1024 numbers, on the phone, no internet), compared
// with the numbers of every hadith and verse worked out beforehand (data/tools/embed.py -> ai/vec.bin, vec.json).
// Arabic questions find English texts too. All of it runs in its own thread (mindworker.js), loaded the first time Ask
// opens (about 2 s), then kept; the screen never waits on it.
let worker = null, n = 0;
const waiting = new Map();
function ask(msg) {
  if (!worker) {
    worker = new Worker(new URL('./mindworker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data: d }) => { const w = waiting.get(d.n); waiting.delete(d.n); if (w) d.err ? w[1](new Error(d.err)) : w[0](d.ok); };
    worker.onerror = e => { for (const [, w] of waiting) w[1](new Error(e.message || 'meaning model')); waiting.clear(); worker = null; };
  }
  return new Promise((ok, no) => { waiting.set(++n, [ok, no]); worker.postMessage({ n, ...msg }); });
}

let ready = null;
export function loadMind() {
  ready ||= ask({ op: 'load' });
  ready.catch(() => { ready = null; });
  return ready;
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
