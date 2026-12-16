// Bookmarks: verses and hadith kept, newest first, in two tabs. Kept in the user database: bookmark (one row each),
// bookmark_in (the collections it is in: any number, none = plain Bookmarks), collection (name, colour, grp: its heading).
import { q, run } from './db.js';
import { el, esc, icon, hno, screen, push, sheet, closeSheet, toast, drip } from './ui.js';
import { searchScreen, FIND_PILL } from './search.js';
import { SURAHS, bookName, gradePill } from './data.js';
import { surahScreen } from './quran.js';
import { chapterScreen } from './hadith.js';

/** Which of these keys are bookmarked: a Set. */
export async function isMarked(kind, keys) {
  if (!keys.length) return new Set();
  const rows = await q(`SELECT key FROM bookmark WHERE kind=?`, [kind], 'user');
  const all = new Set(rows.map(r => r.key));
  return new Set(keys.filter(k => all.has(k)));
}

/** Bookmarks it, or takes the bookmark off; true when it is now bookmarked. */
export async function toggleMark(kind, key) {
  const had = (await isMarked(kind, [key])).size;
  if (had) { await run('DELETE FROM bookmark WHERE kind=? AND key=?', [kind, key]); await run('DELETE FROM bookmark_in WHERE kind=? AND key=?', [kind, key]); }
  else await run('INSERT INTO bookmark VALUES (?,?,?)', [kind, key, Date.now()]);
  return !had;
}

const PEN = '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/></svg>';
const COLOURS = ['#c9a865', '#5fb3a1', '#8a7ac9', '#c9785f', '#6f9bd1', '#a7b15c', '#c96f9b', '#7fa38a'];

// What a new phone starts with: collections under headings, all empty, to be renamed, moved or deleted as wanted. Only
// once a phone, and only where nothing was made yet and no Drive copy is joined (a synced phone gets its own)
const STARTER = [
  ['About Allah', ['His names and attributes', 'His mercy', 'His creation', 'Favours of Allah']],
  ['The unseen', ['Angels', 'Jinn and Shaytan']],
  ['The Hereafter', ['Death and the grave', 'Day of Judgement', 'Paradise', 'Hell']],
  ['Trials', ['Patience', 'Hard times']],
  ['Living well', ['Dua', 'Good character', 'Rizq', 'Family']],
  ['People', ['Prophets', 'The Companions']],
  ['Mine', ['Favourites', 'To ponder']]];
async function starterOnce() {
  if (localStorage.getItem('starter_v1') || localStorage.getItem('sync_email')) return;
  localStorage.setItem('starter_v1', '1');
  const [n] = await q('SELECT count(*) AS k FROM collection WHERE name<>?', [LAST], 'user');
  if (n.k) return;
  let i = 0;
  for (const [g, names] of STARTER) for (const name of names)
    await run('INSERT INTO collection (name, colour, made, grp) VALUES (?,?,?,?)', [name, COLOURS[i % COLOURS.length], Date.now() + i++, g]);
}

// Last read: a collection like any other (as many as are put in it, nothing taken out by itself), only always first:
// at the top of the save sheet and the first pill in Bookmarks
const LAST = 'Last read';
async function lastReadId() {
  await starterOnce();
  let [c] = await q('SELECT id FROM collection WHERE name=?', [LAST], 'user');
  if (!c) {
    await run('INSERT INTO collection (name, colour, made, grp) VALUES (?,?,?,?)', [LAST, '#e3c98e', 0, LAST]);
    [c] = await q('SELECT id FROM collection WHERE name=?', [LAST], 'user');
  }
  // one made by hand before (named alike, "Last Read"): all it held comes here, and it goes
  const olds = await q("SELECT id FROM collection WHERE lower(name)='last read' AND id<>?", [c.id], 'user');
  for (const o of olds) {
    await run('INSERT OR IGNORE INTO bookmark_in (kind, key, col) SELECT kind, key, ? FROM bookmark_in WHERE col=?', [c.id, o.id]);
    await run('DELETE FROM bookmark_in WHERE col=?', [o.id]);
    await run('DELETE FROM collection WHERE id=?', [o.id]);
  }
  if (!localStorage.getItem('last_read_v2')) {
    await run("INSERT OR IGNORE INTO bookmark_in (kind, key, col) SELECT 'ayah', '22:47', ? WHERE EXISTS (SELECT 1 FROM bookmark WHERE kind='ayah' AND key='22:47')", [c.id]);
    localStorage.setItem('last_read_v2', '1');
  }
  return c.id;
}
// the headings, in the order the import made them; collections with none go under Other
const GROUP_ORDER = [LAST, 'About Allah', 'The unseen', 'The Hereafter', 'Trials', 'Living well', 'People', 'Mine'];
const groupsOf = cols => {
  const gs = [...new Set(cols.map(c => c.grp || 'Other'))];
  return gs.sort((a, b) => (GROUP_ORDER.indexOf(a) + 1 || 99) - (GROUP_ORDER.indexOf(b) + 1 || 99));
};

/** The bookmark tapped: a sheet of collections, each ticked or not (a bookmark may be in any number of them; in none
 *  it stays in plain Bookmarks), a new one, or the bookmark taken off. done(true) when it is bookmarked after. */
export async function markSheet(kind, key, title, done = () => {}) {
  const lastId = await lastReadId();
  const [had, cols0, inn, counts] = await Promise.all([
    q('SELECT 1 FROM bookmark WHERE kind=? AND key=?', [kind, key], 'user'),
    q('SELECT * FROM collection ORDER BY made', [], 'user'),
    q('SELECT col FROM bookmark_in WHERE kind=? AND key=?', [kind, key], 'user'),
    q('SELECT col, count(*) AS k FROM bookmark_in GROUP BY col', [], 'user')]);
  // Last read first, apart from the headings
  const last = cols0.find(c => c.id === lastId), cols = cols0.filter(c => c.id !== lastId);
  let marked = had.length > 0;
  const now = new Set(inn.map(r => r.col));
  const n = id => counts.find(c => c.col === id)?.k || 0;
  const tick = '<svg class="tk" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const row = c => `<button class="colrow${now.has(c.id) ? ' on' : ''}" data-c="${c.id}"><i class="cdot" style="background:${c.colour}"></i>
        <div class="t"><b>${esc(c.name)}</b><span>${n(c.id)} saved</span></div>${tick}<i class="cedit" data-ed="${c.id}" role="button" aria-label="Edit">${PEN}</i></button>`;
  const box = sheet(`
    <div class="wtop"><div><b>${marked ? 'Saved' : 'Save to'}</b><span>${esc(title)}</span></div></div>
    <div class="colist">
      <button class="colrow lastrow${now.has(lastId) ? ' on' : ''}" data-c="${lastId}"><i class="cdot" style="background:${last.colour}"></i>
        <div class="t"><b>${LAST}</b><span>${n(lastId)} saved</span></div>${tick}</button>
      ${groupsOf(cols).map(g => `<div class="colgrp">${esc(g)}</div>${cols.filter(c => (c.grp || 'Other') === g).map(row).join('')}`).join('')}
      <button class="colrow add" data-new><i class="cdot plus">+</i><div class="t"><b>New collection</b></div></button>
    </div>
    <div class="bar2">${marked ? '<button class="btn" data-off>Remove bookmark</button>' : ''}<button class="btn gold" data-done>${marked ? 'Done' : 'Save to Bookmarks'}</button></div>`);
  const sure = async () => {
    if (marked) return;
    await run('INSERT OR IGNORE INTO bookmark (kind, key, made) VALUES (?,?,?)', [kind, key, Date.now()]);
    marked = true;
    done(true);
  };
  // a collection tapped: in or out of it at once (the sheet stays, for more)
  const flip = async b => {
    const id = +b.dataset.c;
    await sure();
    if (now.has(id)) { now.delete(id); await run('DELETE FROM bookmark_in WHERE kind=? AND key=? AND col=?', [kind, key, id]); }
    else {
      now.add(id);
      await run('INSERT OR IGNORE INTO bookmark_in VALUES (?,?,?)', [kind, key, id]);
    }
    b.classList.toggle('on', now.has(id));
    box.querySelector('[data-done]').textContent = 'Done';
  };
  // the list drawn again after a collection is made, renamed, moved or deleted (its headings may change)
  const redraw = () => {
    box.querySelector('.colist').innerHTML = `
      <button class="colrow lastrow${now.has(lastId) ? ' on' : ''}" data-c="${lastId}"><i class="cdot" style="background:${last.colour}"></i>
        <div class="t"><b>${LAST}</b><span>${n(lastId)} saved</span></div>${tick}</button>
      ${groupsOf(cols).map(g => `<div class="colgrp">${esc(g)}</div>${cols.filter(c => (c.grp || 'Other') === g).map(row).join('')}`).join('')}
      <button class="colrow add" data-new><i class="cdot plus">+</i><div class="t"><b>New collection</b></div></button>`;
  };
  // a new collection, or one edited (c): its name and its heading; Cancel until a name is typed (or, editing, changed)
  const form = (at, c) => {
    const heads = groupsOf(cols).filter(g => g !== LAST && g !== 'Other');
    let grp = c ? (c.grp || '') : '';
    const f = el(`<div class="colform">
      <div class="colrow newc"><i class="cdot" style="background:${c ? c.colour : COLOURS[(cols.length + 1) % COLOURS.length]}"></i>
        <input placeholder="Name the collection" maxlength="40" enterkeyhint="done" value="${c ? esc(c.name) : ''}"><button class="btn" data-go>Cancel</button></div>
      <div class="colheads"><span>Heading</span>${heads.map(g => `<button class="chip${g === grp ? ' on' : ''}" data-h="${esc(g)}">${esc(g)}</button>`).join('')}
        <button class="chip" data-hnew>+ New heading</button></div>
      ${c ? '<button class="coldel" data-del>Delete this collection</button>' : ''}</div>`);
    at.replaceWith(f);
    const inp = f.querySelector('input'), go = f.querySelector('[data-go]');
    const changed = () => c ? (inp.value.trim() && (inp.value.trim() !== c.name || grp !== (c.grp || ''))) : inp.value.trim();
    const label = () => { const yes = changed(); go.textContent = yes ? 'Save' : 'Cancel'; go.classList.toggle('gold', !!yes); };
    inp.oninput = label;
    inp.focus();
    f.querySelector('.colheads').onclick = e => {
      const h = e.target.closest('[data-h]');
      if (h) {
        grp = h.classList.contains('on') ? '' : h.dataset.h;
        f.querySelectorAll('[data-h]').forEach(x => x.classList.toggle('on', x.dataset.h === grp));
        return label();
      }
      const nb = e.target.closest('[data-hnew]');
      if (!nb) return;
      const hi = el('<input class="hnew" placeholder="Heading" maxlength="30" enterkeyhint="done">');
      nb.replaceWith(hi);
      hi.focus();
      const take = () => {
        const g = hi.value.trim();
        if (!g) return;
        const b = el(`<button class="chip" data-h="${esc(g)}">${esc(g)}</button>`);
        hi.replaceWith(b, el('<button class="chip" data-hnew>+ New heading</button>'));
        grp = g;
        f.querySelectorAll('[data-h]').forEach(x => x.classList.toggle('on', x.dataset.h === grp));
        label();
      };
      hi.onblur = take;
      hi.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); hi.blur(); } };
    };
    const save = async () => {
      if (!changed()) return redraw();
      const name = inp.value.trim();
      if (c) {
        const other = cols.find(x => x.id !== c.id && x.name.toLowerCase() === name.toLowerCase());
        if (other) { toast('A collection has that name'); return inp.focus(); }
        await run('UPDATE collection SET name=?, grp=? WHERE id=?', [name, grp || null, c.id]);
        c.name = name; c.grp = grp || null;
        return redraw();
      }
      let nc = cols.find(x => x.name.toLowerCase() === name.toLowerCase());
      if (!nc) {
        await run('INSERT INTO collection (name, colour, made, grp) VALUES (?,?,?,?)', [name, COLOURS[(cols.length + 1) % COLOURS.length], Date.now(), grp || null]);
        [nc] = await q('SELECT * FROM collection ORDER BY id DESC LIMIT 1', [], 'user');
        cols.push(nc);
      }
      redraw();
      if (!now.has(nc.id)) await flip(box.querySelector(`[data-c="${nc.id}"]`));
      toast(`Saved to ${nc.name}`);
    };
    go.onclick = save;
    inp.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); save(); } };
    f.querySelector('[data-del]')?.addEventListener('click', async e => {
      const b = e.currentTarget;
      if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = n(c.id) ? `Delete it? Its ${n(c.id)} stay in Bookmarks` : 'Tap again to delete'; return; }
      await run('DELETE FROM bookmark_in WHERE col=?', [c.id]);
      await run('DELETE FROM collection WHERE id=?', [c.id]);
      cols.splice(cols.indexOf(c), 1);
      now.delete(c.id);
      redraw();
      toast(`${c.name} deleted`);
    });
  };
  box.querySelector('.colist').onclick = async e => {
    if (e.target.closest('.colform')) return;
    const ed = e.target.closest('[data-ed]');
    if (ed) { e.stopPropagation(); return form(ed.closest('.colrow'), cols.find(x => x.id === +ed.dataset.ed)); }
    const b = e.target.closest('.colrow');
    if (!b) return;
    if (b.dataset.new === undefined) return flip(b);
    form(b);
  };
  box.querySelector('[data-done]').onclick = async () => {
    const was = marked;
    await sure();
    closeSheet(true);
    if (!was) toast('Saved to Bookmarks');
  };
  box.querySelector('[data-off]')?.addEventListener('click', async () => {
    await run('DELETE FROM bookmark WHERE kind=? AND key=?', [kind, key]);
    await run('DELETE FROM bookmark_in WHERE kind=? AND key=?', [kind, key]);
    closeSheet(true);
    toast('Bookmark removed');
    done(false);
  });
  return box;
}

/** Bookmarks: Quran | Hadith; under them the headings (All, About Allah, ...), a heading's collections, and a surah or
 *  book to keep to. Each card says the collections it is in. */
export function bookmarksScreen() {
  const s = screen({ title: 'Bookmarks', back: false, right: FIND_PILL });
  s.head.querySelector('[data-search]').onclick = () => push(searchScreen('', { set: 'bookmarks', title: 'Search bookmarks' }));
  const tabs = el('<div class="tabs"><button data-k="ayah" class="on">Quran</button><button data-k="hadith">Hadith</button></div>');
  s.head.after(tabs);
  let kind = localStorage.getItem('bm_tab') || 'ayah', grp = 'all', col = 'all', where = '';
  const draw = async () => {
    tabs.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.k === kind));
    // the new screen is made first and put in at once (emptying it first had flashed black), each row of pills kept
    // scrolled sideways where it was
    const out = [];
    const xOf = {};
    for (const r of s.body.querySelectorAll('[data-row]')) xOf[r.dataset.row] = r.scrollLeft;
    const swap = (...more) => {
      s.body.replaceChildren(...out, ...more);
      for (const r of s.body.querySelectorAll('[data-row]')) if (xOf[r.dataset.row]) r.scrollLeft = xOf[r.dataset.row];
    };
    const lastId = await lastReadId();
    const [cols, marks, ins] = await Promise.all([q('SELECT * FROM collection ORDER BY made', [], 'user'),
      q('SELECT key, made FROM bookmark WHERE kind=? ORDER BY made DESC', [kind], 'user'),
      q('SELECT key, col FROM bookmark_in WHERE kind=?', [kind], 'user')]);
    const colsOf = new Map();
    for (const r of ins) (colsOf.get(r.key) || colsOf.set(r.key, []).get(r.key)).push(r.col);
    const byId = new Map(cols.map(c => [c.id, c]));
    const placeOf = key => kind === 'ayah' ? +key.split(':')[0] : key.slice(0, key.lastIndexOf(':'));
    // what each filter leaves
    const inGrp = (key, g) => g === 'all' || (g === 'none' ? !(colsOf.get(key) || []).length : (colsOf.get(key) || []).some(c => (byId.get(c)?.grp || 'Other') === g));
    const inCol = (key, c) => c === 'all' || (colsOf.get(key) || []).includes(c);
    const inWhere = key => !where || String(placeOf(key)) === where;
    const usedCols = cols.filter(c => marks.some(m => (colsOf.get(m.key) || []).includes(c.id)));
    if (grp !== 'all' && grp !== 'none' && !usedCols.some(c => (c.grp || 'Other') === grp)) { grp = 'all'; col = 'all'; }
    if (col !== 'all' && !usedCols.some(c => c.id === col)) col = 'all';
    const count = f => marks.filter(m => f(m.key)).length;
    const bar = el('<div class="bmfilters"></div>');
    if (usedCols.length) {
      const gs = groupsOf(usedCols);
      const hasLast = usedCols.some(c => c.id === lastId);
      bar.append(el(`<div class="chips seg2 bmrow" data-row="g">${hasLast ? `<button class="chip lastchip${grp === LAST ? ' on' : ''}" data-g="${LAST}">${LAST}</button>` : ''}<button class="chip${grp === 'all' ? ' on' : ''}" data-g="all">All ${count(k => inWhere(k))}</button>
        ${gs.filter(g => g !== LAST).map(g => `<button class="chip${grp === g ? ' on' : ''}" data-g="${esc(g)}">${esc(g)} ${count(k => inGrp(k, g) && inWhere(k))}</button>`).join('')}
        ${count(k => inGrp(k, 'none')) ? `<button class="chip${grp === 'none' ? ' on' : ''}" data-g="none">Not in a collection ${count(k => inGrp(k, 'none') && inWhere(k))}</button>` : ''}</div>`));
      if (grp !== 'all' && grp !== 'none' && grp !== LAST) {
        const inG = usedCols.filter(c => (c.grp || 'Other') === grp);
        bar.append(el(`<div class="chips tchips bmrow" data-row="c:${esc(grp)}"><button class="chip${col === 'all' ? ' on' : ''}" data-c="all">All of ${esc(grp)}</button>
          ${inG.map(c => `<button class="chip${col === c.id ? ' on' : ''}" data-c="${c.id}"><i style="background:${c.colour}"></i>${esc(c.name)} ${count(k => inCol(k, c.id) && inWhere(k))}</button>`).join('')}</div>`));
      }
    }
    // a surah (Quran) or a book (hadith) to keep to
    const places = [...new Set(marks.map(m => placeOf(m.key)))].sort((a, b) => kind === 'ayah' ? a - b : bookName(a).localeCompare(bookName(b)));
    if (places.length > 1) {
      // the app's own picker: a sheet of the surahs (or books) with bookmarks, how many in each
      const every = kind === 'ayah' ? 'Every surah' : 'Every book';
      const nameOf = p => kind === 'ayah' ? `${p}. ${SURAHS[p].name}` : bookName(p);
      const pick = el(`<button class="bmwhere${where ? ' on' : ''}"><span>${esc(where ? nameOf(kind === 'ayah' ? +where : where) : every)}</span><svg viewBox="0 0 24 24"><path d="M7 10l5 5 5-5"/></svg></button>`);
      pick.onclick = () => {
        const tick = '<svg class="tk" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
        const opt = (v, label, n) => `<button class="colrow${String(v) === where ? ' on' : ''}" data-w="${esc(v)}"><div class="t"><b>${esc(label)}</b><span>${n} saved</span></div>${tick}</button>`;
        // only those with bookmarks under the heading and collection chosen, and how many
        const here = k => inGrp(k, grp) && inCol(k, col);
        const ps = places.map(p => [p, count(k => here(k) && String(placeOf(k)) === String(p))]).filter(([, n]) => n);
        const box = sheet(`<div class="wtop"><div><b>${kind === 'ayah' ? 'Surah' : 'Book'}</b><span>Show bookmarks from one</span></div></div>
          <div class="colist">${opt('', every, count(here))}${ps.map(([p, n]) => opt(p, nameOf(p), n)).join('')}</div>`);
        box.querySelector('.colist').onclick = e => {
          const b = e.target.closest('[data-w]');
          if (!b) return;
          where = b.dataset.w;
          closeSheet(true);
          draw();
        };
      };
      bar.append(pick);
    }
    bar.onclick = e => {
      const g = e.target.closest('[data-g]'), c = e.target.closest('[data-c]');
      if (g) { grp = g.dataset.g; col = 'all'; draw(); }
      else if (c) { col = c.dataset.c === 'all' ? 'all' : +c.dataset.c; draw(); }
    };
    if (bar.childNodes.length) out.push(bar);
    // (the Suggested themes card was taken off, the owner 2026-12-09: Ponder and Favourite stay as they are; themesScreen kept unused)
    const shown = marks.filter(m => inGrp(m.key, grp) && inCol(m.key, col) && inWhere(m.key));
    if (!shown.length) {
      swap(el(marks.length ? `<div class="empty">Nothing here with these choices.</div>`
        : `<div class="soon">${icon('mark', 'width:34px;height:34px;color:var(--gold)')}<b>No ${kind === 'ayah' ? 'verses' : 'hadith'} bookmarked yet</b>
          Under any ${kind === 'ayah' ? 'verse' : 'hadith'}, tap <span class="kbd">${icon('mark', 'width:14px;height:14px')}</span> to keep it here.
          Put it in a collection to gather them.</div>`));
      return;
    }
    // the headings and collections in use (to tell when the pills must be drawn again), and the pills' counts updated
    const usedGroups = () => [...byId.values()].filter(c => marks.some(m => (colsOf.get(m.key) || []).includes(c.id))).map(c => c.id + ':' + (c.grp || '')).join(',')
      + '|' + count(k => inGrp(k, 'none'));
    const recount = () => {
      const put = (btn, n) => { const t = [...btn.childNodes].reverse().find(x => x.nodeType === 3 && /\d/.test(x.textContent)); if (t) t.textContent = t.textContent.replace(/\d+(\s*)$/, n + '$1'); };
      for (const g of bar.querySelectorAll('[data-g]')) if (g.dataset.g !== LAST) put(g, g.dataset.g === 'all' ? count(k => inWhere(k)) : count(k => inGrp(k, g.dataset.g) && inWhere(k)));
      for (const c of bar.querySelectorAll('[data-c]')) if (c.dataset.c !== 'all') put(c, count(k => inCol(k, +c.dataset.c) && inWhere(k)));
    };
    const tags = key => (colsOf.get(key) || []).map(id => byId.get(id)).filter(Boolean)
      .map(c => `<span class="bmtag"><i style="background:${c.colour}"></i>${esc(c.name)}</span>`).join('');
    const list = el('<div class="bmlist"></div>');
    swap(list);
    // drawn a part at a time (a thousand cards at once would be slow); the texts asked for in batches of 20
    // held half a second: its save sheet (collections, remove) here, without opening it; the list drawn again after
    const hold = (b, key, title) => {
      let t = null, x0 = 0, y0 = 0;
      b.addEventListener('pointerdown', e => {
        x0 = e.clientX; y0 = e.clientY; b.dataset.held = '';
        t = setTimeout(async () => {
          b.dataset.held = '1';
          navigator.vibrate?.(20);
          const box = await markSheet(kind, key, title);
          const host = box?.parentNode;
          // closed: the card's collections shown again, or the card gone if the bookmark was removed (the list stays
          // where it was scrolled)
          if (host) new MutationObserver(async (m, o) => {
            if (box.isConnected) return;
            o.disconnect();
            const [had, inn, all] = await Promise.all([q('SELECT 1 FROM bookmark WHERE kind=? AND key=?', [kind, key], 'user'),
              q('SELECT col FROM bookmark_in WHERE kind=? AND key=?', [kind, key], 'user'), q('SELECT * FROM collection', [], 'user')]);
            const by = new Map(all.map(c => [c.id, c]));
            const groupsBefore = usedGroups();   // (before the sheet's changes are read in)
            if (!had.length) { const i = marks.findIndex(m => m.key === key); if (i >= 0) marks.splice(i, 1); colsOf.delete(key); }
            else colsOf.set(key, inn.map(r => r.col));
            // collections made, renamed, moved to another heading or deleted in the sheet
            byId.clear(); for (const c of all) byId.set(c.id, c);
            for (const [k, v] of colsOf) colsOf.set(k, v.filter(id => byId.has(id)));
            // a heading gained or lost, or nothing left to show: the screen drawn again; else this card taken away
            // when it no longer belongs under the heading and collection chosen, and the counts on the pills put right
            const left = marks.filter(m => inGrp(m.key, grp) && inCol(m.key, col) && inWhere(m.key)).length;
            if (usedGroups() !== groupsBefore || !left) { draw(); return; }
            if (!had.length || !(inGrp(key, grp) && inCol(key, col))) { b.remove(); recount(); return; }
            const tg = b.querySelector('.bmtags');
            if (tg) tg.innerHTML = inn.map(r => by.get(r.col)).filter(Boolean).map(c => `<span class="bmtag"><i style="background:${c.colour}"></i>${esc(c.name)}</span>`).join('');
            recount();
          }).observe(host, { childList: true });
        }, 500);
      });
      b.addEventListener('pointermove', e => { if (Math.abs(e.clientX - x0) + Math.abs(e.clientY - y0) > 10) clearTimeout(t); });
      for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, () => clearTimeout(t));
      b.addEventListener('contextmenu', e => e.preventDefault());
      // the tap that ends a hold opens nothing
      b.addEventListener('click', e => { if (b.dataset.held) { e.stopImmediatePropagation(); e.preventDefault(); b.dataset.held = ''; } }, true);
    };
    const card = m => {
      const b = el('<button class="bm"><div class="loading">…</div></button>');
      fill.push([m.key, b]);
      if (!filling) filling = Promise.resolve().then(fillSome);
      return b;
    };
    let fill = [], filling = null;
    const fillSome = async () => {
      const part = fill.splice(0, 40);
      if (kind === 'ayah') {
        const ks = part.map(([k]) => k.split(':').map(Number));
        const rows = await q(`SELECT s, a, uthmani, en FROM ayah WHERE ${ks.map(() => '(s=? AND a=?)').join(' OR ')}`, ks.flat());
        const by = new Map(rows.map(r => [`${r.s}:${r.a}`, r]));
        for (const [key, b] of part) {
          const v = by.get(key), [sn, an] = key.split(':').map(Number);
          if (!v) { b.remove(); continue; }
          b.innerHTML = `<div class="top"><b>${esc(SURAHS[sn].name)} ${sn}:${an}</b></div><div class="ar">${esc(v.uthmani)}</div><p>${esc(v.en)}</p><div class="bmtags">${tags(key)}</div>`;
          b.onclick = () => push(surahScreen(sn, an));
          hold(b, key, `${SURAHS[sn].name} ${sn}:${an}`);
        }
      } else {
        const ks = part.map(([k]) => { const i = k.lastIndexOf(':'); return [k.slice(0, i), Number(k.slice(i + 1))]; });
        const rows = await q(`SELECT * FROM hadith WHERE ${ks.map(() => '(book=? AND n=?)').join(' OR ')}`, ks.flat());
        const by = new Map(rows.map(r => [`${r.book}:${r.n}`, r]));
        for (const [key, b] of part) {
          const h = by.get(key);
          if (!h) { b.remove(); continue; }
          b.innerHTML = `<div class="top"><b>${esc(bookName(h.book))} ${hno(h.n, h.label)}</b>${gradePill(h)}</div>
            <div class="arn">${esc((h.matn || h.ar).slice(0, 220))}</div><p>${esc(h.en)}</p><div class="bmtags">${tags(key)}</div>`;
          b.onclick = () => push(chapterScreen(h.book, h.chapter, h.n));
          hold(b, key, `${bookName(h.book)} ${hno(h.n, h.label)}`);
        }
      }
      filling = fill.length ? Promise.resolve().then(fillSome) : null;
    };
    drip(s.body, shown, card, 20, 20, list);
  };
  tabs.onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; kind = b.dataset.k; localStorage.setItem('bm_tab', kind); grp = 'all'; col = 'all'; where = ''; draw(); };
  s.shown = draw;
  draw();
  return s;
}

/** Bookmarks brought in once from another app (www/import/bookmarks.json, made by data/tools/bmimport.py): collections
 *  joined by name (one made already keeps its colour), each bookmark in all its collections, notes as Benefits where the
 *  verse has none. Done once a phone (localStorage bm_import_v). */
export async function importOnce() {
  let data;
  try { const r = await fetch('import/bookmarks.json'); if (!r.ok) return; data = await r.json(); } catch { return; }
  if (localStorage.getItem('bm_import_v') === String(data.v)) return;
  toast('Bringing in your bookmarks…');
  const cols = await q('SELECT * FROM collection', [], 'user');
  const idOf = new Map(cols.map(c => [c.name.toLowerCase(), c.id]));
  let i = cols.length;
  for (const c of data.collections) {
    const had = idOf.get(c.name.toLowerCase());
    if (had) { await run('UPDATE collection SET grp=? WHERE id=?', [c.group, had]); continue; }
    await run('INSERT INTO collection (name, colour, made, grp) VALUES (?,?,?,?)', [c.name, COLOURS[i++ % COLOURS.length], Date.now() + i, c.group]);
    const [n] = await q('SELECT id FROM collection ORDER BY id DESC LIMIT 1', [], 'user');
    idOf.set(c.name.toLowerCase(), n.id);
  }
  // many rows a statement (a call to the database each would take a while on the phone)
  const many = async (sql, rows, per) => {
    for (let k = 0; k < rows.length; k += 100) {
      const part = rows.slice(k, k + 100);
      await run(sql + part.map(() => per).join(','), part.flat());
    }
  };
  await many('INSERT OR IGNORE INTO bookmark (kind, key, made) VALUES ', data.marks.map(m => [m.kind, m.key, m.made]), '(?,?,?)');
  await many('INSERT OR IGNORE INTO bookmark_in (kind, key, col) VALUES ',
    data.marks.flatMap(m => m.cols.map(c => [m.kind, m.key, idOf.get(c.toLowerCase())])), '(?,?,?)');
  const bens = new Set((await q("SELECT key FROM benefit WHERE kind='ayah'", [], 'user')).map(r => r.key));
  for (const n of data.notes) if (!bens.has(n.key)) await run('INSERT INTO benefit (topic, kind, key, points, made) VALUES (NULL, ?, ?, ?, ?)', ['ayah', n.key, JSON.stringify([n.text]), n.made]);
  localStorage.setItem('bm_import_v', String(data.v));
  toast(`Brought in ${data.marks.length} bookmarks`);
}

// ---- Suggested themes: the ayahs only in Ponder or Favourite, each with the three themes whose ayahs are nearest it in
// meaning (data/import -> www/import/themes.json; right about half the time, so they are only offered). A chip tapped
// puts it in that collection, tapped again takes it out; Done or a theme chosen takes it off the list.
let themesData = null;
async function themesLeft() {
  if (!themesData) { try { const r = await fetch('import/themes.json'); themesData = r.ok ? await r.json() : { items: [] }; } catch { themesData = { items: [] }; } }
  const done = new Set(JSON.parse(localStorage.getItem('themes_done') || '[]'));
  return themesData.items.filter(x => !done.has(x.key));
}
const themesWaiting = async () => (await themesLeft()).length;

function themesScreen() {
  const s = screen({ title: 'Suggested themes', sub: 'Tap a theme to add the ayah to it' });
  const doneKeys = () => new Set(JSON.parse(localStorage.getItem('themes_done') || '[]'));
  const finish = key => { const d = doneKeys(); d.add(key); localStorage.setItem('themes_done', JSON.stringify([...d])); };
  (async () => {
    const [items, cols] = await Promise.all([themesLeft(), q('SELECT * FROM collection', [], 'user')]);
    const byName = new Map(cols.map(c => [c.name, c]));
    if (!items.length) { s.body.append(el('<div class="empty">All done.</div>')); return; }
    const list = el('<div class="bmlist"></div>');
    s.body.append(list);
    const card = it => {
      const [sn, an] = it.key.split(':').map(Number);
      const b = el(`<div class="bm thitem"><div class="top"><b>${esc(SURAHS[sn].name)} ${sn}:${an}</b><button class="thdone">Done</button></div>
        <div class="ar">…</div><p></p>
        <div class="chips tchips">${it.themes.map(t => byName.get(t)).filter(Boolean).map(c => `<button class="chip" data-c="${c.id}"><i style="background:${c.colour}"></i>${esc(c.name)}</button>`).join('')}
          <button class="chip add" data-other>Other…</button></div></div>`);
      q('SELECT uthmani, en FROM ayah WHERE s=? AND a=?', [sn, an]).then(([v]) => { b.querySelector('.ar').textContent = v.uthmani; b.querySelector('p').textContent = v.en; });
      b.onclick = async e => {
        const c = e.target.closest('[data-c]');
        if (c) {
          const id = +c.dataset.c, on = !c.classList.contains('on');
          if (on) await run('INSERT OR IGNORE INTO bookmark_in VALUES (?,?,?)', ['ayah', it.key, id]);
          else await run('DELETE FROM bookmark_in WHERE kind=? AND key=? AND col=?', ['ayah', it.key, id]);
          c.classList.toggle('on', on);
          return;
        }
        if (e.target.closest('[data-other]')) return markSheet('ayah', it.key, `${SURAHS[sn].name} ${sn}:${an}`);
        if (e.target.closest('.thdone')) { finish(it.key); b.classList.add('thgone'); setTimeout(() => b.remove(), 250); }
      };
      return b;
    };
    drip(s.body, items, card, 15, 15, list);
  })();
  return s;
}
