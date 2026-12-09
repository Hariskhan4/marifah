// The meaning model's own thread (mind.js talks to it): Snowflake Arctic Embed (570 MB) and every text's meaning
// (vec.bin, vec_ar.bin, 84 MB) loaded and run here, so the app's screen and typing never wait on them (on the main
// thread its first load had frozen Ask's box for over 2 s after a start).
// Messages: { n, op: 'load' } | { n, op: 'nearest', text, kind, k } | { n, op: 'scores', text, keys: [[kind, id]...] }
// Answer: { n, ok } or { n, err }.
let ready = null;
function load() {
  ready ||= (async () => {
    const set = name => Promise.all([fetch(`/ai/${name}.json`).then(r => r.json()), fetch(`/ai/${name}.bin`).then(r => r.arrayBuffer())])
      .then(([meta, bin]) => ({ vecs: new Int8Array(bin), kind: meta.kind, id: meta.id, dim: meta.dim })).catch(() => null);
    const [{ pipeline, env }, en, ar] = await Promise.all([import('/vendor/transformers.min.js'), set('vec'), set('vec_ar')]);
    env.allowRemoteModels = false;
    env.allowLocalModels = true;
    env.localModelPath = new URL('/ai/', import.meta.url).href;
    env.backends.onnx.wasm.wasmPaths = new URL('/vendor/', import.meta.url).href;
    env.backends.onnx.wasm.numThreads = 1;
    env.useBrowserCache = false;
    const embed = await pipeline('feature-extraction', 'arctic', { dtype: 'q8', device: 'wasm' });
    return { embed, en, ar };   // the texts' meanings from their English, and from their Arabic (for Arabic questions)
  })();
  ready.catch(() => { ready = null; });
  return ready;
}
const setFor = (m, text) => (/[؀-ۿ]/.test(text) && m.ar) || m.en;
// the question's meaning (unit length), the last few kept: Ask asks the same question's nearest and scores in turn
const asked = new Map();
async function meaningOf(m, text) {
  if (!asked.has(text)) {
    asked.set(text, m.embed('query: ' + text, { pooling: 'cls', normalize: true }).then(o => o.data));
    if (asked.size > 8) asked.delete(asked.keys().next().value);
  }
  return asked.get(text);
}
async function nearest(text, kind, k) {
  const all = await load(), m = setFor(all, text), qv = await meaningOf(all, text);
  const { vecs, dim } = m, n = m.id.length, top = [];
  let floor = -1;
  for (let r = 0; r < n; r++) {
    if (kind && m.kind[r] !== kind) continue;
    let s = 0;
    const o = r * dim;
    for (let j = 0; j < dim; j++) s += qv[j] * vecs[o + j];
    s /= 127;
    if (top.length < k) { top.push([s, r]); if (top.length === k) { top.sort((a, b) => b[0] - a[0]); floor = top[k - 1][0]; } }
    else if (s > floor) {
      let i = k - 1;
      while (i > 0 && top[i - 1][0] < s) { top[i] = top[i - 1]; i--; }
      top[i] = [s, r];
      floor = top[k - 1][0];
    }
  }
  top.sort((a, b) => b[0] - a[0]);
  return top.map(([score, r]) => ({ kind: m.kind[r], id: m.id[r], score }));
}
async function scores(text, keys) {
  const all = await load(), m = setFor(all, text), qv = await meaningOf(all, text);
  m.row ||= new Map(m.id.map((id, r) => [m.kind[r] + id, r]));
  return keys.map(([kind, id]) => {
    const r = m.row.get(kind + id);
    if (r == null) return 0;
    let s = 0;
    for (let j = 0, o = r * m.dim; j < m.dim; j++) s += qv[j] * m.vecs[o + j];
    return s / 127;
  });
}
onmessage = async ({ data: d }) => {
  try {
    const ok = d.op === 'load' ? (await load(), true) : d.op === 'nearest' ? await nearest(d.text, d.kind || '', d.k || 30)
      : await scores(d.text, d.keys);
    postMessage({ n: d.n, ok });
  } catch (e) { postMessage({ n: d.n, err: String(e?.message || e) }); }
};
