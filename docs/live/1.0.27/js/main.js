// Marifah starts here: opens the database (the first start copies it out of the app, a few seconds), draws the nav bar,
// and sends each tab to its first screen. Android's back button goes back a screen, or shuts a sheet.
import { open, setupUser } from './db.js';
import { load } from './data.js';
import { el, icon, setRoot, reset, showTab, back_, depth, toFirst } from './ui.js';
import { homeScreen } from './home.js';
import { bookmarksScreen } from './bookmarks.js';
import { askScreen } from './ask.js';
import { benefitsScreen } from './benefits.js';
import { mountRecite } from './recite.js';
import { startSync } from './sync.js';
import { checkUpdate } from './update.js';
import './live.js';   // live updates of this code (live.js)
import { surahScreen, surahList } from './quran.js';

const TABS = [
  ['home', 'Home', 'home', homeScreen],
  ['bookmarks', 'Bookmarks', 'mark', bookmarksScreen],
  ['benefits', 'Benefits', 'benefit', benefitsScreen],
  ['ask', 'Ask', 'ai', askScreen],
];
let tab = '';

function drawNav() {
  const nav = document.getElementById('nav');
  nav.innerHTML = TABS.map(([id, name, ico]) => `<button data-tab="${id}" class="${id === tab ? 'on' : ''}">${icon(ico)}${name}</button>`).join('');
}

/** Shows a bottom tab as it was left; the tab already shown goes back to its first screen. */
export function goTab(id) {
  const make = TABS.find(t => t[0] === id)[3];
  if (id === tab) toFirst();
  else showTab(id, make);
  tab = id;
  drawNav();
}

// The Quran's list drawn once, unseen, soon after the start: the first open had stalled ~0.3 s on a phone laying out
// its Arabic names in Amiri Quran for the first time (the second open was smooth). Kept outside #stack, so nothing
// that looks for the screen on top (recite.js, player.js) sees it.
function warmQuran() {
  try {
    const box = el('<div aria-hidden="true" style="position:fixed;inset:0;visibility:hidden;pointer-events:none;z-index:-1;display:flex;flex-direction:column"></div>');
    box.append(surahList().node);
    document.body.append(box);
    setTimeout(() => box.remove(), 1200);
  } catch (e) {}
}

async function start() {
  const stackEl = document.getElementById('stack');
  // while the books open: Marifah's name, in its calligraphy, breathing softly
  const wait = el('<div class="splash"><span class="brandar">معرفة</span><small></small></div>');
  stackEl.append(wait);
  try {
    await open();
    await setupUser();
    await load();
  } catch (e) {
    wait.classList.add('failed');
    wait.querySelector('small').textContent = 'Could not open the books: ' + e.message;
    return;
  }
  wait.remove();
  setRoot(stackEl);
  document.getElementById('nav').addEventListener('click', e => {
    const b = e.target.closest('[data-tab]');
    if (b) goTab(b.dataset.tab);
  });
  goTab('home');
  setTimeout(warmQuran, 1500);
  mountRecite(surahScreen);
  startSync();
  setTimeout(() => checkUpdate().catch(() => {}), 3000);   // a newer release on GitHub (update.js)
  const App = window.Capacitor?.Plugins?.App;
  App?.addListener('backButton', () => {
    if (back_()) return;
    if (tab !== 'home') goTab('home');
    else App.minimizeApp();
  });
}

// The keyboard up: the bottom bar hides rather than riding up on it (the web view shrinks to the space left)
let tall = innerHeight;
const kbCheck = () => {
  const typing = document.activeElement?.matches?.('input, textarea');
  if (!typing && innerHeight >= tall * 0.9) tall = Math.max(tall, innerHeight);
  document.documentElement.classList.toggle('kb', !!typing && innerHeight < tall * 0.8 || !!typing && !!window.Capacitor?.isNativePlatform?.());
};
addEventListener('resize', kbCheck);
addEventListener('focusin', () => setTimeout(kbCheck, 50));
addEventListener('focusout', () => setTimeout(kbCheck, 120));

start();
