// A new version: the app asks GitHub for the latest release of Hariskhan4/marifah (at most every 6 hours, when online)
// and, when it is newer than this one, offers it: what's new and a Download button (the release page, in the browser,
// where the app file is). "Later" waits 3 days for that version. A release whose notes have the word [required] (a
// mistake that must not stay on phones) cannot be put off. Nothing is sent but the request for the release.
import { sheet, closeSheet, esc } from './ui.js';

const LATEST = 'https://api.github.com/repos/Hariskhan4/marifah/releases/latest';
const newer = (a, b) => {   // is version a newer than b ("1.2.0" vs "1.1.9")
  const x = a.replace(/^v/, '').split('.').map(Number), y = b.replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};

// The iPhone app is updated by the App Store, never from here (Apple refuses apps that offer other downloads).
export const IOS = window.Capacitor?.getPlatform?.() === 'ios';

export async function checkUpdate(force = false) {
  if (IOS) return 'off';
  const info = await window.Capacitor?.Plugins?.App?.getInfo?.().catch(() => null);
  if (!info?.version || !navigator.onLine) return 'off';
  const last = +localStorage.getItem('upd_asked') || 0;
  if (!force && Date.now() - last < 6 * 3600e3) return 'wait';
  localStorage.setItem('upd_asked', String(Date.now()));
  const r = await fetch(LATEST, { headers: { Accept: 'application/vnd.github+json' } }).catch(() => null);
  if (!r?.ok) return 'off';
  const rel = await r.json();
  const tag = rel.tag_name || '';
  if (!tag || !newer(tag, info.version)) return 'same';
  const required = /\[required\]/i.test(rel.body || '');
  const later = JSON.parse(localStorage.getItem('upd_later') || '{}');
  if (!force && !required && later.v === tag && Date.now() - later.t < 3 * 864e5) return 'later';
  const notes = (rel.body || '').replace(/\[required\]/ig, '').trim().split('\n').map(l => l.replace(/^[-*]\s*/, '').trim()).filter(Boolean).slice(0, 8);
  const box = sheet(`<h3 style="margin:4px 0 4px">${required ? 'Please update Marifah' : 'A new Marifah is ready'}</h3>
    <div class="tnote">Version ${esc(tag.replace(/^v/, ''))} (you have ${esc(info.version)}).${required ? ' This version fixes a mistake, so please update before going on.' : ''}</div>
    ${notes.length ? `<ul class="updnotes">${notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
    <div class="tnote">Download it, open the file and tap Update: your bookmarks, benefits and chats stay.</div>
    <div class="bar2" style="padding:0;margin-top:14px">${required ? '' : '<button class="btn" data-later>Later</button>'}
      <a class="btn gold" data-get href="${esc((rel.assets || []).find(x => /\.apk$/.test(x.name))?.browser_download_url || 'https://hariskhan4.github.io/marifah/#android')}" target="_blank" rel="noopener">Download</a></div>`);
  box.onBack = () => required;   // the back button does not shut a required one
  // shut by a tap outside or a drag: a required one comes back
  if (required) { const keep = setInterval(() => { if (!box.isConnected) { clearInterval(keep); checkUpdate(true); } }, 800); }
  box.querySelector('[data-later]')?.addEventListener('click', () => {
    localStorage.setItem('upd_later', JSON.stringify({ v: tag, t: Date.now() }));
    closeSheet(true);
  });
  return 'shown';
}
