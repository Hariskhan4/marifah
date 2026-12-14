// What the app puts right in the narrator data (only what is checked is shown as a narrator: see linkState) (made by data/tools/narrfix.py into narrfix.json, beside this file so a
// live update brings it): Ibn Hajar's own verdict, generation and death year from Taqrib al-Tahdhib where the narrator
// is matched to his entry for certain; chains that disagree with the names the book itself gives, hidden; a link the
// graph has as another man, named as the book names it; and the graph's placeholders shown as what they mean.

let fix = null, loading = null;
const EMPTY = { t: {}, hide: [], link: {}, mark: {}, s: {}, off: [] };

/** Loads the fixes once (relative to this file: a live update's copy, not the installed one). */
export function narrFix() {
  if (fix) return Promise.resolve(fix);
  return loading ||= fetch(new URL('./narrfix.json', import.meta.url)).then(r => r.json()).catch(() => EMPTY).then(j => {
    fix = { ...EMPTY, ...j, hideSet: new Set(j.hide || []) };
    return fix;
  });
}

const key = (book, n) => `${book} ${n}`;
/** Is chain c of this hadith hidden: its names disagree with the book's own? */
export const hiddenChain = (book, n, c) => !!fix?.hideSet.has(`${key(book, n)} ${c}`);
/** Chains not shown at all for this book: never measured against its own names (Musnad Ahmad, al-Adab al-Mufrad, Shama'il). */
const OFF0 = ['ahmad', 'adab', 'shamail'];   // as narrfix.json's off, for a page drawn before it has loaded
export const chainOff = book => (fix?.off || OFF0).includes(book);
/** What is known of link pos (from 1) of a chain: 't' checked against the book's name (linked), 'u' the book's name fits more
 *  than one man there, 'b' the book names another man, 'n' not checked (the book's text was not read that far), 'm' a
 *  placeholder, 'x' not part of this chain (a second route joined on). */
export const linkState = (book, n, c, pos) => fix?.s[`${key(book, n)} ${c}`]?.[pos - 1] || 't';
/** The name the book gives at this link, where the graph has another man there; else null. */
export const bookNameAt = (book, n, c, pos) => fix?.link[`${key(book, n)} ${c} ${pos}`] || null;

// The graph's placeholders: not people, a word about the chain at that place
export const MARKS = {
  mursal: ['Not joined to the Prophet ﷺ here', 'The one who heard it from the Prophet ﷺ is not named (mursal).'],
  break: ['A gap in the chain here', 'A narrator between these two is missing (munqati\').'],
  muallaq: ['The first links are left out', 'The compiler gives the chain from here on, without his own teachers (mu\'allaq).'],
  unnamed: ['A man not named', 'The chain says "a man" or "someone" here (mubham).'],
};
export const markOf = id => fix?.mark[id] || null;

/** Ibn Hajar's entry for this narrator: { no, words, short, gen, death } or null. */
export function ibnHajar(id) {
  const t = fix?.t[id];
  if (!t) return null;
  const [no, words, gen, death] = t;
  // his grade alone: the words before the generation ("من الخامسة") or the death, at most six
  const cut = words.search(/\s(من (كبار |صغار |أواسط )?(الأولى|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة|الحادية|الثانية عشرة))|\s(مات|توفي|قتل|اختلف|اتفقوا|قال|وقال|قيل|وقيل|يقال|ويقال|قدمه|روى|وروى)\s|،/);
  const short = (cut > 0 ? words.slice(0, cut) : words).split(/\s+/).slice(0, 6).join(' ');
  return { no, words, short, gen: gen || null, death: death || null };
}

/** A narrator row with Ibn Hajar's grade, generation and death where he is matched (the graph's grade kept as kg_grade). */
export function withIbnHajar(n) {
  if (!n) return n;
  const ih = ibnHajar(n.id);
  // not matched to Ibn Hajar for certain: the graph's grade, generation and dates are not shown (about 1 in 8 of its grades
  // differs from his, 1 in 12 generations is one off)
  if (!ih) return { ...n, kg_grade: n.grade, grade: null, generation: null, death: null, death_raw: null, born: null, age: null, noIH: true };
  return { ...n, kg_grade: n.grade, grade: ih.short, generation: ih.gen || n.generation, death: ih.death || n.death,
    death_raw: ih.death ? String(ih.death) : n.death_raw, ih };
}
