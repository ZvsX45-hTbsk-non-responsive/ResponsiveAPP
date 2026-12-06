'use strict';
/* ================================================================ PDF zapisnik neposredno na telefonu
   Strani rišemo na platno (A4, 180 dpi) in jih kot JPEG zložimo v PDF – brez knjižnic in brez interneta. */
const PG = { W: 1488, H: 2105, M: 99, PX: 2.5 };          /* 1 pt = 2.5 px pri 180 dpi */
const FONT = '-apple-system, "Helvetica Neue", Arial, sans-serif';

function pdfDoc() {
  const D = { pages: [], ov: [], c: null, g: null, y: 0 };
  D.newPage = () => {
    const c = document.createElement('canvas'); c.width = PG.W; c.height = PG.H;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, PG.W, PG.H);
    g.textBaseline = 'top';
    D.pages.push(c); D.ov.push([]); D.c = c; D.g = g; D.y = PG.M;
  };
  /* slika v polni ločljivosti kot samostojen objekt v PDF (ne vrisana v stran) */
  D.overlay = (src, x, y, w, h) => { D.ov[D.ov.length - 1].push({ src, x, y, w, h }); };
  D.need = h => { if (D.y + h > PG.H - PG.M - 30) { D.newPage(); return true; } return false; };
  D.font = (pt, bold) => { D.g.font = `${bold ? 'bold ' : ''}${Math.round(pt * PG.PX)}px ${FONT}`; return pt * PG.PX; };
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
  D.g.fillStyle = '#222'; D.g.fillText(text, PG.M, D.y); D.y += fs * 1.3;
  D.g.fillStyle = '#555'; D.g.fillRect(PG.M, D.y, PG.W - 2 * PG.M, 1.5); D.y += fs * 0.5;
}
function pdfCheck(D, x, y, s, on, col) {
  const g = D.g; g.lineWidth = 2.5; g.strokeStyle = on ? col : '#888'; g.strokeRect(x, y, s, s);
  if (on) { g.strokeStyle = col; g.lineWidth = 4; g.beginPath(); g.moveTo(x + s * 0.2, y + s * 0.55); g.lineTo(x + s * 0.42, y + s * 0.78); g.lineTo(x + s * 0.82, y + s * 0.25); g.stroke(); }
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
    if (D.need(h) && !o.isHead && opt.head) { drawRow(cols.map(c => c.label), { fill: '#f0f0f0', bold: true, isHead: true }); D.font(fsPt, o.bold); }
    const y = D.y;
    if (o.fill) { g().fillStyle = o.fill; g().fillRect(PG.M, y, W, h); }
    g().strokeStyle = '#b5b5b5'; g().lineWidth = 2;
    let x = PG.M;
    if (o.span) { g().strokeRect(PG.M, y, W, h); g().fillStyle = '#222'; D.font(fsPt, true); lines[0].forEach((l, k) => g().fillText(l, PG.M + pad, y + pad + k * lh)); }
    else cells.forEach((t, i) => {
      g().strokeStyle = '#b5b5b5'; g().lineWidth = 2; g().strokeRect(x, y, ws[i], h);
      if (o.imgs && o.imgs[i]) {
        const im = o.imgs[i], sc = Math.min((ws[i] - 2 * pad) / im.naturalWidth, (h - 2 * pad) / im.naturalHeight);
        const iw = im.naturalWidth * sc, ih = im.naturalHeight * sc, ix = x + pad, iy = y + (h - ih) / 2;
        if (im.src && /^data:image\/jpeg/.test(im.src)) D.overlay(im.src, ix, iy, iw, ih);   /* polna ločljivost */
        else g().drawImage(im, ix, iy, iw, ih);
      } else if (cols[i].check && !o.isHead) {
        const s = fs * 1.05; pdfCheck(D, x + ws[i] / 2 - s / 2, y + pad, s, !!t, '#222');
      } else {
        D.font(fsPt, o.bold || (o.isHead)); g().fillStyle = '#222';
        lines[i].forEach((l, k) => {
          const tw = g().measureText(l).width;
          const tx = (cols[i].align === 'center' || (o.isHead && cols[i].check)) ? x + (ws[i] - tw) / 2 : x + pad;
          g().fillText(l, tx, y + pad + k * lh);
        });
      }
      x += ws[i];
    });
    D.y += h;
  };
  if (opt.head) drawRow(cols.map(c => c.label), { fill: '#f0f0f0', bold: true, isHead: true });
  rows.forEach(r => drawRow(r.cells, r));
  D.y += 14;
}
async function pdfImage(D, src, maxW, maxH, x) {
  const img = await loadImage(src);
  const sc = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight, 3);
  const w = img.naturalWidth * sc, h = img.naturalHeight * sc;
  D.need(h);
  D.overlay(src, x == null ? PG.M : x, D.y, w, h);
  D.g.strokeStyle = '#ccc'; D.g.lineWidth = 2; D.g.strokeRect(x == null ? PG.M : x, D.y, w, h);
  return { w, h };
}

/* PDF datoteka iz JPEG strani (DCTDecode) */
function jpegPagesToPdf(jpegs) {
  const enc = new TextEncoder(), parts = [], offs = [];
  let len = 0, next = 3;
  const add = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (n, body) => { offs[n] = len; add(`${n} 0 obj\n`); body(); add('\nendobj\n'); };
  const img = (n, w, h, bytes) => obj(n, () => { add(`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`); add(bytes); add('\nendstream'); });
  add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const n = jpegs.length, pw = 595.28, ph = 841.89, kx = pw / PG.W, ky = ph / PG.H;
  const seen = new Map(), fresh = [];
  const ids = jpegs.map(j => {
    const o = { p: next, im: next + 1, ct: next + 2 }; next += 3;
    o.ov = j.ov.map(v => { if (!seen.has(v.bytes)) { seen.set(v.bytes, next); fresh.push({ n: next, v }); next++; } return seen.get(v.bytes); });
    return o;
  });
  obj(1, () => add('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => add(`<< /Type /Pages /Kids [${ids.map(x => x.p + ' 0 R').join(' ')}] /Count ${n} >>`));
  jpegs.forEach((j, i) => {
    const d = ids[i], f = v => v.toFixed(2);
    let content = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
    j.ov.forEach((o, k) => { content += `\nq ${f(o.w * kx)} 0 0 ${f(o.h * ky)} ${f(o.x * kx)} ${f(ph - (o.y + o.h) * ky)} cm /Ov${k} Do Q`; });
    const xo = `/Im0 ${d.im} 0 R` + j.ov.map((_, k) => ` /Ov${k} ${d.ov[k]} 0 R`).join('');
    obj(d.p, () => add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << ${xo} >> >> /Contents ${d.ct} 0 R >>`));
    img(d.im, j.w, j.h, j.bytes);
    obj(d.ct, () => add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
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

async function pdfPages(r) {
  const P = S.proj, c = coneOf(r), koncni = r.vrsta === 'KONČNI', vrsta = koncni ? 'PRIM – PRIMOPREDAJA' : 'QAC – KVALITATIVNI PREGLED';
  const D = pdfDoc();
  pdfText(D, r.predloga.naziv + ' – ' + vrsta, { pt: 13, bold: true, after: 10 });
  pdfTable(D, [{ w: 28 }, { w: 72 }], [
    { cells: ['Projekt', P.nast.PROJEKT || P.ime] },
    { cells: ['Cona', r.cona + (c.naziv ? ' – ' + c.naziv : '')] },
    { cells: ['Datum pregleda', fmtDate(r.datum)] }
  ]);
  const uvod = fillVars(r).trim();
  if (uvod) pdfText(D, uvod, { pt: 9, after: 8 });

  pdfH(D, 'Podpisniki – ' + vrsta.toLowerCase());
  pdfTable(D, [{ w: 32, label: 'Podpisnik' }, { w: 38, label: 'Ime in priimek' }, { w: 30, label: 'Podpis' }],
    await Promise.all(P.podpisniki.map(async p => { const id = (r.podpisi || {})[p], src = id && await imgGet(id); return { cells: [p, r.prisotni[p] || '', ''], minH: 90, imgs: src ? [null, null, await loadImage(src)] : null }; })), { head: true });

  const skom = (P.skom || []).filter(k => k.tip === r.tip);
  if (skom.length) {
    pdfH(D, 'Splošni komentarji');
    skom.forEach(k => { const it = r.predloga.postavke.find(p => p.st === k.st); pdfText(D, (it ? it.sklop + ' › ' + k.st + ' ' + it.besedilo + ': ' : '') + k.opis, { pt: 9.5, after: 6 }); });
  }
  if (!koncni) {
  pdfH(D, 'Točke pregleda');
  const rows = []; let sk = null;
  r.predloga.postavke.forEach(it => {
    if (it.sklop !== sk) { sk = it.sklop; rows.push({ cells: [sk], span: true, fill: '#f3f3f3' }); }
    const a = r.odg[it.st] || {};
    const op = r.opombe.filter(n => n.st === it.st).map(n => n.oznaka).join(', ');
    rows.push({ cells: [it.st, it.besedilo, a.o && !isNok(a.o) ? 1 : '', isNok(a.o) ? 1 : '', [op, a.k || ''].filter(Boolean).join(' – ')] });
  });
  pdfTable(D, [{ w: 9, label: 'Točka' }, { w: 49, label: 'Postavka' }, { w: 11, label: 'Ustrezno', check: true },
    { w: 12, label: 'Neustrezno', check: true }, { w: 19, label: 'Opombe' }], rows, { head: true });
  }

  const ops = r.opombe.slice().sort((a, b) => oznN(a) - oznN(b));
  if (r.splosno) { pdfH(D, 'Splošne ugotovitve'); pdfText(D, r.splosno, { pt: 10 }); }

  /* pomanjkljivosti: vsaka kot svoj blok z opisom in fotografijami */
  D.need(200);
  pdfH(D, koncni ? `Opravila – stanje ob primopredaji (${ops.filter(n => n.stanje === 'Odpravljeno').length}/${ops.length} odpravljenih)` : `Pomanjkljivosti (${ops.length})`);
  if (!ops.length) pdfText(D, 'Ni pomanjkljivosti.');
  const W = PG.W - 2 * PG.M, gap = 28, cw = (W - gap) / 2, chMax = cw * 0.78;
  for (const n of ops) {
    const it = { besedilo: n.st === 'SPL' ? 'Splošna pomanjkljivost' : ((r.predloga.postavke.find(p => p.st === n.st) || {}).besedilo || '') };
    const done = n.stanje === 'Odpravljeno', notDone = n.stanje === 'Ni odpravljeno';
    const col = '#222', bg = '#f2f2f2';
    /* glava bloka */
    const fsT = D.font(10.5, true), title = `${n.st === 'SPL' ? '' : ((r.predloga.postavke.find(p => p.st === n.st) || {}).sklop || '') + '  ›  ' + n.st + '  '}${it.besedilo || ''}`;
    const badgeW = D.g.measureText(n.oznaka).width + 30;
    const tl = D.wrap(title, W - badgeW - 60), hh = Math.max(tl.length * fsT * 1.3, fsT * 1.3) + 28;
    D.need(hh + 220);
    const y0 = D.y;
    D.g.fillStyle = bg; D.g.fillRect(PG.M, y0, W, hh);
    D.g.strokeStyle = '#bbb'; D.g.lineWidth = 1.5; D.g.strokeRect(PG.M, y0, W, hh);
    /* oznaka */
    D.font(12, true); D.g.fillStyle = col; D.g.fillText(n.oznaka, PG.M + 24, y0 + 14);
    D.font(10.5, true); D.g.fillStyle = '#222';
    tl.forEach((l, k) => D.g.fillText(l, PG.M + 24 + badgeW, y0 + 15 + k * fsT * 1.3));
    D.y = y0 + hh + 12;
    /* podatki */
    const meta = [['Ugotovljeno', n.datum ? fmtDate(n.datum) : ''], ]
      .concat(koncni ? [['Stanje', n.stanje || 'ni preverjeno']] : []).filter(m => m[1]);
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
    /* lokacija: cel tloris etaže z označenim stanovanjem + povečava stanovanja (samo to opravilo) */
    if (ptsOf(n).length) {
      const loc = await locImages(r, n);
      if (loc) {
        const imgs = await Promise.all(loc.map(loadImage));
        const hs = imgs.map(im => Math.min(chMax, im.naturalHeight * cw / im.naturalWidth)), rh = Math.max(...hs) + 34;
        D.need(rh);
        imgs.forEach((im, i) => {
          const sc = Math.min(cw / im.naturalWidth, chMax / im.naturalHeight), w = im.naturalWidth * sc, h = im.naturalHeight * sc;
          const x = PG.M + i * (cw + gap);
          D.overlay(loc[i], x, D.y, w, h);
          D.g.strokeStyle = '#ddd'; D.g.lineWidth = 2; D.g.strokeRect(x, D.y, w, h);
          D.font(8); D.g.fillStyle = '#777'; D.g.fillText(i ? `${n.oznaka} – lokacija v coni ${r.cona}` : `${n.oznaka} – tloris: ${etazaIme(coneOf(r).etaza)}`, x, D.y + h + 7);
        });
        D.y += rh;
      }
    }
    /* fotografije te pomanjkljivosti */
    const ph = [];
    for (let j = 0; j < n.foto.length; j++) { const src = await imgGet(n.foto[j].a); if (src) ph.push(src); }
    for (let k = 0; k < ph.length; k += 2) {
      const row = ph.slice(k, k + 2), imgs = await Promise.all(row.map(loadImage));
      const hs = imgs.map(im => Math.min(chMax, im.naturalHeight * cw / im.naturalWidth)), rh = Math.max(...hs) + 34;
      if (D.need(rh)) { D.font(8.5, true); D.g.fillStyle = col; D.g.fillText(`${n.oznaka} – nadaljevanje`, PG.M, D.y); D.y += 30; }
      imgs.forEach((im, i) => {
        const sc = Math.min(cw / im.naturalWidth, chMax / im.naturalHeight), w = im.naturalWidth * sc, h = im.naturalHeight * sc;
        const x = PG.M + i * (cw + gap);
        D.overlay(row[i], x, D.y, w, h);
        D.g.strokeStyle = '#ddd'; D.g.lineWidth = 2; D.g.strokeRect(x, D.y, w, h);
        D.font(8); D.g.fillStyle = '#777'; D.g.fillText(`${n.oznaka} – fotografija ${k + i + 1}`, x, D.y + h + 7);
      });
      D.y += rh;
    }
    /* ločnica */
    D.y += 8; D.g.fillStyle = '#e0e0e0'; D.g.fillRect(PG.M, D.y, W, 2); D.y += 30;
  }
  pdfText(D, `Pregled izvedel: ${r.avtor || CFG.user || ''}${r.zakljucil ? ' · zaključil: ' + r.zakljucil : ''} · izdelano z aplikacijo QI pregledi`, { pt: 8, color: '#666' });

  const n = D.pages.length;
  const jpegs = D.pages.map((cv, i) => {
    const g = cv.getContext('2d'); D.g = g;
    D.font(8); g.fillStyle = '#888';
    const t = `${P.ime} · ${r.cona} · ${vrsta.toLowerCase()} · stran ${i + 1}/${n}`;
    g.fillText(t, PG.W - PG.M - g.measureText(t).width, PG.H - PG.M + 30);
    return { w: cv.width, h: cv.height, bytes: dataUrlBytes(cv.toDataURL('image/jpeg', 0.85)), ov: D.ov[i] };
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
  return jpegPagesToPdf(jpegs);
}
const pdfName = r => `${r.cona}_${r.vrsta === 'KONČNI' ? 'koncni' : 'prvi'}_zapisnik.pdf`.replace(/[\\\/:*?"<>|]/g, '_');

/* ---------------- zbirni PDF: več zapisnikov v eni datoteki (s kazalom) */
async function pdfZbirni() {
  const P = S.proj, all = await pregledi(P.id), coneTip = {}, coneEt = {};
  P.cone.forEach(c => { coneTip[c.ime] = c.tip; coneEt[c.ime] = c.etaza; });
  const faza = S.faza || 'PRVI', fazaTxt = faza === 'KONČNI' ? 'PRIM – primopredaja' : 'QAC – kvalitativni pregled';
  let list = all.filter(r => r.vrsta === faza && (r.tip || coneTip[r.cona]) === S.tip);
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
      await shareFile(blob, `${P.ime}_${tipNaziv(S.tip)}${etIme ? '_' + etIme : ''}_${faza === 'KONČNI' ? 'PRIM' : 'QAC'}_zbirni.docx`.replace(/[\\\/:*?"<>|]/g, '_'));
    } catch (e) { console.error(e); toast(errMsg(e), 6000); }
    finally { loading(false); S.preg = keep; }
    return;
  }
  try {
    for (let k = 0; k < list.length; k++) {
      S.preg = list[k]; loading(true, `Zbirni PDF ${k + 1}/${list.length}: ${list[k].cona} …`);
      parts.push(await pdfPages(list[k]));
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
      return D;
    };
    const nc = cover(0).pages.length, D = cover(nc), tot = nc + parts.reduce((a, p) => a + p.length, 0);
    const jc = D.pages.map((cv, i) => {
      const g = cv.getContext('2d'); D.g = g; D.font(8); g.fillStyle = '#888';
      const t = `${P.ime} · zbirni zapisnik · stran ${i + 1}/${tot}`;
      g.fillText(t, PG.W - PG.M - g.measureText(t).width, PG.H - PG.M + 30);
      return { w: cv.width, h: cv.height, bytes: dataUrlBytes(cv.toDataURL('image/jpeg', 0.85)), ov: D.ov[i] };
    });
    loading(true, 'Sestavljam PDF …');
    const bytes = await pdfFinish(jc.concat(...parts));
    const ime = `${P.ime}_${tipNaziv(S.tip)}${etIme ? '_' + etIme : ''}_${faza === 'KONČNI' ? 'PRIM' : 'QAC'}_zbirni.pdf`.replace(/[\\\/:*?"<>|]/g, '_');
    loading(false);
    await shareFile(new Blob([bytes], { type: 'application/pdf' }), ime);
  } catch (e) { console.error(e); toast(errMsg(e), 6000); }
  finally { loading(false); S.preg = keep; }
}

async function pdfOnPhone() {
  const bytes = await run(() => buildPdf(R()), 'Ustvarjam PDF …');
  await shareFile(new Blob([bytes], { type: 'application/pdf' }), pdfName(R()));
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
/* lokacija enega opravila: [cel tloris z obarvano cono in točko, povečava cone s točko] */
async function locImages(r, n) {
  const c0 = coneOf(r), e = S.proj.etaze.find(x => x.id === c0.etaza);
  if (!c0.crop || !e) return null;
  const cs = await imgGet(c0.crop), ps = await imgGet(e.img); if (!cs || !ps) return null;
  const pin = (g, x, y, rad) => { g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fillStyle = '#e8542a'; g.fill(); g.lineWidth = rad / 4; g.strokeStyle = '#fff'; g.stroke(); };
  /* povečava cone */
  const ci = await loadImage(cs), c1 = document.createElement('canvas'), k1 = Math.min(1, 1400 / ci.naturalWidth);
  c1.width = ci.naturalWidth * k1; c1.height = ci.naturalHeight * k1;
  const g1 = c1.getContext('2d'); g1.drawImage(ci, 0, 0, c1.width, c1.height);
  ptsOf(n).forEach(p => pin(g1, p.x * c1.width, p.y * c1.height, Math.max(10, c1.width / 40)));
  /* cel tloris */
  const pi = await loadImage(ps), c2 = document.createElement('canvas'), k2 = Math.min(1, 1800 / pi.naturalWidth);
  c2.width = pi.naturalWidth * k2; c2.height = pi.naturalHeight * k2;
  const g2 = c2.getContext('2d'); g2.drawImage(pi, 0, 0, c2.width, c2.height);
  g2.beginPath(); c0.pts.forEach((q, i) => i ? g2.lineTo(q[0] * c2.width, q[1] * c2.height) : g2.moveTo(q[0] * c2.width, q[1] * c2.height)); g2.closePath();
  g2.fillStyle = 'rgba(232,84,42,0.18)'; g2.fill(); g2.strokeStyle = '#e8542a'; g2.lineWidth = Math.max(3, c2.width / 400); g2.stroke();
  const xs = c0.pts.map(q => q[0]), ys = c0.pts.map(q => q[1]), pad = 0.03;
  const b = c0.box || [Math.max(0, Math.min(...xs) - pad), Math.max(0, Math.min(...ys) - pad), Math.min(1, Math.max(...xs) + pad), Math.min(1, Math.max(...ys) + pad)];
  ptsOf(n).forEach(p => pin(g2, (b[0] + p.x * (b[2] - b[0])) * c2.width, (b[1] + p.y * (b[3] - b[1])) * c2.height, Math.max(8, c2.width / 110)));
  return [c2.toDataURL('image/jpeg', 0.85), c1.toDataURL('image/jpeg', 0.88)];
}
async function pinImage(r) {
  const c0 = coneOf(r); if (!c0.crop) return null;
  const src = await imgGet(c0.crop); if (!src) return null;
  if (!r.opombe.some(n => ptsOf(n).length)) return scaleImg(src, 2400, 0.9);
  const img = await loadImage(src);
  const c = document.createElement('canvas'); const sc = Math.min(1, 2400 / img.naturalWidth);
  c.width = img.naturalWidth * sc; c.height = img.naturalHeight * sc;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
  const rad = Math.max(12, c.width / 55);
  r.opombe.forEach(n => ptsOf(n).forEach(p => {
    const x = p.x * c.width, y = p.y * c.height;
    g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fillStyle = '#e8542a'; g.fill();
    g.fillStyle = '#fff'; g.font = `bold ${rad * 0.9}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(n.oznaka, x, y + 1);
  }));
  return c.toDataURL('image/jpeg', 0.9);
}
