// Tajweed colours on the Quran's Arabic: each rule's letters in its colour (the usual colours of colour-coded mushafs,
// made lighter for the dark screen). The rules are cpfair/quran-tajweed's (CC BY 4.0), carried over to our words by
// data/tools/tajweed.py into tajweed.json: { rules, a: { "s:a": [[word, start, end, rule], ...] } }, fetched the first
// time colours are on. Switched in the surah's Reading panel, its mushaf icon (localStorage tajweed = 1).
import { esc } from './ui.js';

// Two ways to colour (the Reading panel; localStorage tajweed_style):
// - simple (the first): the rules of ن and م and the bounce only, six colours, as most printed colour-coded mushafs and
//   the common Quran apps show them (the owner 2026-12-10: the colours he knows, from the Quran app he reads)
// - full: every rule cpfair marks, the stretches and the silent letters too, fourteen groups
// Each group: its colour, its Arabic name, how it is said (its letters coloured in the line), a word to show it
export const SIMPLE = [
  { name: 'Nasal hum', ar: 'غُنَّة', c: '#e07200', rules: ['ghunnah'],
    how: 'نّ or مّ: hum through the nose for 2 counts.', ex: ['إِ', 'نَّ', 'هَا'], say: 'in-nnna-haa' },
  { name: 'Hidden', ar: 'إِخْفَاء', c: '#ff4a4a', rules: ['ikhfa', 'ikhfa_shafawi'],
    how: 'ن or tanween before one of 15 letters, or مْ before ب: said softly, through the nose.', ex: ['مِ', 'ن', ' قَبْلِ'], say: 'mi(n) qabli, the n hummed' },
  { name: 'Merge with hum', ar: 'إِدْغَام بِغُنَّة', c: '#d36be3', rules: ['idghaam_ghunnah', 'idghaam_shafawi'],
    how: 'ن or tanween goes into ي ن م و, or مْ into م: one letter, with a hum.', ex: ['مَ', 'ن', ' يَقُولُ'], say: 'may-yaqoolu' },
  { name: 'Merge, no hum', ar: 'إِدْغَام بِلَا غُنَّة', c: '#9a9a9a', rules: ['idghaam_no_ghunnah'],
    how: 'ن or tanween goes into a following ل or ر, with no hum.', ex: ['مِ', 'ن', ' رَّبِّهِمْ'], say: 'mir-rabbihim' },
  { name: 'ن becomes م', ar: 'إِقْلَاب', c: '#5a93ff', rules: ['iqlab'],
    how: 'ن or tanween before ب is said as م, with a hum.', ex: ['مِ', 'نۢ', ' بَعْدِ'], say: 'mim-ba‘di' },
  { name: 'Bounce', ar: 'قَلْقَلَة', c: '#4fb52a', rules: ['qalqalah'],
    how: 'ق ط ب ج د without a vowel: let it bounce a little.', ex: ['أَحَ', 'د', ''], say: 'ahad(e), a light echo' },
];
export const FULL = [
  { name: 'Silent', ar: 'لَا يُنْطَق', c: '#8d9593', rules: ['hamzat_wasl', 'silent', 'lam_shamsiyyah'],
    how: 'Written, but not said.', ex: ['', 'ٱل', 'شَّمْسِ'], say: 'ash-shams, not al-shams' },
  { name: 'Stretch 2', ar: 'مَدّ طَبِيعِيّ', c: '#8fb0ff', rules: ['madd_2'],
    how: 'Hold the vowel for 2 counts.', ex: ['قَ', 'ا', 'لَ'], say: 'qaa-la' },
  { name: 'Stretch 2, 4 or 6 when stopping', ar: 'مَدّ عَارِض', c: '#7c8cff', rules: ['madd_246'],
    how: 'Stopping on this word: hold it 2, 4 or 6 counts.', ex: ['ٱلْعَٰلَمِ', 'ي', 'نَ'], say: 'al-‘aalameeeen (stopping)' },
  { name: 'Stretch 4 or 5', ar: 'مَدّ وَاجِب وَجَائِز', c: '#5f86ff', rules: ['madd_munfasil', 'madd_muttasil'],
    how: 'A long vowel before ء: hold it 4 or 5 counts.', ex: ['جَ', 'آ', 'ءَ'], say: 'jaaaa-a' },
  { name: 'Stretch 6', ar: 'مَدّ لَازِم', c: '#c2a1ff', rules: ['madd_6'],
    how: 'A long vowel before ـّ or ـْ: always 6 counts.', ex: ['وَلَا ٱلضَّ', 'آ', 'لِّينَ'], say: 'wa lad-daaaaaal-leen' },
  { name: 'Nasal hum', ar: 'غُنَّة', c: '#ff9a4a', rules: ['ghunnah'],
    how: 'نّ or مّ: hum through the nose for 2 counts.', ex: ['إِ', 'نَّ', ''], say: 'in-nnna' },
  { name: 'Hidden ن', ar: 'إِخْفَاء', c: '#d277ff', rules: ['ikhfa'],
    how: 'ن not said fully: a soft nasal sound, the tongue not touching.', ex: ['مِ', 'ن', ' قَبْلِ'], say: 'mi(n) qabli, the n hummed' },
  { name: 'Hidden مْ', ar: 'إِخْفَاء شَفَوِيّ', c: '#ff6fd8', rules: ['ikhfa_shafawi'],
    how: 'مْ before ب: lips lightly closed, a nasal hum.', ex: ['تَرْمِيهِ', 'م', ' بِحِجَارَةٍ'], say: 'tarmeehi(m) bi-hijaarah' },
  { name: 'Merge with hum', ar: 'إِدْغَام بِغُنَّة', c: '#3fcf9f', rules: ['idghaam_ghunnah'],
    how: 'ن goes into the next letter (ي ن م و), with a hum.', ex: ['مَ', 'ن', ' يَقُولُ'], say: 'may-yaqoolu' },
  { name: 'Merge, no hum', ar: 'إِدْغَام بِلَا غُنَّة', c: '#7fd85a', rules: ['idghaam_no_ghunnah'],
    how: 'ن goes into a following ل or ر, no hum.', ex: ['مِ', 'ن', ' رَّبِّهِمْ'], say: 'mir-rabbihim' },
  { name: 'م into م', ar: 'إِدْغَام شَفَوِيّ', c: '#b5e55c', rules: ['idghaam_shafawi'],
    how: 'مْ before م: one م, held with a hum.', ex: ['لَهُ', 'م', ' مَّا'], say: 'lahum-maa' },
  { name: 'Close letters merge', ar: 'إِدْغَام مُتَجَانِسَيْن', c: '#a6b8b4', rules: ['idghaam_mutajanisayn', 'idghaam_mutaqaribayn'],
    how: 'A letter goes into a next one said in nearly the same place.', ex: ['قَ', 'د', ' تَّبَيَّنَ'], say: 'qat-tabayyana' },
  { name: 'ن becomes م', ar: 'إِقْلَاب', c: '#4fcdfd', rules: ['iqlab'],
    how: 'ن before ب is said as م, with a hum.', ex: ['مِ', 'نۢ', ' بَعْدِ'], say: 'mim-ba‘di' },
  { name: 'Bounce', ar: 'قَلْقَلَة', c: '#ff5a5f', rules: ['qalqalah'],
    how: 'ق ط ب ج د without a vowel: let it bounce a little.', ex: ['أَحَ', 'د', ''], say: 'ahad(e), a light echo' },
];
export const tajweedStyle = () => localStorage.getItem('tajweed_style') === 'full' ? 'full' : 'simple';
/** The groups of the style chosen, in the key's order. */
export const groups = () => tajweedStyle() === 'full' ? FULL : SIMPLE;
const colourOf = {};
for (const [k, gs] of [['simple', SIMPLE], ['full', FULL]]) { colourOf[k] = {}; for (const g of gs) for (const r of g.rules) colourOf[k][r] = g.c; }

export const tajweedOn = () => localStorage.getItem('tajweed') === '1';
let data = null, loading = null;
/** The rules, fetched once (about 800 KB); null if they cannot be had. */
export function loadTajweed() {
  if (data) return Promise.resolve(data);
  return loading ||= fetch('tajweed.json').then(r => r.json()).then(d => (data = d)).catch(() => (loading = null));
}

/** A word's Arabic as HTML, its rules' letters coloured; plain if the rules are not loaded or it has none. */
export function colourWord(s, a, w, ar) {
  const spans = data?.a[`${s}:${a}`];
  const cps = [...ar], COLOUR = colourOf[tajweedStyle()];
  const colour = new Array(cps.length).fill('');
  if (spans) for (const [sw, st, en, r] of spans) if (sw === w) for (let k = st; k < en && k < cps.length; k++) colour[k] = COLOUR[data.rules[r]] || '';
  if (!colour.some(Boolean)) return esc(ar);
  // a coloured run of letters as one span (its own tag: the word card styles its span as the English line; a mark alone is coloured on its own, the letters still joining)
  let html = '', run = '', c = colour[0];
  const flush = () => { if (run) html += c ? `<tj style="color:${c}">${esc(run)}</tj>` : esc(run); run = ''; };
  cps.forEach((ch, k) => { if (colour[k] !== c) { flush(); c = colour[k]; } run += ch; });
  flush();
  return html;
}
