// Benefits: your own points on a verse or hadith, one benefit a verse or hadith, in a topic or none.
// Kept in the user database (tables benefit: kind, key, points as a JSON list, topic; topic: name, colour).
import { q, one, run } from './db.js';
import { el, esc, icon, screen, push, sheet, closeSheet, toast } from './ui.js';
import { searchScreen, FIND_PILL } from './search.js';
import { SURAHS, bookName, INFO } from './data.js';
import { share } from './share.js';

const COLOURS = ['#7a5a2b', '#2f5f7a', '#5b4a7a', '#2f6b55', '#7a3b3b', '#5f6b2f', '#3b4f7a', '#7a4f2f'];
const pointsOf = b => { try { return JSON.parse(b.points || '[]'); } catch { return []; } };
const day = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/** What a benefit is on: its title, Arabic, English, and how to open it. */
export async function sourceOf(kind, key) {
  if (kind === 'ayah') {
    const [s, a] = key.split(':').map(Number);
    const v = await one('SELECT uthmani, en FROM ayah WHERE s=? AND a=?', [s, a]);
    return { title: `${SURAHS[s].name} ${s}:${a}`, ar: v.uthmani, en: v.en, quran: true,
      open: async () => push((await import('./quran.js')).surahScreen(s, a)) };
  }
  const i = key.lastIndexOf(':');
  const book = key.slice(0, i), n = Number(key.slice(i + 1));
  const h = await one('SELECT chapter, ar, matn, en FROM hadith WHERE book=? AND n=?', [book, n]);
  return { title: `${bookName(book)} ${n}`, ar: h.matn || h.ar, en: h.en,
    open: async () => push((await import('./hadith.js')).chapterScreen(book, h.chapter, n)) };
}

/** Which of these keys have a benefit: a Set. */
export async function hasBenefit(kind, keys) {
  if (!keys.length) return new Set();
  const rows = await q('SELECT key FROM benefit WHERE kind=?', [kind], 'user');
  const all = new Set(rows.map(r => r.key));
  return new Set(keys.filter(k => all.has(k)));
}

const asText = (src, pts, topic) =>
  `${src.ar}\n\n${src.en}\n— ${src.title}${src.quran ? ' · ' + INFO.translation : ''}\n\nBenefits${topic ? ' (' + topic + ')' : ''}:\n`
  + pts.map(p => '• ' + p).join('\n');

/** The sheet to write (or change) the benefit on a verse or hadith; done(true) when one is kept after. */
export async function benefitSheet(kind, key, done = () => {}) {
  const [src, had, topics] = await Promise.all([sourceOf(kind, key),
    one('SELECT * FROM benefit WHERE kind=? AND key=?', [kind, key], 'user'),
    q('SELECT * FROM topic ORDER BY name', [], 'user')]);
  let topic = had?.topic || null;
  const box = sheet(`
    <div class="wtop"><div><b>${had ? 'Your benefit' : 'Add a benefit'}</b><span>${esc(src.title)}</span></div></div>
    <div class="bsrc"><div class="${src.quran ? 'ar' : 'arn'}">${esc(src.ar.length > 260 ? src.ar.slice(0, 260) + '…' : src.ar)}</div></div>
    <div class="lab">Points</div>
    <div class="pts edit"></div>
    <div class="lab">Topic <span>optional · tap again to take it off</span></div>
    <div class="chips tchips"></div>
    <div class="bar2">${had ? `<button class="btn" data-del>Delete</button>` : ''}<button class="btn gold" data-save>Save benefit</button></div>`);
  box.classList.add('full');
  const pts = box.querySelector('.pts');
  const addPoint = (text = '', focus = true) => {
    const p = el(`<div class="pt"><textarea rows="1" placeholder="Write a point">${esc(text)}</textarea><button class="x" aria-label="Remove">×</button></div>`);
    const ta = p.querySelector('textarea');
    const fit = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
    ta.oninput = fit;
    ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); addPoint(); } };
    p.querySelector('.x').onclick = () => { p.remove(); if (!pts.querySelector('.pt:not(.add)')) addPoint(); };
    pts.insertBefore(p, pts.querySelector('.add'));
    requestAnimationFrame(fit);
    if (focus) ta.focus();
  };
  pts.append(el('<button class="pt add">Add a point</button>'));
  pts.querySelector('.add').onclick = () => addPoint();
  const old = had ? pointsOf(had) : [];
  (old.length ? old : ['']).forEach(t => addPoint(t, !had));
  const chips = box.querySelector('.tchips');
  const drawChips = list => {
    chips.innerHTML = list.map(t => `<button class="chip${t.id === topic ? ' on' : ''}" data-t="${t.id}"><i style="background:${t.colour}"></i>${esc(t.name)}</button>`).join('')
      + '<button class="chip add" data-new>+ New topic</button>';
  };
  drawChips(topics);
  chips.onclick = async e => {
    const c = e.target.closest('.chip');
    if (!c) return;
    if (c.dataset.new !== undefined) {
      const f = el('<span class="chip newt"><input placeholder="Topic name" maxlength="40"></span>');
      c.replaceWith(f);
      const inp = f.querySelector('input');
      inp.focus();
      const make = async () => {
        const name = inp.value.trim();
        if (!name) { drawChips(topics); return; }
        const same = topics.find(t => t.name.toLowerCase() === name.toLowerCase());
        if (same) topic = same.id;
        else {
          const colour = COLOURS[topics.length % COLOURS.length];
          await run('INSERT INTO topic (name, colour, made) VALUES (?,?,?)', [name, colour, Date.now()]);
          const t = await one('SELECT * FROM topic WHERE name=? ORDER BY id DESC', [name], 'user');
          topics.push(t);
          topics.sort((x, y) => x.name.localeCompare(y.name));
          topic = t.id;
        }
        drawChips(topics);
      };
      inp.onkeydown = e2 => { if (e2.key === 'Enter') { e2.preventDefault(); inp.onblur = null; make(); } };
      inp.onblur = make;
      return;
    }
    const id = +c.dataset.t;
    topic = topic === id ? null : id;
    drawChips(topics);
  };
  box.querySelector('[data-save]').onclick = async () => {
    const list = [...pts.querySelectorAll('textarea')].map(t => t.value.trim()).filter(Boolean);
    if (!list.length) { toast('Write a point first'); return; }
    if (had) await run('UPDATE benefit SET points=?, topic=? WHERE id=?', [JSON.stringify(list), topic, had.id]);
    else await run('INSERT INTO benefit (topic, kind, key, points, made) VALUES (?,?,?,?,?)', [topic, kind, key, JSON.stringify(list), Date.now()]);
    closeSheet(true);
    toast('Benefit saved');
    done(true);
  };
  box.querySelector('[data-del]')?.addEventListener('click', async e => {
    const b = e.currentTarget;
    if (!b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = 'Tap again to delete'; return; }
    await run('DELETE FROM benefit WHERE id=?', [had.id]);
    closeSheet(true);
    toast('Benefit deleted');
    done(false);
  });
}

// ---- The Benefits tab ----
function benCard(b, src, topics, onChange) {
  const pts = pointsOf(b);
  const t = topics.find(x => x.id === b.topic);
  const c = el(`<button class="ben"><div class="src"><small>${esc(src.title)}${t ? ' · ' + esc(t.name) : ''}</small>
      <div class="${src.quran ? 'ar' : 'arn'}">${esc(src.ar.length > 120 ? src.ar.slice(0, 120) + '…' : src.ar)}</div></div>
    <div class="pts">${pts.slice(0, 2).map(p => `<div class="pt">${esc(p)}</div>`).join('')}</div>
    ${pts.length > 2 ? `<div class="more">+${pts.length - 2} more ${pts.length - 2 === 1 ? 'point' : 'points'}</div>` : ''}
    ${t ? '' : '<div class="loose">○ No topic</div>'}
    </button>`);
  c.onclick = () => viewSheet(b, src, t, onChange);
  return c;
}

/** A benefit tapped: all its points, the verse or hadith, Edit / Open / Share. */
function viewSheet(b, src, t, onChange) {
  const pts = pointsOf(b);
  const box = sheet(`
    <div class="wtop"><div><b>${esc(src.title)}</b><span>${t ? esc(t.name) + ' · ' : ''}${pts.length} ${pts.length === 1 ? 'point' : 'points'} · ${day(b.made)}</span></div></div>
    <div class="bsrc"><div class="${src.quran ? 'ar' : 'arn'}">${esc(src.ar)}</div><small>${esc(src.en)}</small></div>
    <div class="lab">Benefits</div>
    <div class="pts big">${pts.map(p => `<div class="pt">${esc(p)}</div>`).join('')}</div>
    <div class="bar2"><button class="btn" data-edit>Edit</button><button class="btn" data-open>Open</button><button class="btn gold" data-share>${icon('share', 'width:16px;height:16px')}Share</button></div>`);
  box.querySelector('[data-edit]').onclick = () => benefitSheet(b.kind, b.key, onChange);
  box.querySelector('[data-open]').onclick = () => src.open();
  box.querySelector('[data-share]').onclick = async () => push((await import('./export.js')).exportScreen(b.kind, b.key));
}

export function benefitsScreen() {
  const s = screen({ title: 'Benefits', back: false, right: FIND_PILL });
  s.head.querySelector('[data-search]').onclick = () => push(searchScreen('', { set: 'benefits', title: 'Search benefits' }));
  let filter = 'all';
  const draw = async () => {
    const [all, topics] = await Promise.all([q('SELECT * FROM benefit ORDER BY made DESC', [], 'user'), q('SELECT * FROM topic ORDER BY name', [], 'user')]);
    s.body.innerHTML = '';
    if (!all.length) {
      s.body.append(el(`<div class="soon">${icon('benefit', 'width:34px;height:34px;color:var(--gold)')}<b>No benefits yet</b>
        Under any verse or hadith, tap <span class="kbd">${icon('benefit', 'width:14px;height:14px')} Benefit</span> and write what you took from it, point by point.
        Put it in a topic to gather them.</div>`));
      return;
    }
    const inTopic = all.filter(b => b.topic && topics.some(t => t.id === b.topic));
    const chips = el(`<div class="chips seg2"><button class="chip${filter === 'all' ? ' on' : ''}" data-f="all">All ${all.length}</button>
      <button class="chip${filter === 'in' ? ' on' : ''}" data-f="in">In a topic ${inTopic.length}</button>
      <button class="chip${filter === 'none' ? ' on' : ''}" data-f="none">No topic ${all.length - inTopic.length}</button></div>`);
    chips.onclick = e => { const c = e.target.closest('[data-f]'); if (c) { filter = c.dataset.f; draw(); } };
    s.body.append(chips);
    const used = topics.map(t => ({ ...t, k: all.filter(b => b.topic === t.id).length })).filter(t => t.k);
    if (used.length && filter !== 'none') {
      const cols = el('<div class="cols"></div>');
      for (const t of used) {
        const c = el(`<button class="col" style="background:${t.colour}"><b>${esc(t.name)}</b><span>${t.k} ${t.k === 1 ? 'benefit' : 'benefits'}</span>
          </button>`);
        c.onclick = () => push(topicScreen(t, draw));
        cols.append(c);
      }
      s.body.append(cols);
    }
    const list = filter === 'in' ? inTopic : filter === 'none' ? all.filter(b => !inTopic.includes(b)) : all;
    s.body.append(el(`<div class="sec">${filter === 'all' ? 'Latest' : filter === 'in' ? 'In a topic' : 'No topic'}</div>`));
    for (const b of list) s.body.append(benCard(b, await sourceOf(b.kind, b.key), topics, draw));
  };
  s.shown = draw;
  draw();
  return s;
}

function topicScreen(t, changed) {
  const s = screen({ title: t.name, right: `<button class="iconbtn" data-share>${icon('share')}</button>` });
  const draw = async () => {
    const [list, topics] = await Promise.all([q('SELECT * FROM benefit WHERE topic=? ORDER BY made DESC', [t.id], 'user'), q('SELECT * FROM topic', [], 'user')]);
    s.body.innerHTML = '';
    const v = list.filter(b => b.kind === 'ayah').length;
    s.head.querySelector('h1').innerHTML = `${esc(t.name)}<small>${list.length} ${list.length === 1 ? 'benefit' : 'benefits'} · ${v} ${v === 1 ? 'verse' : 'verses'} · ${list.length - v} hadith</small>`;
    const srcs = await Promise.all(list.map(b => sourceOf(b.kind, b.key)));
    list.forEach((b, i) => s.body.append(benCard(b, srcs[i], topics, () => { draw(); changed(); })));
    if (!list.length) s.body.append(el('<div class="empty">Nothing left in this topic.</div>'));
    s.head.querySelector('[data-share]').onclick = () =>
      share(`${t.name}\n\n` + list.map((b, i) => asText(srcs[i], pointsOf(b))).join('\n\n———\n\n'));
  };
  s.shown = draw;
  draw();
  return s;
}
