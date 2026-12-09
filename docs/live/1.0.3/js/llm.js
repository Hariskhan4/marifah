// The chat model on the phone (Qwen2.5-1.5B-Instruct through llama.cpp, LlmPlugin.java): it writes Ask's reply from
// the hadith and verses Ask found, and only from them. Not on a PC (no plugin) or before the model file is on the
// phone: Ask then answers as before.
const P = () => window.Capacitor?.Plugins?.Llm;
let loading = null, busy = Promise.resolve();

// Off until the owner decides (2026-12-08): on the phone, Qwen 1.5B and 3B both put a text's words under another's
// number, or brought in words from no given text. localStorage ai_write = '1' turns it on to try.
const ON = () => localStorage.getItem('ai_write') === '1';

export async function canWrite() {
  if (!ON()) return false;
  try { return !!P() && (await P().status()).have; } catch { return false; }
}

function load() {
  loading ||= P().load({ ctx: 4096, threads: 4 }).catch(e => { loading = null; throw e; });
  return loading;
}

const SYSTEM = `You are the helper inside Marifah, an app with the Quran and the six hadith books.
You are given numbered texts and a question. Answer from the texts ONLY.
- Write 2 to 4 short sentences. Put the text's number in brackets after each point, like [1] or [3]. Never write the books' names or verse numbers yourself: only [n].
- Use the texts that answer the question best, not just the first one. Say only what a text says: add nothing to it, no other hadith, verses, stories or advice.
- Never say a hadith is authentic or weak. Never give a ruling (halal, haram, allowed, must): say a scholar should be asked, then what the texts mention.
- If no text answers the question, say so in one sentence.
- Answer in the language of the question.
Example: "Before sleeping, the Prophet ﷺ taught to perform ablution, lie on the right side and say a supplication [2]. He also disliked sleeping before the night prayer [1]."`;

/** The prompt in Qwen's chat format. texts: [{ ref, text }]. */
function promptOf(question, texts) {
  // only the number and what it is: with the book's name beside it the model copies names out instead of answering
  const given = texts.map((t, i) => `[${i + 1}] (${t.ref.startsWith('Quran') ? 'a verse of the Quran' : 'a hadith'}) ${t.text}`).join('\n\n');
  return `<|im_start|>system\n${SYSTEM}<|im_end|>\n<|im_start|>user\nTexts:\n${given}\n\nQuestion: ${question}<|im_end|>\n<|im_start|>assistant\n`;
}

/** Writes a reply, calling onText(whole text so far) as it comes; resolves to the whole reply. One at a time. */
export function write(question, texts, onText) {
  const job = busy.then(async () => {
    await load();
    let out = '';
    const h = await P().addListener('piece', e => { out += e.t; onText(out); });
    try { await P().run({ prompt: promptOf(question, texts), max: 260, temp: 0.1 }); }
    finally { h.remove(); }
    return out.trim();
  });
  busy = job.catch(() => {});
  return job;
}

/** Loads the model ahead (it takes about half a minute the first time), so the first answer does not wait for it. */
export async function warmUp() { if (await canWrite()) load().catch(() => {}); }

export const stopWriting = () => P()?.stop();

/** Whether a reply may be shown. A small model can join two texts into one "quote" (it once put a supplication and
 *  Ayat al-Kursi together as one). Its reply must speak about the texts, never quote them: no quotation marks, no
 *  parentheses or brackets other than [n], no Arabic, no long stretch copied from a text, and it must cite one. */
export function fitToShow(reply, texts) {
  const r = reply.trim();
  if (!r || r.length > 900) return false;
  if (/["“”«»]|\([^)]{12,}\)|[؀-ۿ]/.test(r)) return false;
  if (!/\[\d\]/.test(r)) return false;
  const words = s => s.toLowerCase().replace(/[^a-z' ]/g, ' ').split(/\s+/).filter(Boolean);
  const said = words(r);
  for (const t of texts) {   // 12 words in a row from a text: copied, not told
    const tw = ' ' + words(t.text).join(' ') + ' ';
    for (let i = 0; i + 12 <= said.length; i++) if (tw.includes(' ' + said.slice(i, i + 12).join(' ') + ' ')) return false;
  }
  return true;
}
