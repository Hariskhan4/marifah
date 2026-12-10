// Facts the screens share: the books, grades in words and colours, the critics' grade terms.
import { q, plain } from './db.js';
import { esc } from './ui.js';

export let BOOKS = {};       // id -> { id, name, ar, hadiths, chapters }
export let SURAHS = [];      // n -> { n, ar, name, meaning, place, ayahs }
export let INFO = {};
let TERMS = [];              // { ar, plain, en, kind }, longest first

export const SPINE = { bukhari: '#2f7a55', muslim: '#2f5f7a', abudawud: '#7a4a2f', tirmidhi: '#6b3b5a', nasai: '#8a6a2b', ibnmajah: '#3b4f6b',
  malik: '#5a6b2f', nawawi: '#7a3b3b', qudsi: '#4a3b7a', dehlawi: '#2f6b6b',
  riyadussalihin: '#2f6b4f', adab: '#7a5a2f', bulugh: '#5a2f6b', mishkat: '#2f4f7a', shamail: '#6b2f4f', hisn: '#4f6b2f', ahmad: '#6b5a2f', virtues: '#2f6b7a' };
export const SIX = ['bukhari', 'muslim', 'abudawud', 'tirmidhi', 'nasai', 'ibnmajah'];

export async function load() {
  const [books, surahs, info, terms] = await Promise.all([
    q('SELECT * FROM book'), q('SELECT * FROM surah ORDER BY n'), q('SELECT * FROM info'), q('SELECT * FROM term')]);
  for (const b of books) BOOKS[b.id] = b;
  SURAHS = [null, ...surahs];
  for (const r of info) INFO[r.k] = r.v;
  TERMS = terms.sort((a, b) => b.plain.length - a.plain.length);
}

/** The grade terms in some critic's (or a narrator's) words, as tools/terms.py finds them. */
export function termsIn(words) {
  let w = ' ' + plain(words) + ' ';
  const out = [];
  for (const t of TERMS) {
    const p = ' ' + t.plain + ' ';
    if (w.includes(p)) { out.push(t); w = w.split(p).join(' | '); }
  }
  return out;
}

export const termChips = ts => ts.length
  ? `<div class="terms">${ts.map(t => `<span class="t ${t.kind}"><bdi dir="rtl">${esc(t.ar)}</bdi>${esc(t.en)}</span>`).join('')}</div>` : '';

/** A narrator's grade as a colour: ok (trustworthy, a Companion), mid (truthful...), bad (weak...), none. */
export function gradeClass(grade) {
  if (!grade) return 'none';
  if (grade.includes('صحابي') || grade.includes('صحابية')) return '';
  const ks = termsIn(grade).map(t => t.kind);
  if (ks.includes('down')) return 'bad';
  if (ks.includes('mid')) return 'mid';
  if (ks.includes('up')) return '';
  return 'none';
}

/** A hadith's grade pill: the first grader's word, its colour by meaning. Bukhari and Muslim say their book. */
// short: just the grade's words ("Sahih", "Hasan Sahih"), its reasons left for the hadith's page
export function gradePill(h, short = false) {
  const gs = JSON.parse(h.grades || '[]');
  if (!gs.length) return h.book === 'bukhari' || h.book === 'muslim' ? '<span class="grade">Sahih collection</span>' : '';
  const g = (gs.find(x => /albani/i.test(x.name)) || gs[0]).grade;
  const low = g.toLowerCase();
  const cls = /da.?if|weak|munkar|mawdu|fabricat|shadh/.test(low) ? 'bad' : /hasan/.test(low) && !/sahih/.test(low) ? 'mid' : '';
  const word = short ? (g.match(/^\s*((?:sahih|saheeh|hasan|da.?if|weak|munkar|mawdu\S*|shadh)(?:\s+(?:sahih|saheeh|hasan|li\s*ghairihi|lighairihi))?)/i)?.[1] || g) : g;
  return `<span class="grade ${cls}">${esc(word.length > 22 ? word.slice(0, 20) + '…' : word)}</span>`;
}

export const gradesLine = h => JSON.parse(h.grades || '[]').map(g => `${esc(g.name)}: ${esc(g.grade)}`).join(' · ');

export const bookName = id => BOOKS[id]?.name || id;

// The verbal grammar of the Quranic Arabic Corpus, in a few plain words
const POS = { N: 'noun', PN: 'proper noun', ADJ: 'adjective', V: 'verb', PRON: 'pronoun', DEM: 'demonstrative', REL: 'relative pronoun',
  P: 'preposition', CONJ: 'conjunction', NEG: 'negative particle', T: 'time adverb', LOC: 'place adverb', INTG: 'question word',
  VOC: 'vocative', ACC: 'particle', EMPH: 'emphasis', COND: 'condition', INL: 'opening letters', SUB: 'subordinating', RES: 'restriction',
  PRO: 'prohibition', CERT: 'certainty', FUT: 'future', ANS: 'answer', AMD: 'amendment', EXP: 'exception', SUP: 'supplemental',
  INC: 'inceptive', RSLT: 'result', CAUS: 'cause', COM: 'accompaniment', PREV: 'preventive', EQ: 'equalization', INT: 'interpretation', SUR: 'surprise', RET: 'retraction', EXH: 'exhortation', EXL: 'explanation', IMPN: 'imperative noun', CIRC: 'circumstantial', AVR: 'aversion' };
const FEAT = { GEN: 'genitive', NOM: 'nominative', ACC: 'accusative', PERF: 'past', IMPF: 'present', IMPV: 'command',
  PASS: 'passive', ACT: 'active', PCPL: 'participle', VN: 'verbal noun', INDEF: 'indefinite', DEF: 'definite' };
export function grammar(g, pos = '') {
  if (!g) return '';
  const out = [];
  for (const seg of g.split(' + ')) {
    const f = seg.split('|');
    if (f.includes('PREF') || f.includes('SUFF')) {
      const lem = (f.find(x => x.startsWith('LEM:')) || '').slice(4);
      if (f.includes('DET')) out.push('al-');
      else if (f.includes('SUFF') && f.includes('PRON')) out.push('+ pronoun');
      else if (lem) out.push(lem + ' +');
      continue;
    }
    // the stem: its kind is the first field that names one (else the word's own part of speech)
    const kind = f.find(x => POS[x]) || pos;
    let s = POS[kind] || 'word';
    const form = f.find(x => /^\((I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)\)$/.test(x));
    if (form) s += ', form ' + form.slice(1, -1);
    if (f.includes('ACT') && f.includes('PCPL')) s = 'active participle';
    if (f.includes('PASS') && f.includes('PCPL')) s = 'passive participle';
    if (f.includes('VN')) s = 'verbal noun';
    for (const k of ['PERF', 'IMPF', 'IMPV', 'GEN', 'NOM', 'ACC'])
      if (f.includes(k) && !(k === 'ACC' && kind === 'ACC')) s += ', ' + FEAT[k];
    out.push(s);
  }
  return out.join(' ');
}

// Root letters in Latin, for reading aloud: s-m-w
const LAT = { ا: 'a', أ: "'", إ: "'", ء: "'", ؤ: "'", ئ: "'", ب: 'b', ت: 't', ث: 'th', ج: 'j', ح: 'ḥ', خ: 'kh', د: 'd', ذ: 'dh', ر: 'r', ز: 'z',
  س: 's', ش: 'sh', ص: 'ṣ', ض: 'ḍ', ط: 'ṭ', ظ: 'ẓ', ع: "'", غ: 'gh', ف: 'f', ق: 'q', ك: 'k', ل: 'l', م: 'm', ن: 'n', ه: 'h', و: 'w', ي: 'y', ى: 'y' };
export const rootLatin = r => [...(r || '')].map(c => LAT[c] || c).join('-');
export const rootSpaced = r => [...(r || '')].join(' ');

/** Where a surah came down, as a small picture: the Kaaba for Makkah, the Prophet's mosque for Madinah. */
// Makkah's Kaaba and Madinah's dome and minaret, drawn in lines as the app's other icons (here, not in index.html, so a
// live update carries them)
const KAABA = '<path d="M3 8.5h13v12H3zM3 8.5 7.5 5H21l-5 3.5M16 20.5l5-3.5V5M3 11.5h13l5-3.5M7.5 20.5v-4.5h3v4.5"/>';
const NABAWI = '<path d="M2 21h14.5M3.5 21v-4.5a5.75 5.75 0 0 1 11.5 0V21M9.25 10.75V8M19.5 21V9.5M19.5 9.5l-1.6-1.2 1.6-5 1.6 5zM17.5 21h4M18 14h3"/>';
export const placeIcon = place => /^Mec|Makk/i.test(place || '')
  ? `<svg class="pl" viewBox="0 0 24 24" role="img" aria-label="Makkah">${KAABA}</svg>`
  : `<svg class="pl" viewBox="0 0 24 24" role="img" aria-label="Madinah">${NABAWI}</svg>`;
export const placeName = place => /^Mec|Makk/i.test(place || '') ? 'Makkah' : 'Madinah';
