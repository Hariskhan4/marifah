// Ask: a question in your own words, answered only with what is in the books. It works out what is asked (a topic in
// the hadith or the Quran, a word's root, a narrator, a reference such as Bukhari 1 or 2:255) and shows what it found,
// best first. It never writes a hadith or a verse, never grades one and never gives a ruling.
// understand() reads the question; find() looks it up; say() draws the reply. A model on the phone can later take
// understand()'s place and nothing else changes. Chats are kept in the user database (chat, msg).
import { q, one, run, plain } from './db.js';
import { el, esc, icon, num, hno, screen, push, toast, sheet, closeSheet } from './ui.js';
import { ownKey } from './ownkey.js';
import { keyHowScreen } from './legal.js';
import { SURAHS, bookName, gradePill, rootLatin, rootSpaced, termsIn, termChips, gradeClass } from './data.js';
import { readWords, markerOf, marked, distance, searchScreen } from './search.js';
import { scorer, nearest, loadMind, mindReady, mindCard } from './mind.js';
import { canWrite, write, warmUp, fitToShow } from './llm.js';
import { narrFix, withIbnHajar, markOf, MARKS } from './narrfix.js';

const AR = /[؀-ۿ]/;

// ---------------------------------------------------------------- understand
const BOOK_WORDS = [['bukhari', /bukh?ari/], ['muslim', /muslim/], ['abudawud', /ab[ui] ?da[wv]u?d/], ['tirmidhi', /tirmid?h?i/],
  ['nasai', /nasa'?i/], ['ibnmajah', /(ibn ?)?majah?/], ['malik', /muwatt?a'?(?: (?:imam )?malik)?/], ['nawawi', /nawawi'?s?(?: forty| 40)?/],
  ['qudsi', /(?:hadith )?qudsi/], ['dehlawi', /dehlawi|waliullah|wali ?ullah/]];
const STOP = new Set(('a an the of on about regarding concerning for to in at by with from is are was were be been do does did what which who whom '
  + 'whose how why when where any some me my i you your we us our please tell show find give get want need know can could would should '
  + 'there their it its this that these those and or but if so as hadith hadiths ahadith narration narrations narrated sunnah prophet '
  + 'prophets messenger muhammad pbuh saw said say says saying sayings related relating mention mentions mentioned talk talks talking '
  + 'quran qur an verse verses ayah ayat aya ayahs surah sura which one ones all every something anything let lets look search '
  + 'haram halal allowed permissible permitted forbidden ruling fatwa ok okay sinful makruh islam islamic muslims').split(' '));
const STOP_AR = new Set(('ما ماذا من في على عن الى إلى هل كيف لماذا متى اين أين هو هي هذا هذه ذلك التي الذي ان أن إن او أو و ثم '
  + 'كان يكون عند مع كل بعض لا لم لن قد حديث احاديث أحاديث الحديث اية آية ايات آيات القران القرآن سورة النبي الرسول قال عن').split(' ').map(plain));
const SAME = [['prayer', 'prayers', 'salah', 'salat', 'pray'], ['charity', 'sadaqah', 'sadaqa', 'alms'], ['fasting', 'fast', 'sawm', 'siyam'],
  ['pilgrimage', 'hajj'], ['paradise', 'jannah', 'garden'], ['hell', 'fire', 'jahannam'], ['patience', 'patient', 'sabr'],
  ['parents', 'mother', 'father'], ['knowledge', 'ilm'], ['intention', 'intentions', 'niyyah'], ['smile', 'smiling'],
  ['backbiting', 'gheebah', 'ghibah'], ['repentance', 'repent', 'tawbah'], ['supplication', 'dua', 'invocation'], ['remembrance', 'dhikr'],
  ['honesty', 'truthfulness', 'truth'], ['lying', 'lie', 'lies'], ['kindness', 'kind', 'gentle', 'gentleness'], ['anger', 'angry'],
  ['deeds', 'deed', 'actions', 'action', 'works'], ['wealth', 'money', 'riches', 'property'], ['marriage', 'marry', 'wife', 'husband', 'nikah'],
  ['death', 'die', 'dying', 'grave'], ['mercy', 'merciful', 'compassion'], ['forgiveness', 'forgive', 'pardon'], ['envy', 'jealousy', 'hasad'],
  ['pride', 'arrogance', 'arrogant'], ['modesty', 'haya', 'shyness'], ['manners', 'character', 'akhlaq'], ['ablution', 'wudu', 'wudhu'],
  ['neighbour', 'neighbor', 'neighbours', 'neighbors'], ['orphan', 'orphans'], ['zakat', 'zakah'], ['friday', 'jumuah', 'jumu']];
const RULING = /\b(haram|halal|allowed|permissible|permitted|forbidden|ruling|fatwa|is it ok|is it okay|can i|am i allowed|sinful|makruh)\b/i;

function stem(w) {
  if (w.length > 5 && w.endsWith('ing')) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 4 && (w.endsWith('es') || w.endsWith('ed'))) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

/** The topic of a question as search groups: each word asked, with its other forms and words for the same thing. */
async function topicOf(text) {
  const ar = AR.test(text);
  const raw = plain(text).split(' ').filter(w => w && (ar ? w.length > 1 && !STOP_AR.has(w) : !STOP.has(w) && w.length > 1));
  if (!raw.length) return { col: ar ? 'ar' : 'en', groups: [], words: [] };
  const read = await readWords(raw.join(' '));
  const groups = read.map(x => {
    const alts = new Set();
    for (const a of x.as) {
      if (ar) { alts.add(a); alts.add(a.startsWith('ال') ? a.slice(2) : 'ال' + a); continue; }
      alts.add(stem(a));
      for (const set of SAME) if (set.includes(a) || set.includes(stem(a))) set.forEach(s => alts.add(stem(s)));
    }
    return { typed: x.typed, as: [...alts].filter(a => a.length > 1), fixed: x.fixed, shown: x.as };
  });
  return { col: ar ? 'ar' : 'en', groups, words: read };
}

// Short surahs the hadith books call by their opening words (English and Arabic texts alike)
const SURAH_SAID = { ikhlas: 'Qul Huwa Allahu Ahad', ikhlaas: 'Qul Huwa Allahu Ahad', tawhid: 'Qul Huwa Allahu Ahad',
  kafirun: 'Qul ya ayyuhal kafirun', kafiroon: 'Qul ya ayyuhal kafirun', falaq: "Qul a'udhu bi rabbil falaq",
  nas: "Qul a'udhu bi rabbin nas", naas: "Qul a'udhu bi rabbin nas", fatiha: 'Umm al-Quran, the Opening of the Book',
  fatihah: 'Umm al-Quran, the Opening of the Book' };
const SURAH_SAID_RE = /\b(?:surah|sura|surat)\s+(?:a[lnstr]h?[- ]?)?([a-z']+)/gi;

/** What is asked: { kind, ... } from the words alone. */
export async function understand(text) {
  const t = text.trim(), low = t.toLowerCase();
  if (/^(as+alam|salam|assalamu|hi|hello|hey|salaam)\b/.test(low) && t.length < 40) return { kind: 'hello' };
  if (/^(thanks?|thank you|jazak|jzk|shukran|ok|okay|great|nice)\b/.test(low) && t.length < 40) return { kind: 'thanks' };
  const mine = await mineAsked(t);
  if (mine) return mine;
  for (const [id, re] of BOOK_WORDS) {
    const m = low.match(new RegExp(re.source + String.raw`\D{0,8}?(\d{1,5})\b`));
    if (m) return { kind: 'ref', book: id, n: +m[m.length - 1] };
  }
  const vr = low.match(/\b(\d{1,3})\s*[:.]\s*(\d{1,3})\b/);
  if (vr && +vr[1] >= 1 && +vr[1] <= 114 && +vr[2] >= 1 && +vr[2] <= SURAHS[+vr[1]].ayahs) return { kind: 'verse', s: +vr[1], a: +vr[2] };
  const sm = low.match(/\b(?:surah|sura|surat)\s+([a-z'\- ]{2,30}|\d{1,3})/);
  if (sm) {
    const s = surahNamed(sm[1]);
    // only "surah kahf" or "open surah kahf": "hadith about a man who loved surah ikhlas" is a question about it
    const own = new Set(['surah', 'sura', 'surat', 'al', 'an', 'at', 'as', 'ar', 'ash', 'open', 'show', 'read', 'go', 'to', 'me', 'please', 'the',
      'recite', 'play', ...(s ? plain(SURAHS[s].name.toLowerCase()).split(/[\s-]+/) : [])]);
    const rest = low.replace(/[^a-z0-9' -]/g, ' ').split(/[\s-]+/).filter(w => w && !own.has(w) && !own.has(w.replace(/^al-?/, '')));
    if (s && rest.length <= 1) return { kind: 'surah', s };
  }
  const wantsRoot = /\broots?\b|\bmeaning of\b|\bwhat does .{1,30} mean\b|\bmeans?\b|\bhow (many|often)\b|\bword for\b|\barabic (word )?for\b|\boccur|\bcount\b|\bderived\b/.test(low);
  const arWords = (t.match(/[؀-ۿ]+/g) || []);
  if (wantsRoot || (arWords.length === 1 && t.replace(/[؀-ۿً-ٟ\s?؟.!]/g, '').length < 3)) {
    const w = await wordAsked(t, arWords);
    if (w) return { kind: 'root', ...w };
  }
  const who = low.match(/\b(?:who (?:is|was)|narrator|companion|tell me about|biography of|about)\s+(.{2,40}?)[?.!]*$/);
  // "hadith about patience" is a topic, not a narrator called "patience"
  const topicAsk = /\b(hadiths?|verses?|ayah|ayat|quran|qur'?an|narrations?)\s+(about|on|regarding)\b/.test(low);
  const nar = topicAsk ? null : await narratorNamed(who ? who[1] : low.replace(/[?.!]/g, ''), !!who);
  if (nar) return { kind: 'narrator', id: nar };
  const book = bookIn(low);   // "hadith in Muslim about anger": only that book, its name not searched
  // an Arabic word in an English question ("hadith about تقوى"): asked as its meaning in the Quran ("piety"), so the
  // whole question is searched in English
  let tt = t, said = '';
  // a surah named the way the hadith books name it: they say "Qul Huwa Allahu Ahad", not "Surah al-Ikhlas" (whose name
  // alone reads as sincerity)
  tt = tt.replace(SURAH_SAID_RE, (m, n) => { const w = SURAH_SAID[n.toLowerCase().replace(/[^a-z]/g, '')]; if (!w) return m; said += `${m.trim()}: the books say "${w}". `; return `${m} ${w}`; });
  if (arWords.length && /[a-z]{3}/i.test(t)) {
    for (const w0 of arWords) {
      const w = await wordAsked(w0, [w0]);
      const g = w?.lemma && await q('SELECT en, count(*) AS k FROM word WHERE lemma=? GROUP BY en ORDER BY k DESC LIMIT 6', [w.lemma]);
      const en = [...new Set((g || []).map(r => r.en.toLowerCase().replace(/[()\[\]]/g, '').replace(/^(the|a|an|of|and|so|then|to|in|is|are|those who|who|you|they|he|we|your|their|his) /g, '').trim())
        .filter(x => x && x.split(' ').length <= 2))].slice(0, 2);
      if (en.length) { tt = tt.replace(w0, en.join(' ')); said += `${w0} = ${en.join(', ')}. `; }
    }
  }
  if (book) for (const [, re] of BOOK_WORDS) tt = tt.replace(new RegExp(String.raw`\b(?:${re.source})\b`, 'gi'), ' ');
  const topic = await topicOf(tt);
  if (!topic.groups.length && t.split(/\s+/).length < 3) return { kind: 'unclear' };
  // "hadith" or "narration" said outright wins: "a hadith about a man who recited a surah" is a hadith, not a verse
  const where = /\b(hadiths?|ahadith|narrations?)\b/.test(low) || /حديث/.test(t) ? 'hadith'
    // a surah named is not by itself the Quran: "virtue of surah kahf" is answered by hadith, so both are searched
    : /\b(verse|verses|ayah|ayat|aya|quran|qur'?an)\b/.test(low) || /آية|القرآن/.test(t) ? 'quran'
    : /\b(sunnah|prophet|messenger|said)\b/.test(low) ? 'hadith' : 'both';
  return { kind: 'topic', where, topic, book, ruling: RULING.test(low), text: said ? tt : '', said };
}

function surahNamed(s) {
  s = s.trim();
  if (/^\d+$/.test(s)) return +s >= 1 && +s <= 114 ? +s : null;
  const key = x => x.toLowerCase().replace(/^(al|an|ar|as|at|ad|adh|ash|az|aal)[ -]/, '').replace(/[^a-z]/g, '');
  const k = key(s);
  let best = null, bd = 3;
  for (const r of SURAHS) {
    if (!r) continue;
    for (const name of [r.name, r.meaning]) {
      const d = distance(k, key(name), 2);
      if (d < bd) { bd = d; best = r.n; }
    }
  }
  return best;
}

/** The word a question asks about: an Arabic word (any form, with or without al-, wa-, bi-…), else an English
 *  meaning, to its root and dictionary form. */
async function wordAsked(t, arWords) {
  for (const w0 of arWords) {
    const w = plain(w0);
    const tries = [w];
    for (const p of ['و', 'ف']) if (w.startsWith(p)) tries.push(w.slice(1));
    for (const x of [...tries]) for (const p of ['ب', 'ل', 'ك']) if (x.startsWith(p)) tries.push(x.slice(1));
    for (const x of [...tries]) if (x.startsWith('ال')) tries.push(x.slice(2));
    for (const x of tries) {
      const f = await one('SELECT root, lemma FROM wform WHERE w=?', [x]);
      if (f) return { word: w0, root: f.root, lemma: f.lemma };
    }
  }
  const m = t.toLowerCase().match(/(?:root of|meaning of|word for|arabic for|arabic word for|does)\s+(?:the\s+)?(?:word\s+)?["']?([a-z]{3,20})/)
    || t.toLowerCase().match(/how (?:many|often)\s+(?:times\s+)?(?:is|does|do|are)?\s*(?:the\s+)?(?:word\s+)?["']?([a-z]{3,20})/);
  if (!m) return null;
  const en = m[1];
  const r = await one(`SELECT root, lemma, count(*) AS k FROM word WHERE root IS NOT NULL AND (' ' || lower(en) || ' ') LIKE ? GROUP BY root ORDER BY k DESC LIMIT 1`, [`% ${en}%`]);
  return r ? { word: en, root: r.root, lemma: r.lemma, english: true } : null;
}

let NAMES = null;   // English names of narrators, kept after the first question
async function narratorNamed(text, asked) {
  const key = text.toLowerCase().replace(/\(.*?\)/g, ' ').replace(/ibn /g, 'bin ').replace(/-/g, ' ').replace(/[^a-z؀-ۿ ]/g, '')
    .replace(/\b(al|the|that|is|was|who|narrator|companion|about|sahabi)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (key.length < 3) return null;
  if (AR.test(key)) {
    if (!asked) return null;
    const r = await one(`SELECT r.id FROM narrator r WHERE r.known_as LIKE ? OR r.name LIKE ?
      ORDER BY (SELECT count(*) FROM chain c WHERE c.narrator=r.id) DESC LIMIT 1`, [`%${key}%`, `%${key}%`]);
    return r?.id || null;
  }
  NAMES ||= await q('SELECT k, narrator, n FROM narrator_en ORDER BY n DESC');
  let best = null, bd = 99;
  for (const r of NAMES) {
    if (!asked && r.k !== key && r.k.replace(/ /g, '') !== key.replace(/ /g, '')) continue;   // a topic is not a name unless it is exactly one
    const d = distance(key, r.k, 2);
    if (d < bd || (d === bd && r.n > best.n)) { bd = d; best = r; }
  }
  return best && bd <= 2 ? best.narrator : null;
}

// ---------------------------------------------------------------- find
const FILLER = /hadith like this|similar (hadith|tradition|narration)|same (chain|isnad)|with this (chain|isnad)|this hadith has been (narrated|transmitted)|with (a )?(similar|the same) (wording|meaning|chain)/i;
const BOOKW = { bukhari: 3, muslim: 2.6, abudawud: 1.4, tirmidhi: 1.3, nasai: 1.3, ibnmajah: 1, malik: 1.5, nawawi: 1.2, qudsi: 1.2, dehlawi: 0.8 };
function gradeWeight(h) {
  const gs = JSON.parse(h.grades || '[]');
  if (!gs.length) return h.book === 'bukhari' || h.book === 'muslim' ? 2 : 0;
  const g = (gs.find(x => /albani/i.test(x.name)) || gs[0]).grade.toLowerCase();
  return /da.?if|weak|munkar|mawdu|fabricat|shadh/.test(g) ? -3 : /sahih/.test(g) ? 2 : /hasan/.test(g) ? 1 : 0;
}
const isSahih = h => gradeWeight(h) >= 2;

/** How close together the words asked are in a text: up to 6 when they sit side by side, 0 when far apart. */
function near(text, groups) {
  if (groups.length < 2) return 2;
  const ws = text.split(' ');
  const last = groups.map(() => -1e9);
  let best = 1e9;
  ws.forEach((w, i) => {
    groups.forEach((g, k) => { if (g.as.some(a => w.startsWith(a))) last[k] = i; });
    best = Math.min(best, i - Math.min(...last));
  });
  return best > 40 ? 0 : 6 * (1 - best / 40);
}

// A text as search reads it (db.js plain: what the search index was made from; the index keeps no copy of it)
const withText = (rows, field) => { for (const r of rows) r.ftxt = plain(r[field] || ''); return rows; };
const groupQ = (g, col) => g.as.map(a => `${col}:${a}${a.length > 3 ? '*' : ''}`).join(' OR ');   // a short word whole: sad* would be Sa'd
const hasGroup = (text, g) => g.as.some(a => (' ' + text + ' ').includes(' ' + a + (a.length > 3 ? '' : ' ')));

/** Hadith on a topic, best first: how many of the words, then the book, the grade, a shorter text. */
/** The meaning model's scorer for a question, or null if it could not load (Ask then goes by words alone). */
async function meaningFor(text) {
  try { return await scorer(text); } catch (e) { console.warn('meaning model', e); return null; }
}
// Meaning is weighed against the nearest text for that question: the nearest loses nothing, one 0.05 further loses 3
// (each word asked that a text holds is worth 5). Texts found by meaning alone stay only within MEAN_KEEP of the nearest.
// Snowflake Arctic's scores spread 4.6 times wider than e5's (top to 10th: 0.104 vs 0.023), the old values so scaled
const MEANW = 13, MEAN_KEEP = 0.16;
const tieBreak = (book, h) => BOOKW[book] * 0.4 + gradeWeight(h) * 0.6 + Math.max(0, 1 - (h.en || h.ar || '').length / 800);

/** Hadith on a topic, best first: how many of the words, how near in meaning, the book, the grade, a shorter text. */
async function findHadith(topic, only = {}, text = '') {
  const { col, groups } = topic;
  const sc = text ? await meaningFor(text) : null;
  const inBook = only.book ? ' AND h.book=?' : '', bk = only.book ? [only.book] : [];
  let rows = !groups.length ? [] : await q(`SELECT h.* FROM hadith_fts f JOIN hadith h ON h.id=f.docid WHERE hadith_fts MATCH ?${inBook} LIMIT 400`,
    [groups.map(g => groupQ(g, col)).join(' '), ...bk]).then(r => withText(r, col));
  let all = true;
  if (sc) {   // the nearest in meaning, words or no words
    const seen = new Set(rows.map(r => r.id));
    const nh = await nearest(text, 'h', only.book ? 600 : 40);
    let more = await q(`SELECT '' AS ftxt, h.* FROM hadith h WHERE id IN (${nh.map(x => x.id).join(',') || 0})${inBook}`, bk);
    const at = new Map(nh.map(x => [x.id, x.score]));
    const top = Math.max(...more.map(h => at.get(h.id)));
    rows = rows.concat(more.filter(h => !seen.has(h.id) && at.get(h.id) >= top - MEAN_KEEP));
  }
  if (rows.length < 3 && groups.length > 1) {
    all = false;
    const more = await q(`SELECT h.* FROM hadith_fts f JOIN hadith h ON h.id=f.docid WHERE hadith_fts MATCH ?${inBook} LIMIT 600`,
      [groups.map(g => groupQ(g, col)).join(' OR '), ...bk]).then(r => withText(r, col));
    const need = Math.max(2, Math.ceil(groups.length / 2));
    const seen = new Set(rows.map(r => r.id));
    rows = rows.concat(more.filter(r => !seen.has(r.id) && groups.filter(g => hasGroup(r.ftxt, g)).length >= need));
  }
  rows = rows.filter(h => !(FILLER.test(h.en || '') && (h.en || '').length < 400));   // a chain only: nothing to read
  if (only.sahih) rows = rows.filter(isSahih);
  const m = sc ? await sc(rows.map(h => ['h', h.id])).then(v => new Map(rows.map((h, i) => [h.id, v[i]]))) : null;
  const best = m ? Math.max(...m.values()) : 0;
  const score = h => groups.filter(g => hasGroup(h.ftxt, g)).length * 5 + (h.ftxt ? near(h.ftxt, groups) : 0)
    + tieBreak(h.book, h) + (m ? MEANW * (m.get(h.id) - best) : 0);
  rows.forEach(h => { h.score = score(h); });
  rows.sort((a, b) => b.score - a.score);
  return { rows, all };
}

async function findVerses(topic, text = '') {
  const { col, groups } = topic;
  let rows = !groups.length ? [] : await q(`SELECT a.s, a.a, a.uthmani, a.en FROM ayah_fts f JOIN ayah a ON a.s*1000+a.a=f.docid WHERE ayah_fts MATCH ? LIMIT 300`,
    [groups.map(g => groupQ(g, col)).join(' ')]).then(r => withText(r, col === 'ar' ? 'uthmani' : 'en'));
  const sc = text ? await meaningFor(text) : null;
  if (sc) {
    const seen = new Set(rows.map(r => r.s * 1000 + r.a));
    const na = await nearest(text, 'a', 25);
    const ids = na.filter(x => !seen.has(x.id) && x.score >= na[0].score - MEAN_KEEP).map(x => x.id);
    if (ids.length) rows = rows.concat(await q(`SELECT '' AS ftxt, s, a, uthmani, en FROM ayah WHERE s*1000+a IN (${ids.join(',')})`));
  }
  const m = sc ? await sc(rows.map(v => ['a', v.s * 1000 + v.a])).then(x => new Map(rows.map((v, i) => [v.s * 1000 + v.a, x[i]]))) : null;
  const best = m ? Math.max(...m.values()) : 0;
  const score = v => groups.filter(g => hasGroup(v.ftxt, g)).length * 5 + (v.ftxt ? near(v.ftxt, groups) : 0)
    + (m ? MEANW * (m.get(v.s * 1000 + v.a) - best) : 0);
  rows.forEach(v => { v.score = score(v); });
  rows.sort((a, b) => b.score - a.score);
  return rows;
}

/** A reply as data (kept with the chat, drawn again from the books when the chat is opened). */
export async function answer(text, last, local = false) {
  const u = await understand(text);
  const ctx = last || {};
  if (u.kind === 'hello') return { say: 'Wa alaykum as-salam. Ask me about a hadith, a verse, a word\'s root or a narrator, in English or Arabic.', chips: EXAMPLES.slice(0, 3) };
  if (u.kind === 'thanks') return { say: 'Glad to help. Ask about anything else in the books.' };
  if (u.kind === 'mine') return mineReply(u);
  if (u.kind === 'ref') {
    const h = await one('SELECT id FROM hadith WHERE book=? AND n=?', [u.book, u.n]);
    if (!h) return { say: `${bookName(u.book)} has no hadith numbered ${u.n} in this edition.` };
    return { did: `Opened ${bookName(u.book)} ${u.n}`, hadith: [h.id], chips: ['Show the chain', 'Similar narrations'], ctx: { hadith: [h.id] } };
  }
  if (u.kind === 'verse') return { did: `Opened ${SURAHS[u.s].name} ${u.s}:${u.a}`, verses: [[u.s, u.a]], chips: [`Open ${SURAHS[u.s].name}`], ctx: { surah: u.s } };
  if (u.kind === 'surah') {
    const r = SURAHS[u.s];
    return { did: 'Found the surah', surah: u.s, chips: [`Open ${r.name}`], ctx: { surah: u.s } };
  }
  if (u.kind === 'root') {
    const rt = u.root ? await one('SELECT * FROM root WHERE root=?', [u.root]) : null;
    if (!rt) return { say: `${esc(u.word)} has no root in the Quranic Arabic Corpus: it is a particle or a name.` };
    return { did: u.english ? `Found the Arabic for "${u.word}" and counted its root` : 'Looked up the word and counted its root',
      root: u.root, lemma: u.lemma, word: u.word, chips: ['Every verse with it', `Hadith on ${u.english ? u.word : 'it'}`],
      ctx: { root: u.root, topicText: u.english ? u.word : plain(u.lemma || u.word) } };
  }
  if (u.kind === 'narrator') return { did: 'Found the narrator', narrator: u.id, chips: ['Open his page'], ctx: { narrator: u.id } };
  if (u.kind === 'unclear') return { say: 'Tell me what to look for: a topic ("hadith about patience"), a verse ("2:255"), a word ("root of رحمة") or a narrator ("who was Abu Hurairah").', chips: EXAMPLES.slice(0, 4) };
  // a topic
  const tp = u.topic;
  const fixed = tp.words.filter(x => x.fixed);
  const note = fixed.length ? `Read "${fixed.map(x => x.typed).join(', ')}" as "${fixed.map(x => x.as[0]).join(', ')}". ` : '';
  const ruling = u.ruling ? 'I can\'t give rulings: ask a scholar for that. Here is what the texts say. ' : '';
  const topicText = tp.groups.map(g => g.shown[0]).join(' ') || text.replace(/[?.!]+$/, '');
  const asked = u.said ? (/the books say/.test(u.said) ? u.said[0].toUpperCase() + u.said.slice(1) : `Read ${u.said}`) : '';
  return topicReply({ tp, text: u.text || text, topicText, where: u.where, book: u.book, note: ruling + asked + note, local });
}

// ---------------------------------------------------------------- a quote looked up (quote.js: the magnifier beside a
// verse or hadith quoted in a tafsir, a commentary or a hadith). Found by its own words in order, not as a topic: the
// whole quote first, then its first 8, 6 and 4 words (a quote may run past one ayah, or be cut short). kind: 'verse'
// (marked as the Quran's words) looks in the Quran first, 'hadith' in the hadith first, '' both. null: not found, and
// the quote is asked as any question.
const SIX_FIRST = ['bukhari', 'muslim', 'abudawud', 'tirmidhi', 'nasai', 'ibnmajah', 'malik', 'ahmad'];
export async function quoteReply(text, kind = '') {
  const w = plain(text).split(' ').filter(x => x && !/^\d+$/.test(x));
  if (w.length < 2) return null;
  const tries = [...new Set([w.length, 8, 6, 4].filter(n => n <= w.length && n >= Math.min(3, w.length)))].sort((a, b) => b - a);
  const phrase = n => `"${w.slice(0, n).join(' ')}"`;
  const verse = async () => {
    // the plain (Imla'i) spelling first, as quotes are written (the search index holds the Uthmani: السموت, وءاثرهم)
    for (const n of tries) {
      const rows = await q("SELECT s, a FROM ayah WHERE ' ' || plain || ' ' LIKE ? LIMIT 6", [`% ${w.slice(0, n).join(' ')} %`]);
      if (rows.length && rows.length <= 5) return rows.map(r => [r.s, r.a]);
    }
    for (const n of tries) {
      const rows = await q('SELECT a.s, a.a FROM ayah_fts f JOIN ayah a ON a.s*1000+a.a=f.docid WHERE ayah_fts MATCH ? LIMIT 6', [phrase(n)]);
      if (rows.length && rows.length <= 5) return rows.map(r => [r.s, r.a]);
    }
    return null;
  };
  const hadith = async () => {
    for (const n of tries) {
      const rows = await q('SELECT h.id, h.book, h.n FROM hadith_fts f JOIN hadith h ON h.id=f.docid WHERE hadith_fts MATCH ? LIMIT 61', [phrase(n)]);
      if (rows.length && rows.length <= 60) {
        const at = b => (SIX_FIRST.indexOf(b) + 1) || 99;
        rows.sort((x, y) => at(x.book) - at(y.book) || x.n - y.n);
        return rows;
      }
    }
    return null;
  };
  const order = kind === 'hadith' ? [hadith, verse] : [verse, hadith];
  for (const f of order) {
    const found = await f();
    if (!found) continue;
    if (f === verse) {
      const [s, a] = found[0];
      return { did: found.length > 1 ? `Found the words in ${found.length} verses` : `Found the quote: ${SURAHS[s].name} ${s}:${a}`,
        verses: found, chips: [`Open ${SURAHS[s].name}`], ctx: { surah: s } };
    }
    const ids = found.map(r => r.id);
    return { did: ids.length > 1 ? `Found the quote in ${ids.length} narrations` : `Found the quote: ${bookName(found[0].book)} ${hno(found[0].n)}`,
      hadith: ids.slice(0, 5), hadithCount: ids.length, chips: ['Show the chain', 'Similar narrations'], ctx: { hadith: ids.slice(0, 5) } };
  }
  return null;
}

// ---------------------------------------------------------------- the online check
// Online, with a Claude key in Settings, Claude Haiku is shown the question and the first 30 texts found
// here, trimmed, and answers which of them it is looking for; those come first, the rest keep this order. It writes
// nothing: only the order changes. Offline, switched off in Settings, or any failure: this order, at once.
// Tested on 93 questions (data/eval/haikutest.py): right first 47% -> 59%, in the first 5 72% -> 81%; ~$0.0007 each with
// the naming call and 45 texts shown (data/eval/costtest.mjs).
const rankedBefore = new Map();   // question -> the keys picked, this visit: "More" and a question asked again cost nothing
const pooledBefore = new Map();   // question -> the texts Haiku was shown, by key ('h' + id, 'a' + s*1000+a), found or not by words

// The texts Haiku names for a question (ownkey.js nameOwn), looked up here: a reference by its number, an Arabic phrase
// in the hadith's own words (found in at most 15, or it says too little). -> [[key, row]], only what the books hold
async function namedTexts(text, where, only) {
  const said = await (await import('./ownkey.js')).nameOwn(text).catch(() => null);
  if (!said) return [];
  const out = [];
  for (const r of (said.refs || []).slice(0, 6)) {
    const x = String(r).toLowerCase().replace(/\s+/g, ''), v = x.match(/^(\d{1,3}):(\d{1,3})$/), h = x.match(/^([a-z0-9]+):(\d+)([a-z]?)$/);
    if (v && where !== 'hadith') {
      const row = await one('SELECT s, a, uthmani, en FROM ayah WHERE s=? AND a=?', [+v[1], +v[2]]);
      if (row) out.push(['a' + (row.s * 1000 + row.a), row]);
    } else if (h && where !== 'quran') {
      const row = await one('SELECT * FROM hadith WHERE sref=?', [x]) || await one('SELECT * FROM hadith WHERE book=? AND n=?', [h[1], +h[2]]);
      if (row) out.push(['h' + row.id, row]);
    }
  }
  if (where !== 'quran') for (const p of (said.arabic || []).slice(0, 3)) {
    const w = plain(p).split(' ').filter(Boolean);
    if (w.length < 2) continue;
    const rows = await q('SELECT h.* FROM hadith_fts f JOIN hadith h ON h.id=f.docid WHERE hadith_fts MATCH ? LIMIT 16', [`"${w.join(' ')}"`]);
    if (rows.length <= 15) rows.forEach(row => out.push(['h' + row.id, row]));
  }
  return out.filter(([k, row]) => k[0] === 'a' || ((!only.book || row.book === only.book) && (!only.sahih || isSahih(row))));
}

// The meaning search's own nearest, kept apart from the words' (what it finds can be lost under texts that only share
// words with the question: tested, data/eval/pipetest.mjs, 76 of 94 questions had a right text in the merged 30, 80 in
// the meaning search's own 30). -> [[key, row]]
async function nearestTexts(text, where, only, k = 30) {
  const nr = await nearest(text, where === 'hadith' ? 'h' : where === 'quran' ? 'a' : '', only.book ? 200 : k).catch(() => []);
  const hs = nr.filter(x => x.kind === 'h').map(x => x.id), as = nr.filter(x => x.kind === 'a').map(x => x.id);
  const hrow = new Map((hs.length ? await q(`SELECT * FROM hadith WHERE id IN (${hs.join(',')})`) : []).map(h => [h.id, h]));
  const arow = new Map((as.length ? await q(`SELECT s, a, uthmani, en FROM ayah WHERE s*1000+a IN (${as.join(',')})`) : []).map(v => [v.s * 1000 + v.a, v]));
  return nr.map(x => x.kind === 'h' ? ['h' + x.id, hrow.get(x.id)] : ['a' + x.id, arow.get(x.id)])
    .filter(([key, row]) => row && (key[0] === 'a' || ((!only.book || row.book === only.book) && (!only.sahih || isSahih(row))
      && !(FILTER_SHORT(row)))))
    .slice(0, k);
}
const FILTER_SHORT = h => FILLER.test(h.en || '') && (h.en || '').length < 400;
export const onlineCheckOn = () => localStorage.getItem('online_rank') !== '0';
const trimmed = t => {
  const w = (t || '').replace(/^(Narrated [^:]{2,80}:|It was narrated (from|that) [^:]{2,80}?(that|said)[:,]?)\s*/, '').split(/\s+/);
  return w.slice(0, 70).join(' ') + (w.length > 70 ? ' …' : '');
};
// The online check's answer: { hrows, vrows } put in Haiku's order; { none: true, words } when nothing it was shown fits
// (words: a search in the texts' own words, to search again with); { why } when it was not asked or did not answer.
async function onlineOrder(o, where, hrows, vrows, more, key0) {
  globalThis.__askSeen?.(where, hrows, vrows);   // tests only (data/eval/pipetest.mjs): what Haiku would be shown
  // a quote from a magnifier (and what follows on from it): its own words and the meaning search find it; no key used
  if (o.local) return { why: 'local' };
  if (!onlineCheckOn() && !o.force) return { why: 'off' };
  const key = key0 || [where, o.book || '', o.sahih ? 1 : 0, o.text].join('|');
  let picked = rankedBefore.get(key);
  if (!picked) {
    if (more) return { why: 'more' };
    if (!navigator.onLine) return { why: 'offline' };
    if (!(await import('./ownkey.js')).ownKey()) return { why: 'nokey' };
    // shown to Haiku: what it named itself and the books hold, the meaning search's own 30, then the best 10 of words and
    // meaning together; 45 at most
    const only = { book: o.book, sahih: o.sahih };
    const [named, near] = await Promise.all([namedTexts(o.text, where, only), nearestTexts(o.text, where, only)]);
    const hs = hrows.slice(0, where === 'hadith' ? 10 : where === 'quran' ? 0 : 7);
    const vs = vrows.slice(0, where === 'quran' ? 10 : where === 'hadith' ? 0 : 3);
    const pool = new Map([...named, ...near, ...hs.map(h => ['h' + h.id, h]), ...vs.map(v => ['a' + (v.s * 1000 + v.a), v])]
      .filter(([key], i, all) => all.findIndex(([k2]) => k2 === key) === i).slice(0, 45));
    pooledBefore.set(key, pool);
    const items = [...pool].map(([k, row]) => k[0] === 'h' ? ['h', row.id, row.en || row.ar] : ['a', row.s * 1000 + row.a, row.en]);
    if (items.length < 2) return { why: 'few' };
    try {
      const data = { q: o.text, texts: items.map(([k, , t]) => ({ k, t: trimmed(t) })) };
      // straight to Anthropic with the Claude key put in Settings (ownkey.js); no key: not asked
      const best = await (await import('./ownkey.js')).rankOwn(data);
      if (!best) return { why: 'failed' };
      picked = (best.best || []).map(i => items[i]).filter(Boolean).map(([k, id]) => k + id);
      if (!picked.length) picked = { none: true, words: best.words || '' };
      rankedBefore.set(key, picked);
    } catch (e) { console.warn('online check', e); return { why: 'failed' }; }
  }
  if (picked.none) return picked;
  const pool = pooledBefore.get(key) || new Map();
  const first = (rows, k, idOf) => {
    const at = new Map(picked.map((p, n) => [p, n]));
    // picked but not found by Ask's own search (named by Haiku, or found by meaning alone): brought in
    const have = new Set(rows.map(r => k + idOf(r)));
    rows = [...rows, ...picked.filter(p => p[0] === k && !have.has(p) && pool.has(p)).map(p => pool.get(p))];
    const up = rows.filter(r => at.has(k + idOf(r))).sort((a, b) => at.get(k + idOf(a)) - at.get(k + idOf(b)));
    return [...up, ...rows.filter(r => !at.has(k + idOf(r)))];
  };
  return { hrows: first(hrows, 'h', h => h.id), vrows: first(vrows, 'a', v => v.s * 1000 + v.a) };
}

/** Hadith and verses on a topic. o: { tp, text (asked, for meaning), topicText, where, book, sahih, offH, offV (results
 *  already shown: "more"), note }. Its ctx keeps all of it, so a follow-up can search again with one thing changed. */
async function topicReply(o) {
  const where = o.book || o.sahih ? 'hadith' : o.where || 'both';
  const offH = o.offH || 0, offV = o.offV || 0, more = offH + offV > 0;
  let hrows = [], vrows = [], all = true;
  if (where !== 'quran') ({ rows: hrows, all } = await findHadith(o.tp, { sahih: o.sahih, book: o.book }, o.text));
  if (where !== 'hadith') vrows = await findVerses(o.tp, o.text);
  let checked = await onlineOrder(o, where, hrows, vrows, more), again = '';
  // nothing found fitted: searched again in the words such a text would use, that search put in order by the question
  if (checked.none && checked.words) {
    const tp2 = await topicOf(checked.words);
    let h2 = [], v2 = [];
    if (where !== 'quran') ({ rows: h2 } = await findHadith(tp2, { sahih: o.sahih, book: o.book }, checked.words));
    if (where !== 'hadith') v2 = await findVerses(tp2, checked.words);
    const c2 = await onlineOrder(o, where, h2, v2, false, [where, o.book || '', o.sahih ? 1 : 0, o.text, checked.words].join('|'));
    if (c2.hrows) { checked = c2; again = checked.words; }
  }
  if (checked.hrows) { hrows = checked.hrows; vrows = checked.vrows; }
  const kH = where === 'hadith' ? 3 : where === 'quran' ? 0 : 3, kV = where === 'quran' ? 3 : 2;
  const out = { topicText: o.topicText, offH, offV, again,
    online: checked.hrows ? 'yes' : checked.none ? 'none' : checked.why,
    hadith: hrows.slice(offH, offH + kH).map(h => h.id), verses: vrows.slice(offV, offV + kV).map(v => [v.s, v.a]),
    hadithCount: hrows.length, verseCount: vrows.length, allWords: all, marks: o.tp.groups.flatMap(g => g.as) };
  const nh = hrows.length, nv = vrows.length, sh = out.hadith.length, sv = out.verses.length;
  out.ctx = { topicText: o.topicText, text: o.text, where, book: o.book || '', sahih: !!o.sahih, local: !!o.local,
    offH: offH + sh, offV: offV + sv, hadith: out.hadith, items: [...out.hadith.map(id => ['h', id]), ...out.verses.map(v => ['a', ...v])] };
  const filter = o.book ? `in ${bookName(o.book)}` : o.sahih ? 'graded Sahih (or in Bukhari and Muslim)' : '';
  out.did = more ? 'The next results' : o.book ? `Searched ${bookName(o.book)} only` : o.sahih ? 'Kept only hadith graded Sahih (or in Bukhari and Muslim)'
    : where === 'quran' ? 'Searched the Quran, Arabic and English' : where === 'hadith' ? 'Searched the hadith books, Arabic and English' : 'Searched the hadith books and the Quran';
  if (!nh && !nv) {
    out.say = `${o.note || ''}I found nothing on "${esc(o.topicText)}"${filter ? ' ' + filter : where === 'quran' ? ' in the Quran' : where === 'hadith' ? ' in the hadith books' : ' in the hadith books or the Quran'}.${filter ? '' : ' Try another word for it.'}`;
    out.chips = filter ? ['Show them all again'] : EXAMPLES.slice(0, 2);
    return out;
  }
  if (more && !sh && !sv) { out.say = 'That is all of them: nothing more on this.'; out.chips = ['Show all']; return out; }
  const part = (n, s0, k, one, many) => !k ? '' : more ? `${many} ${s0 + 1}${k > 1 ? '–' + (s0 + k) : ''} of ${num(n)}` : `${n >= 400 ? 'Many' : num(n)} ${n === 1 ? one : many}`;
  const said = [part(nh, offH, sh, 'narration', 'narrations') + (!more && all === false && sh ? ' with most of your words' : ''),
    part(nv, offV, sv, 'verse', 'verses')].filter(Boolean).join(' and ');
  out.say = (o.note || '') + said.charAt(0).toUpperCase() + said.slice(1) + (more ? ':' : nh + nv > 1 ? '. The closest first:' : ':');
  // checked online and none of them is what was asked (the one they describe may be in a book Marifah does not have):
  // said plainly, the nearest still shown under it
  if (out.online === 'none' && !more) out.say = `${o.note || ''}I could not find the one you describe in these books. It may be in a book Marifah does not have yet. The nearest I found:`;
  const left = nh - offH - sh + nv - offV - sv;
  out.chips = [left > 0 ? 'More' : '', left > 3 ? 'Show all' : '', sh && !o.sahih ? 'Only Sahih' : '', sh ? 'Who narrated it?' : '',
    where === 'hadith' && !o.book ? 'Verses on it' : '', where === 'quran' ? 'Hadith on it' : ''].filter(Boolean);
  out.mineHere = await savedAmong(hrows, vrows);
  if (out.mineHere && !more) { out.say += ` <span class="mine">You saved ${out.mineHere} of these.</span>`; out.chips.push('My saves on it'); }
  return out;
}

// ---------------------------------------------------------------- follow-ups
// A short message read with the last reply (ctx): "more", "only Sahih", "only Bukhari", "and in the Quran?", "the second
// one", "who narrated it?", "show the chain", "is it sahih?", "what about fasting?", "his hadith". A message that names
// something new (a topic word, a narrator, a reference) is a new question, read as before.
const ORD = { first: 1, '1st': 1, second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, '4th': 4, fifth: 5, '5th': 5, last: -1 };
const FOLLOW = new Set(('only just more other others next another else chain isnad sanad grade graded grading authentic sahih saheeh '
  + 'weak daif da\'if hasan reliable strong open read number no result results again also too same instead then now which book source '
  + 'reference narrator narrators narrate narrates reported reports related companion collection first second third fourth fifth last '
  + '1st 2nd 3rd 4th 5th ones show give list them him her he she his these those okay ok so yes please see go take bring rest '
  // a correction: "oh sorry I meant hadith", "no, in the Quran I mean", "actually verses"
  + 'oh sorry meant mean actually wait rather not wanted want look search find in from').split(' '));
const bookIn = low => BOOK_WORDS.find(([, re]) => new RegExp(String.raw`\b(?:${re.source})\b`).test(low))?.[0] || '';
const NAV = new Set(['Show all', 'Similar narrations', 'Every verse with it', 'Open his page', 'Open my bookmarks', 'Open my benefits']);

function followUp(text, ctx) {
  if (!ctx || !Object.keys(ctx).length) return null;
  const low = text.toLowerCase().replace(/[?.!,؟]+/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/(\w)\1{2,}/g, '$1').replace(/\bohh\b/g, 'oh');   // stretched: "ohhh", "sooorry"
  if (AR.test(low) || low.split(' ').length > 8) return null;
  const nav = [...NAV].find(c => c.toLowerCase() === low);
  if (nav) return { act: 'nav', chip: nav };
  let rest = low;
  for (const [, re] of BOOK_WORDS) rest = rest.replace(new RegExp(String.raw`\b(?:${re.source})\b`, 'g'), ' ');
  const nothingNew = rest.split(' ').every(w => !w || STOP.has(w) || FOLLOW.has(w) || /^\d$/.test(w) || w.length < 2);
  const t = ctx.topicText;
  if (nothingNew) {
    if (t && /\b(more|next|others?|another|else|rest)\b/.test(low) && !/\bwho\b/.test(low))
      return { act: 'more', where: /\b(verses?|ayat|ayah|quran)\b/.test(low) ? 'quran' : /\b(hadiths?|ahadith|narrations?)\b/.test(low) ? 'hadith' : '' };
    if (t && /\bthem all again\b/.test(low)) return { act: 'narrow', book: '', sahih: false };
    const book = bookIn(low);
    if (t && (book || (/\b(sahih|saheeh|authentic|strong)\b/.test(low) && !/\b(is|it|this|that|was)\b/.test(low))))
      return { act: 'narrow', book, sahih: !book };
    if (t && !ctx.mine && /\b(quran|qur'?an|verses?|ayah|ayat)\b/.test(low) && !/\b(hadiths?|narrations?)\b/.test(low)) return { act: 'switch', where: 'quran' };
    if (t && !ctx.mine && /\b(hadiths?|ahadith|narrations?|sunnah)\b/.test(low) && !/\b(his|her|he|she)\b/.test(low)) return { act: 'switch', where: 'hadith' };
    const nm = low.match(/\b(first|second|third|fourth|fifth|last|1st|2nd|3rd|4th|5th)\b/) || low.match(/\b(?:number|no|#)\s*(\d)\b/);
    const items = ctx.items || (ctx.hadith || []).map(id => ['h', id]);
    let pick = null;
    if (nm && items.length) {
      const k = ORD[nm[1]] ?? +nm[1];
      pick = k === -1 ? items.at(-1) : items[k - 1];
      if (!pick) return { act: 'none', say: `I showed ${items.length} last time: there is no ${nm[1]}.` };
    }
    const hid = pick ? (pick[0] === 'h' ? pick[1] : null) : ctx.focus || items.find(x => x[0] === 'h')?.[1];
    if (/\b(chain|isnad|sanad)\b/.test(low)) return hid ? { act: 'chain', id: hid } : { act: 'none', say: 'A verse has no chain: only a hadith does.' };
    if (/\bwho\b|\bnarrat|\breport|\bcompanion\b/.test(low) && !/\b(his|her|he|she)\b/.test(low))
      return hid ? { act: 'who', id: hid } : { act: 'none', say: 'That one is a verse of the Quran, not a narration.' };
    if (/\b(grade|graded|grading|authentic|sahih|saheeh|weak|da'?if|hasan|reliable|strong|source|reference|which book)\b/.test(low))
      return hid ? { act: 'grade', id: hid } : { act: 'none', say: 'That one is a verse of the Quran: verses are not graded.' };
    if (ctx.narrator && /\b(his|her|he|she)\b/.test(low) && /\b(hadiths?|narrat|report)/.test(low)) return { act: 'hisHadith', id: ctx.narrator };
    if (pick) return { act: 'open', pick };
  }
  const wa = low.match(/^(?:and |but |ok |okay |so )?(?:what|how) about (.+)$/) || low.match(/^(?:and|also|same for|now for) (.+)$/);
  if (wa && t && !ctx.mine) return { act: 'topic', text: wa[1] };
  return null;
}

/** The reply to a follow-up. */
async function followReply(f, ctx, text) {
  const again = o => topicReply({ tp: null, ...o });
  const base = async () => ({ tp: await topicOf(ctx.text || ctx.topicText), text: ctx.text || ctx.topicText, topicText: ctx.topicText,
    where: ctx.where, book: ctx.book, sahih: ctx.sahih, local: ctx.local });
  if (f.act === 'none') return { say: esc(f.say) };
  if (f.act === 'more') {
    if (ctx.mine) return mineReply({ ...ctx.mineQ, off: ctx.offM || 0 });
    const b = await base();
    if (f.where && f.where !== b.where) return again({ ...b, where: f.where, offH: f.where === 'hadith' ? ctx.offH : 0, offV: f.where === 'quran' ? ctx.offV : 0 });
    return again({ ...b, offH: ctx.offH, offV: ctx.offV });
  }
  if (f.act === 'narrow') return again({ ...(await base()), book: f.book, sahih: f.sahih, where: f.book || f.sahih ? 'hadith' : ctx.where });
  if (f.act === 'switch') return again({ ...(await base()), where: f.where, book: '', sahih: false });
  if (f.act === 'topic') {
    const u = await understand(f.text);
    if (u.kind !== 'topic') return answer(f.text, {});
    const topicText = u.topic.groups.map(g => g.shown[0]).join(' ') || f.text;
    return topicReply({ tp: u.topic, text: f.text, topicText, where: u.where === 'both' ? ctx.where : u.where, book: u.book || ctx.book, sahih: ctx.sahih });
  }
  if (f.act === 'open') {
    const [k, a, b] = f.pick;
    if (k === 'h') {
      const h = await one('SELECT * FROM hadith WHERE id=?', [a]);
      push((await import('./hadith.js')).chapterScreen(h.book, h.chapter, h.n));
      return { did: `Opened ${bookName(h.book)} ${h.n}`, hadith: [a], keep: true, ctx: { hadith: [a], focus: a }, chips: ['Who narrated it?', 'Show the chain'] };
    }
    push((await import('./quran.js')).surahScreen(a, b));
    return { did: `Opened ${SURAHS[a].name} ${a}:${b}`, verses: [[a, b]], keep: true, ctx: { focus: null } };
  }
  const h = await one('SELECT * FROM hadith WHERE id=?', [f.id]);
  const title = `${bookName(h.book)} ${h.n}`;
  if (f.act === 'chain') {
    // the first chain the chain screen shows (one that disagrees with the book's own names is left out: narrfix.js)
    const { chains } = await (await import('./chain.js')).chainsOf(f.id);
    const ens = new Map((await q(`SELECT narrator, name FROM narrator_en ORDER BY n`)).map(e => [e.narrator, e.name]));
    const ch = (chains[0] || []).map(c => c.id ? { id: c.id, known_as: c.known_as, en: ens.get(c.id) }
      : { known_as: c.asBook || c.plain || MARKS[c.mark][0], en: c.unsure ? 'as the book names him: more than one man had this name'
        : c.asBook ? 'as the book names him' : c.plain ? 'not checked against the book' : '' });
    if (!ch.length) return { say: (await (await import('./narrfix.js')).chainOff(h.book)) ? `Chains are not shown for ${esc(bookName(h.book))} yet: they have not been checked against the book.` : `${esc(title)} has no chain in this edition.`, hadith: [f.id], keep: true, ctx: { hadith: [f.id], focus: f.id } };
    return { did: `The chain of ${title}`, say: `${ch.filter(c => c.id).length} narrators, from ${esc(bookName(h.book).replace(/^(Sahih|Sunan|Jami') (al-|at-|an-)?/, ''))}'s teacher to the Prophet ﷺ:`,
      chain: ch.map(c => ({ id: c.id, ar: c.known_as, en: c.en })), keep: true, ctx: { hadith: [f.id], focus: f.id }, chips: ['Show the chain'] };
  }
  if (f.act === 'who') {
    await narrFix();
    // the top person of the chain: a placeholder ('a gap', 'a man') is not a narrator
    const c = (await q(`SELECT narrator FROM chain WHERE book=? AND n=? ORDER BY c, pos DESC`, [h.book, h.n])).find(r => !markOf(r.narrator));
    const opener = (h.en || '').match(/^(?:Narrated\s+)?([A-Z][^:,]{2,50}?)(?::|\s+(?:narrated|reported|said|related)\b)/)?.[1];
    if (!c) return { say: opener ? `${esc(title)} is narrated by <b>${esc(opener)}</b>.` : `${esc(title)} has no chain in this edition.`, keep: true, ctx: {} };
    // the narrator at the top of the chain (who the card shows), not the name the English opens with: they can differ
    return { did: `Who narrated ${title}`, say: `At the top of the chain of ${esc(title)}${/Prophet|Messenger/.test(h.en || '') ? ', the one who heard it from the Prophet ﷺ' : ''}:`,
      narrator: c.narrator, keep: true, ctx: { narrator: c.narrator, hadith: [f.id], focus: f.id }, chips: ['Open his page', 'Show the chain', 'His hadith'] };
  }
  if (f.act === 'grade') {
    const gs = JSON.parse(h.grades || '[]');
    const say = gs.length ? `${esc(title)}, as the scholars graded it: ${gs.map(g => `${esc(g.name)}: <b>${esc(g.grade)}</b>`).join(' · ')}.`
      : h.book === 'bukhari' || h.book === 'muslim' ? `${esc(title)} is in ${esc(bookName(h.book))}, whose hadith the scholars hold to be Sahih.`
      : `${esc(title)} has no grade in this edition.`;
    return { did: `The grade of ${title}`, say, hadith: [f.id], keep: true, ctx: { hadith: [f.id], focus: f.id }, chips: ['Who narrated it?', 'Show the chain'] };
  }
  if (f.act === 'hisHadith') {
    const rows = await q(`SELECT h.* FROM (SELECT DISTINCT book, n FROM chain WHERE narrator=?) c JOIN hadith h ON h.book=c.book AND h.n=c.n`, [f.id]);
    rows.forEach(r => { r.score = tieBreak(r.book, r); });
    rows.sort((a, b) => b.score - a.score);
    const nm = await one('SELECT name FROM narrator_en WHERE narrator=? ORDER BY n DESC', [f.id]);
    const ids = rows.slice(0, 3).map(r => r.id);
    return { did: 'Found his narrations', say: `${num(rows.length)} narrations with ${esc(nm?.name || 'him')} in the chain. A few of the strongest:`,
      hadith: ids, hadithCount: rows.length, keep: true, ctx: { hadith: ids, items: ids.map(id => ['h', id]), focus: null }, chips: ['Open his page'] };
  }
  return null;
}

// ---------------------------------------------------------------- your saves
// "my bookmarks about patience", "what did I write about parents", "my Ramadan collection", "how many bookmarks do I have":
// your bookmarks and benefits searched as the books are (words, then meaning), kept on the phone like the rest.
const MINE_ASK = /\b(my|mine|i|i've|ive|me)\b/;
const MINE_W = /\b(bookmarks?|bookmarked|saved?|saves|collections?|benefits?|notes?|write|wrote|written|writing|reflections?)\b/;
const MINE_STOP = new Set('my mine i ive i\'ve me have has write writing bookmarks bookmark bookmarked saved save saves collection collections benefits benefit notes note wrote write written reflections reflection list all many much how count number'.split(' '));

async function mineAsked(text) {
  const low = text.toLowerCase().replace(/[?.!,]+/g, ' ');
  if (!(MINE_ASK.test(low) && MINE_W.test(low)) && !/^\s*(bookmarks|benefits|saved|saves)\b/.test(low)) return null;
  const cols = await q('SELECT * FROM collection', [], 'user');
  const col = cols.find(c => c.name.trim().length > 1 && low.includes(c.name.trim().toLowerCase()));
  const which = /\b(benefits?|notes?|write|wrote|written|writing|reflections?)\b/.test(low) ? 'n' : /\b(bookmarks?|bookmarked|collections?)\b/.test(low) || col ? 'b' : '';
  let rest = low;
  if (col) rest = rest.replace(col.name.trim().toLowerCase(), ' ');
  rest = rest.split(/\s+/).filter(w => w && !MINE_STOP.has(w)).join(' ');
  const tp = await topicOf(rest);
  return { kind: 'mine', which, col: col ? col.id : null, colName: col?.name, count: /\bhow (many|much)\b|\bcount\b|\bnumber of\b/.test(low),
    text: tp.groups.length ? rest : '', topicText: tp.groups.map(g => g.shown[0]).join(' ') };
}

/** The keys of your bookmarks and benefits among these results: how many. */
async function savedAmong(hrows, vrows) {
  const [m, b] = await Promise.all([q('SELECT kind, key FROM bookmark', [], 'user'), q('SELECT kind, key FROM benefit', [], 'user')]);
  if (!m.length && !b.length) return 0;
  const keys = new Set([...m, ...b].map(x => x.kind + '|' + x.key));
  const hit = new Set([...hrows.map(h => `hadith|${h.book}:${h.n}`), ...vrows.map(v => `ayah|${v.s}:${v.a}`)].filter(k => keys.has(k)));
  return hit.size;
}

async function mineReply(m) {
  const [marks, bens, cols, ins] = await Promise.all([q('SELECT * FROM bookmark ORDER BY made DESC', [], 'user'),
    q('SELECT * FROM benefit ORDER BY made DESC', [], 'user'), q('SELECT * FROM collection', [], 'user'),
    q('SELECT * FROM bookmark_in', [], 'user')]);
  const colsOf = new Map();
  for (const r of ins) (colsOf.get(r.kind + '|' + r.key) || colsOf.set(r.kind + '|' + r.key, []).get(r.kind + '|' + r.key)).push(r.col);
  const by = new Map();
  for (const x of marks) by.set(x.kind + '|' + x.key, { kind: x.kind, key: x.key, made: x.made, mark: true, cols: colsOf.get(x.kind + '|' + x.key) || [] });
  for (const x of bens) {
    const k = x.kind + '|' + x.key, o = by.get(k) || { kind: x.kind, key: x.key, made: x.made };
    let pts = []; try { pts = JSON.parse(x.points || '[]'); } catch {}
    o.points = pts; o.made = Math.max(o.made, x.made); by.set(k, o);
  }
  let list = [...by.values()].filter(x => m.col != null ? x.mark && x.cols.includes(m.col) : m.which === 'b' ? x.mark : m.which === 'n' ? x.points?.length : true);
  const what = m.col != null ? `your "${esc(m.colName)}" collection` : m.which === 'b' ? 'your bookmarks' : m.which === 'n' ? 'your benefits' : 'your bookmarks and benefits';
  const chips = [m.which !== 'n' && marks.length ? 'Open my bookmarks' : '', m.which !== 'b' && bens.length ? 'Open my benefits' : ''].filter(Boolean);
  if (!list.length) return { did: `Looked in ${what}`, say: m.col != null ? 'Nothing is saved in that collection yet.'
    : `You have no ${m.which === 'n' ? 'benefits' : m.which === 'b' ? 'bookmarks' : 'bookmarks or benefits'} yet. Tap the bookmark or the pen on a verse or hadith to keep one.`, chips };
  if (m.count && !m.text) {
    const nb = list.filter(x => x.mark).length, nn = list.filter(x => x.points?.length).length;
    const inCols = cols.map(c => [c.name, list.filter(x => x.mark && x.cols.includes(c.id)).length]).filter(c => c[1]);
    const say = m.col != null ? `${nb} saved in "${esc(m.colName)}".`
      : [m.which !== 'n' ? `${nb} ${nb === 1 ? 'bookmark' : 'bookmarks'}${inCols.length ? ` (${inCols.map(([n, k]) => `${k} in ${esc(n)}`).join(', ')})` : ''}` : '',
        m.which !== 'b' ? `${nn} ${nn === 1 ? 'benefit' : 'benefits'}` : ''].filter(Boolean).join(' and ');
    return { did: `Counted ${what}`, say: m.col != null ? say : `You have ${say}.`, chips };
  }
  // the texts, to search
  const hk = list.filter(x => x.kind === 'hadith'), ak = list.filter(x => x.kind === 'ayah');
  const books = {};
  for (const x of hk) { const i = x.key.lastIndexOf(':'); (books[x.key.slice(0, i)] ||= []).push(+x.key.slice(i + 1)); }
  const hs = (await Promise.all(Object.entries(books).map(([bk, ns]) => q(`SELECT id, book, n, en, ar FROM hadith WHERE book=? AND n IN (${ns.join(',')})`, [bk])))).flat();
  const vs = ak.length ? await q(`SELECT s, a, en, plain FROM ayah WHERE s*1000+a IN (${ak.map(x => x.key.split(':').reduce((s, a) => s * 1000 + +a)).join(',')})`) : [];
  const hOf = new Map(hs.map(h => [`${h.book}:${h.n}`, h])), vOf = new Map(vs.map(v => [`${v.s}:${v.a}`, v]));
  for (const x of list) {
    const t = x.kind === 'hadith' ? hOf.get(x.key) : vOf.get(x.key);
    x.id = x.kind === 'hadith' ? t?.id : t ? t.s * 1000 + t.a : null;
    x.text = ((t?.en || '') + ' ' + (x.points || []).join(' ')).toLowerCase().replace(/[^a-z0-9' ]+/g, ' ');
    x.artext = plain((x.kind === 'hadith' ? t?.ar : t?.plain) || '');
  }
  list = list.filter(x => x.id != null);
  let note = '';
  if (m.text) {
    const tp = await topicOf(m.text);
    const sc = await meaningFor(m.text);
    let top = 0;
    if (sc) {
      const [nh, na] = await Promise.all([nearest(m.text, 'h', 1), nearest(m.text, 'a', 1)]);
      top = Math.max(nh[0]?.score || 0, na[0]?.score || 0);
    }
    const means = sc ? await sc(list.map(x => [x.kind === 'hadith' ? 'h' : 'a', x.id])) : [];
    for (const [i, x] of list.entries()) {
      x.hits = tp.groups.filter(g => hasGroup(tp.col === 'ar' ? x.artext : x.text, g)).length;
      x.mean = sc ? means[i] : 0;
      x.score = x.hits * 5 + (sc ? MEANW * (x.mean - top) : 0);
    }
    const all = list.length;
    list = list.filter(x => x.hits || (sc && x.mean >= top - 0.115)).sort((a, b) => b.score - a.score);
    if (!list.length) return { did: `Looked in ${what}`, say: `None of ${what} (${all}) is on "${esc(m.topicText || m.text)}".`, chips: [...chips, `Hadith on ${m.topicText || m.text}`],
      ctx: { topicText: m.topicText || m.text, text: m.text, where: 'both' } };
    note = ` on "${esc(m.topicText || m.text)}"`;
  }
  const off = m.off || 0, shown = list.slice(off, off + 4);
  if (!shown.length) return { say: 'That is all of them.', chips };
  const n = list.length;
  const say = off ? `${off + 1}${shown.length > 1 ? '–' + (off + shown.length) : ''} of ${n}:` : m.text ? `${n} in ${what}${note}${n > 1 ? ', the closest first' : ''}:`
    : `${n} in ${what}, the newest first:`;
  return { did: `Looked in ${what}`, say, mine: shown.map(x => [x.kind, x.key]),
    chips: [n > off + shown.length ? 'More' : '', ...chips].filter(Boolean),
    ctx: { mine: true, mineQ: m, offM: off + shown.length, topicText: m.topicText || '', items: shown.map(x => x.kind === 'hadith' ? ['h', x.id] : ['a', ...x.key.split(':').map(Number)]),
      hadith: shown.filter(x => x.kind === 'hadith').map(x => x.id) } };
}

/** A saved verse or hadith as Ask shows it: its card, its collection, and your benefit's points. */
async function savedCard([kind, key], re) {
  let card;
  if (kind === 'hadith') {
    const i = key.lastIndexOf(':');
    const h = await one('SELECT id FROM hadith WHERE book=? AND n=?', [key.slice(0, i), +key.slice(i + 1)]);
    card = h ? await hadithCard(h.id, re) : null;
  } else card = await verseCard(key.split(':').map(Number), re);
  if (!card) return '';
  const [mk, bn] = await Promise.all([q('SELECT c.name, c.colour FROM bookmark b LEFT JOIN bookmark_in i ON i.kind=b.kind AND i.key=b.key LEFT JOIN collection c ON c.id=i.col WHERE b.kind=? AND b.key=?', [kind, key], 'user'),
    one('SELECT points FROM benefit WHERE kind=? AND key=?', [kind, key], 'user')]);
  let pts = []; try { pts = JSON.parse(bn?.points || '[]'); } catch {}
  // its collections (the first two, and how many more), or plain Bookmarks
  if (mk.length) card.querySelector('.top').insertAdjacentHTML('beforeend', mk.slice(0, 2).map(c => `<span class="mcol"><i style="background:${c.colour || 'var(--soft)'}"></i>${esc(c.name || 'Bookmarks')}</span>`).join('')
    + (mk.length > 2 ? `<span class="mcol">+${mk.length - 2}</span>` : ''));
  if (pts.length) card.insertAdjacentHTML('beforeend', `<div class="mpts"><small>Your benefit</small>${pts.slice(0, 3).map(p => `<div>• ${esc(p)}</div>`).join('')}</div>`);
  return card;
}

/** A chip tapped: acts on the last reply (no new question), or asks one. */
async function chipAct(label, ctx, chat, typed = false) {
  const o = label;
  if (o === 'Show all') return push(Object.assign(searchScreen(ctx.where === 'quran' ? 'quran' : ctx.where === 'hadith' ? 'hadith' : ''), {})) || fillSearch(ctx.topicText);
  if (o === 'Show the chain' && ctx.hadith?.length) return push((await import('./chain.js')).chainScreen(ctx.hadith[0]));
  if (o === 'Similar narrations' && ctx.hadith?.length) {
    const h = await one('SELECT * FROM hadith WHERE id=?', [ctx.hadith[0]]);
    return push((await import('./hadith.js')).chapterScreen(h.book, h.chapter, h.n));
  }
  if (o.startsWith('Open ') && ctx.surah) return push((await import('./quran.js')).surahScreen(ctx.surah));
  if (o === 'Every verse with it' && ctx.root) return push((await import('./quran.js')).wordUseScreen('root', ctx.root, `Root ${rootSpaced(ctx.root)}`));
  if (o === 'Open his page' && ctx.narrator) return push((await import('./chain.js')).narratorScreen(ctx.narrator));
  if (o === 'Open my bookmarks') return push((await import('./bookmarks.js')).bookmarksScreen());
  if (o === 'Open my benefits') return push((await import('./benefits.js')).benefitsScreen());
  if (o === 'My saves on it') return chat.ask(`My saves about ${ctx.topicText}`);
  if (o.startsWith('Hadith on') && o !== 'Hadith on it') return chat.ask(`Hadith about ${o.slice(10)}`);
  if (typed) return;
  return chat.ask(o);   // the rest are follow-ups: "More", "Only Sahih", "Who narrated it?", "Verses on it", "His hadith"...
}
function fillSearch(text) {
  setTimeout(() => {
    const i = document.querySelector('.screen:not([hidden]) .search input');
    if (i) { i.value = text; i.dispatchEvent(new Event('input')); }
  }, 300);
}

// ---------------------------------------------------------------- say
const EXAMPLES = ['Hadith about smiling is charity', 'Root of رحمة and how often it comes', 'Verses about patience', 'Who was Abu Hurairah?',
  'Bukhari 1', 'Hadith on kindness to parents', 'What does تقوى mean?', '2:255', 'My bookmarks'];

async function hadithCard(id, re) {
  const h = await one('SELECT * FROM hadith WHERE id=?', [id]);
  if (!h) return '';
  const b = el(`<button class="bm"><div class="top"><b>${esc(bookName(h.book))} ${hno(h.n, h.label)}</b>${gradePill(h)}</div>
    <div class="arn">${marked(h.matn || h.ar, re, 120)}</div><p>${marked(h.en, re, 200)}</p></button>`);
  b.onclick = async () => push((await import('./hadith.js')).chapterScreen(h.book, h.chapter, h.n));
  return b;
}
async function verseCard([s, a], re) {
  const v = await one('SELECT uthmani, en FROM ayah WHERE s=? AND a=?', [s, a]);
  const b = el(`<button class="bm"><div class="top"><b>${esc(SURAHS[s].name)} ${s}:${a}</b></div>
    <div class="ar">${marked(v.uthmani, re, 300)}</div><p>${marked(v.en, re, 220)}</p></button>`);
  b.onclick = async () => push((await import('./quran.js')).surahScreen(s, a));
  return b;
}
async function rootCard(r) {
  const [rt, forms] = await Promise.all([one('SELECT * FROM root WHERE root=?', [r.root]),
    q(`SELECT l.lemma, l.words, (SELECT en FROM word x WHERE x.lemma=l.lemma GROUP BY en ORDER BY count(*) DESC LIMIT 1) AS en
       FROM lemma l WHERE l.root=? ORDER BY l.words DESC LIMIT 6`, [r.root])]);
  const c = el(`<div class="rootcard"><div class="r1"><span class="more">Root · ${esc(rootLatin(r.root))}</span><div class="big">${esc(rootSpaced(r.root))}</div></div>
    <div class="rsay">${r.english ? `The Arabic most often translated "<b>${esc(r.word)}</b>"` : `<b class="${AR.test(r.word) ? 'arn' : ''}">${esc(AR.test(r.word) && r.lemma ? r.lemma : r.word)}</b>`} comes from the root
      <b class="arn">${esc(rootSpaced(r.root))}</b>. Its words come <b>${num(rt.words)} times</b> in the Quran.</div>
    <div class="forms">${forms.map(f => `<button data-l="${esc(f.lemma)}" data-k="${f.words}"><span class="ar">${esc(f.lemma)}</span> ${esc(f.en || '')} · ${f.words}</button>`).join('')}</div>
    <div class="rgo">Meaning, dictionary form and family<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></div></div>`);
  // tapped: the word's sheet, as a word tapped in a surah (root, dictionary form, family, each opening its verses); a
  // word made from the root, tapped: that word's sheet
  c.onclick = async e => {
    const { rootWordSheet } = await import('./quran.js');
    const f = e.target.closest('[data-l]');
    rootWordSheet(r.root, f ? f.dataset.l : r.lemma);
  };
  return c;
}
async function narratorCard(id) {
  await narrFix();
  const [n, en, k] = await Promise.all([one('SELECT * FROM narrator WHERE id=?', [id]).then(withIbnHajar), one('SELECT name FROM narrator_en WHERE narrator=? ORDER BY n DESC', [id]),
    one('SELECT count(*) AS k FROM (SELECT DISTINCT book, n FROM chain WHERE narrator=?)', [id])]);
  const c = el(`<button class="bm nres"><div class="top"><b>${esc(en?.name || n.known_as)}</b><i class="gd ${gradeClass(n.grade)}"></i></div>
    <div class="arn" style="text-align:right">${esc(n.known_as)}</div>
    ${n.grade ? `<div class="arn g1">${esc(n.grade)}</div>${termChips(termsIn(n.grade).slice(0, 2))}` : ''}
    <p>${[n.death_raw ? `Died ${esc(n.death_raw)} AH` : '', n.generation ? `generation ${n.generation}` : '', `${num(k.k)} hadith in these books`].filter(Boolean).join(' · ')}</p></button>`);
  c.onclick = async () => push((await import('./chain.js')).narratorScreen(id));
  return c;
}

const AI_NOTE = 'Written by the AI from the texts below. Read them: they are the source.';
const cited = (text, refs = []) => esc(text).replace(/\[(\d)\]/g, (m, n) => `<sup>${esc(refs[n - 1] || n)}</sup>`);
function aiBlock(text, refs) {
  const b = el(`<div class="aiw"><div class="t"></div><small>${AI_NOTE}</small></div>`);
  b.querySelector('.t').innerHTML = cited(text, refs);
  return b;
}

/** The texts a reply shows, as the chat model reads them: [{ ref, text }]. */
async function textsOf(r) {
  const out = [];
  for (const id of r.hadith || []) {
    const h = await one('SELECT book, n, en, matn, ar FROM hadith WHERE id=?', [id]);
    out.push({ ref: `${bookName(h.book)} ${h.n}`, text: (h.en || h.matn || h.ar || '').replace(/^Narrated [^:]{2,60}:\s*/, '').slice(0, 500) });
  }
  for (const [s2, a2] of r.verses || []) {
    const v = await one('SELECT en FROM ayah WHERE s=? AND a=?', [s2, a2]);
    out.push({ ref: `Quran ${s2}:${a2}`, text: v.en });
  }
  return out;
}

async function drawReply(r) {
  const a = el(`<div class="a"><div class="mk">${icon('ai')}</div><div class="in"></div></div>`);
  const inn = a.querySelector('.in');
  const onl = { yes: r.again ? ` · searched again as "${r.again}", key used` : ' · key used',
    none: ' · key used: none of these fit well', offline: ' · offline: no connection',
    failed: ' · offline: the key got no answer', off: ' · offline', nokey: ' · offline' }[r.online] || '';
  if (r.did) inn.append(el(`<div class="did">${esc(r.did)}${esc(onl)}</div>`));
  if (r.say) inn.append(el(`<div class="say">${r.say}</div>`));
  if (r.ai) inn.append(aiBlock(r.ai, r.refs));
  const re = r.marks?.length ? markerOf(r.marks.map(m => ({ as: [m] }))) : null;
  if (r.root) inn.append(await rootCard(r));
  if (r.narrator) inn.append(await narratorCard(r.narrator));
  if (r.surah) {
    const s = SURAHS[r.surah];
    const b = el(`<button class="bm"><div class="top"><b>${s.n}. ${esc(s.name)}</b><span class="arn" style="font-size:18px">${esc(s.ar)}</span></div>
      <p>${esc(s.meaning)} · ${s.ayahs} verses · ${s.place}</p></button>`);
    b.onclick = async () => push((await import('./quran.js')).surahScreen(r.surah));
    inn.append(b);
  }
  if (r.chain) {
    const c = el(`<div class="chainlist">${r.chain.map((n, i) => `<button ${n.id ? `data-n="${n.id}"` : 'disabled'}><span class="i">${i + 1}</span><span class="arn">${esc(n.ar)}</span>${n.en ? `<small>${esc(n.en)}</small>` : ''}</button>`).join('')}</div>`);
    c.onclick = async e => { const b = e.target.closest('[data-n]'); if (b) push((await import('./chain.js')).narratorScreen(+b.dataset.n)); };
    inn.append(c);
  }
  for (const it of r.mine || []) inn.append(await savedCard(it, re));
  for (const id of r.hadith || []) inn.append(await hadithCard(id, re));
  const lh = (r.hadithCount || 0) - (r.offH || 0) - (r.hadith || []).length, lv = (r.verseCount || 0) - (r.offV || 0) - (r.verses || []).length;
  if (lh > 0) inn.append(el(`<div class="more">+${num(lh)} more narrations</div>`));
  for (const v of r.verses || []) inn.append(await verseCard(v, re));
  if (lv > 0) inn.append(el(`<div class="more">+${num(lv)} more verses</div>`));
  if (r.chips?.length) inn.append(el(`<div class="sugg">${r.chips.map(c => `<button data-chip="${esc(c)}">${esc(c)}</button>`).join('')}</div>`));
  // not checked online (no connection then, no answer, or the check switched off): a button to check it now, the reply
  // drawn again in Haiku's order
  if (['offline', 'failed', 'off'].includes(r.online) && r.ctx?.text && !r.offH && !r.offV) {
    const b = el(`<button class="chkon">Check online</button>`);
    b.onclick = async () => {
      // the key switched off (Settings › API key) or never added: said first, not checked behind the person's back
      if (!onlineCheckOn() || !(await import('./ownkey.js')).ownKey()) {
        const has = !!(await import('./ownkey.js')).ownKey();
        const n = el(`<div class="chkoff"><b>${has ? 'Your Claude key is turned off' : 'No Claude key yet'}</b>
          <span>${has ? 'Turn it on first to check results online.' : 'Add your own key to check results online.'}</span>
          <button class="btn gold">${has ? 'Turn on and check' : 'How to get a key'}</button></div>`);
        n.querySelector('button').onclick = async () => {
          if (!has) { push(keyHowScreen()); return; }
          localStorage.setItem('online_rank', '1'); n.remove(); b.hidden = false; b.click();
        };
        b.hidden = true; b.after(n);
        return;
      }
      b.disabled = true; b.textContent = 'Checking…';
      const c = r.ctx;
      const r2 = await topicReply({ tp: await topicOf(c.text), text: c.text, topicText: c.topicText, where: c.where, book: c.book || '', sahih: c.sahih, force: true });
      if (['offline', 'failed'].includes(r2.online)) { b.disabled = false; b.textContent = r2.online === 'offline' ? 'No connection: try again' : 'No answer: try again'; return; }
      r2.chips = r.chips;
      a.replaceWith(await drawReply(r2));
    };
    inn.append(b);
  }
  return a;
}

// ---------------------------------------------------------------- the screen and chats
const titleOf = (text, r) => {
  if (r.root) return `Root ${rootSpaced(r.root)}`;
  if (r.narrator) return text.replace(/[?.!]+$/, '').replace(/^who (is|was)\s+/i, '');
  if (r.topicText) return (r.verses && !r.hadith ? 'Verses on ' : 'Hadith on ') + r.topicText;
  return text.length > 34 ? text.slice(0, 32) + '…' : text;
};

// How Ask works: offline, and a Claude key for more accurate results. A card over the screen without dimming it.
function askHow() {
  const key = !!ownKey();
  const on = key && onlineCheckOn();
  const box = sheet(`<h3 style="margin:4px 0 4px">How Ask works</h3>
    <div class="tnote" style="margin-bottom:12px">Only what is in the books; it gives no rulings.</div>
    <div class="howrow"><span class="hi">${icon('find')}</span><div><b>On your phone</b>
      <p>No internet needed. It searches by your words, and by meaning once that is downloaded. It can miss the hadith you
      have in mind, and what comes first changes with how you ask.</p></div></div>
    <div class="howrow rec"><span class="hi">${icon('ai')}</span><div><b>With Claude <em>Recommended</em></b>
      <p>Claude Haiku reads the nearest texts and picks the one you describe, so a hadith you half remember comes first far
      more often.</p>
      <small>${on ? 'On: your key is saved and in use.' : key ? 'Your key is saved but turned off (Settings › API key).' : 'Your own key: about $0.0007 a question, every $1 about 1,400 questions.'}</small></div></div>
    <div class="bar2" style="padding:0;margin-top:14px"><button class="btn" data-later>${key ? 'Close' : 'Later'}</button>${key ? '' : '<button class="btn gold" data-how>How to get a key</button>'}</div>`);
  box.previousElementSibling?.classList.add('clear');   // the screen stays as it is behind it
  box.querySelector('[data-later]').onclick = () => closeSheet(true);
  box.querySelector('[data-how]')?.addEventListener('click', () => { closeSheet(true); push(keyHowScreen()); });
}

export function askScreen() {
  const s = screen({ title: 'Ask', back: false,
    right: `<button class="iconbtn qhow" data-how aria-label="How Ask works">?</button><button class="pill" data-newchat>New chat</button>` });
  s.head.insertAdjacentHTML('afterbegin', `<button class="iconbtn menu" data-chats aria-label="Past chats"><i></i><i></i><i></i></button>`);
  s.node.classList.add('askscr');
  const compose = el(`<div class="compose"><div class="box2"><textarea rows="1" placeholder="Ask about a hadith, verse or word" enterkeyhint="send"></textarea>
    <button class="send" aria-label="Ask">${icon('send')}</button></div></div>`);
  s.node.insertBefore(compose, s.body.nextSibling);
  const ta = compose.querySelector('textarea');
  let chatId = null, chatMade = 0, ctx = {}, busy = false;
  const h1 = s.head.querySelector('h1');
  const welcome = () => {
    s.body.innerHTML = '';
    s.body.append(el(`<div class="askhi"><div class="mk">${icon('ai')}</div><b>Ask the books</b>
      <span>Find hadith, verses, words and narrators. Only what is in the books; no rulings.</span></div>`));
    // once a phone: how Ask works (the ? beside New chat shows it again)
    if (!localStorage.getItem('ask_intro') && !ownKey()) { localStorage.setItem('ask_intro', '1'); setTimeout(askHow, 400); }
    const ex = el(`<div class="sugg wrap">${EXAMPLES.map(e => `<button data-chip="${esc(e)}">${esc(e)}</button>`).join('')}</div>`);
    s.body.append(ex);
    // search by meaning not on the phone yet: offered here (mind.js)
    if (!mindReady()) s.body.append(mindCard());
  };
  const scrollEnd = () => requestAnimationFrame(() => { s.body.scrollTop = s.body.scrollHeight; });
  const addQ = text => { s.body.querySelector('.askhi')?.remove(); s.body.querySelector('.sugg.wrap')?.remove(); const e = el(`<div class="q">${esc(text)}</div>`); s.body.append(e); return e; };
  // a new question goes to the top of the screen, its answer read from there down (not the screen thrown to the end)
  const toQ = e => requestAnimationFrame(() => s.body.scrollTo({ top: e.getBoundingClientRect().top - s.body.getBoundingClientRect().top + s.body.scrollTop - 10, behavior: 'smooth' }));
  // the round button to the end, shown while the end is out of sight
  const down = el(`<button class="todown" aria-label="To the end" hidden><svg viewBox="0 0 24 24"><path d="M12 5v14M6 13l6 6 6-6"/></svg></button>`);
  compose.append(down);
  down.onclick = () => s.body.scrollTo({ top: s.body.scrollHeight, behavior: 'smooth' });
  const seeDown = () => { down.hidden = s.body.scrollHeight - s.body.scrollTop - s.body.clientHeight < 160; };
  s.body.addEventListener('scroll', seeDown, { passive: true });
  const chat = {
    async ask(text, opts = {}) {
      text = text.trim();
      if (!text || busy) return;
      busy = true;
      const qel = addQ(text);
      const wait = el('<div class="a"><div class="mk">' + icon('ai') + '</div><div class="in"><div class="dots"><i></i><i></i><i></i></div></div></div>');
      s.body.append(wait);
      toQ(qel);
      let r;
      try {
        const f = opts.quote != null ? null : followUp(text, ctx);
        if (f?.act === 'nav') { r = null; await chipAct(f.chip, ctx, chat, true); }
        // a quote: by its exact words, else by words and meaning on the phone alone (the Claude key is never used for it)
        else if (opts.quote != null) r = await quoteReply(text, opts.quote) || await answer(text, {}, true);
        else r = (f && await followReply(f, ctx, text)) || await answer(text, ctx);
      } catch (e) { r = { say: 'Something went wrong looking that up.' }; console.error(e); }
      wait.remove();
      if (!r) { s.body.querySelector('.q:last-of-type')?.remove(); busy = false; return; }   // a page was opened: nothing to say
      const shown = await drawReply(r);
      s.body.append(shown);
      if (r.ctx) ctx = r.keep ? { ...ctx, ...r.ctx } : r.ctx;
      if ((r.hadith?.length || r.verses?.length) && await canWrite()) {   // the chat model writes the answer from them
        const blk = aiBlock('');
        blk.classList.add('writing');
        const at = shown.querySelector('.say') || shown.querySelector('.did');
        at ? at.after(blk) : shown.querySelector('.in').prepend(blk);
        scrollEnd();
        try {
          const texts = await textsOf(r);
          r.refs = texts.map(t => t.ref.replace(/^Sahih al-|^Sunan |^Jami' at-/, ''));
          const said = await write(text, texts, () => {});   // shown only once whole and checked
          if (said && fitToShow(said, texts)) { r.ai = said; blk.querySelector('.t').innerHTML = cited(said, r.refs); }
          else { blk.remove(); console.warn('reply not shown', said); }
        } catch (e) { console.warn('writing', e); blk.remove(); }
        blk.classList.remove('writing');
      }
      const now = Date.now();
      if (chatId && chatMade) chatId = (await one('SELECT id FROM chat WHERE made=?', [chatMade], 'user'))?.id ?? null;   // renumbered by a sync
      if (!chatId) {
        chatMade = now;
        await run('INSERT INTO chat (title, made, used) VALUES (?,?,?)', [titleOf(text, r), now, now]);
        chatId = (await one('SELECT id FROM chat ORDER BY id DESC LIMIT 1', [], 'user')).id;
        h1.textContent = titleOf(text, r);
      } else await run('UPDATE chat SET used=? WHERE id=?', [now, chatId]);
      await run('INSERT INTO msg (chat, who, body, made) VALUES (?,?,?,?)', [chatId, 'me', JSON.stringify({ text }), now]);
      await run('INSERT INTO msg (chat, who, body, made) VALUES (?,?,?,?)', [chatId, 'ask', JSON.stringify(r), now + 1]);
      busy = false;
      toQ(qel);
      setTimeout(seeDown, 400);
    },
  };
  const open = async id => {
    chatId = id; ctx = {};
    s.body.innerHTML = '';
    const c = await one('SELECT * FROM chat WHERE id=?', [id], 'user');
    chatMade = c?.made || 0;
    h1.textContent = c?.title || 'Ask';
    for (const m of await q('SELECT * FROM msg WHERE chat=? ORDER BY made', [id], 'user')) {
      const b = JSON.parse(m.body);
      if (m.who === 'me') addQ(b.text);
      else { s.body.append(await drawReply(b)); if (b.ctx) ctx = b.keep ? { ...ctx, ...b.ctx } : b.ctx; }
    }
    scrollEnd();
  };
  const fresh = () => { chatId = null; chatMade = 0; ctx = {}; h1.textContent = 'Ask'; welcome(); };
  const send = () => { const t = ta.value; ta.value = ''; ta.style.height = ''; chat.ask(t); };
  globalThis.__askSend = t => { ta.value = t; send(); };   // the home page's box asks here
  globalThis.__askQuote = (t, kind = '') => chat.ask(t, { quote: kind });   // a quote's magnifier (quote.js), in the chat open
  compose.querySelector('.send').onclick = send;
  ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } };
  ta.oninput = () => { ta.style.height = 'auto'; ta.style.height = Math.min(120, ta.scrollHeight) + 'px'; };
  s.body.onclick = e => { const c = e.target.closest('[data-chip]'); if (c) chipAct(c.dataset.chip, ctx, chat); };
  s.head.querySelector('[data-newchat]').onclick = fresh;
  s.head.querySelector('[data-how]').onclick = askHow;
  s.head.querySelector('[data-chats]').onclick = () => chatsPanel(s, open, fresh, () => chatId);
  fresh();
  setTimeout(() => { loadMind().catch(() => {}); warmUp(); }, 400);
  return s;
}

/** Past chats: a panel from the left, newest first by day, searchable; × deletes (a second tap to be sure). */
async function chatsPanel(s, open, fresh, current) {
  const dim = el('<div class="dim sdim"></div>');
  const side = el(`<div class="side"><button class="newc">+ New chat</button>
    <div class="s2">${icon('find')}<input placeholder="Search chats"></div><div class="chl"></div></div>`);
  s.node.append(dim, side);
  const shut = () => { dim.remove(); side.remove(); };
  dim.onclick = shut;
  side.querySelector('.newc').onclick = () => { shut(); fresh(); };
  const list = side.querySelector('.chl');
  const all = await q(`SELECT c.*, (SELECT count(*) FROM msg m WHERE m.chat=c.id AND m.who='me') AS k FROM chat c ORDER BY used DESC`, [], 'user');
  const dayOf = t => {
    const d = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5);
    return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : d < 7 ? 'This week' : d < 31 ? 'This month' : 'Earlier';
  };
  const draw = f => {
    list.innerHTML = '';
    let last = '';
    const shown = all.filter(c => !f || c.title.toLowerCase().includes(f));
    if (!shown.length) list.append(el(`<div class="empty" style="padding:20px 4px">${all.length ? 'No chat by that name.' : 'No chats yet.'}</div>`));
    for (const c of shown) {
      const d = dayOf(c.used);
      if (d !== last) { list.append(el(`<h5>${d}</h5>`)); last = d; }
      const r = el(`<div class="ch${c.id === current() ? ' on' : ''}"><button class="t"><b>${esc(c.title)}</b><span>${c.k} ${c.k === 1 ? 'question' : 'questions'}</span></button><button class="x" aria-label="Delete">×</button></div>`);
      r.querySelector('.t').onclick = () => { shut(); open(c.id); };
      r.querySelector('.x').onclick = async e => {
        const x = e.currentTarget;
        if (!x.classList.contains('sure')) { x.classList.add('sure'); x.textContent = 'Delete'; return; }
        await run('DELETE FROM msg WHERE chat=?', [c.id]);
        await run('DELETE FROM chat WHERE id=?', [c.id]);
        all.splice(all.indexOf(c), 1);
        if (c.id === current()) fresh();
        draw(f);
        toast('Chat deleted');
      };
      list.append(r);
    }
  };
  side.querySelector('input').oninput = e => draw(e.target.value.trim().toLowerCase());
  draw('');
}
