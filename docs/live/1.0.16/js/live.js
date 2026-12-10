// Live updates: a newer copy of the app's code (js/ and css/, about half a megabyte; the two threads, tilawaworker.js and
// mindworker.js, always start from the installed app: see tilawa.js) is fetched from the download page
// (hariskhan4.github.io/marifah/live/, made by tools/live.py) and kept on the phone; index.html starts from it at the next
// open. The rest (the models in ai/ and tilawa/, vendor/, fonts, the books' database, the native parts) stays in the
// installed app: a change there needs a new APK or App Store build. Nothing is sent but the requests for the files.
//
// latest.json: { version, files: [{ p: 'js/ask.js', h: sha-256 }], min: { android, ios } } (min = the oldest app build
// that can run it). A copy that does not start twice running is dropped by index.html, and the built-in one is used.

export const WEB = '1.0.16';   // this copy's version (tools/live.py writes it, and BUILT in index.html)
const SITE = 'https://hariskhan4.github.io/marifah/live/';
const P = window.Capacitor?.Plugins || {};
const NATIVE = !!window.Capacitor?.isNativePlatform?.();

const newer = (a, b) => {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

// this copy started: index.html counts the starts that never got here
export function started() {
  localStorage.setItem('live_try', '0');
}

// the version running now (shown in Settings): tools/live.py writes WEB into each copy
export const running = () => WEB;

let busy = false;
// asks for a newer copy (at most every 3 hours unless forced) and keeps it for the next open; 'new' when one was kept
// onStep(done, of): told as the new copy's files come (Settings shows it)
export async function checkLive(force = false, onStep = () => {}) {
  if (busy) return 'busy';   // already asking (at the app's start, or a tap before)
  if (!NATIVE || !navigator.onLine || !P.Filesystem) return 'off';
  const last = +localStorage.getItem('live_asked') || 0;
  if (!force && Date.now() - last < 3 * 3600e3) return 'wait';
  busy = true;
  try {
    const r = await fetch(SITE + 'latest.json?t=' + Date.now(), { cache: 'no-store' })   // past GitHub's 10-minute cache.catch(() => null);
    if (!r?.ok) return 'off';
    const latest = await r.json();
    // counted as asked only once the list came; a copy that failed to come (a file missing or changed) is asked for again
    // at the next open, not 3 hours later
    localStorage.setItem('live_asked', String(Date.now()));
    if (latest.version === localStorage.getItem('live_bad')) return 'same';   // it failed to start here
    const next = JSON.parse(localStorage.getItem('live_on') || 'null');
    if (!newer(latest.version, next && newer(next.v, WEB) ? next.v : WEB)) return 'same';
    const info = await P.App?.getInfo?.().catch(() => null);
    const platform = window.Capacitor.getPlatform();
    if ((+info?.build || 0) < (+latest.min?.[platform] || 0)) return 'store';   // needs a newer app first
    const dir = `live/${latest.version}`;
    let got = 0;
    onStep(0, latest.files.length);
    for (const f of latest.files) {
      const res = await fetch(`${SITE}${latest.version}/${f.p}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('missing ' + f.p);
      const buf = await res.arrayBuffer();
      if (hex(await crypto.subtle.digest('SHA-256', buf)) !== f.h) throw new Error('changed ' + f.p);
      await P.Filesystem.writeFile({ path: `${dir}/${f.p}`, data: new TextDecoder().decode(buf), directory: 'DATA', encoding: 'utf8', recursive: true });
      onStep(++got, latest.files.length);
    }
    const { uri } = await P.Filesystem.getUri({ path: dir, directory: 'DATA' });
    localStorage.setItem('live_on', JSON.stringify({ v: latest.version, dir: uri }));
    localStorage.setItem('live_try', '0');
    return 'new';
  } catch {
    localStorage.removeItem('live_asked');
    return 'off';
  } finally {
    busy = false;
  }
}

// copies no longer used are deleted (the one running and the one waiting stay)
async function tidy() {
  if (!NATIVE || !P.Filesystem) return;
  const keep = new Set([JSON.parse(localStorage.getItem('live_on') || '{}').v, running()]);
  const { files } = await P.Filesystem.readdir({ path: 'live', directory: 'DATA' }).catch(() => ({ files: [] }));
  for (const f of files) if (!keep.has(f.name)) await P.Filesystem.rmdir({ path: `live/${f.name}`, directory: 'DATA', recursive: true }).catch(() => {});
}

if (NATIVE) {
  started();
  setTimeout(() => { checkLive().then(tidy).catch(() => {}); }, 4000);
  // and on coming back to the app
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkLive().catch(() => {}); });
}
