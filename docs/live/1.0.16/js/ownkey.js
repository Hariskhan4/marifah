// Someone's own Claude Console key (Settings > Your own Claude key): Ask's online check then goes from this phone
// straight to Anthropic with their key, billed to their account, and never through our rank-worker. The key is kept
// on this phone only (localStorage own_claude_key) and sent only to api.anthropic.com.
// The prompt and the reading of the answer began as rank-worker's (no longer deployed).
const URL_ = 'https://api.anthropic.com/v1/messages';
const SYSTEM = 'You pick which hadith or Quran verses a person is looking for. You get their search and numbered texts. '
  + 'Answer only with the numbers of the texts that are what they ask for: the very story, saying, ruling or subject they describe, '
  + 'not one that only shares some words or a nearby subject. Best first, at most 5, separated by commas. If none is, answer 0, '
  + 'then on a new line WORDS: and a short English search (3 to 6 words) in the words such a hadith or verse itself would use '
  + '(the plain act or thing it names, as a translation of it would say it).';
const MOST = 50, TEXT = 700, Q = 300;

export const ownKey = () => localStorage.getItem('own_claude_key') || '';
export const setOwnKey = k => k ? localStorage.setItem('own_claude_key', k) : localStorage.removeItem('own_claude_key');

// One call to the Messages API. -> { status, body } (body parsed), through Android's own networking in the app.
async function post(key, payload, wait = 15000) {
  const headers = { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01',
    // the web view on a laptop calls from a page; Anthropic asks pages to say they mean to
    'anthropic-dangerous-direct-browser-access': 'true' };
  const http = window.Capacitor?.Plugins?.CapacitorHttp;
  if (http) {
    const r = await http.request({ url: URL_, method: 'POST', headers, data: payload, connectTimeout: 6000, readTimeout: wait });
    return { status: r.status, body: typeof r.data === 'string' ? JSON.parse(r.data || '{}') : r.data };
  }
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), wait);
  try {
    const r = await fetch(URL_, { method: 'POST', signal: stop.signal, headers, body: JSON.stringify(payload) });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  } finally { clearTimeout(t); }
}

/** rank-worker's /rank, done here with their key: { q, texts: [{ k, t }] } -> { best, words } or null. */
export async function rankOwn(data) {
  const key = ownKey();
  if (!key) return null;
  const q = String(data.q || '').slice(0, Q).trim();
  const texts = (data.texts || []).slice(0, MOST);
  if (!q || texts.length < 2) return { best: [] };
  const list = texts.map((x, n) => `${n + 1}. [${x.k === 'a' ? 'Quran' : 'Hadith'}] ${String(x.t || '').slice(0, TEXT)}`).join('\n');
  const r = await post(key, {
    model: 'claude-haiku-5-5', max_tokens: 3000, system: SYSTEM,
    thinking: { type: 'adaptive' }, output_config: { effort: 'low' },
    messages: [{ role: 'user', content: `Search: ${q}\n\n${list}` }],
  });
  if (r.status !== 200) return null;
  if (r.body.stop_reason === 'refusal') return { best: [] };
  const said = (r.body.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  const words = (said.match(/WORDS:\s*(.+)/) || [])[1]?.trim().slice(0, 80) || '';
  const nums = said.replace(/WORDS:.*/, '');
  const line = nums.trim().split('\n').filter(l => /^[\d,\s]+$/.test(l.trim())).pop() ?? nums;
  const best = [...new Set((line.match(/\d+/g) || []).map(Number).filter(n => n >= 1 && n <= texts.length).map(n => n - 1))].slice(0, 8);
  return { best, words: best.length ? '' : words };
}

// Haiku names the texts it knows the question means, as it knows them: references and a few words of their Arabic.
// Nothing it says is shown: Ask looks each one up in the books and puts what it finds among the texts Haiku then picks
// from (rankOwn), so a reference it has wrong finds nothing or a text that is not picked.
const NAME_SYSTEM = 'A person is looking for a hadith or Quran verse. Name the texts they mean, as you know them. '
  + 'refs: up to 6 references, hadith as book:number in sunnah.com numbering (book one of bukhari, muslim, abudawud, tirmidhi, '
  + 'nasai, ibnmajah, malik, ahmad, adab, riyadussalihin, mishkat, bulugh, nawawi40, qudsi40, shamail), Quran verses as surah:ayah. '
  + 'arabic: up to 3 short exact phrases (3 to 6 words) from the Arabic wording of those texts. '
  + 'If you do not know which texts they mean, give empty lists.';
const NAME_FORMAT = { type: 'json_schema', schema: { type: 'object', additionalProperties: false, required: ['refs', 'arabic'],
  properties: { refs: { type: 'array', items: { type: 'string' } }, arabic: { type: 'array', items: { type: 'string' } } } } };

/** The texts Haiku would name for a question: { refs: [...], arabic: [...] }, or null (no key, a failure). */
export async function nameOwn(question) {
  const key = ownKey();
  const q = String(question || '').slice(0, Q).trim();
  if (!key || !q) return null;
  const r = await post(key, {
    model: 'claude-haiku-5-5', max_tokens: 400, system: NAME_SYSTEM,
    thinking: { type: 'disabled' }, output_config: { format: NAME_FORMAT },
    messages: [{ role: 'user', content: q }],
  }, 10000);
  if (r.status !== 200 || r.body.stop_reason !== 'end_turn') return null;
  try { return JSON.parse((r.body.content || []).filter(b => b.type === 'text').map(b => b.text).join('')); } catch { return null; }
}

/** Whether a key works: one tiny call (a fraction of a cent). -> '' when it does, else why not, in words. */
export async function tryKey(key) {
  try {
    const r = await post(key, { model: 'claude-haiku-5-5', max_tokens: 8, messages: [{ role: 'user', content: 'Say OK.' }] }, 12000);
    if (r.status === 200) return '';
    if (r.status === 401) return 'Anthropic does not know this key.';
    if (r.status === 403) return 'This key may not use Claude Haiku.';
    if (r.status === 400 && /credit/i.test(JSON.stringify(r.body))) return 'The account has no credit left.';
    if (r.status === 429) return 'Too many calls just now; try again in a minute.';
    return `Anthropic answered ${r.status}.`;
  } catch { return 'Could not reach Anthropic. Are you online?'; }
}
