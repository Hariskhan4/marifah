// The databases. On the phone our Android plugin (DbPlugin.java) answers; in a PC browser devserve.py does.
// q() gives rows as objects; book data is read only, the user's own (bookmarks, benefits) goes to db 'user'.

const native = window.Capacitor?.isNativePlatform?.();
const plugin = native ? window.Capacitor.Plugins.Db : null;

async function call(op, body) {
  if (plugin) return plugin[op](body);
  const r = await fetch('/db/' + op, { method: 'POST', body: JSON.stringify(body) });
  const out = await r.json();
  if (out.error) throw new Error(out.error);
  return out;
}

export async function open() {
  if (plugin) await plugin.open();
}

export async function q(sql, args = [], db = 'book') {
  const { cols, rows } = await call('query', { sql, args, db });
  const tagged = db === 'book' ? cols.map(c => UNTAG.has(c)) : [];
  return rows.map(r => Object.fromEntries(cols.map((c, i) => [c, tagged[i] && typeof r[i] === 'string' && r[i].includes('<') ? untag(r[i]) : r[i]])));
}

// Some books' Arabic came from websites with their markup still in it (Riyad as-Salihin, Musnad Ahmad, Bulugh al-Maram,
// Hisn al-Muslim, the Forties...: 690 hadith): a verse link <a href="javascript:openquran(4,105,105)"><c_q1>{...}</c_q1></a>,
// a note <a href="javascript:opencomment('...')">(22)</a>, footnote numbers <sup>1</sup>, <p>, <br>, <span>. Taken off as
// the text is read (so a live update mends phones that have the old database): a note's own words kept, in brackets,
// where its number was; a footnote number dropped (its note is not in the text); a paragraph or line break a new line.
const UNTAG = new Set(['ar', 'isnad', 'matn']);
export function untag(t) {
  return t
    .replace(/<a\s+href="javascript:opencomment\('([\s\S]*?)'\)"\s*>[\s\S]*?<\/a>/gi, (m, c) => ` [${c.replace(/[\s‏]+/g, ' ').trim()}]`)
    .replace(/\s*>\s*(?=<sup>)/g, ' ')   // a broken tag's end left before a footnote (Bulugh 373)
    .replace(/<sup>[\s\S]*?<\/sup>/gi, '')
    .replace(/<br\s*\/?>|<\/?p\s*>/gi, '\n')
    .replace(/<\/?[a-z_][\w-]*(?:\s[^<>]*)?>/gi, '')
    .replace(/[ \t]*\n[\s‏]*/g, '\n')
    .trim();
}

export async function one(sql, args = [], db = 'book') {
  return (await q(sql, args, db))[0];
}

export function run(sql, args = []) {
  const p = call('run', { sql, args });
  dispatchEvent(new Event('userwrite'));   // Sync data syncs a little after a change (sync.js)
  return p;
}

/** Statements on the user database all at once, all or none (Sync data's merge). */
export function batch(items) {
  return call('batch', { items });
}

// The user's tables, made on the first start
export async function setupUser() {
  for (const sql of [
    `CREATE TABLE IF NOT EXISTS bookmark (kind TEXT, key TEXT, made INTEGER, PRIMARY KEY (kind, key))`,
    `CREATE TABLE IF NOT EXISTS topic (id INTEGER PRIMARY KEY, name TEXT, colour TEXT, made INTEGER)`,
    `CREATE TABLE IF NOT EXISTS benefit (id INTEGER PRIMARY KEY, topic INTEGER, kind TEXT, key TEXT, points TEXT, made INTEGER)`,
    `CREATE TABLE IF NOT EXISTS collection (id INTEGER PRIMARY KEY, name TEXT, colour TEXT, made INTEGER)`,
    `CREATE TABLE IF NOT EXISTS chat (id INTEGER PRIMARY KEY, title TEXT, made INTEGER, used INTEGER)`,
    `CREATE TABLE IF NOT EXISTS msg (id INTEGER PRIMARY KEY, chat INTEGER, who TEXT, body TEXT, made INTEGER)`,
  ]) await run(sql);
  // added later: which collection a bookmark is in (none: plain Bookmarks)
  const cols = await q('PRAGMA table_info(bookmark)', [], 'user');
  if (!cols.some(c => c.name === 'col')) await run('ALTER TABLE bookmark ADD COLUMN col INTEGER');
  // added later still: a bookmark in any number of collections (bookmark_in), collections under headings (grp).
  // bookmark.col, one collection each, is kept but no longer used: what it held is copied over once.
  await run('CREATE TABLE IF NOT EXISTS bookmark_in (kind TEXT, key TEXT, col INTEGER, PRIMARY KEY (kind, key, col))');
  const cc = await q('PRAGMA table_info(collection)', [], 'user');
  if (!cc.some(c => c.name === 'grp')) {
    await run('ALTER TABLE collection ADD COLUMN grp TEXT');
    await run('INSERT OR IGNORE INTO bookmark_in SELECT kind, key, col FROM bookmark WHERE col IS NOT NULL');
  }
}

// Arabic as search sees it: marks off, alif / ya / ta marbuta unified (as data/build_db.py plain() does)
export function plain(s) {
  return (s || '')
    .replace(/[ؐ-ًؚ-ٰٟۖ-ۭـ]/g, '')
    .replace(/[آأإٱ]/g, 'ا')
    .replace(/[ىئ]/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/[^\p{L}\p{N}_]+/gu, ' ')
    .toLowerCase().trim();
}
