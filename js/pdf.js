'use strict';
/* ================================================================ PDF zapisnik neposredno na telefonu
   Pravi (vektorski) PDF: besedilo in črte kot PDF ukazi (Helvetica, ožana s Tz), slike kot JPEG – brez knjižnic.
   Koordinate ostajajo v »px« mreži A4 pri 180 dpi; pri zapisu jih pretvorimo v pt. */
const PG = { W: 1488, H: 2105, M: 99, PX: 2.5 };          /* 1 pt = 2.5 px pri 180 dpi */

const HW_CH=" !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~\u20ac\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u017d\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u017e\u0178\u00a0\u00a1\u00a2\u00a3\u00a4\u00a5\u00a6\u00a7\u00a8\u00a9\u00aa\u00ab\u00ac\u00ad\u00ae\u00af\u00b0\u00b1\u00b2\u00b3\u00b4\u00b5\u00b6\u00b7\u00b8\u00b9\u00ba\u00bb\u00bc\u00bd\u00be\u00bf\u00c0\u00c1\u00c2\u00c3\u00c4\u00c5\u00c6\u00c7\u00c8\u00c9\u00ca\u00cb\u00cc\u00cd\u00ce\u00cf\u00d0\u00d1\u00d2\u00d3\u00d4\u00d5\u00d6\u00d7\u00d8\u00d9\u00da\u00db\u00dc\u00dd\u00de\u00df\u00e0\u00e1\u00e2\u00e3\u00e4\u00e5\u00e6\u00e7\u00e8\u00e9\u00ea\u00eb\u00ec\u00ed\u00ee\u00ef\u00f0\u00f1\u00f2\u00f3\u00f4\u00f5\u00f6\u00f7\u00f8\u00f9\u00fa\u00fb\u00fc\u00fd\u00fe\u00ff\u010c\u010d\u0106\u0107\u0110\u0111",HW_R=[278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,556,222,556,333,1000,556,556,333,1000,667,333,1000,611,222,222,333,333,350,556,1000,333,1000,500,333,944,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500,722,500,722,500,722,556],HW_B=[278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,556,278,556,500,1000,556,556,333,1000,667,333,1000,611,278,278,500,500,350,556,1000,333,1000,556,333,944,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556,722,556,722,556,722,611];
const PDF_TZ = 0.84;                                         /* vodoravno ožanje pisave (videz Arial Narrow) */
const HWM = (() => { const r = new Map(), b = new Map(); [...HW_CH].forEach((c, i) => { r.set(c, HW_R[i]); b.set(c, HW_B[i]); }); return { r, b }; })();
const PDF_X = { 'Č': 129, 'č': 141, 'Ć': 143, 'ć': 144, 'Đ': 157, 'đ': 127 };
const CP1252 = (() => { const m = new Map(), d = new TextDecoder('windows-1252'); for (let k = 128; k < 256; k++) m.set(d.decode(new Uint8Array([k])), k); return m; })();
const pdfNorm = s => String(s).replace(/[\t  ]/g, ' ').replace(/[−‐‑]/g, '-').replace(/→/g, '›').replace(/[✓✔]/g, 'x');
const txtW = (s, px, bold) => { const m = bold ? HWM.b : HWM.r; let w = 0; for (const c of pdfNorm(s)) w += m.get(c) || 556; return w / 1000 * px * PDF_TZ; };
function pdfEnc(s) {
  let o = '';
  for (const c of pdfNorm(s)) {
    let k = PDF_X[c];
    if (k == null) { const n = c.charCodeAt(0); k = n >= 32 && n < 127 ? n : CP1252.get(c); }
    if (k == null) k = 63;
    o += k === 40 || k === 41 || k === 92 ? '\\' + String.fromCharCode(k) : k < 32 || k > 126 ? '\\' + k.toString(8).padStart(3, '0') : String.fromCharCode(k);
  }
  return o;
}
/* snemalni »ctx«: isti API kot canvas, a shrani ukaze za PDF */
function recCtx(page, D) {
  const g = { fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, textBaseline: 'top', _px: 20, _b: false, _f: '', _p: null };
  Object.defineProperty(g, 'font', { get() { return g._f; }, set(v) { g._f = v; g._b = /bold/.test(v); const m = /([\d.]+)px/.exec(v); if (m) g._px = +m[1]; } });
  g.measureText = t => ({ width: txtW(t, g._px, g._b) });
  g.fillText = (t, x, y) => { if (String(t).trim()) page.ops.push({ t: 'T', s: String(t), x, y, px: g._px, b: g._b, c: g.fillStyle }); };
  g.fillRect = (x, y, w, h) => page.ops.push({ t: 'F', x, y, w, h, c: g.fillStyle });
  g.strokeRect = (x, y, w, h) => page.ops.push({ t: 'S', x, y, w, h, c: g.strokeStyle, lw: g.lineWidth });
  g.beginPath = () => { g._p = []; };
  g.moveTo = (x, y) => g._p.push(['m', x, y]);
  g.lineTo = (x, y) => g._p.push(['l', x, y]);
  g.stroke = () => { if (g._p && g._p.length) page.ops.push({ t: 'P', p: g._p, c: g.strokeStyle, lw: g.lineWidth }); };
  g.drawImage = (im, x, y, w, h) => {      /* slika s platna → JPEG objekt */
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * 2)); c.height = Math.max(1, Math.round(h * 2));
    const cg = c.getContext('2d'); cg.fillStyle = '#fff'; cg.fillRect(0, 0, c.width, c.height); cg.drawImage(im, 0, 0, c.width, c.height);
    D.overlay(c.toDataURL('image/jpeg', 0.9), x, y, w, h);
  };
  return g;
}
function pdfDoc() {
  const D = { pages: [], ov: [], g: null, y: 0 };
  D.newPage = () => {
    const pg = { ops: [] }; pg.g = recCtx(pg, D);
    D.pages.push(pg); D.ov.push([]); D.g = pg.g; D.y = PG.M;
  };
  D.overlay = (src, x, y, w, h) => { D.ov[D.ov.length - 1].push({ src, x, y, w, h }); };
  D.need = h => { if (D.y + h > PG.H - PG.M - 30) { D.newPage(); return true; } return false; };
  D.font = (pt, bold) => { D.g.font = `${bold ? 'bold ' : ''}${pt * PG.PX}px Helvetica`; return pt * PG.PX; };
  D.wrap = (text, w) => {
    const out = [];
    String(text == null ? '' : text).split('\n').forEach(par => {
      const words = par.split(/\s+/); let line = '';
      words.forEach(wd => {
        const t = line ? line + ' ' + wd : wd;
        if (D.g.measureText(t).width <= w || !line) {
          if (!line && D.g.measureText(wd).width > w) {          /* predolga beseda */
            let part = ''; for (const ch of wd) { if (D.g.measureText(part + ch).width > w) { out.push(part); part = ch; } else part += ch; }
            line = part;
          } else line = t;
        } else { out.push(line); line = wd; }
      });
      out.push(line);
    });
    return out;
  };
  D.newPage();
  return D;
}

function pdfText(D, text, opt) {
  opt = opt || {};
  const fs = D.font(opt.pt || 9.5, opt.bold), lh = fs * 1.3, w = opt.w || (PG.W - 2 * PG.M);
  D.g.fillStyle = opt.color || '#222';
  D.wrap(text, w).forEach(l => { D.need(lh); D.g.fillText(l, opt.x || PG.M, D.y); D.y += lh; });
  D.y += opt.after == null ? fs * 0.4 : opt.after;
}
function pdfH(D, text, pt) {
  const fs = D.font(pt || 10.5, true);
  D.need(fs * 3);
  D.y += fs * 0.6;
  D.g.fillStyle = '#111'; D.g.fillText(text, PG.M, D.y); D.y += fs * 1.35;
  D.g.fillStyle = '#111'; D.g.fillRect(PG.M, D.y, PG.W - 2 * PG.M, 2); D.y += fs * 0.6;
}
function pdfCheck(D, x, y, s, on, col) {
  const g = D.g; g.lineWidth = 1.5; g.strokeStyle = on ? col : '#9a9a9a'; g.strokeRect(x, y, s, s);
  if (on) { g.strokeStyle = col; g.lineWidth = 3; g.beginPath(); g.moveTo(x + s * 0.2, y + s * 0.55); g.lineTo(x + s * 0.42, y + s * 0.78); g.lineTo(x + s * 0.82, y + s * 0.25); g.stroke(); }
}
/* tabela: cols = [{w (delež), label, align, check}], rows = [{cells:[], fill, bold, span}] */
function pdfTable(D, cols, rows, opt) {
  opt = opt || {};
  const W = PG.W - 2 * PG.M, pad = 10, fsPt = opt.pt || 9, g = () => D.g;
  const tot = cols.reduce((s, c) => s + c.w, 0), ws = cols.map(c => c.w / tot * W);
  const drawRow = (cells, o) => {
    const fs = D.font(fsPt, o.bold), lh = fs * 1.28;
    let lines, h;
    if (o.span) { lines = [D.wrap(cells[0], W - 2 * pad)]; h = Math.max(lines[0].length * lh, lh) + 2 * pad; }
    else { lines = cells.map((t, i) => cols[i].check && !o.isHead ? [''] : D.wrap(t, ws[i] - 2 * pad)); h = Math.max(...lines.map(l => l.length), 1) * lh + 2 * pad; }
    if (o.minH) h = Math.max(h, o.minH);
    if (D.need(h) && !o.isHead && opt.head) { drawRow(cols.map(c => c.label), { bold: true, isHead: true }); D.font(fsPt, o.bold); }
    const y = D.y;
    /* minimalistično: brez barvnih polj in navpičnih črt – le vodoravne ločnice */
    const rule = (yy, w, c) => { g().fillStyle = c; g().fillRect(PG.M, yy, W, w); };
    if (o.isHead) rule(y + h - 2, 2, '#111');
    else if (o.span) rule(y + h - 1.5, 1.5, '#555');
    else rule(y + h - 1, 1, '#cfcfcf');
    let x = PG.M;
    if (o.span) { g().fillStyle = '#111'; D.font(fsPt, true); lines[0].forEach((l, k) => g().fillText(l, PG.M, y + pad + k * lh)); }
    else cells.forEach((t, i) => {
      if (o.imgs && o.imgs[i]) {
        const im = o.imgs[i], sc = Math.min((ws[i] - 2 * pad) / im.naturalWidth, (h - 2 * pad) / im.naturalHeight);
        const iw = im.naturalWidth * sc, ih = im.naturalHeight * sc, ix = x + pad, iy = y + (h - ih) / 2;
        if (im.src && /^data:image\/jpeg/.test(im.src)) D.overlay(im.src, ix, iy, iw, ih);   /* polna ločljivost */
        else g().drawImage(im, ix, iy, iw, ih);
      } else if (cols[i].check && !o.isHead) {
        const s = fs * 1.05; pdfCheck(D, x + ws[i] / 2 - s / 2, y + pad, s, !!t, '#222');
      } else {
        D.font(fsPt, o.bold || (o.isHead)); g().fillStyle = o.isHead ? '#555' : '#222';
        lines[i].forEach((l, k) => {
          const tw = g().measureText(l).width;
          const tx = (cols[i].align === 'center' || (o.isHead && cols[i].check)) ? x + (ws[i] - tw) / 2 : x + (i ? pad : 0);
          g().fillText(l, tx, y + pad + k * lh);
        });
      }
      x += ws[i];
    });
    D.y += h;
  };
  if (opt.head) drawRow(cols.map(c => c.label), { bold: true, isHead: true });
  rows.forEach(r => drawRow(r.cells, r));
  D.y += 14;
}
async function pdfImage(D, src, maxW, maxH, x) {
  const img = await loadImage(src);
  const sc = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight, 3);
  const w = img.naturalWidth * sc, h = img.naturalHeight * sc;
  D.need(h);
  D.overlay(src, x == null ? PG.M : x, D.y, w, h);
  return { w, h };
}

/* PDF datoteka iz JPEG strani (DCTDecode) */
/* PDF datoteka: vektorsko besedilo + JPEG slike */
function vecPagesToPdf(pages) {
  const enc = new TextEncoder(), parts = [], offs = [];
  let len = 0, next = 5;
  const add = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (n, body) => { offs[n] = len; add(`${n} 0 obj\n`); body(); add('\nendobj\n'); };
  const img = (n, w, h, bytes) => obj(n, () => { add(`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`); add(bytes); add('\nendstream'); });
  add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const pw = 595.28, ph = 841.89, k = pw / PG.W, ky = ph / PG.H, f = v => String(Math.round(v * 100) / 100);
  const col = (c, op) => { let h = String(c || '#000').replace('#', ''); if (h.length === 3) h = h.replace(/./g, x => x + x); const n = parseInt(h, 16) || 0;
    return `${f((n >> 16 & 255) / 255)} ${f((n >> 8 & 255) / 255)} ${f((n & 255) / 255)} ${op}`; };
  const Y = y => f(ph - y * ky);
  const seen = new Map(), fresh = [];
  const ids = pages.map(j => {
    const o = { p: next, ct: next + 1 }; next += 2;
    o.ov = j.ov.map(v => { if (!seen.has(v.bytes)) { seen.set(v.bytes, next); fresh.push({ n: next, v }); next++; } return seen.get(v.bytes); });
    return o;
  });
  const encd = '<< /Type /Encoding /BaseEncoding /WinAnsiEncoding /Differences [127 /dcroat 129 /Ccaron 141 /ccaron 143 /Cacute /cacute 157 /Dcroat] >>';
  obj(1, () => add('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => add(`<< /Type /Pages /Kids [${ids.map(x => x.p + ' 0 R').join(' ')}] /Count ${pages.length} >>`));
  obj(3, () => add(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding ${encd} >>`));
  obj(4, () => add(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding ${encd} >>`));
  pages.forEach((j, i) => {
    const d = ids[i], c = [];
    j.ops.forEach(o => {
      if (o.t === 'T') c.push(`BT ${col(o.c, 'rg')} /${o.b ? 'F2' : 'F1'} ${f(o.px * k)} Tf ${f(PDF_TZ * 100)} Tz 1 0 0 1 ${f(o.x * k)} ${Y(o.y + o.px * 0.8)} Tm (${pdfEnc(o.s)}) Tj ET`);
      else if (o.t === 'F') c.push(`${col(o.c, 'rg')} ${f(o.x * k)} ${Y(o.y + o.h)} ${f(o.w * k)} ${f(o.h * ky)} re f`);
      else if (o.t === 'S') c.push(`${col(o.c, 'RG')} ${f(o.lw * k)} w ${f(o.x * k)} ${Y(o.y + o.h)} ${f(o.w * k)} ${f(o.h * ky)} re S`);
      else if (o.t === 'P') c.push(`${col(o.c, 'RG')} ${f(o.lw * k)} w 1 J 1 j ` + o.p.map(q => `${f(q[1] * k)} ${Y(q[2])} ${q[0]}`).join(' ') + ' S');
    });
    j.ov.forEach((o, n) => c.push(`q ${f(o.w * k)} 0 0 ${f(o.h * ky)} ${f(o.x * k)} ${Y(o.y + o.h)} cm /Ov${n} Do Q`));
    const content = c.join('\n'), cb = enc.encode(content);
    const xo = j.ov.map((_, n) => `/Ov${n} ${d.ov[n]} 0 R`).join(' ');
    obj(d.p, () => add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xo ? ` /XObject << ${xo} >>` : ''} >> /Contents ${d.ct} 0 R >>`));
    obj(d.ct, () => { add(`<< /Length ${cb.length} >>\nstream\n`); add(cb); add('\nendstream'); });
  });
  fresh.forEach(({ n, v }) => img(n, v.iw, v.ih, v.bytes));
  const total = next, xref = len;
  let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let i = 1; i < total; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
  add(x + `trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  const out = new Uint8Array(len); let o = 0; parts.forEach(p => { out.set(p, o); o += p.length; });
  return out;
}
const dataUrlBytes = u => { const b = atob(u.split(',')[1]); const a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };

async function buildPdf(r) { return pdfFinish(await pdfPages(r)); }

function pdfSkom(D, r, title) {
  /* flat: oznaka S1 v levem stolpcu, točka sivo, komentar krepko; tanka črta med vrsticami */
  const skom = skomNum(r); if (!skom.length) return;
  pdfH(D, title || 'Splošni komentarji');
  const X = PG.M + 64, W = PG.W - PG.M - X;
  skom.forEach((k, i) => { const it = r.predloga.postavke.find(p => p.st === k.st), op = (k.opis || '').trim();
    D.need(40);
    if (i) { D.g.fillStyle = '#ddd'; D.g.fillRect(PG.M, D.y - 10, PG.W - 2 * PG.M, 1); }
    D.font(10, true); D.g.fillStyle = '#888'; D.g.fillText(k.oz, PG.M, D.y);
    if (op) pdfText(D, op, { pt: 10, bold: true, x: X, w: W, after: 1 });
    if (it) pdfText(D, it.sklop + '  ›  ' + ozP(it) + ' ' + it.besedilo, { pt: 8.5, color: '#777', x: X, w: W, after: 0 });
    D.y += 14; });
}
async function pdfPages(r, zb) {
  const P = S.proj, c = coneOf(r), koncni = r.vrsta === 'KONČNI', vrsta = (fazaKr(r) + ' – ' + fazaOf(r).ime).toUpperCase();
  const D = pdfDoc();
  pdfText(D, r.predloga.naziv + ' – ' + vrsta, { pt: 13, bold: true, after: 10 });
  pdfTable(D, [{ w: 28 }, { w: 72 }], [
    { cells: ['Projekt', P.nast.PROJEKT || P.ime] },
    { cells: ['Cona', r.cona + (c.naziv ? ' – ' + c.naziv : '')] },
    { cells: ['Datum pregleda', fmtDate(r.datum)] }
  ]);
  const uvod = fillVars(r).trim();
  if (uvod) pdfText(D, uvod, { pt: 9, after: 8 });
  if (!zb) pdfSkom(D, r);   /* splošni komentarji na začetku; v zbirnem enkrat na naslovnici */

  pdfH(D, 'Podpisniki – ' + vrsta.toLowerCase());
  pdfTable(D, [{ w: 32, label: 'Podpisnik' }, { w: 38, label: 'Ime in priimek' }, { w: 30, label: 'Podpis' }],
    await Promise.all(P.podpisniki.map(async p => { const id = (r.podpisi || {})[p], src = id && await imgGet(id); return { cells: [p, r.prisotni[p] || '', ''], minH: 90, imgs: src ? [null, null, await loadImage(src)] : null }; })), { head: true });

  if (!koncni) {
  pdfH(D, 'Točke pregleda');
  const rows = []; let sk = null;
  r.predloga.postavke.forEach(it => {
    if (it.sklop !== sk) { sk = it.sklop; rows.push({ cells: [sk], span: true }); }
    const a = r.odg[it.st] || {};
    const op = r.opombe.filter(n => n.st === it.st).map(n => n.oznaka).join(', ');
    rows.push({ cells: [ozP(it), it.besedilo, a.o && !isNok(a.o) ? 1 : '', isNok(a.o) ? 1 : '', [op, a.k || ''].filter(Boolean).join(' – ')] });
  });
  pdfTable(D, [{ w: 9, label: 'Točka' }, { w: 49, label: 'Postavka' }, { w: 11, label: 'Ustrezno', check: true },
    { w: 12, label: 'Neustrezno', check: true }, { w: 19, label: 'Opombe' }], rows, { head: true });
  }

  const ops = r.opombe.slice().sort((a, b) => oznN(a) - oznN(b));
  if (r.splosno) { pdfH(D, 'Splošne ugotovitve'); pdfText(D, r.splosno, { pt: 10 }); }

  /* na začetku: pomanjšan tloris etaže z obarvano cono (da se vidi, za katero stanovanje gre) */
  const ov = await locOverview(r);
  if (ov) {
    const oim = await loadImage(ov), maxW = (PG.W - 2 * PG.M) * 0.5, maxH = PG.H * 0.16;
    D.need(Math.min(maxW / oim.naturalWidth, maxH / oim.naturalHeight) * oim.naturalHeight + 70);
    pdfH(D, `Lega cone ${r.cona} – ${etazaIme(coneOf(r).etaza)}`);
    const i = await pdfImage(D, ov, maxW, maxH);
    D.y += i.h + 14;
  }

  /* pomanjkljivosti: vsaka kot svoj blok z opisom in fotografijami */
  D.need(200);
  pdfH(D, koncni ? `Opravila – stanje ob primopredaji (${ops.filter(n => n.stanje === 'Odpravljeno').length}/${ops.length} odpravljenih)` : `Pomanjkljivosti (${ops.length})`);
  if (!ops.length) pdfText(D, 'Ni pomanjkljivosti.');
  const W = PG.W - 2 * PG.M;
  for (const n of ops) {
    const it = { besedilo: n.st === 'SPL' ? 'Splošna pomanjkljivost' : ((r.predloga.postavke.find(p => p.st === n.st) || {}).besedilo || '') };
    const done = n.stanje === 'Odpravljeno', notDone = n.stanje === 'Ni odpravljeno';
    const col = '#222', bg = '#f2f2f2';
    /* glava bloka */
    const fsT = D.font(10.5, true), title = `${n.st === 'SPL' ? '' : ((r.predloga.postavke.find(p => p.st === n.st) || {}).sklop || '') + '  ›  ' + stOz(r, n.st) + '  '}${it.besedilo || ''}`;
    const badgeW = D.g.measureText(n.oznaka).width + 30;
    const tl = D.wrap(title, W - badgeW - 60), hh = Math.max(tl.length * fsT * 1.3, fsT * 1.3) + 28;
    D.need(hh + 220);
    const y0 = D.y;
    D.g.fillStyle = '#9a9a9a'; D.g.fillRect(PG.M, y0, W, 1);
    /* oznaka */
    D.font(12, true); D.g.fillStyle = col; D.g.fillText(n.oznaka, PG.M, y0 + 14);
    D.font(10.5, true); D.g.fillStyle = '#222';
    tl.forEach((l, k) => D.g.fillText(l, PG.M + badgeW, y0 + 15 + k * fsT * 1.3));
    D.y = y0 + hh + 12;
    /* podatki */
    const meta = [['Ugotovljeno', n.datum ? fmtDate(n.datum) : ''], ]
      .concat(koncni || n.izvor ? [['Stanje', n.stanje || 'ni preverjeno']] : []).filter(m => m[1]);
    if (meta.length) {
      const fs = D.font(8.5); let x = PG.M + 24;
      D.need(fs * 1.5);
      meta.forEach(([k, v], i) => {
        D.font(8.5); D.g.fillStyle = '#777'; const kt = k + ': '; D.g.fillText(kt, x, D.y); x += D.g.measureText(kt).width;
        D.font(8.5, true); D.g.fillStyle = k === 'Stanje' ? col : '#333'; D.g.fillText(v, x, D.y); x += D.g.measureText(v).width + 34;
        if (x > PG.W - PG.M - 200 && i < meta.length - 1) { x = PG.M + 24; D.y += fs * 1.45; }
      });
      D.y += fs * 1.7;
    }
    if (n.opis) pdfText(D, n.opis, { pt: 10, x: PG.M + 24, w: W - 24, after: 10 });
    if (n.kom) pdfText(D, 'Komentar ob preverjanju: ' + n.kom, { pt: 9.5, x: PG.M + 24, w: W - 24, after: 10 });
    for (const k of (n.komentarji || [])) pdfText(D, 'Komentar ' + fmtDate(k.d) + (k.avtor ? ' (' + k.avtor + ')' : '') + ': ' + k.t, { pt: 9.5, x: PG.M + 24, w: W - 24, after: 10 });
    /* lokacija (povečava cone s točko) + fotografije: tri po širini */
    const tiles = [];
    if (ptsOf(n).length) { const l = await locCrop(r, n); if (l) tiles.push({ src: l, cap: `${n.oznaka} – lokacija` }); }
    for (let j = 0; j < n.foto.length; j++) { let src = await imgGet(n.foto[j].a);
      if (src) { const im = await loadImage(src); if (im.naturalWidth !== im.naturalHeight) src = sqCrop(im, im.naturalWidth, im.naturalHeight).toDataURL('image/jpeg', 0.88);   /* stare fotografije: kvadratni izrez */
        tiles.push({ src, cap: `${n.oznaka} – fotografija ${j + 1}` }); } }
    const g3 = 20, c3 = (W - 2 * g3) / 3, h3 = c3;
    for (let k = 0; k < tiles.length; k += 3) {
      const row = tiles.slice(k, k + 3), imgs = await Promise.all(row.map(t => loadImage(t.src)));
      const hs = imgs.map(im => Math.min(h3, im.naturalHeight * c3 / im.naturalWidth)), rh = Math.max(...hs) + 30;
      if (D.need(rh)) { D.font(8.5, true); D.g.fillStyle = col; D.g.fillText(`${n.oznaka} – nadaljevanje`, PG.M, D.y); D.y += 30; }
      imgs.forEach((im, i) => {
        const sc = Math.min(c3 / im.naturalWidth, h3 / im.naturalHeight), w = im.naturalWidth * sc, h = im.naturalHeight * sc;
        const x = PG.M + i * (c3 + g3);
        D.overlay(row[i].src, x, D.y, w, h);
        D.font(8); D.g.fillStyle = '#777'; D.g.fillText(row[i].cap, x, D.y + h + 7);
      });
      D.y += rh;
    }
    /* ločnica */
    D.y += 36;
  }
  pdfText(D, `Pregled izvedel: ${r.avtor || CFG.user || ''}${r.zakljucil ? ' · zaključil: ' + r.zakljucil : ''} · izdelano z aplikacijo QI pregledi`, { pt: 8, color: '#666' });

  const n = D.pages.length;
  const jpegs = D.pages.map((pg, i) => {
    const g = pg.g; D.g = g;
    D.font(8); g.fillStyle = '#888';
    const t = `${P.ime} · ${r.cona} · ${vrsta.toLowerCase()} · stran ${i + 1}/${n}`;
    g.fillText(t, PG.W - PG.M - g.measureText(t).width, PG.H - PG.M + 30);
    return { ops: pg.ops, ov: D.ov[i] };
  });
  return jpegs;
}

async function pdfFinish(jpegs) {
  const cache = new Map();
  for (const j of jpegs) for (const o of j.ov) {
    if (!cache.has(o.src)) {
      const src = /^data:image\/jpeg/.test(o.src) ? o.src : await scaleImg(o.src, 2400, 0.9);
      const im = await loadImage(src);
      cache.set(o.src, { bytes: dataUrlBytes(src), iw: im.naturalWidth, ih: im.naturalHeight });
    }
    Object.assign(o, cache.get(o.src));
  }
  return vecPagesToPdf(jpegs);
}
/* ime ob izvozu: tudi datum in ura izvoza */
const izvozName = r => pdfName(r).replace(/\.pdf$/, ' ' + stampName() + '.pdf');
const pdfName = r => `${r.cona}_${fazaTok(r)}_zapisnik.pdf`.replace(/[\\\/:*?"<>|]/g, '_');

/* ---------------- zbirni PDF: več zapisnikov v eni datoteki (s kazalom) */
async function pdfZbirni() {
  const P = S.proj, all = await pregledi(P.id), coneTip = {}, coneEt = {};
  P.cone.forEach(c => { coneTip[c.ime] = c.tip; coneEt[c.ime] = c.etaza; });
  /* izberi fazo in predlogo (med prikazanimi) */
  const opts = [];
  fazeP().forEach(f => P.tipi.forEach(t => { const n = all.filter(r => fazaId(r) === f.id && (r.tip || coneTip[r.cona]) === t.tip && (!S.sezShown || S.sezShown.includes(r.id))).length;
    if (n) opts.push({ f, t: t.tip, n: `${f.kr} – ${t.naziv} (${n})` }); }));
  if (!opts.length) return toast('Ni pregledov za izvoz.');
  const oi = opts.length === 1 ? 0 : await choose('Izvozi – izberi fazo in predlogo', opts.map(o => o.n)); if (oi == null) return;
  const F = opts[oi].f; S.tip = opts[oi].t;
  const faza = F.vrsta, fazaTxt = F.kr + ' – ' + F.ime.toLowerCase();
  let list = all.filter(r => fazaId(r) === F.id && (r.tip || coneTip[r.cona]) === S.tip);
  if (!list.length) return toast('Na tem seznamu ni pregledov.');
  /* izvozi tisto, kar je prikazano na seznamu (filtri Stanje, Etaža, Z odprtimi opravili, iskanje) */
  const shown = new Set(S.sezShown || []), vidni = list.filter(r => shown.has(r.id));
  if (S.sezShown && vidni.length < list.length) {
    const i = await choose(`Izvozi – ${tipNaziv(S.tip)}, ${fazaTxt}.`, [`Vsi prikazani (${vidni.length})`, `Vsi na seznamu (${list.length})`]);
    if (i == null) return;
    if (i === 0) list = vidni;
  }
  if (!list.length) return toast('Ni pregledov za izvoz.');
  list.sort((a, b) => a.cona.localeCompare(b.cona, 'sl', { numeric: true }));
  const fmt = await choose(`Izvozi ${list.length} ${list.length === 1 ? 'seznam' : list.length === 2 ? 'seznama' : list.length < 5 ? 'sezname' : 'seznamov'}`, ['PDF', 'Word']); if (fmt == null) return;
  const etIme = list.every(r => coneEt[r.cona] === coneEt[list[0].cona]) && list.length < all.length ? etazaIme(coneEt[list[0].cona]) : '';
  const keep = S.preg, parts = [];
  if (fmt === 1) {
    try {
      const naslov = 'ZBIRNI ZAPISNIK – ' + fazaTxt.toUpperCase();
      const info = [['Projekt', P.nast.PROJEKT || P.ime], ['Kontrolni seznam', tipNaziv(S.tip)]].concat(etIme ? [['Etaža', etIme]] : []).concat([['Število zapisnikov', String(list.length)], ['Izdelano', fmtDate(today())]]);
      const blob = await buildDocxZbirni(list, naslov, info);
      loading(false);
      await shareFile(blob, `${P.ime}_${tipNaziv(S.tip)}${etIme ? '_' + etIme : ''}_${F.kr}_zbirni ${stampName()}.docx`.replace(/[\\\/:*?"<>|]/g, '_'));
    } catch (e) { console.error(e); toast(errMsg(e), 6000); }
    finally { loading(false); S.preg = keep; }
    return;
  }
  try {
    for (let k = 0; k < list.length; k++) {
      S.preg = list[k]; loading(true, `Zbirni PDF ${k + 1}/${list.length}: ${list[k].cona} …`);
      parts.push(await pdfPages(list[k], true));
    }
    /* naslovnica s kazalom: 1. prehod prešteje strani naslovnice, 2. vpiše številke strani */
    const starts = []; parts.reduce((a, p) => (starts.push(a), a + p.length), 0);
    const cover = nc => {
      const D = pdfDoc();
      pdfText(D, 'ZBIRNI ZAPISNIK – ' + fazaTxt.toUpperCase(), { pt: 13, bold: true, after: 10 });
      pdfTable(D, [{ w: 28 }, { w: 72 }], [
        { cells: ['Projekt', P.nast.PROJEKT || P.ime] },
        { cells: ['Kontrolni seznam', tipNaziv(S.tip)] },
        ...(etIme ? [{ cells: ['Etaža', etIme] }] : []),
        { cells: ['Število zapisnikov', String(list.length)] },
        { cells: ['Izdelano', fmtDate(new Date().toISOString().slice(0, 10))] }
      ]);
      pdfH(D, 'Kazalo');
      pdfTable(D, [{ w: 13, label: 'Cona' }, { w: 33, label: 'Naziv' }, { w: 15, label: 'Datum' }, { w: 15, label: 'Stanje' }, { w: 15, label: 'Opravila' }, { w: 9, label: 'Stran' }],
        list.map((r, k) => {
          const n = r.opombe.length, odpr = r.opombe.filter(o => o.stanje !== 'Odpravljeno').length;
          return { cells: [r.cona, coneOf(r).naziv || '', r.datum ? fmtDate(r.datum) : '', stanjeTxt(r), faza === 'KONČNI' ? `${n} (${odpr} odpr.)` : String(n), nc ? String(nc + starts[k] + 1) : ''] };
        }), { head: true });
      pdfSkom(D, list[0], 'Splošni komentarji – veljajo za vse zapisnike »' + tipNaziv(list[0].tip || S.tip) + '«');
      return D;
    };
    const nc = cover(0).pages.length, D = cover(nc), tot = nc + parts.reduce((a, p) => a + p.length, 0);
    const jc = D.pages.map((pg, i) => {
      const g = pg.g; D.g = g; D.font(8); g.fillStyle = '#888';
      const t = `${P.ime} · zbirni zapisnik · stran ${i + 1}/${tot}`;
      g.fillText(t, PG.W - PG.M - g.measureText(t).width, PG.H - PG.M + 30);
      return { ops: pg.ops, ov: D.ov[i] };
    });
    loading(true, 'Sestavljam PDF …');
    const bytes = await pdfFinish(jc.concat(...parts));
    const ime = `${P.ime}_${tipNaziv(S.tip)}${etIme ? '_' + etIme : ''}_${F.kr}_zbirni ${stampName()}.pdf`.replace(/[\\\/:*?"<>|]/g, '_');
    loading(false);
    await shareFile(new Blob([bytes], { type: 'application/pdf' }), ime);
  } catch (e) { console.error(e); toast(errMsg(e), 6000); }
  finally { loading(false); S.preg = keep; }
}

async function pdfOnPhone() {
  const bytes = await run(() => buildPdf(R()), 'Ustvarjam PDF …');
  await shareFile(new Blob([bytes], { type: 'application/pdf' }), izvozName(R()));
}

/* ---------------- slike za PDF */
const b64of = dataUrl => String(dataUrl).split(',')[1];
function scaleImg(src, maxW, q) {
  return loadImage(src).then(img => {
    const sc = Math.min(1, maxW / img.naturalWidth);
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', q || 0.8);
  });
}
/* pomanjšan cel tloris etaže z obarvano cono */
async function locOverview(r) {
  const c0 = coneOf(r), e = S.proj.etaze.find(x => x.id === c0.etaza); if (!e) return null;
  const ps = await imgGet(e.img); if (!ps) return null;
  const pi = await loadImage(ps), c = document.createElement('canvas'), k = Math.min(1, 1600 / pi.naturalWidth);
  c.width = pi.naturalWidth * k; c.height = pi.naturalHeight * k;
  const g = c.getContext('2d'); g.drawImage(pi, 0, 0, c.width, c.height);
  g.beginPath(); c0.pts.forEach((q, i) => i ? g.lineTo(q[0] * c.width, q[1] * c.height) : g.moveTo(q[0] * c.width, q[1] * c.height)); g.closePath();
  g.fillStyle = 'rgba(232,84,42,0.28)'; g.fill(); g.strokeStyle = '#e8542a'; g.lineWidth = Math.max(4, c.width / 300); g.stroke();
  return c.toDataURL('image/jpeg', 0.85);
}
/* natančna lokacija enega opravila: povečava cone s točko */
async function locCrop(r, n) {
  const c0 = coneOf(r); if (!c0.crop) return null;
  const cs = await imgGet(c0.crop); if (!cs) return null;
  const ci = await loadImage(cs), c = document.createElement('canvas'), k = Math.min(1, 1200 / ci.naturalWidth);
  c.width = ci.naturalWidth * k; c.height = ci.naturalHeight * k;
  const g = c.getContext('2d'); g.drawImage(ci, 0, 0, c.width, c.height);
  const rad = Math.max(10, c.width / 35);
  ptsOf(n).forEach(p => { g.beginPath(); g.arc(p.x * c.width, p.y * c.height, rad, 0, Math.PI * 2); g.fillStyle = '#e8542a'; g.fill(); });
  return c.toDataURL('image/jpeg', 0.88);
}
async function pinImage(r) {
  const c0 = coneOf(r); if (!c0.crop) return null;
  const src = await imgGet(c0.crop); if (!src) return null;
  if (!r.opombe.some(n => ptsOf(n).length)) return scaleImg(src, 2400, 0.9);
  const img = await loadImage(src);
  const c = document.createElement('canvas'); const sc = Math.min(1, 2400 / img.naturalWidth);
  c.width = img.naturalWidth * sc; c.height = img.naturalHeight * sc;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
  /* vse oznake na enem tlorisu, kot v aplikaciji: brez robov, prekrivajoče se razmaknjene, pravo mesto = pika + črta */
  const hgt = Math.max(30, c.width / 34), fsz = hgt * 0.55;
  g.font = `bold ${fsz}px Arial`;
  const P = spreadLayout(r.opombe.flatMap(n => ptsOf(n).map(p => ({ n, ax: p.x * c.width, ay: p.y * c.height,
    w: Math.max(hgt, g.measureText(n.oznaka).width + hgt * 0.5) + 4, h: hgt + 4 }))), c.width, c.height);
  g.lineWidth = Math.max(1.5, hgt / 14); g.strokeStyle = '#222';
  P.forEach(p => { if (Math.hypot(p.x - p.ax, p.y - p.ay) > 4) {
    g.beginPath(); g.moveTo(p.ax, p.ay); g.lineTo(p.x, p.y); g.stroke();
    g.beginPath(); g.arc(p.ax, p.ay, hgt * 0.14, 0, Math.PI * 2); g.fillStyle = '#e8542a'; g.fill(); } });
  P.forEach(p => {
    const w = p.w - 4, h = p.h - 4, rr = h / 2;
    g.beginPath(); g.roundRect ? g.roundRect(p.x - w / 2, p.y - h / 2, w, h, rr) : g.rect(p.x - w / 2, p.y - h / 2, w, h);
    g.fillStyle = p.n.stanje === 'Odpravljeno' ? '#3a9a5b' : '#222'; g.fill();
    g.fillStyle = '#fff'; g.font = `bold ${fsz}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(p.n.oznaka, p.x, p.y + 1);
  });
  return c.toDataURL('image/jpeg', 0.9);
}
