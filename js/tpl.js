'use strict';
/* ================================================================ predloge */
let T = null;   /* predloga v urejanju (kopija) */

function openTpl(id) {
  T = clone(S.proj.predloge.find(t => t.id === id));
  T.isNew = false;
  renderTpl();
}
function newTpl() {
  T = { id: 't_' + uid(), tip: S.tip || S.proj.tipi[0].tip, naziv: '', verzija: 0, isNew: true,
    uvod: '{PROJEKT}\n\nINVESTITOR\n{INVESTITOR}\n\nPredmet pregleda: {NAZIV}\n{VRSTA}\n\n{KRAJ}, {DATUM}',
    postavke: [{ sklop: '1. Sklop', st: 'T1.1', besedilo: '', obvezno: 'DA' }] };
  renderTpl();
}

function renderTpl() {
  const groups = [];
  T.postavke.forEach((p, i) => { if (!groups.length || groups[groups.length - 1].sklop !== p.sklop) groups.push({ sklop: p.sklop, idx: [] }); groups[groups.length - 1].idx.push(i); });
  render(head(`<button onclick="tplBack()">Prekliči</button>`, T.isNew ? 'Nova predloga' : 'Uredi predlogo', `<button class="r" onclick="saveTpl()">Shrani</button>`) + `
  <main>
    <div class="sec">
      <div class="lbl">Naziv</div><div class="pad"><input type="text" value="${esc(T.naziv)}" oninput="T.naziv=this.value"></div>
      <div class="lbl">Tip con</div><div class="pad"><select onchange="T.tip=this.value">${S.proj.tipi.map(t => `<option value="${esc(t.tip)}" ${t.tip === T.tip ? 'selected' : ''}>${esc(t.naziv)}</option>`).join('')}</select></div>
      <div class="lbl">Uvodno besedilo zapisnika</div>
      <div class="hint" style="padding-top:0">Ograde: {PROJEKT} {INVESTITOR} {IZVAJALEC} {KRAJ} {DATUM} {CONA} {NAZIV} {VRSTA}</div>
      <div class="pad"><textarea oninput="T.uvod=this.value">${esc(T.uvod)}</textarea></div>
    </div>
    <div class="pad" style="display:flex;gap:8px">
      <button class="btn" style="flex:1" onclick="exportTpl('phone')">Izvozi v Excel</button>
    </div>
    ${groups.map((g, gi) => `
      <div class="grp" style="display:flex;gap:6px;align-items:center"><input type="text" value="${esc(g.sklop)}" onchange="renameSklop(${g.idx[0]},this.value)" style="flex:1;font-weight:600">
        <button class="btn mini" onclick="addItem(${g.idx[g.idx.length - 1]})">+ točka</button></div>
      ${g.idx.map(i => { const p = T.postavke[i]; return `<div class="titem">
        <div class="r1"><input type="text" class="st" value="${esc(p.st)}" onchange="T.postavke[${i}].st=this.value.trim()">
        <input type="text" value="${esc(p.besedilo)}" placeholder="Besedilo točke" onchange="T.postavke[${i}].besedilo=this.value"></div>
        <div class="r1" style="margin-top:6px">
          <label style="font-size:13px;color:var(--mut);flex:1"><input type="checkbox" ${p.obvezno !== 'NE' ? 'checked' : ''} onchange="T.postavke[${i}].obvezno=this.checked?'DA':'NE'"> obvezna</label>
          <button class="btn mini" onclick="moveItem(${i},-1)">↑</button><button class="btn mini" onclick="moveItem(${i},1)">↓</button>
          <button class="btn mini dan" onclick="T.postavke.splice(${i},1);renderTplKeep()">✕</button></div></div>`; }).join('')}`).join('')}
    <div class="pad" style="margin-top:12px"><button class="btn full" onclick="addSklop()">+ Nov sklop</button></div>
    ${T.isNew ? '' : `<div class="pad" style="display:flex;gap:8px"><button class="btn" style="flex:1" onclick="copyTpl()">Kopiraj predlogo</button><button class="btn dan" style="flex:1" onclick="delTpl()">Izbriši</button></div>`}
  </main>
  <div class="bar"><button class="btn pri" onclick="saveTpl()">Shrani predlogo</button></div>`);
}
function renderTplKeep() { const y = window.scrollY; renderTpl(); window.scrollTo(0, y); }
async function tplBack() { if (await sure('Zapustim brez shranjevanja?', 'Zapusti')) renderProj('predloge'); }
function renameSklop(i, v) { const old = T.postavke[i].sklop; for (let j = i; j < T.postavke.length && T.postavke[j].sklop === old; j++) T.postavke[j].sklop = v.trim(); renderTplKeep(); }
function nextSt(i) {
  const p = T.postavke[i]; const m = String(p.st).match(/^(.*?)(\d+)$/);
  return m ? m[1] + (+m[2] + 1) : p.st + '.1';
}
function addItem(i) { T.postavke.splice(i + 1, 0, { sklop: T.postavke[i].sklop, st: nextSt(i), besedilo: '', obvezno: 'DA' }); renderTplKeep(); }
function addSklop() {
  const n = new Set(T.postavke.map(p => p.sklop)).size + 1;
  T.postavke.push({ sklop: n + '. Sklop', st: 'T' + n + '.1', besedilo: '', obvezno: 'DA' });
  renderTplKeep(); window.scrollTo(0, document.body.scrollHeight);
}
function moveItem(i, d) {
  const j = i + d; if (j < 0 || j >= T.postavke.length) return;
  if (T.postavke[j].sklop !== T.postavke[i].sklop) T.postavke[i].sklop = T.postavke[j].sklop;
  else { const a = T.postavke[i]; T.postavke[i] = T.postavke[j]; T.postavke[j] = a; }
  renderTplKeep();
}
function tplValid(t) {
  if (!t.naziv.trim()) return 'Vpiši naziv predloge.';
  t.postavke = t.postavke.filter(p => String(p.besedilo).trim());
  if (!t.postavke.length) return 'Predloga nima nobene točke z besedilom.';
  const seen = {};
  for (const p of t.postavke) { if (!p.st) return 'Vsaka točka potrebuje oznako (npr. T1.1).'; if (seen[p.st]) return 'Oznaka ' + p.st + ' se ponovi.'; seen[p.st] = 1; }
  return '';
}
async function saveTpl() {
  const err = tplValid(T); if (err) return toast(err, 4000);
  const t = clone(T); delete t.isNew; t.verzija = (t.verzija || 0) + 1;
  const i = S.proj.predloge.findIndex(x => x.id === t.id);
  if (i >= 0) S.proj.predloge[i] = t; else S.proj.predloge.push(t);
  await saveProj(); toast('Predloga shranjena (v' + t.verzija + ').');
  renderProj('predloge');
}
async function copyTpl() {
  T = Object.assign(clone(T), { id: 't_' + uid(), naziv: T.naziv + ' (kopija)', verzija: 0, isNew: true });
  renderTpl();
}
async function delTpl() {
  if (!await sure('Izbrišem predlogo »' + T.naziv + '«? Obstoječi pregledi ostanejo.', 'Izbriši', true)) return;
  S.proj.predloge = S.proj.predloge.filter(x => x.id !== T.id);
  await saveProj(); renderProj('predloge');
}

/* ================================================================ Excel (xlsx) */
const xesc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colL = i => String.fromCharCode(65 + i);

/* rows: vrstice s celicami [besedilo, stil?]; stil 1 = krepko, 2 = krepko z zelenim ozadjem */
function makeXlsx(rows, widths, freeze, sheetName) {
  const sheet = rows.map((r, ri) => `<row r="${ri + 1}">${r.map((c, ci) => `<c r="${colL(ci)}${ri + 1}" t="inlineStr"${c[1] ? ` s="${c[1]}"` : ''}><is><t xml:space="preserve">${xesc(c[0])}</t></is></c>`).join('')}</row>`).join('');
  const z = new JSZip();
  z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>');
  z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  z.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xesc(sheetName || 'List1')}" sheetId="1" r:id="rId1"/></sheets></workbook>`);
  z.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  z.file('xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="3"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><sz val="9"/><color rgb="FF999999"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDCEDC8"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>');
  z.file('xl/worksheets/sheet1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="${freeze}" topLeftCell="A${freeze + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${sheet}</sheetData></worksheet>`);
  return z.generateAsync({ type: 'base64', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

function tplToXlsx(t) {
  const rows = [
    [['Naziv predloge', 1], [t.naziv]],
    [['Tip', 1], [tipNaziv(t.tip)]],
    [['Uvodno besedilo', 1], [t.uvod || '']],
    [],
    [['Sklop', 2], ['Točka', 2], ['Besedilo', 2], ['Obvezno', 2]]
  ].concat(t.postavke.map(p => [[p.sklop], [p.st], [p.besedilo], [p.obvezno === 'NE' ? 'NE' : 'DA']]));
  return makeXlsx(rows, [34, 10, 70, 10], 5, 'Predloga');
}

async function xlsxRows(data) {
  const z = await JSZip.loadAsync(data, typeof data === 'string' ? { base64: true } : {});
  const P = new DOMParser();
  const shared = [];
  const ssf = z.file('xl/sharedStrings.xml');
  if (ssf) { const d = P.parseFromString(await ssf.async('string'), 'application/xml'); [...d.getElementsByTagName('si')].forEach(si => shared.push([...si.getElementsByTagName('t')].map(t => t.textContent).join(''))); }
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const wb = z.file('xl/workbook.xml'), rel = z.file('xl/_rels/workbook.xml.rels');
  if (wb && rel) {
    const wd = P.parseFromString(await wb.async('string'), 'application/xml'), rd = P.parseFromString(await rel.async('string'), 'application/xml');
    const first = wd.getElementsByTagName('sheet')[0];
    const rid = first && (first.getAttribute('r:id') || first.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'));
    const r = [...rd.getElementsByTagName('Relationship')].find(x => x.getAttribute('Id') === rid);
    if (r) { const t = r.getAttribute('Target').replace(/^\/?xl\//, ''); sheetPath = 'xl/' + t.replace(/^\//, ''); }
  }
  const sf = z.file(sheetPath) || z.file(/xl\/worksheets\/sheet\d*\.xml/)[0];
  if (!sf) throw new Error('V datoteki ni lista.');
  const d = P.parseFromString(await sf.async('string'), 'application/xml');
  const rows = [];
  [...d.getElementsByTagName('row')].forEach(row => {
    const ri = +row.getAttribute('r') - 1, out = [];
    [...row.getElementsByTagName('c')].forEach(c => {
      const ref = c.getAttribute('r') || ''; const letters = ref.replace(/\d+/g, '');
      let ci = 0; for (const ch of letters) ci = ci * 26 + (ch.charCodeAt(0) - 64); ci -= 1;
      const t = c.getAttribute('t'); let v = '';
      if (t === 'inlineStr') v = [...c.getElementsByTagName('t')].map(x => x.textContent).join('');
      else { const ve = c.getElementsByTagName('v')[0]; v = ve ? ve.textContent : ''; if (t === 's') v = shared[+v] || ''; }
      out[ci < 0 ? out.length : ci] = String(v).trim();
    });
    rows[ri] = out;
  });
  return rows.map(r => r || []);
}

function rowsToTpl(rows) {
  const t = { naziv: '', tip: '', uvod: '', postavke: [] };
  let hdr = -1, cols = null;
  const norm = s => String(s || '').toLowerCase().replace(/[čć]/g, 'c').replace(/š/g, 's').replace(/ž/g, 'z').trim();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] || [];
    const a = norm(r[0]);
    if (hdr < 0) {
      if (a.startsWith('naziv')) t.naziv = r[1] || '';
      else if (a === 'tip') t.tip = r[1] || '';
      else if (a.startsWith('uvod')) t.uvod = r[1] || '';
      const idx = r.map(norm);
      if (idx.includes('tocka') && idx.includes('besedilo')) { hdr = i; cols = { sklop: idx.indexOf('sklop'), st: idx.indexOf('tocka'), bes: idx.indexOf('besedilo'), ob: idx.indexOf('obvezno') }; }
      continue;
    }
    const bes = r[cols.bes] || '';
    if (!bes) continue;
    const prev = t.postavke[t.postavke.length - 1];
    t.postavke.push({
      sklop: (cols.sklop >= 0 && r[cols.sklop]) || (prev ? prev.sklop : '1. Sklop'),
      st: r[cols.st] || '', besedilo: bes,
      obvezno: cols.ob >= 0 && /^n/i.test(r[cols.ob] || '') ? 'NE' : 'DA'
    });
  }
  if (hdr < 0) throw new Error('V Excelu ni vrstice z naslovi stolpcev »Točka« in »Besedilo«.');
  let n = 0; t.postavke.forEach(p => { if (!p.st) p.st = 'T' + (++n); });
  const tl = norm(t.tip);
  const tip = S.proj.tipi.find(x => norm(x.tip) === tl || norm(x.naziv) === tl);
  t.tip = tip ? tip.tip : (S.tip || S.proj.tipi[0].tip);
  return t;
}

async function applyImportedTpl(t, fileName) {
  if (!t.naziv) t.naziv = (fileName || 'Uvožena predloga').replace(/\.xlsx$/i, '');
  if (!t.postavke.length) return toast('V Excelu ni nobene točke.');
  const ex = S.proj.predloge.find(x => x.naziv.trim().toLowerCase() === t.naziv.trim().toLowerCase());
  if (ex) {
    const oldMap = {}; ex.postavke.forEach(p => oldMap[p.st] = p);
    const newSt = new Set(t.postavke.map(p => p.st));
    const add = t.postavke.filter(p => !oldMap[p.st]).length, del = ex.postavke.filter(p => !newSt.has(p.st)).length;
    const chg = t.postavke.filter(p => oldMap[p.st] && (oldMap[p.st].besedilo !== p.besedilo || oldMap[p.st].sklop !== p.sklop || oldMap[p.st].obvezno !== p.obvezno)).length;
    const a = await choose(`Predloga »${ex.naziv}« že obstaja.\nSpremembe: +${add} novih, −${del} odstranjenih, ${chg} spremenjenih točk.`, ['Zamenjaj obstoječo (nova verzija)', 'Dodaj kot novo predlogo']);
    if (a === null) return;
    if (a === 0) {
      Object.assign(ex, { tip: t.tip, uvod: t.uvod || ex.uvod, postavke: t.postavke, verzija: ex.verzija + 1 });
      await saveProj(); toast('Predloga posodobljena (v' + ex.verzija + ').'); return renderProj('predloge');
    }
    t.naziv += ' (uvoz)';
  }
  S.proj.predloge.push({ id: 't_' + uid(), tip: t.tip, naziv: t.naziv, verzija: 1, uvod: t.uvod || window.QI_DEFAULTS.predloge[0].uvod, postavke: t.postavke });
  await saveProj(); toast('Predloga »' + t.naziv + '« uvožena (' + t.postavke.length + ' točk).', 3500);
  renderProj('predloge');
}

async function importTplFile(input) {
  const f = input.files && input.files[0]; input.value = '';
  if (!f) return;
  try { const t = rowsToTpl(await xlsxRows(await f.arrayBuffer())); await applyImportedTpl(t, f.name); }
  catch (e) { toast('Uvoz ni uspel: ' + errMsg(e), 6000); }
}

const xlsxName = t => t.naziv.replace(/[\\\/:*?"<>|]/g, '_') + '.xlsx';
async function exportTpl(where) {
  const err = tplValid(T); if (err) return toast(err, 4000);
  const b64 = await tplToXlsx(T);
  if (where === 'drive') {
    const r = await run(() => api('put', { path: [projFolder(), 'Predloge'], name: xlsxName(T), mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', b64 }), 'Shranjujem na Drive …');
    toast('Shranjeno na Drive: Predloge/' + xlsxName(T), 4000);
    return r;
  }
  await shareFile(b64ToBlob(b64, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'), xlsxName(T));
}
async function exportAllTplDrive() {
  await run(async () => {
    for (const t of S.proj.predloge) {
      loading(true, 'Izvažam ' + t.naziv + ' …');
      await api('put', { path: [projFolder(), 'Predloge'], name: xlsxName(t), mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', b64: await tplToXlsx(t) });
    }
  }, 'Izvažam …');
  toast('Vse predloge so na Drivu v mapi ' + projFolder() + '/Predloge.', 4500);
}
async function importTplDrive() {
  const L = await run(() => api('list', { path: [projFolder(), 'Predloge'] }), 'Berem Drive …');
  const files = L.files.filter(f => /\.xlsx$/i.test(f.name) || /spreadsheet/.test(f.mime));
  if (!files.length) return toast('V mapi ' + projFolder() + '/Predloge na Drivu ni Excel datotek.', 4500);
  const a = await choose('Izberi predlogo z Drive:', files.map(f => f.name));
  if (a === null) return;
  const f = files[a];
  const d = await run(() => api('get', { id: f.id }), 'Prenašam …');
  try { await applyImportedTpl(rowsToTpl(await xlsxRows(d.b64)), f.name); } catch (e) { toast('Uvoz ni uspel: ' + errMsg(e), 6000); }
}

function b64ToBlob(b64, mime) { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type: mime }); }
/* shranjevanje datoteke: v Claude predogledu prek »downloads«, na telefonu okno »Deli« (Shrani v Datoteke),
   na računalniku navaden prenos. iOS okno odpre le neposredno po dotiku, zato najprej pokažemo gumb »Shrani«. */
let DLP = null;
function claudeDownloads() {
  if (!(window.claude && typeof window.claude.use === 'function')) return Promise.resolve(null);
  return DLP || (DLP = window.claude.use('downloads').catch(() => null));
}
const isTouchDevice = () => /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
async function shareFiles(list, msg) {
  const dl = await claudeDownloads();
  if (dl) {
    for (const f of list) {
      try { await dl.save({ filename: f.name, data: f.blob }); }
      catch (e) { if (e && e.code === 'declined') return false; toast('Shranjevanje ni uspelo: ' + ((e && (e.message || e.code)) || e), 6000); return false; }
    }
    return true;
  }
  const files = list.map(f => new File([f.blob], f.name, { type: f.blob.type || 'application/octet-stream' }));
  if (isTouchDevice() && navigator.canShare && navigator.canShare({ files })) {
    const pr = await dialog((msg || 'Datoteka je pripravljena.') + '\n\nV oknu, ki se odpre, izberi »Shrani v Datoteke« in mapo.\n\n' + files.map(f => '• ' + f.name).join('\n'),
      { ok: 'Shrani', onOk: () => navigator.share({ files }).then(() => true, e => e && e.name === 'AbortError' ? false : (toast('Shranjevanje ni uspelo: ' + errMsg(e), 5000), false)) });
    return pr ? await pr : false;
  }
  for (const f of files) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    await new Promise(r => setTimeout(r, 400));
  }
  return true;
}
const shareFile = (blob, name, msg) => shareFiles([{ blob, name }], msg);
setTimeout(claudeDownloads, 0);
