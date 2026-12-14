// A magnifier in front of every verse or hadith quoted in a tafsir, a commentary or a hadith's own text: tapped, Ask
// opens (the chat that was open there) with the quote asked, and finds it by its words (ask.js quoteReply): the verse
// or the hadith it is from, shown in the chat.
import { icon } from './ui.js';

const LENS = kind => `<button class="qlens" data-qk="${kind}" aria-label="Find this quote">${icon('find')}</button>`;
// the quote's own words: no brackets, quotation marks or verse numbers round it
// Arabic words (a word with its vowel marks is one word)
const arWords = t => t.split(/\s+/).filter(x => /[\u0621-\u064A]/.test(x)).length;
const words = t => t.replace(/[{}«»﴿﴾()"“”\[\]۝٠-٩0-9]/g, ' ').replace(/[\s‏]+/g, ' ').trim();

/** Puts a magnifier in front of each element in root matching sel (kind: 'verse', 'hadith' or '' for either), when it
 *  holds at least two Arabic words. Each quote's words are kept on its magnifier. */
export function lensify(root, sel, kind = '') {
  for (const e of root.querySelectorAll(sel)) {
    if (e.previousElementSibling?.classList.contains('qlens') || e.firstElementChild?.classList.contains('qlens')) continue;
    const t = words((e.querySelector(':scope > .tq, :scope > .th') || e).textContent);
    if (arWords(t) < 2) continue;
    // either: a hadith if it is in «», a verse if in ﴿﴾ or {}
    const k = kind || e.dataset.qk || (/«/.test(e.textContent) ? 'hadith' : /[﴿{]/.test(e.textContent) ? 'verse' : '');
    // in front of a quote inside a line; at the start of a paragraph that is a quote (not on a line of its own)
    const inline = /^(I|SPAN|B)$/.test(e.tagName);
    e.insertAdjacentHTML(inline ? 'beforebegin' : 'afterbegin', LENS(k));
    (inline ? e.previousElementSibling : e.firstElementChild).dataset.q = t;
  }
}

/** A verse quoted {as the books and al-Sa'di mark it}: escaped text (or markup) in, the quote wrapped with its magnifier. */
export function lensBraces(escaped) {
  return escaped.replace(/\{([^{}<>]{6,400})\}/g, (m, inner) =>
    arWords(words(inner)) < 2 ? m : (() => {
      // the magnifier kept on one line with the quote's first word (it had been left at the end of the line before)
      const i = inner.trimStart().search(/\s/), first = i < 0 ? inner.trim() : inner.trimStart().slice(0, i), rest = i < 0 ? '' : inner.trimStart().slice(i);
      return `<span class="qtext"><span class="qkeep">${LENS('verse').replace('<button', `<button data-q="${words(inner).replace(/"/g, '')}"`)}{${first}</span>${rest}}</span>`;
    })());
}

// one listener for the whole app: a magnifier tapped anywhere
addEventListener('click', async e => {
  const b = e.target.closest?.('.qlens');
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  (await import('./main.js')).goTab('ask');
  for (let i = 0; i < 40 && !globalThis.__askQuote; i++) await new Promise(r => setTimeout(r, 50));
  globalThis.__askQuote?.(b.dataset.q, b.dataset.qk);
}, true);
