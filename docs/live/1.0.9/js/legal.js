// The pages Settings opens: Privacy policy, Terms of use, and How to get a Claude key (for Ask's online check).
// Written from what the app does: change them when what it sends, keeps or fetches changes.
import { el, screen } from './ui.js';

const UPDATED = '9 December 2026';
const page = (title, html) => {
  const s = screen({ title, sub: title === 'How to get a Claude key' ? '' : `Updated ${UPDATED}` });
  s.body.classList.add('legal');
  s.body.append(el(`<div class="legaltext">${html}</div>`));
  return s;
};

export function privacyScreen() {
  return page('Privacy policy', `
    <p>Marifah is a free app for reading and studying the Quran and hadith. It has no server, no account of its own, no ads and no
      analytics. We do not collect, see or sell anything about you.</p>
    <h4>What stays on your phone</h4>
    <p>Your bookmarks, collections, benefits, Ask chats, settings, and the recitations and word audio the app keeps for playing offline.
      They are deleted with the app.</p>
    <h4>Sync data (only if you turn it on)</h4>
    <p>When you choose Continue with Google in Settings, Google's own screen asks you to let Marifah manage the files it makes in your
      Google Drive. Marifah then keeps one file, Marifah › data › marifah-data.json, in your Drive with your bookmarks, collections,
      benefits and chats, so your phones stay the same. It can see only the files it made, nothing else in your Drive. Your email is
      kept on your phone to show which account is connected. Disconnect in Settings takes the permission back; the file stays in your
      Drive until you delete it. Google's own privacy policy covers your Google account and Drive.</p>
    <h4>Ask with your own Claude key (only if you add one)</h4>
    <p>If you add your own key from Anthropic, each question you ask is sent with the texts Ask found for it (up to 30 passages from the
      books) to Anthropic's API, which picks the best match. Nothing else is sent: no bookmarks, no chats, no name. Your key stays on your
      phone and goes only to Anthropic. Anthropic's privacy policy covers what it does with requests. Without a key, Ask works on the
      phone alone.</p>
    <h4>What the app fetches</h4>
    <p>Recitations from everyayah.com, mp3quran.net and Quran.com (audio.qurancdn.com), and the word-by-word audio from Quran.com, are
      fetched from those sites when you play them; like any website they see your device's internet address. A hadith's Sunnah.com
      link opens sunnah.com in your browser.</p>
    <h4>Microphone</h4>
    <p>Used only while you recite with the mic button, to follow your recitation. The sound is heard on the phone and never recorded,
      kept or sent.</p>
    <h4>Location</h4>
    <p>Marifah does not ask for your location. The Hijri date uses your phone's time zone, on the phone.</p>
    <h4>Children</h4>
    <p>Marifah collects nothing from anyone, children included.</p>
    <h4>Changes</h4>
    <p>If this changes, the new policy will be here with its date.</p>`);
}

export function termsScreen() {
  return page('Terms of use', `
    <p>Marifah is free to use, for study. By using it you accept these terms.</p>
    <h4>What it is, and is not</h4>
    <p>Marifah shows the Quran, translations, tafsir and hadith as their publishers give them, and finds texts for you. It is not a
      scholar: it gives no rulings (fatwas), and what it works out itself (chains, narrators, similar narrations, roots, Ask's order)
      is marked "Verify in the book" and can be wrong. For anything you act on, check the books and ask people of knowledge.</p>
    <h4>The content belongs to its publishers</h4>
    <p>The Quran text (Tanzil), the translation, word meanings and tafsir (licensed through the Quran Foundation, under its terms), the
      hadith (Sunnah.com, with its permission; fawazahmed0/hadith-api), the narrators (Hadith Knowledge Graph), the morphology
      (Quranic Arabic Corpus), Lane's Lexicon and the recitations are their owners' and are used under their licences (Settings ›
      Sources and reliability). Do not copy them out of the app to republish or sell; share single verses and hadith with their
      reference, as the app's Share does.</p>
    <h4>Your Claude key and Google account</h4>
    <p>A Claude key you add is yours: Anthropic bills you for its use, under Anthropic's terms. Sync data uses your own Google Drive,
      under Google's terms.</p>
    <h4>No warranty</h4>
    <p>Marifah is given as it is, without warranty of any kind. We are not liable for any loss from using it, from mistakes in it, or
      from it not working. Keep your own copy of what matters to you.</p>
    <h4>Changes</h4>
    <p>These terms may change; the new terms will be here with their date.</p>`);
}

export function keyHowScreen() {
  return page('How to get a Claude key', `
    <p>Ask works offline on its own. With a Claude key, each question is also checked by Claude Haiku (Anthropic), which picks the text
      you are looking for more accurately. You pay Anthropic for what you use: about $0.0004 a question, so every $1 is about 2,500
      questions, some 80 a day for a month.</p>
    <ol class="steps">
      <li><b>Make an account.</b> Open <a class="url" href="https://platform.claude.com/" target="_blank" rel="noopener">platform.claude.com</a> in your browser and sign up (an email, or Google).</li>
      <li><b>Add a card.</b> Settings › Billing: add a payment method.</li>
      <li><b>Top up.</b> Billing › Buy credits: add the least it allows ($5 when this was written; that is about 12,000 questions,
        months of use). It is used only as you ask; nothing is charged by itself unless you turn on auto reload.</li>
      <li><b>Make a key.</b> API keys › Create key, name it "Marifah", and Copy it. It starts with sk-ant-. It is shown only once.</li>
      <li><b>Put it in Marifah.</b> Settings › API key: paste it and tap Check and save.</li>
    </ol>
    <p class="tnote">Keep the key to yourself: anyone with it can spend your credit. If it is ever seen by someone else, delete it under
      API keys and make a new one. Your key stays on this phone and goes only to Anthropic.</p>`);
}
