// Small helpers every screen uses: building markup, icons, the header, the screen stack, sheets, toasts.

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export const icon = (name, style = '') => `<svg class="ico"${style ? ` style="${style}"` : ''}><use href="#${name}"/></svg>`;

export const num = n => Number(n).toLocaleString('en-US');

// A hadith number as it is written: 1 or 4.5 (some books number a few as a / b)
// a hadith's number as shown: the book's own where it has one (Sunnah.com's "348a", "4606, 4607"), else ours
export const hno = (n, label) => label || (Number.isInteger(n) ? n : Number(n).toString());

// ---- The screen stack ----
let stack = [];
let root, onNav;

export function setRoot(node, navChanged) {
  root = node;
  onNav = navChanged;
}

/** A new screen: { title, sub, back, right } for its header; returns { node, body }. */
export function screen({ title = '', sub = '', back = true, right = '' } = {}) {
  const node = el(`<section class="screen in">
    <div class="head">${back ? `<button class="iconbtn" data-back>${icon('back')}</button>` : ''}
      <h1>${esc(title)}${sub ? `<small>${esc(sub)}</small>` : ''}</h1>${right}</div>
    <div class="body"></div></section>`);
  node.querySelector('[data-back]')?.addEventListener('click', () => back_());
  return { node, body: node.querySelector('.body'), head: node.querySelector('.head') };
}

// A screen left for another keeps all it showed (its open sheet, tab, where it was scrolled), as it was on coming back
const scrolls = n => [n.querySelector('.body'), ...n.querySelectorAll('.sheet, .sheet *, .pan')].filter(e => e && e.scrollTop);
// The same screen asked for again while it is showing (a double tap, a button for where one already is) is not opened again
const titleOf = s => s?.node.querySelector('.head h1')?.textContent.trim() || '';
// a screen with its own key (a narrator's page: all are titled Narrator) is the same only with the same key
const sameAs = (a, b) => a?.key || b?.key ? a?.key === b?.key : !!titleOf(a) && titleOf(a) === titleOf(b);
export function push(s) {
  const was = stack.at(-1);
  if (stack.length && sameAs(was, s)) { s.gone?.(); return; }
  if (was) {
    was.kept = scrolls(was.node).map(e => [e, e.scrollTop]);
    was.node.setAttribute('hidden', '');
  }
  stack.push(s);
  root.append(s.node);
  onNav?.();
}

/** Back one screen (or shut this screen's sheet); false when there was none to go back to. */
export function back_() {
  if (closeSheet()) return true;
  if (stack.length <= 1) return false;
  const s = stack.pop();
  s.node.remove();
  s.gone?.();
  const top = stack.at(-1);
  top.node.removeAttribute('hidden');
  top.node.classList.remove('in');
  for (const [e, y] of top.kept || []) e.scrollTop = y;
  top.kept = null;
  top.shown?.();
  onNav?.();
  return true;
}

/** Back to this tab's first screen as it was (nothing made again); already there: to its top. */
export function toFirst() {
  closeSheet(true);
  if (stack.length <= 1) { stack[0]?.node.querySelector('.body')?.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  while (stack.length > 1) { const g = stack.pop(); g.node.remove(); g.gone?.(); }
  const top = stack[0];
  top.node.removeAttribute('hidden');
  top.node.classList.remove('in');
  for (const [e, y] of top.kept || []) e.scrollTop = y;
  top.kept = null;
  top.shown?.();
  onNav?.();
}

/** Start again from a tab's first screen. */
export function reset(s) {
  while (stack.length) {
    const g = stack.pop();
    g.node.remove();
    g.gone?.();
  }
  push(s);
}

// Each bottom tab keeps its own screens: going to another tab and back finds them as they were
const stacks = new Map();
export function showTab(id, first) {
  for (const sc of stack) sc.node.setAttribute('hidden', '');
  const top = stack.at(-1);
  if (top) top.kept = scrolls(top.node).map(e => [e, e.scrollTop]);
  if (!stacks.has(id)) stacks.set(id, []);
  stack = stacks.get(id);
  if (!stack.length) { push(first()); return; }
  const now = stack.at(-1);
  now.node.removeAttribute('hidden');
  now.node.classList.remove('in');
  for (const [e, y] of now.kept || []) e.scrollTop = y;
  now.kept = null;
  now.shown?.();
  onNav?.();
}

export const depth = () => stack.length;

// ---- Sheets ----
// Each screen has at most one sheet, kept with it while another screen is over it.

export function sheet(html) {
  closeSheet(true);
  const top = stack.at(-1);
  const dim = el('<div class="dim"></div>');
  const box = el(`<div class="sheet"><div class="grab"></div>${html}</div>`);
  dim.addEventListener('click', () => closeSheet(true));
  top.node.append(dim, box);
  top.sheet = { dim, box };
  draggable(box, dim);
  return box;
}

// A sheet follows the finger: down from its handle (or from its top when it is scrolled to the top) to shut it,
// up from its handle to make it full height. Let go before far enough and it springs back.
function draggable(box, dim) {
  let y0 = 0, dy = 0, on = false, fromGrab = false, t0 = 0;
  const begin = (y, grab) => { y0 = y; dy = 0; on = false; fromGrab = grab; t0 = performance.now(); };
  const move = (y, e) => {
    const d = y - y0;
    if (!on) {
      if (Math.abs(d) < 6) return;
      if (!fromGrab && (d < 0 || box.scrollTop > 0)) { y0 = NaN; return; }   // a scroll, not a drag
      if (Number.isNaN(y0)) return;
      on = true;
      box.classList.add('dragging');
    }
    if (Number.isNaN(y0)) return;
    e.cancelable && e.preventDefault();
    dy = d;
    box.style.transform = dy > 0 ? `translateY(${dy}px)` : '';
    if (dy < 0) {   // never higher than just under the status bar; what does not fit scrolls inside
      const head = box.parentNode.querySelector('.head');   // its padding holds the status bar's height
      const top = head ? parseFloat(getComputedStyle(head).paddingTop) - 6 : 24;
      const most = box.parentNode.clientHeight - top - 14;
      box.style.maxHeight = `${Math.min(most, box.offsetHeight - (dy - (box._dy || 0)))}px`;
    }
    box._dy = dy;
    dim.style.opacity = dy > 0 ? Math.max(0.2, 1 - dy / box.offsetHeight) : '';
  };
  const end = () => {
    if (!on) return;
    on = false;
    box.classList.remove('dragging');
    box._dy = 0;
    const fast = dy / Math.max(1, performance.now() - t0) > 0.6;
    if (dy > box.offsetHeight * 0.3 || (dy > 40 && fast)) {
      box.style.transition = 'transform .18s ease-in';
      box.style.transform = 'translateY(100%)';
      dim.style.opacity = '0';
      setTimeout(() => { if (box.isConnected) closeSheet(true); }, 170);
      return;
    }
    box.style.transform = '';
    box.style.maxHeight = '';
    dim.style.opacity = '';
    if (dy < -50) box.classList.add('full');
    else if (dy > 40 && box.classList.contains('full') && !box.onBack) box.classList.remove('full');
  };
  box.addEventListener('touchstart', e => begin(e.touches[0].clientY, !!e.target.closest('.grab')), { passive: true });
  box.addEventListener('touchmove', e => move(e.touches[0].clientY, e), { passive: false });
  box.addEventListener('touchend', end);
  box.addEventListener('touchcancel', end);
  // a mouse on a PC: from the handle only
  box.querySelector('.grab').addEventListener('mousedown', e => {
    begin(e.clientY, true);
    const mm = ev => move(ev.clientY, ev);
    const mu = () => { end(); removeEventListener('mousemove', mm); removeEventListener('mouseup', mu); };
    addEventListener('mousemove', mm);
    addEventListener('mouseup', mu);
  });
}

/** Shuts the sheet of the screen on top; false when it had none. */
export function closeSheet(force = false) {
  const top = stack.at(-1);
  if (!top?.sheet) return false;
  if (!force && top.sheet.box.onBack?.()) return true;   // a list inside the sheet goes back to what it opened from
  top.sheet.dim.remove();
  top.sheet.box.remove();
  top.sheet = null;
  return true;
}

export function toast(text) {
  const t = el(`<div class="toast">${esc(text)}</div>`);
  document.getElementById('app').append(t);
  // long enough to read: 2.5 s, longer for a longer line
  setTimeout(() => t.remove(), Math.max(2500, text.length * 65));
}

/** Draws a long list a piece at a time as it is scrolled to. */
/** Draws a long list a part at a time as `body` scrolls near its end; the items go into `into` (body if not given). */
export function drip(body, items, draw, first = 20, step = 20, into = body) {
  let i = 0;
  const more = el('<div class="loading">…</div>');
  const add = n => {
    const end = Math.min(items.length, i + n);
    const frag = document.createDocumentFragment();
    for (; i < end; i++) frag.append(draw(items[i], i));
    more.before(frag);
    if (i >= items.length) { more.remove(); io.disconnect(); body.removeEventListener('scroll', near); }
  };
  const io = new IntersectionObserver(e => { if (e[0].isIntersecting) add(step); }, { root: body, rootMargin: '600px' });
  // and on scrolling: a list made before its screen is on the page is never told it came into view (the surah list
  // stopped at 40), so the marker's place is also checked as the list scrolls and once it is on the page
  const near = () => { if (!more.isConnected) return; const r = body.getBoundingClientRect(); if (r.height && more.getBoundingClientRect().top < r.bottom + 600) add(step); };
  body.addEventListener('scroll', near, { passive: true });
  requestAnimationFrame(() => requestAnimationFrame(near));
  into.append(more);
  add(first);
  if (more.isConnected) io.observe(more);
  return { upTo: n => { if (n > i) add(n - i + 2); } };
}

// The amber "Verify in the book" badge: on whatever Marifah works out itself (never on the published text)
export const VERIFY = `<button class="verify" data-verify><i>i</i>Verify in the book</button>`;
export const VERIFY_SM = `<button class="verify" data-verify><i>i</i>Verify</button>`;
