// Export a verse or hadith: a picture (drawn here on a canvas), a PDF of that picture, or the words, shared through the
// phone's share sheet. What goes in (Arabic, English, your benefit, word meanings) and the look are chosen on the page.
import { q, one } from './db.js';
import { el, esc, icon, screen, toast } from './ui.js';
import { SURAHS, INFO, bookName } from './data.js';

const LOOKS = {
  cream: { bg: '#f6f0e1', text: '#1d2524', soft: '#7c8583', line: '#e3dcc6', gold: '#8a6d2f' },
  dark: { bg: '#121716', text: '#eef1ef', soft: '#8b9895', line: '#2a3533', gold: '#d6b56d' },
  green: { bg: '#163b2f', text: '#f3ecd8', soft: '#a9bfb3', line: '#2b5646', gold: '#d6b56d' },
};

async function whatOf(kind, key) {
  if (kind === 'ayah') {
    const [s, a] = key.split(':').map(Number);
    const [v, words] = await Promise.all([one('SELECT uthmani, en FROM ayah WHERE s=? AND a=?', [s, a]),
      q('SELECT ar, en FROM word WHERE s=? AND a=? ORDER BY w', [s, a])]);
    return { ar: v.uthmani, en: v.en, quran: true, words, src: `${SURAHS[s].name} ${s}:${a}`, by: INFO.translation };
  }
  const i = key.lastIndexOf(':');
  const book = key.slice(0, i), n = Number(key.slice(i + 1));
  const h = await one('SELECT ar, matn, en, grades FROM hadith WHERE book=? AND n=?', [book, n]);
  return { ar: h.matn || h.ar, en: h.en, quran: false, words: [], src: `${bookName(book)} ${n}` };
}

/** Lines of text that fit a width, broken at spaces (Arabic too: the canvas lays each line right to left). */
function lines(ctx, text, width) {
  const out = [];
  let line = '';
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width > width && line) { out.push(line); line = w; } else line = t;
  }
  if (line) out.push(line);
  return out;
}

/** The picture: 1080 wide, as tall as what is in it. */
function draw(it, opt) {
  const L = LOOKS[opt.look], W = 1080, P = 90, inner = W - 2 * P;
  const c = document.createElement('canvas'), ctx = c.getContext('2d');
  const arFont = `${it.quran ? 64 : 54}px ${it.quran ? "'Amiri Quran', Amiri" : 'Amiri'}, serif`;
  const blocks = [];   // [height, paint(y)]
  const text = (str, font, colour, lh, align = 'center', rtl = false, max = 99) => {
    ctx.font = font;
    let ls = lines(ctx, str, inner);
    if (ls.length > max) { ls = ls.slice(0, max); ls[max - 1] += ' …'; }
    blocks.push([ls.length * lh, y => {
      ctx.font = font; ctx.fillStyle = colour; ctx.textAlign = align; ctx.direction = rtl ? 'rtl' : 'ltr'; ctx.textBaseline = 'middle';
      ls.forEach((l, i) => ctx.fillText(l, align === 'center' ? W / 2 : rtl ? W - P : P, y + lh * (i + 0.5)));
    }]);
  };
  const gap = h => blocks.push([h, () => {}]);
  const rule = () => blocks.push([2, y => { ctx.fillStyle = L.line; ctx.fillRect(P + 120, y, inner - 240, 2); }]);
  if (opt.ar) { text(it.ar, arFont, L.text, it.quran ? 128 : 104, 'center', true, it.quran ? 30 : 16); gap(26); }
  if (opt.en && it.en) { text(it.en, '400 38px Inter, sans-serif', L.text, 56, 'center', false, it.quran ? 20 : 16); gap(26); }
  if (opt.words && it.words.length) {
    gap(10); rule(); gap(30);
    const per = it.words.length <= 4 ? it.words.length : it.words.length % 4 === 0 || it.words.length > 9 ? 4 : 3, cw = inner / per;
    const rows = Math.ceil(it.words.length / per);
    blocks.push([rows * 120, y => {
      it.words.forEach((w, i) => {
        const r = Math.floor(i / per), col = per - 1 - (i % per);   // right to left, as the verse reads
        const x = P + cw * col + cw / 2, yy = y + r * 120;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.direction = 'rtl';
        ctx.font = "42px 'Amiri Quran', Amiri, serif"; ctx.fillStyle = L.text; ctx.fillText(w.ar, x, yy + 40);
        ctx.direction = 'ltr'; ctx.font = '26px Inter, sans-serif'; ctx.fillStyle = L.soft;
        const m = lines(ctx, w.en || '', cw - 20)[0] || ''; ctx.fillText(m, x, yy + 96);
      });
    }]);
    gap(20);
  }
  text(`${it.src}${it.quran && it.by ? ' · ' + it.by : ''}`, '500 28px Inter, sans-serif', L.soft, 40);
  if (opt.ben && it.benefit?.length) {
    gap(40); rule(); gap(34);
    for (const p of it.benefit) { text('•  ' + p, 'italic 400 33px Inter, sans-serif', L.text, 50, 'left'); gap(12); }
  }
  gap(50);
  text('معرفة', "56px 'Aref Ruqaa', Amiri, serif", L.gold, 72, 'center', true);
  text('Marifah', '600 24px Inter, sans-serif', L.soft, 34);
  const H = Math.min(6000, P + blocks.reduce((t, b) => t + b[0], 0) + P - 30);
  c.width = W; c.height = H;
  ctx.fillStyle = L.bg; ctx.fillRect(0, 0, W, H);
  let y = P;
  for (const [h, paint] of blocks) { paint(y); y += h; }
  return c;
}

/** A one-page PDF holding the picture as a JPEG (written by hand: no library needed for this). */
function pdfOf(canvas) {
  const jpg = atob(canvas.toDataURL('image/jpeg', 0.92).split(',')[1]);
  const w = 595, h = Math.round(595 * canvas.height / canvas.width);
  const parts = [], offs = [];
  let len = 0;
  const add = s => { parts.push(s); len += s.length; };
  const obj = (n, body) => { offs[n] = len; add(`${n} 0 obj\n${body}\nendobj\n`); };
  add('%PDF-1.4\n%\xff\xff\xff\xff\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im 4 0 R >> >> /Contents 5 0 R >>`);
  obj(4, `<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n${jpg}\nendstream`);
  const draw = `q ${w} 0 0 ${h} 0 0 cm /Im Do Q`;
  obj(5, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
  const x = len;
  add(`xref\n0 6\n0000000000 65535 f \n${offs.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`);
  return btoa(parts.join(''));
}

/** Hands a file (base64) to the share sheet; on a PC it is downloaded. */
async function shareFile(name, b64, mime) {
  const P = window.Capacitor?.Plugins;
  if (P?.Filesystem && P?.Share) {
    const { uri } = await P.Filesystem.writeFile({ path: name, data: b64, directory: 'CACHE' });
    await P.Share.share({ files: [uri], title: name });
    return;
  }
  const a = document.createElement('a');
  a.href = `data:${mime};base64,${b64}`; a.download = name; a.click();
}

export function exportScreen(kind, key) {
  const s = screen({ title: 'Export' });
  const opt = { as: 'pic', ar: true, en: true, ben: true, words: false, look: localStorage.getItem('ex_look') || 'cream' };
  (async () => {
    const it = await whatOf(kind, key);
    const b = await one('SELECT points FROM benefit WHERE kind=? AND key=?', [kind, key], 'user');
    it.benefit = b ? JSON.parse(b.points || '[]') : [];
    await document.fonts.ready;
    await Promise.all(["64px 'Amiri Quran'", '54px Amiri', '38px Inter', "56px 'Aref Ruqaa'"].map(f => document.fonts.load(f, 'إحسان a')));
    const chip = (k, v, label, on) => `<button class="chip${on ? ' on' : ''}" data-k="${k}" data-v="${v}">${label}</button>`;
    const asText = () => `${opt.ar ? it.ar + '\n\n' : ''}${opt.en ? it.en + '\n\n' : ''}— ${it.src}${it.quran ? ' · ' + it.by : ''}\n\nShared from Marifah · معرفة`
      + (opt.ben && it.benefit.length ? '\n\nBenefits:\n' + it.benefit.map(p => '• ' + p).join('\n') : '');
    const page = el(`<div class="expage">
      <div class="chips seg2" data-g="as">${chip('as', 'pic', 'Picture', true)}${chip('as', 'pdf', 'PDF')}${chip('as', 'text', 'Text')}</div>
      <div class="expv"></div>
      <div class="lab">Include</div>
      <div class="chips exinc">${chip('ar', 1, 'Arabic', true)}${chip('en', 1, 'English', true)}${it.benefit.length ? chip('ben', 1, 'My benefit', true) : ''}${it.words.length ? chip('words', 1, 'Word meanings') : ''}</div>
      <div class="lab exlook">Look</div>
      <div class="chips exlook">${Object.keys(LOOKS).map(l => chip('look', l, `<i style="background:${LOOKS[l].bg}"></i>${l[0].toUpperCase() + l.slice(1)}`, l === opt.look)).join('')}</div>
      <div class="bar2 exfoot"><button class="btn gold" data-go>${icon('share', 'width:17px;height:17px')}Share</button></div></div>`);
    s.body.append(page);
    const pv = page.querySelector('.expv');
    const show = () => {
      page.querySelectorAll('.exlook').forEach(x => x.hidden = opt.as === 'text');
      if (opt.as === 'text') { pv.innerHTML = `<pre class="extext">${esc(asText())}</pre>`; return; }
      const c = draw(it, opt);
      pv.innerHTML = '';
      c.className = 'excv';
      pv.append(c);
    };
    page.onclick = e => {
      const c = e.target.closest('.chip[data-k]');
      if (!c) return;
      const k = c.dataset.k;
      if (k === 'as' || k === 'look') {
        opt[k] = c.dataset.v;
        c.parentNode.querySelectorAll('.chip').forEach(x => x.classList.toggle('on', x === c));
        if (k === 'look') localStorage.setItem('ex_look', opt.look);
      } else {
        opt[k] = !opt[k];
        if (!opt.ar && !opt.en) { opt[k] = true; toast('Keep the Arabic or the English'); return; }
        c.classList.toggle('on', opt[k]);
      }
      show();
    };
    page.querySelector('[data-go]').onclick = async () => {
      const name = it.src.replace(/[^\w]+/g, '-').replace(/^-|-$/g, '');
      try {
        if (opt.as === 'text') {
          const S = window.Capacitor?.Plugins?.Share;
          if (S) await S.share({ text: asText() }); else { await navigator.clipboard.writeText(asText()); toast('Copied'); }
        } else if (opt.as === 'pic') await shareFile(`${name}.png`, draw(it, opt).toDataURL('image/png').split(',')[1], 'image/png');
        else await shareFile(`${name}.pdf`, pdfOf(draw(it, opt)), 'application/pdf');
      } catch (e) { if (!/cancel/i.test(String(e?.message || e))) toast('Could not share'); }
    };
    show();
  })();
  return s;
}
