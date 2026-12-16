// Settings, and "Sources and reliability": where every part of Marifah comes from, what is shown as published and
// what Marifah works out itself (and so can be wrong).
import { el, esc, icon, screen, push, sheet, closeSheet, toast } from './ui.js';
import { checkLive, running } from './live.js';
import { ownKey, setOwnKey, tryKey } from './ownkey.js';
import { INFO } from './data.js';
import { mindCard } from './mind.js';
import { hijri, hijriAuto, hijriShift, hijriWhere } from './home.js';
import * as sync from './sync.js';
import { privacyScreen, termsScreen, keyHowScreen } from './legal.js';

export function settingsScreen() {
  const s = screen({ title: 'Settings' });
  const how = el(`<button class="row"><span class="rico">${icon('find')}</span><div class="t"><b>How to search</b><span>What to type in Search and Ask for the best results</span></div></button>`);
  how.onclick = () => push(howScreen());
  const row = el(`<button class="row"><span class="rico">${icon('srcs')}</span><div class="t"><b>Sources and reliability</b><span>Where the text, translations, grades and narrators come from</span></div></button>`);
  row.onclick = () => push(sourcesScreen());
  // the online check (ask.js onlineOrder) and the Claude key it uses (ownkey.js): one row, all in its sheet
  const keyRow = el(`<button class="row"><span class="rico">${icon('key')}</span><div class="t"><b>API key</b><span></span></div></button>`);
  const keyWords = () => keyRow.querySelector('.t span').innerHTML = !ownKey() ? 'Makes Ask more accurate.<br>Off · tap to add your Claude key'
    : localStorage.getItem('online_rank') === '0' ? 'Off · key saved' : 'On · key saved';
  keyWords();
  keyRow.onclick = () => keySheet(keyWords);
  const hRow = el(`<button class="row"><span class="rico">${icon('moon')}</span><div class="t"><b>Hijri date</b><span></span></div></button>`);
  const hWords = () => hRow.querySelector('.t span').textContent = `${hijri()} · ${hijriAuto() ? 'set by location' : 'adjusted by hand'}`;
  hWords();
  hRow.onclick = () => hijriSheet(hWords);
  const sRow = el(`<button class="row"><span class="rico">${icon('cloud')}</span><div class="t"><b>Sync data</b><span></span></div></button>`);
  const sWords = () => sRow.querySelector('.t span').textContent = sync.account() ? `On · ${sync.account()}${sync.lastSync() ? ' · ' + ago(sync.lastSync()) : ''}`
    : 'Keep bookmarks, benefits and chats in your Google Drive';
  sWords();
  sRow.onclick = () => syncSheet(sWords);
  if (!sync.available()) sRow.hidden = true;   // the app only (the phone's Google account picker)
  const pRow = el(`<button class="row"><span class="rico">${icon('shield')}</span><div class="t"><b>Privacy policy</b><span>Nothing is collected; what stays on your phone</span></div></button>`);
  pRow.onclick = () => push(privacyScreen());
  const tRow = el(`<button class="row"><span class="rico">${icon('doc')}</span><div class="t"><b>Terms of use</b><span>Free, for study; verify before you act</span></div></button>`);
  tRow.onclick = () => push(termsScreen());
  const vRow = el(`<button class="row"><span class="rico">${icon('info')}</span><div class="t"><b>Version</b><span>Check for a new version</span></div></button>`);
  // the app's version and its code's (live updates, live.js); a tap asks for a newer code copy, and on Android for a newer APK
  const ios = window.Capacitor?.getPlatform?.() === 'ios';
  // the row says what is happening while it asks (a spinner, then the update's files coming), and what it found, for a
  // while; a toast alone had come and gone before it was read
  const vLine = vRow.querySelector('.t span');
  let base = 'Check for a new version', back = null;
  window.Capacitor?.Plugins?.App?.getInfo?.().then(i => vLine.textContent = base =
    `${i.version}${running() !== i.version ? ` · code ${running()}` : ''} · check for a new version`).catch(() => {});
  const say = (text, state = '') => { clearTimeout(back); vLine.textContent = text; vRow.dataset.st = state; };
  const done = text => { say(text, 'done'); back = setTimeout(() => say(base), 8000); };
  vRow.onclick = async () => {
    if (vRow.dataset.st === 'busy') return;
    say('Checking for a new version…', 'busy');
    const lv = await checkLive(true, (n, of) => say(n < of ? `Downloading the update… ${n} of ${of}` : 'Update downloaded', 'busy')).catch(() => 'off');
    if (lv === 'new') return done('Update ready: it opens the next time you open Marifah');
    if (lv === 'busy') return done('Already checking: try again in a moment');
    const r = ios ? lv : await import('./update.js').then(m => m.checkUpdate(true)).catch(() => 'off');
    if (r === 'same') done('Up to date · this is the newest version');
    else if (r === 'store') done('A newer version needs an update from the App Store');
    else if (r === 'off') done('Could not check: no internet?');
    else done(base);   // a new app version: its own panel says so
  };
  s.body.append(sRow, hRow, how, keyRow, mindCard({ gone: false }), row, pRow, tRow, vRow, el(`<div class="tnote" style="text-align:center;margin-top:20px">Marifah · free, for everyone who studies</div>`));
  return s;
}

const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'synced just now' : m < 60 ? `synced ${m} min ago` : m < 1440 ? `synced ${Math.round(m / 60)} h ago` : `synced ${Math.round(m / 1440)} d ago`; };
const G = `<svg class="gmark" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.1-.4-4.6H24v9h12.4c-.5 2.9-2.2 5.3-4.6 7l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/><path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.2 0-11.5-4.1-13.4-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>`;

// Sync data: the phone's Google account picker, then the file in Drive's Marifah folder (sync.js)
function syncSheet(done) {
  const box = sheet(`<h3 style="margin:4px 0 4px">Sync data</h3>
    <div class="tnote">Your bookmarks, collections, benefits and Ask chats, kept in your own Google Drive (a folder named Marifah) and
      the same on every phone you sign in on. Marifah can see only the files it makes there, nothing else in your Drive.</div>
    <div class="syncbody"></div>`);
  const body = box.querySelector('.syncbody');
  const draw = () => {
    done();
    if (!sync.account()) {
      body.innerHTML = `<button class="gbtn" data-go>${G}<span>Continue with Google</span></button>`;
      body.querySelector('[data-go]').onclick = async e => {
        const b = e.currentTarget; b.disabled = true; b.querySelector('span').textContent = 'Connecting…';
        try { await sync.connect(); toast('Synced with Google Drive'); }
        catch (err) { toast(/cancel/i.test(err.message || '') ? 'Not connected' : 'Could not connect: ' + (err.message || 'try again')); }
        draw();
      };
      return;
    }
    body.innerHTML = `<div class="kcard"><b>${esc(sync.account())}</b><div class="tnote">${sync.lastSync() ? ago(sync.lastSync()) : 'not synced yet'}.
      It syncs by itself after a change and when you open the app.</div>
      <div class="bar2" style="padding:0;margin-top:10px"><button class="btn sure" data-off>Disconnect</button><button class="btn gold" data-now>Sync now</button></div></div>`;
    body.querySelector('[data-now]').onclick = async e => {
      const b = e.currentTarget; b.disabled = true; b.textContent = 'Syncing…';
      try { const r = await sync.syncNow(); toast(r === 'took' ? 'Synced: changes from your other phones added' : 'Synced'); }
      catch (err) { toast('Could not sync: ' + (err.message || 'try again')); }
      draw();
    };
    body.querySelector('[data-off]').onclick = async () => { await sync.disconnect(); toast('Disconnected. Your data stays on this phone and in Drive.'); draw(); };
  };
  draw();
}

// Hijri date: by the phone's time zone (where the month often starts a day after Saudi Arabia), or moved by hand
function hijriSheet(done) {
  const box = sheet(`<h3 style="margin:4px 0 4px">Hijri date</h3>
    <div class="tnote">Worked out from the Umm al-Qura calendar (Saudi Arabia). Where the month starts by local moon sighting it can be a
      day apart: move it to match your country's announcement.</div>
    <label class="kcard swrow" style="margin:12px 0 6px;flex-direction:row"><div class="t"><b>Set by my location</b><span class="hwhy"></span></div>
      <input type="checkbox" class="sw hauto"${hijriAuto() ? ' checked' : ''}></label>
    <div class="kcard"><b>Today</b><div class="hstep"><button class="hbtn" data-d="-1" aria-label="A day earlier">−</button><span class="hnow"></span><button class="hbtn" data-d="1" aria-label="A day later">+</button></div>
      <div class="tnote hoff"></div></div>`);
  const auto = box.querySelector('.hauto');
  const show = () => {
    const w = hijriWhere(), n = hijriShift();
    box.querySelector('.hwhy').textContent = w ? `${w}: usually a day after Saudi Arabia` : 'Your time zone follows Saudi Arabia';
    box.querySelector('.hnow').textContent = hijri();
    box.querySelector('.hoff').textContent = n === 0 ? 'Same as Umm al-Qura' : `${n > 0 ? '+' : '−'}${Math.abs(n)} day${Math.abs(n) > 1 ? 's' : ''} from Umm al-Qura`;
    done();
  };
  auto.onchange = () => { if (!auto.checked) localStorage.setItem('hijri_off', String(hijriShift())); localStorage.setItem('hijri_auto', auto.checked ? '1' : '0'); show(); };
  box.querySelectorAll('[data-d]').forEach(b => b.onclick = () => {
    const n = Math.max(-2, Math.min(2, hijriShift() + +b.dataset.d));
    localStorage.setItem('hijri_off', String(n)); localStorage.setItem('hijri_auto', '0'); auto.checked = false; show();
  });
  show();
}

// What one question costs on Claude Haiku 5.5 ($0.10 / $0.50 a million tokens): two calls, naming the texts and picking
// among the 45 shown, about 4,400 tokens in and 475 out (measured 2026-12-10, data/eval/costtest.mjs): about $0.0007
const PER_Q = 0.0007;
function keySheet(done) {
  const on = localStorage.getItem('online_rank') !== '0';
  const box = sheet(`<h3 style="margin:4px 0 4px">Check results online</h3>
    <div class="kplus">Makes Ask's results more accurate: Claude picks the text you are looking for.</div>
    <button class="howkey" data-how>How to get a key</button>
    <div class="tnote">Ask sends your question and the texts it found nearest (up to 45) to Claude Haiku (Anthropic), which
    picks the one you describe. Nothing else is sent; it never writes a text. Without a key, or offline, Ask works as before.</div>
    <label class="kcard swrow" style="margin:12px 0 6px;flex-direction:row"><div class="t"><b>Use my key</b><span class="usewhy"></span></div>
      <input type="checkbox" class="sw usesw"${on ? ' checked' : ''}></label>
    <div class="kcard">
      <b>Claude key</b>
      <div class="tnote keynow"></div>
      <input class="keyin kin" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste a key: sk-ant-…">
      <div class="tnote keywhy" style="color:#e07a6a;min-height:16px"></div>
      <div class="bar2" style="padding:0">${'<button class="btn sure" data-off hidden>Remove key</button>'}<button class="btn gold" data-save>Check and save</button></div>
    </div>
    <div class="kcard">
      <b>How many questions?</b>
      <div class="kcalc"><span>$</span><input class="kin kusd" type="number" inputmode="decimal" min="0" step="0.5" value="5"><span class="kq"></span></div>
      <div class="tnote">About $${PER_Q} a question. Add credit at platform.claude.com (Billing); the key is made under API keys.</div>
    </div>`);
  box.querySelector('[data-how]').onclick = () => { closeSheet(true); push(keyHowScreen()); };
  const use = box.querySelector('.usesw'), useWhy = box.querySelector('.usewhy');
  const keyNow = box.querySelector('.keynow'), off = box.querySelector('[data-off]');
  const show = () => {
    const k = ownKey();
    keyNow.textContent = k ? 'Saved. Paste another to replace it.' : 'None yet: see How to get a key above. It stays on this phone and goes only to Anthropic.';
    off.hidden = !k;
    use.disabled = !k;
    if (!k) use.checked = false; else use.checked = localStorage.getItem('online_rank') !== '0';
    useWhy.textContent = !k ? 'Needs a key below' : use.checked ? 'Each question checked online' : 'Off: Ask uses its own order only';
    done();
  };
  use.onchange = () => { localStorage.setItem('online_rank', use.checked ? '1' : '0'); show(); };
  const usd = box.querySelector('.kusd'), kq = box.querySelector('.kq');
  const calc = () => { const n = Math.floor((parseFloat(usd.value) || 0) / PER_Q); kq.textContent = `≈ ${n.toLocaleString('en-US')} questions`; };
  usd.oninput = calc; calc();
  const input = box.querySelector('.keyin'), why = box.querySelector('.keywhy'), save = box.querySelector('[data-save]');
  save.onclick = async () => {
    const k = input.value.trim();
    if (!/^sk-ant-/.test(k)) { why.textContent = 'A Claude key starts with sk-ant-'; return; }
    save.disabled = true; save.textContent = 'Checking…'; why.textContent = '';
    const bad = await tryKey(k);
    save.disabled = false; save.textContent = 'Check and save';
    if (bad) { why.textContent = bad; return; }
    setOwnKey(k); input.value = ''; use.checked = true; localStorage.setItem('online_rank', '1'); show(); toast('Your key is saved');
  };
  off.onclick = () => { setOwnKey(''); show(); toast('Key removed: no online check'); };
  show();
}

export function sourcesScreen() {
  const s = screen({ title: 'Sources and reliability' });
  s.body.append(el(`<div class="src2"><h3><i>1</i>Shown as published<span class="lvl v">Not changed</span></h3>
      <div class="ln"><b>Quran</b>Tanzil, Uthmani text</div>
      <div class="ln"><b>English</b>${esc(INFO.translation || '')}, through the Quran Foundation</div>
      <div class="ln"><b>Word meanings</b>Quran Foundation, word by word</div>
      <div class="ln"><b>Hadith, English</b>As Sunnah.com gives it, for the six books, the three Forties and the added books (Riyad as-Salihin, Al-Adab Al-Mufrad, Bulugh al-Maram, Mishkat al-Masabih, Ash-Shama'il, Hisn al-Muslim, part of Musnad Ahmad, Virtues of the Quran); "(SAW)" and the like shown as ﷺ. Muwatta Malik and the 49 hadith of Muslim not found in Sunnah.com's copy: fawazahmed0/hadith-api</div>
      <div class="ln"><b>Hadith, Arabic</b>The six books, the Forties and Malik: fawazahmed0/hadith-api; the added books: Sunnah.com. Numbered as in those editions; each links to its Sunnah.com page</div>
      <div class="ln"><b>Grades</b>Each scholar named with his grade: al-Albani, Zubair Ali Zai, Shu'ayb al-Arna'ut and others; the added books' grades as Sunnah.com gives them</div>
      <div class="ln"><b>Critics</b>Their words on each narrator, in Arabic as written; the grade terms in them explained</div></div>`));
  s.body.append(el(`<div class="src2"><h3><i>2</i>Worked out by Marifah<span class="lvl a">Can be wrong</span></h3>
      <div class="ln"><b>Roots</b>Quranic Arabic Corpus; the counts are taken from it. Their meanings: Lane's Lexicon</div>
      <div class="ln"><b>Chains</b>Split from the Arabic text by rules; about 1 in 100 is cut in the wrong place</div>
      <div class="ln"><b>Similar</b>Hadith that share rare wording, across all 18 books</div>
      <div class="ln"><b>Narrators</b>Who each name in a chain is: matched by a program to the Hadith Knowledge Graph (Emad Jumaah's al-Jami', from 425 classical collections); where that was not sure, Sunnah.com's own narrator marks. Riyad as-Salihin, Mishkat, Bulugh, Hisn al-Muslim and Virtues quote hadith without chains, so they have none. Each chain is checked against the names the book itself gives: one that disagrees in two or more places is not shown (the book's names are shown instead), and a link where the book names another man shows the book's name. A narrator's grade, generation and death year are Ibn Hajar's, from Taqrib al-Tahdhib, where the narrator is matched to his entry for certain (about 4,300 of 6,700); the graph's own grade is shown under it</div>
      <div class="ln"><b>Tree</b>Chains joined where they share the same narrator</div>
      <div class="ln" style="color:var(--warn)">Everything here carries the "Verify in the book" badge.</div></div>`));
  s.body.append(el(`<div class="src2"><h3><i>3</i>Ask</h3>
      <div class="ln">Finds and shows. It never writes a hadith or a verse, never grades one, never gives a ruling.</div>
      <div class="ln">With your own Claude key (Settings), Claude Haiku (Anthropic) may change the order of what Ask found: it picks which of the texts found here your question is looking for. It writes nothing, and the texts are always the books' own.</div></div>`));
  s.body.append(el(`<div class="src2"><h3><i>4</i>Your data</h3>
      <div class="ln">Bookmarks, benefits and chats stay on this phone. With Sync data on, they are also kept in your own Google Drive (a Marifah folder), which Marifah reaches only for the files it made. Nothing is sent to us: Marifah has no server.</div></div>`));
  s.body.append(el(`<div class="src2"><h3><i>5</i>Credits</h3>
      <div class="ln"><b>Quran text</b>Tanzil Project (tanzil.net), used unchanged</div>
      <div class="ln"><b>Morphology</b>Quranic Arabic Corpus (corpus.quran.com), GNU GPL</div>
      <div class="ln"><b>Root meanings</b>E. W. Lane, An Arabic-English Lexicon (1863-93). Text provided by Perseus Digital Library, with funding from The U.S. Department of Education and The Max Planck Society; with corrections from the Lane's Lexicon project (laneslexicon on GitHub)</div>
      <div class="ln"><b>Translation</b>${esc(INFO.translation || 'Saheeh International')}, with its footnotes, and the word-by-word meanings, licensed through the Quran Foundation (quran.foundation)</div>
      <div class="ln"><b>Following your recitation</b>Tilawa (github.com/yazinsai/tilawa): code MIT, model CC BY 4.0. Its model is trained on tlog by Tarteel (CC BY 4.0) and recitation sets under MIT, Apache 2.0 and CC0 (everyayah, ikhlas, muaalem, qdat, quran-recitation-errors, quran-audio, Quran Ayah Corpus, Quranic Recitation Data); its reference is the Tanzil text, phonemized with quran-transcript (MIT); run by ONNX Runtime (Microsoft, MIT). Full notices in the app's tilawa folder.</div>
      <div class="ln"><b>Recitation, backup</b>Tarteel AI's whisper-base-ar-quran, run by whisper.cpp (MIT)</div>
      <div class="ln"><b>Word audio</b>Quran.com word-by-word recitation (Quran Foundation), fetched when played and kept on the phone</div>
      <div class="ln"><b>Tajweed</b>Tajweed annotation by Collin Fair (cpfair/quran-tajweed), CC BY 4.0, on the Tanzil Uthmani text</div>
      <div class="ln"><b>Pages, juz and sajdahs</b>Tanzil Quran metadata (tanzil.net), CC BY 3.0</div>
      <div class="ln"><b>Recitations</b>everyayah.com (Muhammad Ayyub, Yasser al-Dosari, Mishary al-Afasy, as-Sudais, ash-Shuraim, al-Husary, al-Minshawi, Abdul Basit, al-Shatri, ar-Rifai, al-Muaiqly, al-Hudhaify, al-Qatami) and mp3quran.net (Bandar Baleela, Muhammad al-Luhaidan, Badr al-Turki, Waleed al-Shamsan), played from their sites</div>
      <div class="ln"><b>Hadith</b>Sunnah.com (sunnah.com), used with their permission; each hadith links to its page there. fawazahmed0/hadith-api (the six books' Arabic, Muwatta Malik)</div>
      <div class="ln"><b>Tafsir</b>Tafsir al-Sa'di (Arabic) and Tafsir Ibn Kathir, abridged (English), through the Quran Foundation</div>
      <div class="ln"><b>Narrators</b>Hadith Knowledge Graph, Emad Jumaah, CC BY 4.0</div>
      <div class="ln"><b>Ibn Hajar's verdicts</b>Taqrib al-Tahdhib (Ibn Hajar al-Asqalani, d. 852 AH), the text of Arabic Wikisource</div>
      <div class="ln"><b>Quran data</b>Quran data provided by Quran Foundation (quran.foundation)</div>
      <div class="ln"><b>Fonts</b>Amiri, Amiri Quran, Inter, Aref Ruqaa: SIL Open Font License</div>
      <div class="ln"><b>Design</b>Parts of the look, such as the home page's layout, were inspired by the apps of Greentech Apps Foundation (greentech.app). Nothing of theirs is copied into Marifah: its pictures, text and code are its own</div></div>`));
  return s;
}

// How to search: written from what search.js and ask.js do (every word must be in the text; the common words Ask drops;
// the words it takes as the same; references, books, narrators, roots, follow-ups). Change it with them.
const ex = (...xs) => `<div class="exs">${xs.map(x => `<span class="ex" dir="auto">${esc(x)}</span>`).join('')}</div>`;
const tip = (b, t, ...xs) => `<div class="ln"><b>${b}</b>${t}${xs.length ? ex(...xs) : ''}</div>`;
export function howScreen() {
  const s = screen({ title: 'How to search' });
  s.body.classList.add('how');
  s.body.append(el(`<div class="src2"><h3><i>1</i>Search<span class="lvl v">Words</span></h3>
    <div class="ln">Finds the words you type in the English translation or the Arabic. Every word must be in the text; texts with most of them come after.</div>
    ${tip('Type rare words, not a question', 'One to three words from the text itself.', 'fasting shield', 'Khinzab', 'ninety-nine')}
    ${tip('Use the translators\u2019 words', 'The hadith translations are old-fashioned. If one word finds little, try theirs.', 'ablution (not wudu)', 'prostration (not sajdah)', 'supplication (not dua)', 'charity (not sadaqah)', 'fasting (not sawm)', 'Apostle (for Messenger)')}
    ${tip('Names are the best keys', 'A companion, a place, a tribe.', 'Abu Hurairah', 'Bilal', 'Tabuk')}
    ${tip('Arabic', 'The vowel marks and letter shapes do not matter.', 'صبر', 'الصبر', 'رحمة')}
    ${tip('Typos', 'Marifah handles them: it reads the nearest word in the books and shows what it read.')}
    ${tip('Quran or Hadith', 'Pick the tab to search one of them only.')}</div>`));
  s.body.append(el(`<div class="src2"><h3><i>2</i>Ask<span class="lvl v">Words and meaning</span></h3>
    <div class="ln">Reads your question for its meaning too, so a story told in your own words can find its hadith.</div>
    ${tip('Describe the scene and one detail', 'Who was there, what happened, anything unusual. This works far better than a topic word.', 'man who killed ninety-nine people then asked if he could repent', 'which devil whispers to a man in his prayer')}
    ${tip('Ask to find, not for a ruling', 'Ask finds texts; it gives no fatwas.', 'hadith about going back to the first husband after triple talaq')}
    ${tip('Hadith or verses only', 'Say which, and only that is searched.', 'hadith about anger', 'verses about patience')}
    ${tip('One book', 'Name it, and only that book is searched.', 'hadith in Muslim about anger', 'Bukhari about smiling')}
    ${tip('Straight to a text', 'A reference opens it.', 'Bukhari 5792', '2:255', 'surah Kahf')}
    ${tip('People', 'A narrator or companion.', 'who was Abu Hurairah')}
    ${tip('Arabic words', 'Their root, meaning and how often they come.', 'root of رحمة', 'what does تقوى mean', 'hadith about تقوى')}
    ${tip('Words it skips', 'what, which, hadith, prophet, said, Quran, verse and the like. Your topic words carry the search.')}
    ${tip('Words it takes as the same', 'salah and prayer, sadaqah and charity, sabr and patience, dua and supplication, wudu and ablution, tawbah and repentance, and about thirty more.')}</div>`));
  s.body.append(el(`<div class="src2"><h3><i>3</i>After an answer</h3>
    <div class="ln">Narrow or move on from what Ask just showed.</div>
    ${ex('only Bukhari', 'only sahih', 'more', 'the second one', 'show the chain')}</div>`));
  return s;
}
