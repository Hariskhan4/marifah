// Chains: one hadith's chain as a line of narrators, the chains of similar narrations as a tree to drag and pinch,
// and a narrator's page. Which person a name in a chain means comes from the Hadith Knowledge Graph, matched by
// data/tools/kgmatch.py: worked out, so it carries the Verify badge. Put right by narrfix.js: chains that disagree with
// the book's own names hidden, a wrong link named as the book names it, Ibn Hajar's verdicts, placeholders as notes.
import { q, one } from './db.js';
import { el, esc, num, hno, screen, push, VERIFY_SM } from './ui.js';
import { bookName, gradeClass, termsIn, termChips } from './data.js';
import { chapterScreen } from './hadith.js';
import { sourcesScreen } from './settings.js';
import { narrFix, hiddenChain, bookNameAt, markOf, MARKS, withIbnHajar, chainOff, linkState } from './narrfix.js';

const VERIFY_WORDS = 'Each name in a chain is matched to a narrator by a program, from the chains in the books, and a few are matched wrongly. Check the chain in the printed book before relying on it.';

/** The amber note the Verify badge opens, put in a slot (a tap again takes it away). */
export function verifyNote(slot, words = VERIFY_WORDS) {
  if (slot.firstChild) { slot.innerHTML = ''; return; }
  const n = el(`<div class="vnote"><b>Worked out by Marifah</b>${esc(words)}<br><button>How Marifah works</button></div>`);
  n.querySelector('button').onclick = () => push(sourcesScreen());
  slot.append(n);
}

const ordinal = k => k + (k % 100 >= 11 && k % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][k % 10] || 'th');
const died = n => n.death ? `d. ${n.death}` : n.death_raw ? `d. ${n.death_raw}` : '';

/** The chains of a hadith, each its links in order from the compiler's teacher up; [] when not confirmed. A link is a
 *  narrator (Ibn Hajar's grade where matched), { mark } for a placeholder, or { asBook } where the book names another man.
 *  hidden: how many chains were left out for disagreeing with the book's own names. */
export async function chainsOf(id) {
  const [h] = await Promise.all([one('SELECT h.book, h.n, h.label, m.chain_ok FROM hadith h LEFT JOIN kg_match m ON m.book=h.book AND m.n=h.n WHERE h.id=?', [id]), narrFix()]);
  if (!h || chainOff(h.book)) return { h, chains: [], hidden: 0, off: !!h };
  if (!(h.chain_ok >= 0.5)) return { h, chains: [], hidden: 0 };
  const rows = await q(`SELECT c.c, c.pos, r.* FROM chain c JOIN narrator r ON r.id=c.narrator WHERE c.book=? AND c.n=? ORDER BY c.c, c.pos`, [h.book, h.n]);
  const chains = [];
  let hidden = 0;
  for (const r of rows) {
    if (hiddenChain(h.book, h.n, r.c)) { if (r.pos === 1) hidden++; continue; }
    const st = linkState(h.book, h.n, r.c, r.pos), at = { c: r.c, pos: r.pos };
    if (st === 'x') continue;
    const m = markOf(r.id), as = bookNameAt(h.book, h.n, r.c, r.pos);
    // only a link checked against the book's own name is a narrator one can open
    (chains[r.c - 1] ||= []).push(m ? { mark: m, ...at } : st === 'u' && as ? { asBook: as, unsure: true, ...at } : as ? { asBook: as, ...at }
      : st === 'n' ? { plain: r.known_as, ...at } : withIbnHajar(r));
  }
  return { h, chains: chains.filter(Boolean), hidden };
}

/** Is this link a narrator the app stands behind (shown, checked against the book): for counting teachers and students. */
export const checkedLink = (book, n, c, pos) => !chainOff(book) && !hiddenChain(book, n, c) && linkState(book, n, c, pos) === 't';

/** A link that is not a narrator: a placeholder's meaning, or the name the book gives where the graph has another man */
function oddLink(n) {
  if (n.mark) return el(`<div class="nr mk"><div class="dot"></div><div class="c"><div class="r1"><b>${esc(MARKS[n.mark][0])}</b></div><span>${esc(MARKS[n.mark][1])}</span></div></div>`);
  const name = n.asBook || n.plain;
  const why = n.unsure ? 'As the book names him. More than one narrator of this time had this name, so he is not linked.'
    : n.asBook ? 'As the book names him. The list of narrators has another man here, so he is not linked.'
    : 'Not checked against the book\'s own words, so he is not linked.';
  return el(`<div class="nr mk"><div class="dot"></div><div class="c"><div class="arn">${esc(name)}</div><span>${why}</span></div></div>`);
}

// ---- One hadith's chain ----
export function chainScreen(id) {
  const s = screen({ title: 'Chain', right: VERIFY_SM });
  const slot = el('<div></div>');
  s.head.querySelector('[data-verify]').onclick = () => verifyNote(slot);
  s.body.append(slot);
  (async () => {
    const hd = await one('SELECT book, n, narrators FROM hadith WHERE id=?', [id]);
    s.head.querySelector('h1').insertAdjacentHTML('beforeend', `<small>${esc(bookName(hd.book))} ${hno(hd.n, hd.label)}</small>`);
    const { chains, hidden } = await chainsOf(id);
    if (!chains.length) {
      // the book's first chain (up to ح, the switch to another route), its names cleaned of a trailing ح
      const names = [];
      for (const x of JSON.parse(hd.narrators || '[]')) {
        if (x === '|') { if (names.length) break; continue; }
        const nm = x.replace(/\s+ح\s*$/, '').trim();
        if (nm && nm !== 'ح') names.push(nm);
        if (/\s+ح\s*$/.test(x)) break;
      }
      names.reverse();
      s.body.append(el(`<div class="tnote">${hidden ? 'The narrators matched to this chain do not agree with the names the book gives, so it is shown as written in the book.'
        : 'This chain is not matched to the list of narrators, so it is shown as written in the book.'}</div>`));
      const list = el('<div class="chain"></div>');
      list.append(el(`<div class="nr top"><div class="dot"></div><div class="c"><div class="r1"><b>The Prophet ﷺ</b></div></div></div>`));
      for (const n of names) list.append(el(`<div class="nr"><div class="dot"></div><div class="c"><div class="arn">${esc(n)}</div></div></div>`));
      s.body.append(list);
      return;
    }
    const tabs = chains.length > 1 ? el(`<div class="tabs2">${chains.map((_, i) => `<button data-c="${i}" class="${i ? '' : 'on'}">Chain ${i + 1}</button>`).join('')}</div>`) : null;
    const list = el('<div class="chain"></div>');
    const draw = i => {
      list.innerHTML = '';
      list.append(el(`<div class="nr top"><div class="dot"></div><div class="c"><div class="r1"><b>The Prophet ﷺ</b></div></div></div>`));
      for (const n of [...chains[i]].reverse()) {
        if (!n.id) { list.append(oddLink(n)); continue; }
        const ts = termsIn(n.grade || '');
        const r = el(`<button class="nr"><div class="dot"></div><div class="c">
          <div class="r1"><span class="gd ${gradeClass(n.grade)}"></span><b class="arn" style="font-size:17px;font-weight:400">${esc(n.known_as)}</b><span>${died(n)}</span></div>
          ${n.grade ? `<div class="arn" style="font-size:14px;color:var(--soft)">${esc(n.grade)}</div>` : ''}
          ${termChips(ts.slice(0, 2))}</div></button>`);
        r.onclick = () => push(narratorScreen(n.id));
        list.append(r);
      }
      list.append(el(`<div class="nr"><div class="dot"></div><div class="c"><div class="r1"><b>${esc(bookName(hd.book))}</b><span>hadith ${hno(hd.n, hd.label)}</span></div></div></div>`));
    };
    if (tabs) {
      tabs.onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; tabs.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); draw(+b.dataset.c); };
      s.body.append(tabs);
    }
    s.body.append(list);
    draw(0);
  })();
  return s;
}

// ---- The chains of several narrations as one tree ----
export function treeScreen(ids) {
  const s = screen({ title: 'Compare chains', sub: `${ids.length} narrations`, right: VERIFY_SM });
  s.body.remove();
  const slot = el('<div style="padding:0 14px"></div>');
  s.head.querySelector('[data-verify]').onclick = () => verifyNote(slot);
  const legend = el(`<div class="legend"><span><i class="gd"></i>Trustworthy</span><span><i class="gd mid"></i>Truthful</span><span><i class="gd bad"></i>Weak</span><span style="margin-left:auto" class="left"></span></div>`);
  const pan = el('<div class="pan"><div class="cv"></div><div class="panbar"><button data-z="in">＋</button><button data-z="out">－</button><button data-z="fit">⤢</button></div></div>');
  s.node.append(slot, legend, pan);
  drawTree(ids, pan, legend.querySelector('.left'));
  return s;
}

async function drawTree(ids, pan, leftOut) {
  // Each narration's chains as paths from the Prophet down: Companion first, the book last. One node a narrator,
  // shared while the paths agree (the same person, by id, at the same place on the path).
  const root = { key: 'p', label: 'The Prophet ﷺ', kind: 'p', kids: new Map() };
  let shown = 0, missing = [];
  for (const id of ids) {
    const { h, chains } = await chainsOf(id);
    if (!chains.length) { missing.push(`${bookName(h.book)} ${hno(h.n, h.label)}`); continue; }
    shown++;
    for (const ch of chains) {
      let at = root;
      for (const n of [...ch].reverse()) {
        if (n.mark) continue;   // a gap or 'a man': the tree joins over it
        if (n.asBook || n.plain) {
          const k = 'b:' + (n.asBook || n.plain);
          if (!at.kids.has(k)) at.kids.set(k, { key: k, label: n.asBook || n.plain, sub: n.asBook ? 'as the book names him' : 'not checked', cls: 'none', kids: new Map(), paths: 0 });
          at = at.kids.get(k); at.paths++; continue;
        }
        if (!at.kids.has(n.id)) at.kids.set(n.id, { key: n.id, label: n.known_as, sub: died(n), cls: gradeClass(n.grade), id: n.id, kids: new Map(), paths: 0 });
        at = at.kids.get(n.id);
        at.paths++;
      }
      const leaf = `b${h.book}${h.n}`;
      if (!at.kids.has(leaf)) at.kids.set(leaf, { key: leaf, label: `${bookName(h.book)} ${hno(h.n, h.label)}`, kind: 'book', book: h.book, n: h.n, kids: new Map() });
    }
  }
  if (missing.length) {
    leftOut.innerHTML = `<button class="nomatch" aria-label="Not matched">✕ ${missing.length}</button>`;
    const btn = leftOut.querySelector('button');
    btn.onclick = e => {
      e.stopPropagation();
      const had = document.querySelector('.nmtip');
      if (had) return had.remove();
      const tip = el(`<div class="nmtip"><b>${missing.length} not in the tree</b>
        <p>Their chains are not matched to the list of narrators, so they cannot be drawn. Each still shows its chain as written in the book.</p>
        <div>${missing.map(m => `<span>${esc(m)}</span>`).join('')}</div></div>`);
      document.body.append(tip);
      const r = btn.getBoundingClientRect();
      tip.style.top = r.bottom + 8 + 'px';
      tip.style.right = Math.max(8, innerWidth - r.right - 6) + 'px';
      const shut = ev => { if (!tip.contains(ev.target)) { tip.remove(); removeEventListener('pointerdown', shut, true); } };
      setTimeout(() => addEventListener('pointerdown', shut, true));
    };
  }
  // the common link: the lowest narrator every path still runs through
  let cl = root;
  while (cl.kids.size === 1 && [...cl.kids.values()][0].kind !== 'book') cl = [...cl.kids.values()][0];
  if (cl !== root) cl.kind = 'cl';

  // Laid out as a tidy tree: leaves side by side, each parent over the middle of its children
  const W = 128, GAP = 16, ROW = 104;
  let x = 30, depth = 0;
  const nodes = [];
  const place = (n, d) => {
    depth = Math.max(depth, d);
    const ks = [...n.kids.values()];
    if (!ks.length) { n.x = x; x += W + GAP; }
    else { ks.forEach(k => place(k, d + 1)); n.x = (ks[0].x + ks.at(-1).x) / 2; }
    n.y = 24 + d * ROW;
    nodes.push(n);
  };
  place(root, 0);
  const CW = x + 14, CH = 24 + (depth + 1) * ROW;
  const cv = pan.querySelector('.cv');
  cv.style.width = CW + 'px';
  cv.style.height = CH + 'px';
  const paths = [];
  for (const n of nodes) for (const k of n.kids.values())
    paths.push(`<path class="ed" d="M${n.x + W / 2},${n.y + 54} C${n.x + W / 2},${n.y + 82} ${k.x + W / 2},${k.y - 30} ${k.x + W / 2},${k.y - 4}" marker-end="url(#ar)"/>`);
  cv.innerHTML = `<svg width="${CW}" height="${CH}"><defs><marker id="ar" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#6b7a77"/></marker></defs>${paths.join('')}</svg>`
    + nodes.map((n, i) => `<div class="nd ${n.kind || ''}" data-i="${i}" style="left:${n.x}px;top:${n.y}px">
      ${n.kind === 'p' || n.kind === 'book' ? '' : `<i class="gd ${n.cls}"></i>`}
      <div class="${n.kind === 'book' || n.kind === 'p' ? '' : 'arn'}" style="${n.kind === 'book' || n.kind === 'p' ? '' : 'font-size:14.5px;line-height:1.35'}">${esc(n.label)}</div>
      ${n.sub ? `<span>${esc(n.sub)}${n.kind === 'cl' ? ' · all meet here' : ''}</span>` : ''}</div>`).join('');

  // Dragged with one finger, pinched with two, the buttons zoom; a tap on a narrator opens his page
  let k = 1, tx = 0, ty = 0;
  const apply = () => { cv.style.transform = `translate(${tx}px,${ty}px) scale(${k})`; };
  const fit = () => {
    const r = pan.getBoundingClientRect();
    k = Math.min(1, (r.width - 20) / CW, (r.height - 20) / CH);
    tx = (r.width - CW * k) / 2; ty = 10;
    apply();
  };
  const focus = n => {   // the common link in the middle, at full size
    const r = pan.getBoundingClientRect();
    k = 1; tx = r.width / 2 - (n.x + W / 2); ty = Math.min(10, r.height * 0.3 - n.y);
    apply();
  };
  CW * 1 > pan.clientWidth ? focus(cl) : fit();
  const zoomAt = (f, cx, cy) => {
    const nk = Math.max(0.2, Math.min(2.5, k * f));
    tx = cx - (cx - tx) * (nk / k); ty = cy - (cy - ty) * (nk / k); k = nk; apply();
  };
  pan.querySelector('.panbar').onclick = e => {
    const z = e.target.closest('[data-z]')?.dataset.z;
    const r = pan.getBoundingClientRect();
    if (z === 'in') zoomAt(1.3, r.width / 2, r.height / 2);
    if (z === 'out') zoomAt(1 / 1.3, r.width / 2, r.height / 2);
    if (z === 'fit') fit();
  };
  const pts = new Map();
  let moved = 0, last = null;
  pan.addEventListener('pointerdown', e => {
    if (e.target.closest('.panbar')) return;
    pan.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved = 0; last = null;
  });
  pan.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    const p = pts.get(e.pointerId);
    const r = pan.getBoundingClientRect();
    if (pts.size === 1) {
      tx += e.clientX - p.x; ty += e.clientY - p.y;
      moved += Math.abs(e.clientX - p.x) + Math.abs(e.clientY - p.y);
      apply();
    } else if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      const o = a === p ? b : a;
      const d0 = Math.hypot(p.x - o.x, p.y - o.y), d1 = Math.hypot(e.clientX - o.x, e.clientY - o.y);
      if (d0 > 0) zoomAt(d1 / d0, (e.clientX + o.x) / 2 - r.left, (e.clientY + o.y) / 2 - r.top);
      moved += 20;
    }
    p.x = e.clientX; p.y = e.clientY;
  });
  const up = e => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (pts.size || moved > 8) return;
    const nd = document.elementsFromPoint(e.clientX, e.clientY).find(x => x.classList?.contains('nd'));
    const n = nd && nodes[+nd.dataset.i];
    if (n?.id) push(narratorScreen(n.id));
    else if (n?.kind === 'book') one('SELECT chapter FROM hadith WHERE book=? AND n=?', [n.book, n.n]).then(h => push(chapterScreen(n.book, h.chapter, n.n)));
  };
  pan.addEventListener('pointerup', up);
  pan.addEventListener('pointercancel', e => pts.delete(e.pointerId));
  pan.addEventListener('wheel', e => { e.preventDefault(); const r = pan.getBoundingClientRect(); zoomAt(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
}

// ---- A narrator's page ----
// teachers and students: people only (not the graph's placeholders), with Ibn Hajar's grade where matched
const peopleOnly = rows => rows.filter(r => !markOf(r.id)).map(withIbnHajar);
export function narratorScreen(id) {
  const s = screen({ title: 'Narrator', right: VERIFY_SM });
  const slot = el('<div></div>');
  s.head.querySelector('[data-verify]').onclick = () => verifyNote(slot,
    'What the critics said and the dates are from the books on narrators, as written. Which narrator a name in a chain means is matched by a program, and a few are matched wrongly.');
  s.body.append(slot);
  s.key = 'narrator:' + id;
  draw(s, id);
  return s;
}

// Two narrators together: the hadith where one narrates from the other (dir 1: other is his teacher, -1: his student),
// and the other's own page
function pairScreen(id, name, r, dir) {
  const s = screen({ title: 'Together', sub: `${r.k} hadith` });
  s.key = `pair:${id}:${r.id}:${dir}`;
  const from = dir === 1 ? [name, r.known_as] : [r.known_as, name];
  s.body.append(el(`<div class="pairhead"><div class="arn">${esc(from[0])}</div><span>narrates from</span><div class="arn">${esc(from[1])}</div></div>`));
  const open = el(`<button class="row"><i class="gd ${gradeClass(r.grade)}"></i><div class="t"><b class="arn" style="font-weight:400">${esc(r.known_as)}</b>
    <span>Open ${dir === 1 ? 'the teacher' : 'the student'}'s page</span></div></button>`);
  open.onclick = () => push(narratorScreen(r.id));
  s.body.append(open);
  q(`SELECT h.id, h.book, h.n, h.label, h.chapter, h.en, a.c, a.pos, b.pos AS pos2 FROM chain a
      JOIN chain b ON b.book=a.book AND b.n=a.n AND b.c=a.c AND b.pos=a.pos+? JOIN hadith h ON h.book=a.book AND h.n=a.n
      WHERE a.narrator=? AND b.narrator=? ORDER BY h.book, h.n`, [dir, id, r.id]).then(all => {
    const seen = new Set(), rows = [];
    for (const h of all) {
      if (!checkedLink(h.book, h.n, h.c, h.pos) || !checkedLink(h.book, h.n, h.c, h.pos2) || seen.has(h.id)) continue;
      seen.add(h.id); rows.push(h);
      if (rows.length >= 300) break;
    }
    s.body.append(el(`<div class="sec">${rows.length >= 300 ? 'The first 300' : rows.length} hadith with the two together in a chain</div>`));
    for (const h of rows) {
      const b = el(`<button class="sim"><div class="top"><b>${esc(bookName(h.book))} ${hno(h.n, h.label)}</b></div><p>${esc((h.en || '').slice(0, 140))}…</p></button>`);
      b.onclick = () => push(chapterScreen(h.book, h.chapter, h.n));
      s.body.append(b);
    }
  });
  return s;
}

async function draw(s, id) {
  await narrFix();
  const n = withIbnHajar(await one('SELECT * FROM narrator WHERE id=?', [id]));
  // where he and the man next to him are both links checked against the book (chain.js checkedLink)
  const TEACH = `SELECT a.book, a.n, a.c, a.pos, b.pos AS pos2, b.narrator AS id, r.known_as, r.grade, r.death, r.death_raw FROM chain a
    JOIN chain b ON b.book=a.book AND b.n=a.n AND b.c=a.c AND b.pos=a.pos+DIR JOIN narrator r ON r.id=b.narrator WHERE a.narrator=?`;
  const tally = rows => {
    const by = new Map();
    for (const r of rows) {
      if (!checkedLink(r.book, r.n, r.c, r.pos) || !checkedLink(r.book, r.n, r.c, r.pos2)) continue;
      const o = by.get(r.id) || by.set(r.id, { id: r.id, known_as: r.known_as, grade: r.grade, death: r.death, death_raw: r.death_raw, k: 0 }).get(r.id);
      o.k++;
    }
    return [...by.values()].sort((a, b) => b.k - a.k);
  };
  const mine = (await q('SELECT book, n, c, pos FROM chain WHERE narrator=?', [id])).filter(r => checkedLink(r.book, r.n, r.c, r.pos));
  const hs = { k: new Set(mine.map(r => r.book + ' ' + r.n)).size };
  const [teachers, students, verdicts] = await Promise.all([
    q(TEACH.replace('DIR', '1'), [id]).then(tally).then(peopleOnly), q(TEACH.replace('DIR', '-1'), [id]).then(tally).then(peopleOnly),
    q(`SELECT c.name, c.death, v.words FROM verdict v JOIN critic c ON c.id=v.critic WHERE v.narrator=?
       ORDER BY CASE WHEN c.death>0 THEN c.death ELSE 9999 END`, [id])]);
  const gc = gradeClass(n.grade);
  const ih = n.ih;
  const flags = [n.tadlis && 'Known for concealing whom he heard from (tadlis)', n.ikhtilat && 'His memory is said to have become mixed (ikhtilat)'].filter(Boolean);
  s.body.append(el(`<div class="nhero">
    <div class="nar arn sel">${esc(n.name)}</div>
    <div class="nen"><span class="arn" style="font-size:18px">${esc(n.known_as)}</span></div>
    ${ih ? `<div class="ngr ${gc}"><div class="who">Ibn Hajar, Taqrib al-Tahdhib no. ${ih.no}</div><div class="g1 arn sel">${esc(ih.words)}</div>${termChips(termsIn(ih.words))}
      ${n.kg_grade && n.kg_grade !== ih.short ? `<div class="who2">Hadith Knowledge Graph: <span class="arn">${esc(n.kg_grade)}</span></div>` : ''}</div>`
    : `<div class="ngr none"><div class="who">Not graded here</div><div class="who2" style="margin-top:4px">This narrator is not matched for certain to an entry in Ibn Hajar's Taqrib al-Tahdhib, so no grade, generation or dates are shown. The critics' words below are as written.</div></div>`}
    <div class="nrow">
      <div><span>${n.born && n.death_raw ? 'Lived' : 'Died'}</span><b>${esc(n.born && n.death_raw ? `${n.born}–${n.death_raw}` : n.death_raw || '—')}${n.death_raw ? ' AH' : ''}</b>${n.age ? `<small>aged ${esc(n.age)}</small>` : ''}</div>
      <div><span>Generation</span><b>${n.generation ? ordinal(n.generation) : '—'}</b></div>
      ${n.died_in ? `<div><span>Died in</span><b class="arn">${esc(n.died_in)}</b></div>` : ''}</div>
    ${n.lived ? `<div class="nlived"><span>Lived in</span><b class="arn">${esc(n.lived)}</b></div>` : ''}
    ${flags.map(f => `<div class="nflag">${f}</div>`).join('')}
  </div>`));
  s.body.append(el(`<div class="nstat"><div><b>${num(hs.k)}</b><span>hadith in<br>these books</span></div>
    <div><b>${teachers.length}</b><span>teachers</span></div><div><b>${students.length}</b><span>students</span></div></div>`));
  const tabs = el(`<div class="tabs2"><button data-t="crit" class="on">Critics · ${verdicts.length}</button><button data-t="teach">Teachers · ${teachers.length}</button>
    <button data-t="stud">Students · ${students.length}</button><button data-t="had">Hadith</button></div>`);
  const pane = el('<div style="display:flex;flex-direction:column;gap:8px"></div>');
  s.body.append(tabs, pane);
  const people = (rows, words, dir) => {
    pane.innerHTML = `<div class="tnote">${words}</div>`;
    const top = rows[0]?.k || 1;
    for (const r of rows.slice(0, 60)) {
      const b = el(`<button class="trow"><i class="gd ${gradeClass(r.grade)}"></i><div class="t"><b class="arn" style="font-size:16px;font-weight:400">${esc(r.known_as)}</b>
        <span>${esc([r.death ? 'd. ' + r.death : '', termsIn(r.grade || '').map(t => t.en)[0] || ''].filter(Boolean).join(' · '))}</span></div><i>${r.k}</i>
        <div class="bar" style="width:${Math.max(3, 100 * r.k / top)}%"></div></button>`);
      b.onclick = () => push(pairScreen(id, n.known_as, r, dir));
      pane.append(b);
    }
    if (rows.length > 60) pane.append(el(`<div class="tnote">and ${rows.length - 60} more</div>`));
  };
  const show = async t => {
    tabs.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    if (t === 'crit') {
      pane.innerHTML = `<div class="tnote">The critics' words as written. Grade terms in them explained under each.</div>`;
      for (const v of verdicts) pane.append(el(`<div class="qc"><div class="qh"><b class="arn" style="font-size:15px">${esc(v.name)}</b><span>${v.death > 0 ? 'd. ' + v.death : ''}</span></div>
        <div class="qa arn sel">${esc(v.words)}</div>${termChips(termsIn(v.words))}</div>`));
      if (!verdicts.length) pane.append(el('<div class="empty">No critics\' words are kept for this narrator.</div>'));
    }
    if (t === 'teach') people(teachers, 'Whom he narrates from, and how often, in these books. Tap one for those hadith.', 1);
    if (t === 'stud') people(students, 'Who narrates from him, and how often, in these books. Tap one for those hadith.', -1);
    if (t === 'had') {
      const ok = new Set(mine.map(r => r.book + ' ' + r.n));
      const rows = (await q(`SELECT DISTINCT h.id, h.book, h.n, h.label, h.chapter, h.en FROM chain c JOIN hadith h ON h.book=c.book AND h.n=c.n
        WHERE c.narrator=? ORDER BY h.book, h.n`, [id])).filter(h => ok.has(h.book + ' ' + h.n)).slice(0, 200);
      pane.innerHTML = `<div class="tnote">${rows.length >= 200 ? 'The first 200 of ' + num(hs.k) : rows.length} hadith with him in a chain.</div>`;
      for (const h of rows) {
        const b = el(`<button class="sim"><div class="top"><b>${esc(bookName(h.book))} ${hno(h.n, h.label)}</b></div><p>${esc((h.en || '').slice(0, 140))}…</p></button>`);
        b.onclick = () => push(chapterScreen(h.book, h.chapter, h.n));
        pane.append(b);
      }
    }
  };
  tabs.onclick = e => { const b = e.target.closest('[data-t]'); if (b) show(b.dataset.t); };
  show('crit');
}
