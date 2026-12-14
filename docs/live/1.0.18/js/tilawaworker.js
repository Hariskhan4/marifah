// Tilawa's own thread (tilawa.js talks to it): its model (25 MB), the Quran reference (8.5 MB) and every piece of
// sound it hears are worked here, so the screen never waits on them (on the main thread its load froze the Quran
// list for almost 4 s). Messages in: { op: 'load' } | { op: 'start' } | { op: 'pcm', b64 } (16-bit, 16 kHz) | { op: 'end' }
// Out: { op: 'ready', checks } | { op: 'failed', err } | { op: 'pos', e } (a position event, only what recite.js reads)
// | { op: 'chk', e } (Tilawa 2.4's checker: a possible mistake, suspected, then confirmed, resolved or uncertain)
// | { op: 'ended', mistakes } (the session over: its confirmed mistakes).
// Tilawa 2.4, v3 lite model. Its anonymous usage counts to tilawa.dev are switched off (telemetry: false).
const base = new URL('/tilawa/', import.meta.url).href;
let tilawa = null, sess = null;
async function load() {
  if (tilawa) return;
  const { createTilawa } = await import('/vendor/tilawa.js');
  tilawa = await createTilawa({ tier: 'lite', assetBase: base, wasmPaths: base + 'runtime/ort/1.31.1/', threads: 1, telemetry: false });
}
const toFloat = b64 => {
  const b = atob(b64), n = b.length >> 1, f = new Float32Array(n);
  for (let i = 0; i < n; i++) { let v = b.charCodeAt(2 * i) | (b.charCodeAt(2 * i + 1) << 8); if (v > 32767) v -= 65536; f[i] = v / 32768; }
  return f;
};
const chk = e => ({ id: e.id, timeMs: e.timeMs, state: e.state, errorClass: e.errorClass, confidence: e.confidence, due: !!e.due,
  location: { surah: e.location.surah, ayah: e.location.ayah, word: e.location.word }, expected: e.expected || '', observed: e.observed || '' });
// one piece at a time, in order (pushAudio is async)
let chain = Promise.resolve();
onmessage = ({ data: d }) => {
  chain = chain.then(async () => {
    try {
      if (d.op === 'load') { await load(); postMessage({ op: 'ready', checks: (tilawa.capabilities?.supported || []).length > 0 }); }
      else if (d.op === 'start') {
        await load();
        sess = tilawa.startFreeRecitation();
        sess.subscribe(e => {
          if (e.type === 'checker') { postMessage({ op: 'chk', e: chk(e) }); return; }
          if (e.type !== 'position' || !e.observed?.length) return;
          postMessage({ op: 'pos', e: { type: e.type, timeMs: e.timeMs, state: e.state,
            observed: e.observed.slice(0, 12).map(o => ({ word: { surah: o.word.surah, ayah: o.word.ayah, word: o.word.word }, confidence: o.confidence })) } });
        });
      } else if (d.op === 'pcm' && sess) await sess.pushAudio(toFloat(d.b64), 16000);
      else if (d.op === 'end' && sess) {
        const s = sess; sess = null;
        await s.end();
        postMessage({ op: 'ended', mistakes: s.mistakes().map(chk) });
      }
    } catch (err) { postMessage({ op: 'failed', err: String(err?.message || err) }); }
  });
};
