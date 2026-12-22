'use strict';
/* ================================================================ zapisnik v Word (.docx) – enaka vsebina kot PDF */
const DX = {
  W: 9638,                                   /* širina besedila v twipih (A4, robovi 2 cm) */
  x: s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
  emu: cm => Math.round(cm * 360000)
};

function dxDoc() {
  const D = { body: [], media: [], n: 0 };
  D.run = (t, o = {}) => {
    const rp = (o.b ? '<w:b/>' : '') + (o.i ? '<w:i/>' : '') + (o.color ? `<w:color w:val="${o.color}"/>` : '') + (o.sz ? `<w:sz w:val="${Math.round(o.sz * 2)}"/>` : '');
    return String(t == null ? '' : t).split('\n').map((l, k) => (k ? '<w:r><w:br/></w:r>' : '') + `<w:r>${rp ? `<w:rPr>${rp}</w:rPr>` : ''}<w:t xml:space="preserve">${DX.x(l)}</w:t></w:r>`).join('');
  };
  D.p = (content, o = {}) => {
    const pp = (o.style ? `<w:pStyle w:val="${o.style}"/>` : '') + (o.pb ? '<w:pageBreakBefore/>' : '') + (o.keep ? '<w:keepNext/>' : '')
      + `<w:spacing w:before="${o.before || 0}" w:after="${o.after == null ? 80 : o.after}"/>` + (o.shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.shade}"/>` : '') + (o.jc ? `<w:jc w:val="${o.jc}"/>` : '');
    return `<w:p><w:pPr>${pp}</w:pPr>${content}</w:p>`;
  };
  D.text = (t, o = {}) => D.body.push(D.p(D.run(t, o), o));
  D.h = (t, pb) => D.body.push(D.p(D.run(t), { style: 'Naslov2', keep: true, pb }));
  /* slika: dataUrl JPEG/PNG, širina v cm (višina po razmerju, največ maxH cm) */
  D.img = async (src, wcm, maxH) => {
    const im = await loadImage(src);
    let w = wcm, h = wcm * im.naturalHeight / im.naturalWidth;
    if (maxH && h > maxH) { w = w * maxH / h; h = maxH; }
    const png = /^data:image\/png/.test(src), id = ++D.n, rid = 'rIdImg' + id, name = `image${id}.${png ? 'png' : 'jpeg'}`;
    D.media.push({ name, rid, data: src.split(',')[1] });
    const cx = DX.emu(w), cy = DX.emu(h);
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Slika ${id}"/>`
      + `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">`
      + `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr>`
      + `<pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
      + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  };
  /* tabela: cols = deleži širine; rows = [{ cells: [xml odstavkov], head, shade, span }] */
  D.table = (cols, rows, o = {}) => {
    const tot = cols.reduce((a, b) => a + b, 0), ws = cols.map(c => Math.round(c / tot * DX.W));
    const b = o.noBorder ? 'nil' : 'single', bc = 'B5B5B5';
    const borders = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(k => `<w:${k} w:val="${b}" w:sz="4" w:space="0" w:color="${bc}"/>`).join('');
    const tr = r => `<w:tr>${r.head ? '<w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>' : '<w:trPr><w:cantSplit/></w:trPr>'}${(r.span ? [r.cells[0]] : r.cells).map((c, i) =>
      `<w:tc><w:tcPr><w:tcW w:w="${r.span ? DX.W : ws[i]}" w:type="dxa"/>${r.span ? `<w:gridSpan w:val="${cols.length}"/>` : ''}${r.head || r.shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${r.shade || 'F0F0F0'}"/>` : ''}<w:vAlign w:val="${o.vtop ? 'top' : 'center'}"/></w:tcPr>${c || '<w:p/>'}</w:tc>`).join('')}</w:tr>`;
    D.body.push(`<w:tbl><w:tblPr><w:tblW w:w="${DX.W}" w:type="dxa"/><w:tblBorders>${borders}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="50" w:type="dxa"/><w:left w:w="90" w:type="dxa"/><w:bottom w:w="50" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar></w:tblPr>`
      + `<w:tblGrid>${ws.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${rows.map(tr).join('')}</w:tbl>`);
    D.body.push(D.p('', { after: 120 }));
  };
  D.cell = (t, o = {}) => D.p(D.run(t, { b: o.b, sz: o.sz || 9, color: o.color }), { after: 0, jc: o.jc });
  return D;
}

function dxSkom(D, r, title) {
  const skom = skomNum(r); if (!skom.length) return;
  D.h(title || 'Splošni komentarji');
  skom.forEach(k => { const it = skomTocka(r, k.st), op = (k.opis || '').trim();
    D.text(k.oz + (it ? '   ' + it.sklop + ' › ' + ozP(it) + ' ' + it.besedilo : ''), { sz: 9.5, b: !op, after: op ? 0 : 120 });
    if (op) D.text(op, { sz: 10, b: true }); });
}
async function dxPregled(D, r, first, zb) {
  const P = S.proj, c = coneOf(r), koncni = r.vrsta === 'KONČNI', vrsta = (fazaKr(r) + ' – ' + fazaOf(r).ime).toUpperCase();
  D.body.push(D.p(D.run(r.predloga.naziv + ' – ' + vrsta), { style: 'Naslov1', pb: !first }));
  D.table([28, 72], [
    { cells: [D.cell('Projekt', { b: 1 }), D.cell(P.nast.PROJEKT || P.ime)] },
    { cells: [D.cell('Cona', { b: 1 }), D.cell(r.cona + (c.naziv ? ' – ' + c.naziv : ''))] },
    { cells: [D.cell('Datum pregleda', { b: 1 }), D.cell(fmtDate(r.datum))] }]);
  const uvod = fillVars(r).trim();
  if (uvod) D.text(uvod, { sz: 9, after: 160 });
  if (!zb) dxSkom(D, r);

  D.h('Podpisniki – ' + vrsta.toLowerCase());
  const pod = [{ head: 1, cells: [D.cell('Podpisnik', { b: 1 }), D.cell('Ime in priimek', { b: 1 }), D.cell('Podpis', { b: 1 })] }];
  for (const p of podpisnikiOf(r)) {
    const id = (r.podpisi || {})[p], src = id && await imgGet(id);
    pod.push({ cells: [D.cell(p), D.cell(r.prisotni[p] || ''), src ? D.p(await D.img(src, 4.2, 1.6), { after: 0 }) : D.p('', { after: 0 }) + D.p('', { after: 0 })] });
  }
  D.table([32, 38, 30], pod);

  if (!koncni) {
    D.h('Točke pregleda');
    const rows = [{ head: 1, cells: ['Točka', 'Postavka', 'Ustrezno', 'Neustrezno', 'Opombe'].map((t, i) => D.cell(t, { b: 1, jc: i === 2 || i === 3 ? 'center' : null })) }];
    let sk = null;
    r.predloga.postavke.forEach(it => {
      if (it.sklop !== sk) { sk = it.sklop; rows.push({ span: 1, shade: 'F3F3F3', cells: [D.cell(sk, { b: 1 })] }); }
      const a = r.odg[it.st] || {}, op = r.opombe.filter(n => n.st === it.st).map(n => n.oznaka).join(', ');
      rows.push({ cells: [D.cell(ozP(it)), D.cell(it.besedilo), D.cell(a.o && !isNok(a.o) ? '✓' : '', { jc: 'center', b: 1 }), D.cell(isNok(a.o) ? '✗' : '', { jc: 'center', b: 1 }), D.cell([op, a.k || ''].filter(Boolean).join(' – '))] });
    });
    D.table([9, 46, 11, 14, 20], rows);
  }
  if (r.splosno) { D.h('Splošne ugotovitve'); D.text(r.splosno, { sz: 10 }); }

  const ops = r.opombe.slice().sort((a, b) => oznN(a) - oznN(b));
  const pin = ops.length && await pinImage(r);
  if (pin) { D.h(`Lokacije pomanjkljivosti – tloris cone ${r.cona}`); D.body.push(D.p(await D.img(pin, 10, 9), { after: 160 })); }

  D.h(koncni ? `Opravila – stanje ob primopredaji (${ops.filter(n => n.stanje === 'Odpravljeno').length}/${ops.length} odpravljenih)` : `Pomanjkljivosti (${ops.length})`);
  if (!ops.length) D.text('Ni pomanjkljivosti.');
  for (const n of ops) {
    const it = r.predloga.postavke.find(p => p.st === n.st) || {};
    const title = n.st === SPL ? 'Splošna pomanjkljivost' : `${it.sklop || ''} › ${stOz(r, n.st)} ${it.besedilo || ''}`;
    D.body.push(D.p(D.run(n.oznaka + '   ', { b: 1, sz: 11 }) + D.run(title, { b: 1, sz: 10 }), { shade: 'F2F2F2', keep: true, before: 120, after: 60 }));
    const meta = [n.datum ? 'Ugotovljeno: ' + fmtDate(n.datum) : '', n.avtor ? 'Avtor opombe: ' + n.avtor : '', koncni || n.izvor ? 'Stanje: ' + (n.stanje || 'ni preverjeno') : ''].filter(Boolean).join('    ');
    if (meta) D.text(meta, { sz: 8.5, color: '555555', after: 40 });
    if (n.opis) D.text(n.opis, { sz: 10 });
    if (n.kom) D.text('Komentar ob preverjanju: ' + n.kom, { sz: 9.5 });
    const ph = []; for (const f of n.foto) { const src = await imgGet(f.a); if (src) ph.push(src); }
    if (ph.length < n.foto.length) D.text(`Fotografij, ki jih ni na tej napravi: ${n.foto.length - ph.length}`, { sz: 9, color: 'A8322D' });
    for (let k = 0; k < ph.length; k += 2) {
      const cells = [];
      for (let i = 0; i < 2; i++) cells.push(ph[k + i] ? D.p(await D.img(ph[k + i], 7.8, 6.2), { after: 0 }) + D.p(D.run(`${n.oznaka} – napaka, fotografija ${k + i + 1}`, { sz: 8, color: '777777' }), { after: 0 }) : '<w:p/>');
      D.table([50, 50], [{ cells }], { noBorder: 1, vtop: 1 });
    }
    await dxKomentarji(D, r, n);
  }
  D.text(`Pregled izvedel: ${osebaTxt(r.avtor || CFG.user || '')}${r.zakljucil ? ' · zaključil: ' + r.zakljucil : ''} · izdelano z aplikacijo QI pregledi`, { sz: 8, color: '666666', before: 200 });
}

async function dxPack(D, footer) {
  const z = new JSZip();
  z.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>`);
  z.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  z.file('word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdSt" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdFt" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>${D.media.map(m => `<Relationship Id="${m.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.name}"/>`).join('')}</Relationships>`);
  z.file('word/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:eastAsia="Arial"/><w:sz w:val="20"/><w:color w:val="222222"/><w:lang w:val="sl-SI"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
    + `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>`
    + `<w:style w:type="paragraph" w:styleId="Naslov1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:after="200"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>`
    + `<w:style w:type="paragraph" w:styleId="Naslov2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="280" w:after="120"/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="2" w:color="555555"/></w:pBdr><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="22"/></w:rPr></w:style></w:styles>`);
  z.file('word/footer1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:jc w:val="right"/></w:pPr><w:r><w:rPr><w:sz w:val="16"/><w:color w:val="888888"/></w:rPr><w:t xml:space="preserve">${DX.x(footer)} · stran </w:t></w:r><w:r><w:rPr><w:sz w:val="16"/><w:color w:val="888888"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:sz w:val="16"/><w:color w:val="888888"/></w:rPr><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:rPr><w:sz w:val="16"/><w:color w:val="888888"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`);
  z.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${D.body.join('')}`
    + `<w:sectPr><w:footerReference w:type="default" r:id="rIdFt"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  D.media.forEach(m => z.file('word/media/' + m.name, m.data, { base64: true }));
  return z.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

/* en pregled */
async function buildDocx(r) {
  const D = dxDoc(); await dxPregled(D, r, true);
  return dxPack(D, `${S.proj.ime} · ${r.cona} · ${fazaKr(r)}`);
}
/* zbirni: naslovnica s kazalom + vsi pregledi */
async function buildDocxZbirni(list, naslov, info) {
  const D = dxDoc();
  D.body.push(D.p(D.run(naslov), { style: 'Naslov1' }));
  D.table([28, 72], info.map(([k, v]) => ({ cells: [D.cell(k, { b: 1 }), D.cell(v)] })));
  D.h('Kazalo');
  D.table([14, 36, 18, 16, 16], [{ head: 1, cells: ['Cona', 'Naziv', 'Datum', 'Stanje', 'Opravila'].map(t => D.cell(t, { b: 1 })) }]
    .concat(list.map(r => ({ cells: [D.cell(r.cona), D.cell(coneOf(r).naziv || ''), D.cell(r.datum ? fmtDate(r.datum) : ''), D.cell(stanjeTxt(r)), D.cell(String(r.opombe.length))] }))));
  if (list.length) dxSkom(D, list[0], 'Splošni komentarji – veljajo za vse zapisnike »' + tipNaziv(list[0].tip || S.tip) + '«');
  for (const r of list) { loading(true, `Word ${list.indexOf(r) + 1}/${list.length}: ${r.cona} …`); S.preg = r; await dxPregled(D, r, false, true); }
  return dxPack(D, `${S.proj.ime} · zbirni zapisnik`);
}

/* izbira formata */
async function izvoziSeznam() {
  const a = await choose('Izvozi seznam', ['PDF', 'Word']); if (a == null) return;
  const r = R();
  if (a === 0) return pdfOnPhone();
  const blob = await run(() => buildDocx(r), 'Pripravljam Word …');
  await shareFile(blob, izvozName(r).replace(/\.pdf$/, '.docx'));
}
