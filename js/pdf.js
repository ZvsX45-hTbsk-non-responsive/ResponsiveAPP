'use strict';
/* ================================================================ PDF zapisnik neposredno na napravi
   Pravi (vektorski) PDF: besedilo in črte kot PDF ukazi (vgrajena pisava, ožana s Tz), slike kot JPEG – brez knjižnic.
   Koordinate ostajajo v »px« mreži A4 pri 180 dpi; pri zapisu jih pretvorimo v pt. */
const PG = { W: 1488, H: 2105, M: 99, PX: 2.5 };          /* 1 pt = 2.5 px pri 180 dpi */

const PDF_TZ = 0.84;                                         /* vodoravno ožanje pisave (videz Arial Narrow) */
/* pisava je vgrajena v PDF (js/pdfpisava.js): c → [glif, širina]; brez nje nekatere naprave ne prikažejo č, ć, đ */
const PDF_M = (() => { const o = {}; for (const k of ['r', 'b']) { const F = PDF_PISAVA[k]; o[k] = new Map([...F.c].map((c, i) => [c, [F.g[i], F.w[i]]])); } return o; })();
/* NFC: »c« + ločena strešica (tako zapisujejo nekateri iPhoni in Maci) postane en znak »č« */
const pdfNorm = s => [...String(s).normalize('NFC').replace(/[\t\u00a0\u2000-\u200a\u202f]/g, ' ').replace(/[\u2010\u2011]/g, '-').replace(/[✓✔]/g, 'x').replace(/[\u200b-\u200d\ufe0f\u2060\ufeff]/g, '')]
  .map(c => { if (PDF_M.r.has(c)) return c; const d = c.normalize('NFD')[0]; return PDF_M.r.has(d) ? d : '?'; }).join('');
const txtW = (s, px, bold) => { const m = PDF_M[bold ? 'b' : 'r']; let w = 0; for (const c of pdfNorm(s)) w += m.get(c)[1]; return w / 1000 * px * PDF_TZ; };
const hex4 = n => n.toString(16).padStart(4, '0');
function pdfEnc(s, bold) { const m = PDF_M[bold ? 'b' : 'r']; let o = ''; for (const c of pdfNorm(s)) o += hex4(m.get(c)[0]); return o; }
/* objekti ene vgrajene pisave: Type0 → CIDFontType2 → opis → TTF, ToUnicode (iskanje in kopiranje besedila) */
function pdfPisava(obj, add, n, k) {
  const F = PDF_PISAVA[k], ime = 'QIPIS' + (k === 'b' ? 'B' : 'A') + '+QIPisava' + (k === 'b' ? '-Bold' : ''), z = Uint8Array.from(atob(F.z), c => c.charCodeAt(0));
  const poGlifu = new Map(); [...F.c].forEach((c, i) => { if (!poGlifu.has(F.g[i])) poGlifu.set(F.g[i], [c, F.w[i]]); });
  const G = [...poGlifu].sort((a, b) => a[0] - b[0]);
  obj(n, () => add(`<< /Type /Font /Subtype /Type0 /BaseFont /${ime} /Encoding /Identity-H /DescendantFonts [${n + 1} 0 R] /ToUnicode ${n + 4} 0 R >>`));
  obj(n + 1, () => add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${ime} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${n + 2} 0 R /CIDToGIDMap /Identity /DW 556 /W [${G.map(([g, [, w]]) => `${g} [${w}]`).join(' ')}] >>`));
  obj(n + 2, () => add(`<< /Type /FontDescriptor /FontName /${ime} /Flags 32 /FontBBox [${F.bb.join(' ')}] /ItalicAngle 0 /Ascent ${F.a} /Descent ${F.d} /CapHeight ${F.h} /StemV ${k === 'b' ? 140 : 80} /FontFile2 ${n + 3} 0 R >>`));
  obj(n + 3, () => { add(`<< /Length ${z.length} /Length1 ${F.n} /Filter /FlateDecode >>\nstream\n`); add(z); add('\nendstream'); });
  let cm = '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <ffff>\nendcodespacerange\n';
  for (let i = 0; i < G.length; i += 100) { const d = G.slice(i, i + 100); cm += `${d.length} beginbfchar\n${d.map(([g, [c]]) => `<${hex4(g)}> <${hex4(c.charCodeAt(0))}>`).join('\n')}\nendbfchar\n`; }
  cm += 'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend';
  obj(n + 4, () => add(`<< /Length ${cm.length} >>\nstream\n${cm}\nendstream`));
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
    const pg = { ops: [] }, st = D.g; pg.g = recCtx(pg, D);
    if (st) ['font', 'fillStyle', 'strokeStyle', 'lineWidth'].forEach(k => { pg.g[k] = st[k]; });   /* besedilo čez prelom strani obdrži pisavo in barvo */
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
        } else { out.push(line); line = ''; if (D.g.measureText(wd).width <= w) line = wd; else for (const ch of wd) { if (line && D.g.measureText(line + ch).width > w) { out.push(line); line = ch; } else line += ch; } }   /* predolga beseda sredi odstavka */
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
  let len = 0, next = 13;   /* 3–7 pisava, 8–12 krepka */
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
  obj(1, () => add('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => add(`<< /Type /Pages /Kids [${ids.map(x => x.p + ' 0 R').join(' ')}] /Count ${pages.length} >>`));
  pdfPisava(obj, add, 3, 'r'); pdfPisava(obj, add, 8, 'b');
  pages.forEach((j, i) => {
    const d = ids[i], c = [];
    j.ops.forEach(o => {
      if (o.t === 'T') c.push(`BT ${col(o.c, 'rg')} /${o.b ? 'F2' : 'F1'} ${f(o.px * k)} Tf ${f(PDF_TZ * 100)} Tz 1 0 0 1 ${f(o.x * k)} ${Y(o.y + o.px * 0.8)} Tm <${pdfEnc(o.s, o.b)}> Tj ET`);
      else if (o.t === 'F') c.push(`${col(o.c, 'rg')} ${f(o.x * k)} ${Y(o.y + o.h)} ${f(o.w * k)} ${f(o.h * ky)} re f`);
      else if (o.t === 'S') c.push(`${col(o.c, 'RG')} ${f(o.lw * k)} w ${f(o.x * k)} ${Y(o.y + o.h)} ${f(o.w * k)} ${f(o.h * ky)} re S`);
      else if (o.t === 'P') c.push(`${col(o.c, 'RG')} ${f(o.lw * k)} w 1 J 1 j ` + o.p.map(q => `${f(q[1] * k)} ${Y(q[2])} ${q[0]}`).join(' ') + ' S');
    });
    j.ov.forEach((o, n) => c.push(`q ${f(o.w * k)} 0 0 ${f(o.h * ky)} ${f(o.x * k)} ${Y(o.y + o.h)} cm /Ov${n} Do Q`));
    const content = c.join('\n'), cb = enc.encode(content);
    const xo = j.ov.map((_, n) => `/Ov${n} ${d.ov[n]} 0 R`).join(' ');
    obj(d.p, () => add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /Font << /F1 3 0 R /F2 8 0 R >>${xo ? ` /XObject << ${xo} >>` : ''} >> /Contents ${d.ct} 0 R >>`));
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
  skom.forEach((k, i) => { const it = skomTocka(r, k.st), op = (k.opis || '').trim();
    { const fs = D.font(10, true); D.need(D.wrap(op, W).length * fs * 1.3 + 34); }   /* komentar ostane v celoti na eni strani */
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
    await Promise.all(podpisnikiOf(r).map(async p => { const id = (r.podpisi || {})[p], src = id && await imgGet(id); return { cells: [p, r.prisotni[p] || '', ''], minH: 90, imgs: src ? [null, null, await loadImage(src)] : null }; })), { head: true });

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
  const W = PG.W - 2 * PG.M;
  const post = n => r.predloga.postavke.find(p => p.st === n.st) || {}, naslov = n => n.st === 'SPL' ? 'Splošna pomanjkljivost' : `${post(n).sklop || ''}  ›  ${stOz(r, n.st)}  ${post(n).besedilo || ''}`;
  /* višina glave, opisa in prve vrste slik: ostanejo skupaj na isti strani */
  const visina = n => {
    const fsT = D.font(12, true), bw = D.g.measureText(n.oznaka).width + 30; D.font(10.5, true);
    const hh = D.wrap(naslov(n), W - bw - 60).length * fsT * 1.3 + 28, fO = D.font(10), hO = n.opis ? D.wrap(n.opis, W - 24).length * fO * 1.3 + 10 : 0;
    return Math.min(PG.H - 2 * PG.M - 40, hh + 60 + hO + (ptsOf(n).length || n.foto.length ? (W - 40) / 3 + 30 : 60));
  };
  D.need(Math.min(PG.H - 2 * PG.M - 40, ops.length ? visina(ops[0]) + 80 : 200));   /* naslov ne ostane sam na dnu strani */
  pdfH(D, koncni ? `Opravila – stanje ob primopredaji (${ops.filter(n => n.stanje === 'Odpravljeno').length}/${ops.length} odpravljenih)` : `Pomanjkljivosti (${ops.length})`);
  if (!ops.length) pdfText(D, 'Ni pomanjkljivosti.');
  for (const n of ops) {
    const done = n.stanje === 'Odpravljeno', notDone = n.stanje === 'Ni odpravljeno';
    const col = '#222', bg = '#f2f2f2';
    /* glava bloka */
    const fsT = D.font(10.5, true), title = naslov(n);
    const badgeW = D.g.measureText(n.oznaka).width + 30;
    const tl = D.wrap(title, W - badgeW - 60), hh = Math.max(tl.length * fsT * 1.3, fsT * 1.3) + 28;
    D.need(visina(n)); D.font(10.5, true);
    const y0 = D.y;
    D.g.fillStyle = '#9a9a9a'; D.g.fillRect(PG.M, y0, W, 1);
    /* oznaka */
    D.font(12, true); D.g.fillStyle = col; D.g.fillText(n.oznaka, PG.M, y0 + 14);
    D.font(10.5, true); D.g.fillStyle = '#222';
    tl.forEach((l, k) => D.g.fillText(l, PG.M + badgeW, y0 + 15 + k * fsT * 1.3));
    D.y = y0 + hh + 12;
    /* podatki */
    const meta = [['Ugotovljeno', n.datum ? fmtDate(n.datum) : ''], ['Avtor opombe', n.avtor || '']]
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
    /* lokacija (povečava cone s točko) + fotografije: tri po širini */
    const tiles = []; let manj = 0;
    if (ptsOf(n).length) { const l = await locCrop(r, n); if (l) tiles.push({ src: l, cap: `${n.oznaka} – lokacija` }); }
    for (let j = 0; j < n.foto.length; j++) { let src = await imgGet(n.foto[j].a);
      if (!src) manj++; else { const im = await loadImage(src); if (im.naturalWidth !== im.naturalHeight) src = sqCrop(im, im.naturalWidth, im.naturalHeight).toDataURL('image/jpeg', 0.88);   /* stare fotografije: kvadratni izrez */
        tiles.push({ src, cap: `${n.oznaka} – napaka, fotografija ${j + 1}` }); } }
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
    if (manj) pdfText(D, `Fotografij, ki jih ni na tej napravi: ${manj}`, { pt: 9, x: PG.M + 24, w: W - 24, color: '#a8322d', after: 10 });
    await pdfKomentarji(D, r, n);
    /* ločnica */
    D.y += 36;
  }
  pdfText(D, `Pregled izvedel: ${osebaTxt(r.avtor || CFG.user || '')}${r.zakljucil ? ' · zaključil: ' + r.zakljucil : ''} · izdelano z aplikacijo QI pregledi`, { pt: 8, color: '#666' });

  const n = D.pages.length;
  const jpegs = D.pages.map((pg, i) => {
    const g = pg.g; D.g = g;
    D.font(8); g.fillStyle = '#888';
    const t = `${P.ime} · ${r.cona} · ${vrsta.toLowerCase()} · stran ${i + 1}/${n}`;
    if (!zb) g.fillText(t, PG.W - PG.M - g.measureText(t).width, PG.H - PG.M + 30);   /* zbirni: številke strani vpiše zbirniDat */
    return { ops: pg.ops, ov: D.ov[i], g };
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

/* ---------------- izvoz seznamov in opravil: označiš posamezne ali s filtrom vse prikazane; izbor ostane, ko filter zamenjaš
   S.izv = Set s ključi označenih (seznam: ID, opravilo: oprKljuc; null = ne izbiramo) */
async function izvZacni(opr) {
  const all = await pregledi(S.proj.id);
  if (opr ? !all.some(r => r.opombe.length) : !all.length) return toast(opr ? 'Ni opravil za izvoz.' : 'Ni seznamov za izvoz.');
  S.izv = new Set(); S.izvPogled = S.pgView; S.pgView = 'list'; S.pgKind = opr ? 'opr' : 'sez'; S.seznam = false; S.tlAdd = false;
  await renderIzvoz(); window.scrollTo(0, 0);
}
function izvKonec() { S.izv = null; S.izvL = null; S.pgView = S.izvPogled; renderPg(); }
const pdfZbirni = () => izvZacni(false);
async function renderIzvoz() {
  if (S.izv && S.pgKind === 'opr') return renderIzvozOpr();
  const P = S.proj, all = await pregledi(P.id), cz = {}; if (!S.izv) return;
  P.cone.forEach(c => cz[c.ime] = c);
  const tip = r => r.tip || (cz[r.cona] || {}).tip, q = (S.pq || '').trim().toLowerCase(), ids = new Set(all.map(r => r.id));
  for (const id of [...S.izv]) if (!ids.has(id)) S.izv.delete(id);
  let L = pgFilterPreg(all);
  if (q) { const k = new Set(searchPreg(L, q).map(r => r.id)); L = L.filter(r => k.has(r.id) || tipNaziv(tip(r)).toLowerCase().includes(q)); }
  const tIx = r => { const i = P.tipi.findIndex(x => x.tip === tip(r)); return i < 0 ? 999 : i; }, eIx = r => { const i = P.etaze.findIndex(e => e.id === (cz[r.cona] || {}).etaza); return i < 0 ? 999 : i; };
  L.sort((a, b) => tIx(a) - tIx(b) || eIx(a) - eIx(b) || a.cona.localeCompare(b.cona, 'sl', { numeric: true }) || fazaIx(a) - fazaIx(b));
  S.izvL = L.map(r => r.id);
  const st = {}; L.forEach(r => st[tip(r)] = (st[tip(r)] || 0) + 1);
  let html = '', last = null;
  for (const r of L) {
    const t = tip(r), c = cz[r.cona] || {}, e = P.etaze.find(x => x.id === c.etaza);
    if (t !== last) { last = t; html += `<div class="tgrp"><b>${esc(tipNaziv(t))}</b><span>${st[t]}</span></div>`; }
    html += `<label class="crow izv"><input type="checkbox" value="${esc(r.id)}"${S.izv.has(r.id) ? ' checked' : ''} onchange="izvOznaci(this)"><div class="nb"><b>${esc(r.cona)}</b><small>${esc([c.naziv, e ? e.nad || e.ime : 'Brez cone'].filter(Boolean).join(' · '))}</small></div>
      <div class="cr"><span class="fzs"><span class="fz${r.stanje === 'Zaključeno' ? ' z' : ''}">${esc(fazaKr(r))}</span></span></div></label>`;
  }
  izvZaslon(html);
}
/* skupen zaslon izbire; nad = dodatna vrstica nad seznamom */
function izvZaslon(html, nad) {
  const opr = S.pgKind === 'opr', k = opr ? 'oq' : 'pq', fN = pgFilterOn();
  render(head(`<button onclick="izvKonec()">Prekliči</button>`, opr ? 'Izvozi opravila' : 'Izvozi sezname', '<span style="min-width:70px"></span>')
    + `<div class="pgtop"><button class="fchip" id="izvVse" onclick="izvVse()">Označi vse (${S.izvL.length})</button><button class="fchip" id="izvNic" onclick="izvPocisti()">Odznači vse</button>
      <button class="pgf${fN ? ' on' : ''}" style="margin-left:auto" onclick="tlFilterMenu()" aria-label="Filter">${ICO_FUN}${fN ? `<b>${fN}</b>` : ''}</button></div>`
    + (fN ? `<div class="tlbar"><span>${esc(pgFilterTxt())}</span><button class="fchip" onclick="tlClear()">Počisti</button></div>` : '') + `<main>
    <div class="srch">${ICO.search}<input type="search" placeholder="Iskanje" value="${esc(S[k] || '')}" oninput="S.${k}=this.value;clearTimeout(S.pqT);S.pqT=setTimeout(async()=>{if(!S.izv)return;await renderIzvoz();const i=$('.srch input');if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length)}},250)"></div>
    ${nad || ''}<div class="hint" id="izvTxt"></div>
    <div class="sec">${html || '<div class="empty">Ni zadetkov.</div>'}</div></main>
    <div class="bar"><button class="btn pri" id="izvGo" onclick="izvIzvozi()"></button></div>`);
  S.view = 'izvoz'; izvStanje();
}
/* številke in gumbi se osvežijo brez ponovnega izrisa (seznam ostane na mestu) */
function izvStanje() {
  const n = S.izv.size, L = S.izvL, k = L.filter(id => S.izv.has(id)).length;
  $('#izvTxt').textContent = n ? `Označenih ${n}` + (n > k ? `, od tega ${n - k} zunaj filtra` : '') : `Označi ${S.pgKind === 'opr' ? 'opravila' : 'sezname'}, ki jih želiš izvoziti.`;
  $('#izvVse').disabled = k === L.length;
  $('#izvGo').textContent = n ? `Izvozi (${n})` : 'Izvozi'; $('#izvGo').disabled = $('#izvNic').disabled = !n;
}
const izvKljukice = () => $$('.izv input').forEach(x => x.checked = S.izv.has(x.value));
function izvOznaci(el) { S.izv[el.checked ? 'add' : 'delete'](el.value); izvStanje(); }
function izvVse() { S.izvL.forEach(id => S.izv.add(id)); izvKljukice(); izvStanje(); }
function izvPocisti() { S.izv.clear(); izvKljukice(); izvStanje(); }
async function izvIzvozi() {
  if (S.pgKind === 'opr') { if (await exportOpravila(S.izv) && S.view === 'izvoz') izvKonec(); return; }
  const P = S.proj, cz = {}; P.cone.forEach(c => cz[c.ime] = c);
  const list = (await pregledi(P.id)).filter(r => S.izv.has(r.id)).sort((a, b) => a.cona.localeCompare(b.cona, 'sl', { numeric: true })); if (!list.length) return;
  /* ena datoteka na predlogo in fazo */
  const M = new Map(), ix = (A, f) => { const i = A.findIndex(f); return i < 0 ? 999 : i; };
  for (const r of list) { const t = r.tip || (cz[r.cona] || {}).tip, f = fazaId(r), k = JSON.stringify([f, t]);
    if (!M.has(k)) M.set(k, { f: fazeP().find(x => x.id === f) || { id: f, ime: fazaKr(r), kr: fazaKr(r), vrsta: r.vrsta }, t, L: [] }); const o = M.get(k); o.L.push(r); o.k = o.L.length; }
  const G = [...M.values()].sort((a, b) => ix(fazeP(), x => x.id === a.f.id) - ix(fazeP(), x => x.id === b.f.id) || ix(P.tipi, x => x.tip === a.t) - ix(P.tipi, x => x.tip === b.t));
  let ok;
  if (G.length > 1) ok = await zbirniVsi(G, o => o.L);
  else {
    const fmt = await meni(`Izvozi ${sklon(list.length, 'seznam', 'seznama', 'sezname', 'seznamov')}`, ['PDF', 'Word']); if (fmt == null) return;
    const o = G[0], et = r => (cz[r.cona] || {}).etaza, etIme = P.etaze.length > 1 && et(list[0]) && list.every(r => et(r) === et(list[0])) ? etazaIme(et(list[0])) : '', keep = S.preg, tip0 = S.tip;
    try {
      let x; S.tip = o.t;
      if (list.length === 1) { const r = S.preg = list[0]; loading(true, 'Pripravljam …'); x = fmt ? { blob: await buildDocx(r), ime: izvozName(r).replace(/\.pdf$/, '.docx') } : { blob: new Blob([await buildPdf(r)], { type: 'application/pdf' }), ime: izvozName(r) }; }
      else x = await zbirniDat(list, o.f, o.t, fmt, etIme);
      loading(false); ok = await shareFile(x.blob, x.ime);
    } catch (e) { console.error(e); ok = false; toast('Izvoz ni uspel: ' + errMsg(e), 6000); }
    finally { loading(false); S.preg = keep; S.tip = tip0; }
  }
  if (ok !== false && S.view === 'izvoz') izvKonec();   /* ob preklicu ali napaki izbor ostane */
}
/* vse predloge naenkrat: zip, v njem ena datoteka na predlogo (in fazo) */
async function zbirniVsi(opts, seznami) {
  const P = S.proj, keep = S.preg, tip0 = S.tip, vseh = opts.reduce((a, o) => a + o.k, 0);
  const fmt = await meni(`Izvozi sezname (${vseh})\n\nDobiš en zip, v njem je ena datoteka za vsako predlogo in fazo.`, ['PDF', 'Word']); if (fmt == null) return false;
  const ime = `${P.ime} zapisniki ${fmt ? 'Word' : 'PDF'} ${stampName()}.zip`.replace(/[\\\/:*?"<>|]/g, '_');
  await zipTmpClean(); let sink = null;
  try {
    sink = await zipSink(ime); const zw = new ZipWriter(sink);
    for (let i = 0; i < opts.length; i++) {
      const o = opts[i], L = seznami(o).sort((a, b) => a.cona.localeCompare(b.cona, 'sl', { numeric: true })); if (!L.length) continue;
      S.tip = o.t; const x = await zbirniDat(L, o.f, o.t, fmt, '', `${i + 1}/${opts.length} ${tipNaziv(o.t)}: `);
      await zw.add(x.ime, new Uint8Array(await x.blob.arrayBuffer())); imgTrim();
    }
    loading(true, 'Zaključujem zip …'); await zw.finish();
    if (sink.verify) await sink.verify(zw.entries, () => {});
    const f = await sink.file('application/zip'); if (!sink.verify) await zipVerify(f, zw.entries, () => {});
    sink = null; loading(false);
    return await shareFile(f, ime, `Zapisniki so pripravljeni: ${zw.entries.length} datotek (${(f.size / 1048576).toFixed(1)} MB).`);
  } catch (e) { console.error(e); if (sink) await sink.abort(); toast('Izvoz ni uspel: ' + errMsg(e), 6000); return false; }
  finally { loading(false); S.preg = keep; S.tip = tip0; setTimeout(() => zipTmpClean(), 120000); }
}
/* zbirna datoteka ene predloge → { blob, ime } */
async function zbirniDat(list, F, tip, fmt, etIme, pred) {
  const P = S.proj, faza = F.vrsta, fazaTxt = F.kr + ' – ' + F.ime.toLowerCase(), parts = [];
  if (fmt === 1) {
    const naslov = 'ZBIRNI ZAPISNIK – ' + fazaTxt.toUpperCase();
    const info = [['Projekt', P.nast.PROJEKT || P.ime], ['Kontrolni seznam', tipNaziv(S.tip)]].concat(etIme ? [['Etaža', etIme]] : []).concat([['Število zapisnikov', String(list.length)], ['Izdelano', fmtDate(today())]]);
    const blob = await buildDocxZbirni(list, naslov, info);
    return { blob, ime: `${P.ime}_${tipNaziv(tip)}${etIme ? '_' + etIme : ''}_${F.kr}_zbirni ${stampName()}.docx`.replace(/[\\\/:*?"<>|]/g, '_') };
  }
  for (let k = 0; k < list.length; k++) {
    S.preg = list[k]; loading(true, `${pred || 'Zbirni PDF '}${k + 1}/${list.length} ${list[k].cona} …`);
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
      { cells: ['Izdelano', fmtDate(today())] }
    ]);
    pdfH(D, 'Kazalo');
    pdfTable(D, [{ w: 19, label: 'Cona' }, { w: 27, label: 'Naziv' }, { w: 15, label: 'Datum' }, { w: 15, label: 'Stanje' }, { w: 15, label: 'Opravila' }, { w: 9, label: 'Stran' }],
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
  let st = nc; parts.forEach((L, k) => L.forEach(pg => { const g = pg.g, t = `${P.ime} · ${list[k].cona} · zbirni zapisnik · stran ${++st}/${tot}`; g.font = `${8 * PG.PX}px Helvetica`; g.fillStyle = '#888'; g.fillText(t, PG.W - PG.M - g.measureText(t).width, PG.H - PG.M + 30); }));
  loading(true, 'Sestavljam PDF …');
  const bytes = await pdfFinish(jc.concat(...parts));
  const ime = `${P.ime}_${tipNaziv(S.tip)}${etIme ? '_' + etIme : ''}_${F.kr}_zbirni ${stampName()}.pdf`.replace(/[\\\/:*?"<>|]/g, '_');
  return { blob: new Blob([bytes], { type: 'application/pdf' }), ime };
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
  const w = ci.naturalWidth * k, h = ci.naturalHeight * k, rad = Math.max(10, w / 35), T = ptsOf(n), m = rad + 6;
  /* točka ob robu: bel rob na tisti strani, da krog ni odrezan */
  const l = Math.max(0, ...T.map(p => m - p.x * w)), d = Math.max(0, ...T.map(p => p.x * w + m - w)), z = Math.max(0, ...T.map(p => m - p.y * h)), s = Math.max(0, ...T.map(p => p.y * h + m - h));
  c.width = w + l + d; c.height = h + z + s;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(ci, l, z, w, h);
  T.forEach(p => { g.beginPath(); g.arc(l + p.x * w, z + p.y * h, rad, 0, Math.PI * 2); g.fillStyle = '#e8542a'; g.fill(); });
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
