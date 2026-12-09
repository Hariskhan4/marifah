// Sync data: what the person keeps (bookmarks and their collections, benefits and their topics, Ask's chats) as one file
// in their own Google Drive, Marifah/data/marifah-data.json, merged with what each phone has.
// The phone's Google account picker and permission (DrivePlugin.java: only drive.file, the files this app makes); the
// Drive REST API from here with that token. Nothing goes anywhere else.
//
// The merge is three-way: each thing has a name that is the same on every phone (a bookmark its kind and key, a
// collection or topic its name, a benefit its topic, text and time, a chat its time), and the phone keeps what each
// was at the last sync (a short fingerprint each, localStorage sync_base). Changed here since: this phone's wins; gone
// here but unchanged there: deleted everywhere; new on either side: kept.
import { q, batch } from './db.js';

const D = () => window.Capacitor?.Plugins?.Drive;
const API = 'https://www.googleapis.com/drive/v3', UP = 'https://www.googleapis.com/upload/drive/v3';
const FILE = 'marifah-data.json';
export const available = () => !!D();
export const account = () => localStorage.getItem('sync_email') || '';
export const lastSync = () => +localStorage.getItem('sync_at') || 0;

// ---- Drive ----
async function token(ask = false) { return (await (ask ? D().connect() : D().token())).token; }
async function api(tok, url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { Authorization: 'Bearer ' + tok, ...(opts.headers || {}) } });
  if (!r.ok) throw new Error(`Drive ${r.status}`);
  return r;
}
async function findOrMake(tok, name, parent, folder) {
  const mime = folder ? " and mimeType='application/vnd.google-apps.folder'" : '';
  const found = await (await api(tok, `${API}/files?q=${encodeURIComponent(`name='${name}' and '${parent}' in parents and trashed=false${mime}`)}&fields=files(id)&spaces=drive`)).json();
  if (found.files?.length) return found.files[0].id;
  if (!folder) return null;
  const made = await (await api(tok, `${API}/files?fields=id`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name, parents: [parent], mimeType: 'application/vnd.google-apps.folder' }) })).json();
  return made.id;
}
async function where(tok) {
  const app = await findOrMake(tok, 'Marifah', 'root', true);
  const data = await findOrMake(tok, 'data', app, true);
  return { data, file: await findOrMake(tok, FILE, data, false) };
}
async function upload(tok, at, body) {
  const text = JSON.stringify(body);
  if (at.file) return api(tok, `${UP}/files/${at.file}?uploadType=media`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: text });
  const meta = { name: FILE, parents: [at.data], mimeType: 'application/json' }, b = 'marifah' + Date.now();
  return api(tok, `${UP}/files?uploadType=multipart`, { method: 'POST', headers: { 'content-type': `multipart/related; boundary=${b}` },
    body: `--${b}\r\ncontent-type: application/json\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\ncontent-type: application/json\r\n\r\n${text}\r\n--${b}--` });
}

// ---- What the phone has, by names the same on every phone ----
async function snapshot() {
  const U = sql => q(sql, [], 'user');
  const [bms, cols, ins, tops, bens, chats, msgs] = await Promise.all([U('SELECT kind, key, made FROM bookmark'),
    U('SELECT id, name, colour, made, grp FROM collection'), U('SELECT kind, key, col FROM bookmark_in'),
    U('SELECT id, name, colour, made FROM topic'), U('SELECT topic, kind, key, points, made FROM benefit'),
    U('SELECT id, title, made, used FROM chat'), U('SELECT chat, who, body, made FROM msg ORDER BY id')]);
  const colName = new Map(cols.map(c => [c.id, c.name])), topName = new Map(tops.map(t => [t.id, t.name]));
  const s = { bm: {}, col: {}, bin: {}, top: {}, ben: {}, chat: {} };
  for (const b of bms) s.bm[`${b.kind}|${b.key}`] = { made: b.made };
  for (const c of cols) s.col[c.name] = { colour: c.colour, made: c.made, grp: c.grp };
  for (const i of ins) if (colName.has(i.col)) s.bin[`${i.kind}|${i.key}|${colName.get(i.col)}`] = 1;
  for (const t of tops) s.top[t.name] = { colour: t.colour, made: t.made };
  for (const b of bens) s.ben[`${topName.get(b.topic) ?? ''}|${b.kind}|${b.key}|${b.made}`] = { points: b.points };
  const byChat = new Map();
  for (const m of msgs) (byChat.get(m.chat) || byChat.set(m.chat, []).get(m.chat)).push([m.who, m.body, m.made]);
  for (const c of chats) s.chat[String(c.made)] = { title: c.title, used: c.used, msgs: byChat.get(c.id) || [] };
  return s;
}

// a short fingerprint of a value (FNV-1a over its JSON)
const fp = v => { const t = JSON.stringify(v); let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };
const KINDS = ['bm', 'col', 'bin', 'top', 'ben', 'chat'];

function merge(mine, theirs, base) {
  const out = {};
  for (const k of KINDS) {
    const L = mine[k] || {}, R = theirs[k] || {}, B = base[k] || {}, o = out[k] = {};
    for (const id of new Set([...Object.keys(L), ...Object.keys(R)])) {
      const l = L[id], r = R[id], b = B[id];
      if (l && r) o[id] = b && fp(l) === b ? r : l;          // changed here since the last sync: this phone's
      else if (l) { if (!(b && fp(l) === b)) o[id] = l; }    // only here: new, or deleted there (unchanged here)
      else if (!(b && fp(r) === b)) o[id] = r;               // only there: new, or deleted here (unchanged there)
    }
  }
  return out;
}
const baseOf = s => Object.fromEntries(KINDS.map(k => [k, Object.fromEntries(Object.entries(s[k] || {}).map(([id, v]) => [id, fp(v)]))]));

// The merged set written into the phone's tables in one transaction (only when it differs from what the phone has);
// rows numbered afresh, so collections, topics and chats are joined by those numbers
async function apply(s) {
  const st = [];
  const go = (sql, args = []) => st.push({ sql, args });
  for (const t of ['bookmark', 'bookmark_in', 'collection', 'topic', 'benefit', 'chat', 'msg']) go(`DELETE FROM ${t}`);
  for (const [id, v] of Object.entries(s.bm)) { const i = id.indexOf('|'); go('INSERT INTO bookmark (kind, key, made) VALUES (?,?,?)', [id.slice(0, i), id.slice(i + 1), v.made]); }
  const colId = new Map();
  Object.entries(s.col).sort((a, b) => a[1].made - b[1].made).forEach(([name, v], i) => {
    colId.set(name, i + 1);
    go('INSERT INTO collection (id, name, colour, made, grp) VALUES (?,?,?,?,?)', [i + 1, name, v.colour, v.made, v.grp ?? null]);
  });
  for (const id of Object.keys(s.bin)) {
    const a = id.indexOf('|'), z = id.lastIndexOf('|'), col = colId.get(id.slice(z + 1));
    if (col) go('INSERT OR IGNORE INTO bookmark_in (kind, key, col) VALUES (?,?,?)', [id.slice(0, a), id.slice(a + 1, z), col]);
  }
  const topId = new Map();
  Object.entries(s.top).sort((a, b) => a[1].made - b[1].made).forEach(([name, v], i) => {
    topId.set(name, i + 1);
    go('INSERT INTO topic (id, name, colour, made) VALUES (?,?,?,?)', [i + 1, name, v.colour, v.made]);
  });
  for (const [id, v] of Object.entries(s.ben)) {
    const p = id.split('|'), made = +p.pop(), key = p.slice(2).join('|');
    go('INSERT INTO benefit (topic, kind, key, points, made) VALUES (?,?,?,?,?)', [topId.get(p[0]) ?? null, p[1], key, v.points, made]);
  }
  Object.entries(s.chat).sort((a, b) => a[0] - b[0]).forEach(([made, v], i) => {
    go('INSERT INTO chat (id, title, made, used) VALUES (?,?,?,?)', [i + 1, v.title, +made, v.used]);
    for (const [who, body, m] of v.msgs) go('INSERT INTO msg (chat, who, body, made) VALUES (?,?,?,?)', [i + 1, who, body, m]);
  });
  await batch(st);
}

// ---- The steps the Settings row uses ----
let busy = null;
/** Once: the account picker, the permission, the folder; then the first sync. Returns the account's email. */
export async function connect() {
  const tok = await token(true);
  const me = await (await api(tok, `${API}/about?fields=user(emailAddress)`)).json();
  localStorage.setItem('sync_email', me.user?.emailAddress || '');
  localStorage.removeItem('sync_base');   // a new account: nothing it had is taken as deleted here
  await syncNow();
  return account();
}

/** Merge with Drive now. Returns 'same' (nothing changed here), 'took' (the phone took changes) or throws. */
export function syncNow() {
  if (!account() || !available()) return Promise.resolve('off');
  return busy ||= (async () => {
    try {
      const tok = await token();
      const at = await where(tok);
      const theirs = at.file ? await (await api(tok, `${API}/files/${at.file}?alt=media`)).json() : {};
      const base = JSON.parse(localStorage.getItem('sync_base') || '{}');
      const mine = await snapshot(), out = merge(mine, theirs.data || {}, base);
      const took = fp(out) !== fp(mine);
      if (took) await apply(out);
      if (!at.file || fp(out) !== fp(theirs.data || {})) await upload(tok, at, { app: 'Marifah', v: 1, at: Date.now(), data: out });
      localStorage.setItem('sync_base', JSON.stringify(baseOf(out)));
      localStorage.setItem('sync_at', String(Date.now()));
      if (took) dispatchEvent(new Event('synced'));
      return took ? 'took' : 'same';
    } finally { busy = null; }
  })();
}

/** Stops syncing on this phone and takes the permission back; what is in Drive and on the phone stays. */
export async function disconnect() {
  await D()?.disconnect({ email: account() }).catch(() => {});
  for (const k of ['sync_email', 'sync_base', 'sync_at']) localStorage.removeItem(k);
}

// After a change, once things are quiet (20 s), and when the app comes back to the front
let soon = 0;
export function changed() {
  if (!account()) return;
  clearTimeout(soon);
  soon = setTimeout(() => syncNow().catch(() => {}), 20000);
}
addEventListener('userwrite', changed);
export function startSync() {
  if (!account()) return;
  syncNow().catch(() => {});
  window.Capacitor?.Plugins?.App?.addListener('resume', () => syncNow().catch(() => {}));
}
