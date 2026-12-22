'use strict';
/* ================================================================ predloge */
let T = null;   /* predloga v urejanju (kopija) */
let T0 = null, T0of = null;   /* stanje ob odprtju / zadnjem shranjevanju */
const tplSnap = () => JSON.stringify(T);
const tplDirty = () => !!T.kopija || tplSnap() !== T0;

function openTpl(id) {
  T = clone(S.proj.predloge.find(t => t.id === id));
  T.isNew = false;
  renderTpl();
}
function newTpl() {
  T = { id: 't_' + uid(), tip: '', kratko: '', naziv: '', verzija: 0, isNew: true,   /* tip (skupina con) se ustvari ob shranjevanju */
    uvod: '{PROJEKT}\n\nINVESTITOR\n{INVESTITOR}\n\nPredmet pregleda: {NAZIV}\n{VRSTA}\n\n{KRAJ}, {DATUM}',
    postavke: [{ sklop: 'Sklop', si: 'Sklop', st: novKljuc('T'), besedilo: '', obvezno: 'DA' }] };
  renderTpl();
}

function renderTpl() {
  urediDrugo(T.postavke);
  const groups = [];
  T.postavke.forEach((p, i) => { if (!groups.length || groups[groups.length - 1].sklop !== p.sklop) groups.push({ sklop: p.sklop, idx: [] }); groups[groups.length - 1].idx.push(i); });
  const val = v => v ? esc(v) : '<span class="nv">ni vpisano</span>';
  if (T0of !== T) { T0of = T; T0 = tplSnap(); }
  render(head(XBTN('tplBack()'), T.isNew ? 'Nova predloga' : 'Uredi predlogo', `<button class="r" onclick="saveTpl()">Shrani</button>`) + `
  <main>
    ${T.isNew ? '' : `<div class="sec">${nrow({ ico: 'note', title: 'Splošni komentarji', sub: 'veljajo za vse sezname te predloge', right: (S.proj.skom || []).filter(k => k.tip === T.tip).length || '', on: `tplSkom()` })}</div>`}
    <div class="sec tree">
      ${shead('list', 'Podatki predloge')}
      ${nrow({ title: val(T.naziv), sub: 'Naziv', on: "tplField('naziv')", cls: 'kv' })}
      ${nrow({ title: val(T.tip ? tipNaziv(T.tip) : T.kratko), sub: 'Kratko ime (npr. Stanovanja) – na tlorisu, seznamih in pri conah', on: "tplField('kratko')", cls: 'kv' })}
      ${nrow({ title: val(String(T.uvod || '').split('\n').filter(Boolean).slice(0, 2).join(' · ')), sub: 'Uvodno besedilo zapisnika', on: "tplField('uvod')", cls: 'kv' })}
    </div>
    ${groups.map(g => T.postavke[g.idx[0]].sz ? `<div class="sec tree"><div class="tnode f nofold" onclick="sklopInfo()">${ICO.folder}<b>${esc(g.sklop)}</b></div>${nrow({ title: `<span class="stc">${esc(ozP(T.postavke[g.idx[0]]))}</span>${esc(T.postavke[g.idx[0]].besedilo)}`, sub: 'samodejni sklop · vedno zadnji', on: 'sklopInfo()', cls: 'titm' })}</div>` : `<div class="sec tree">
      ${swipe(`<div class="tnode f nofold" onclick="sklopMenu(${g.idx[0]})">${ICO.folder}<b>${esc(g.sklop)}</b><span class="tc">${g.idx.length}</span><span class="tmore">⋯</span></div>`, [['Preimenuj', `sklopRename(${g.idx[0]})`], ['Izbriši', `sklopDel(${g.idx[0]})`, 'del']])}
      ${g.idx.map(i => { const p = T.postavke[i];
        if (p.sp) return nrow({ title: `<span class="stc">${esc(ozP(p))}</span>${esc(p.besedilo)}`, sub: 'samodejna točka · neobvezna', on: `drugoInfo()`, cls: 'titm' });
        return swipe(nrow({ title: `<span class="stc">${esc(ozP(p))}</span>${p.besedilo ? esc(p.besedilo) : `<span class="nv">${tp('prazna točka – tapni za vnos')}</span>`}`, sub: p.obvezno !== 'NE' ? '' : 'neobvezna', on: `itemMenu(${i})`, cls: 'titm' }), [['Uredi', `editItem(${i})`], ['Izbriši', `tplDelItem(${i})`, 'del']]); }).join('')}
      ${nrow({ title: '+ točka', on: `addItem(${g.idx[g.idx.length - 1]})`, cls: 'addr' })}
    </div>`).join('')}
    <div class="sec">
      ${nrow({ ico: 'folder', title: '+ Nov sklop', on: 'addSklop()' })}
      ${nrow({ ico: 'xls', title: 'Izvozi predlogo', on: "exportTpl('phone')" })}
      <label class="nrow fileb">${ICO.xls}<div class="nb"><b>Uvozi predlogo</b><small>zamenja točke te predloge</small></div><input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onchange="importIntoTpl(this)"></label>
      ${T.isNew ? '' : nrow({ ico: 'task', title: 'Posodobi odprte sezname', sub: 'po zadnji shranjeni predlogi', on: 'tplUskladi()' })}
      ${T.isNew ? '' : nrow({ ico: 'list', title: 'Kopiraj predlogo', on: 'copyTpl()' }) + nrow({ title: '<span style="color:var(--red)">Izbriši predlogo</span>', on: 'delTpl()' })}
    </div>
  </main>
  <div class="bar"><button class="btn pri" onclick="saveTpl()">Shrani predlogo</button></div>`);
}
/* izvozi vse predloge (vsaka svoj Excel) */
async function exportAllTpl() {
  const P = S.proj; if (!P.predloge.length) return toast('Ni predlog.');
  const L = await run(async () => { const o = []; for (const t of P.predloge) o.push({ name: xlsxName(t), blob: b64ToBlob(await tplToXlsx(t), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') }); return o; }, 'Pripravljam …');
  await shareFiles(L, `Predloge (${L.length}) so pripravljene.`);
}
/* uvozi Excel v predlogo, ki jo urejaš (do »Shrani« lahko prekličeš) */
async function importIntoTpl(input) {
  const f = input.files && input.files[0]; input.value = '';
  if (!f) return;
  try {
    const t = rowsToTpl(await xlsxRows(await f.arrayBuffer()));
    if (!t.postavke.length) return toast('V Excelu ni nobene točke.');
    if (!await sure(`Zamenjam točke predloge s ${t.postavke.length} točkami iz ${f.name}?${(n => n ? `\nDodajo se tudi ${skomN(n)}.` : '')(skomNovi(S.proj, T.tip, t.skom).length)}\n\nDokler ne shraniš, lahko prekličeš.`, 'Zamenjaj')) return;
    const nove = poveziUvoz(T.postavke, t.postavke), sh = S.proj.predloge.find(x => x.id === T.id);
    if (sh && !await smemUvoziti(S.proj, sh, nove)) return;
    T.postavke = nove; T.skomX = t.skom.length ? t.skom : undefined; if (t.uvod) T.uvod = t.uvod; if (!t.tipNeznan && t.tip) T.tip = t.tip;
    renderTpl(); toast('Točke uvožene – shrani predlogo.', 3000);
  } catch (e) { toast('Uvoz ni uspel: ' + errMsg(e), 6000); }
}
async function tplField(k) {
  if (k === 'naziv') { const v = await ask('Naziv predloge', T.naziv); if (v != null) T.naziv = v.trim(); }
  if (k === 'kratko') { const v = await ask('Kratko ime predloge (npr. Stanovanja, Skupni deli)', T.tip ? tipNaziv(T.tip) : (T.kratko || '')); if (v != null && v.trim()) T.kratko = v.trim(); }
  if (k === 'uvod') { const v = await ask('Uvodno besedilo zapisnika\nOgrade: {PROJEKT} {INVESTITOR} {IZVAJALEC} {KRAJ} {DATUM} {CONA} {NAZIV} {VRSTA}', T.uvod, true); if (v != null) T.uvod = v; }
  renderTplKeep();
}
async function itemMenu(i) {
  const p = T.postavke[i];
  const a = await choose(`${ozP(p)} ${p.besedilo || ''}`.trim(), ['Uredi', 'Nova točka pod njo', 'Premakni gor', 'Premakni dol', 'Izbriši']);
  if (a === 0) return editItem(i);
  if (a === 1) return editItem(addItem(i));
  if (a === 2) moveItem(i, -1);
  if (a === 3) moveItem(i, 1);
  if (a === 4) tplDelItem(i);
}
async function tplDelItem(i) {
  const p = T.postavke[i]; if (p.sp) return drugoInfo();
  let odp = 0, zak = 0; for (const r of await seznamiPredloge(S.proj, T.id)) { const k = r.opombe.filter(n => n.st === p.st).length; if (jeZakljucen(r)) zak += k; else odp += k; }
  const opr = odp + zak ? `\n\nNanjo so vezana opravila.` + (odp ? `\nV odprtih seznamih (${oprN(odp)}) se prestavijo na točko »Drugo« tega sklopa, ko shraniš predlogo in potrdiš posodobitev.` : '') + (zak ? `\nV zaključenih seznamih (${oprN(zak)}) ostanejo, kot so. Ob prenosu v novo fazo gredo na »Drugo«.` : '') : '';
  if (!await sure(`Izbrišem točko ${ozP(p)}${p.besedilo ? ' »' + p.besedilo + '«' : ''}?${opr}`, 'Izbriši', true)) return;
  T.postavke.splice(i, 1); renderTplKeep();
}
async function editItem(i) {
  const p = T.postavke[i];
  const f = await form('Točka ' + ozP(p), [
    { key: 'besedilo', label: 'Besedilo točke', value: p.besedilo, multi: true },
    { key: 'obvezno', label: 'Obvezna', value: p.obvezno !== 'NE' ? 'DA' : 'NE', choices: [{ v: 'DA', t: 'Da' }, { v: 'NE', t: 'Ne' }] }], 'Shrani');
  if (!f) return;
  Object.assign(p, { besedilo: f.besedilo, obvezno: f.obvezno });
  renderTplKeep();
}
function sklopInfo() { toast('Sklop »Drugo« s točko »Druge opombe« je v vsaki predlogi samodejen in vedno zadnji.', 4500); }
function drugoInfo() { toast('Točka »Drugo« je v vsakem sklopu samodejna in vedno zadnja. Ni je mogoče izbrisati.', 4500); }
/* sklop z vsaj enim opravilom se ne sme izbrisati */
async function smemIzbrisatiSklop(sk) {
  const t = S.proj.predloge.find(x => x.id === T.id); if (!t) return true;
  const L = await izgubljeniSklopi(S.proj, t, T.postavke.filter(p => p.sklop !== sk));
  const ta = T.postavke.filter(p => p.sklop === sk && p.sp).map(p => p.st), M = await opravilaSklopov(S.proj, t), n = ta.reduce((a, st) => a + (M[st] || 0), 0);
  if (!n) return true;
  await sklopOpozorilo(L.length ? L : [{ sklop: sk, n }]); return false;
}
/* predloga, iz katere je že kakšen seznam, se ne sme izbrisati */
async function smemIzbrisatiTpl(t) {
  const L = await seznamiPredloge(S.proj, t.id); if (!L.length) return true;
  const z = L.filter(jeZakljucen).length, cone = [...new Set(L.map(r => r.cona))];
  await opozorilo(`Predloge »${t.naziv}« ni mogoče izbrisati, ker so iz nje že ustvarjeni seznami.\n\n• odprti: ${L.length - z}\n• zaključeni: ${z}\n• cone: ${cone.slice(0, 8).join(', ')}${cone.length > 8 ? ' …' : ''}`);
  return false;
}
async function sklopRename(i) { const sk = T.postavke[i].si, v = await ask('Ime sklopa (številka se doda sama)', sk); if (v != null && v.trim()) renameSklop(i, v); }
async function sklopDel(i) {
  const sk = T.postavke[i].sklop, n = T.postavke.filter(p => p.sklop === sk && !p.sp).length;
  if (!await smemIzbrisatiSklop(sk)) return;
  if (await sure(`Izbrišem sklop »${sk}« in njegove točke (${n})?`, 'Izbriši', true)) { T.postavke = T.postavke.filter(p => p.sklop !== sk); renderTplKeep(); }
}
async function sklopMenu(i) {
  const sk = T.postavke[i].sklop;
  const a = await choose(sk, ['Preimenuj sklop', 'Izbriši sklop z vsemi točkami']);
  if (a === 0) return sklopRename(i);
  if (a === 1) return sklopDel(i);
}
function renderTplKeep() { const y = window.scrollY; renderTpl(); window.scrollTo(0, y); }
async function tplBack() { await closeEdit(tplDirty(), () => saveTpl(true), () => renderProj('predloge')); }
function renameSklop(i, v) { const old = T.postavke[i].sklop; if (T.postavke.some(p => skNorm(p) === pNorm(v) && p.sklop !== old)) return toast('Sklop s tem imenom že obstaja.'); for (let j = i; j < T.postavke.length && T.postavke[j].sklop === old; j++) { T.postavke[j].sklop = v.trim(); T.postavke[j].si = v.trim(); } renderTplKeep(); }
function addItem(i) {
  const sk = T.postavke[i].sklop; if (T.postavke[i].sp) i--;   /* »Drugo« ostane zadnja */
  const p = { sklop: sk, st: novKljuc('T'), besedilo: '', obvezno: 'DA' };
  T.postavke.splice(i + 1, 0, p); renderTplKeep(); return T.postavke.indexOf(p);
}
function addSklop() {
  const ime = new Set(T.postavke.map(skNorm)); let v = 'Nov sklop', n = 2; while (ime.has(pNorm(v))) v = 'Nov sklop ' + n++;
  T.postavke.push({ sklop: v, si: v, st: novKljuc('T'), besedilo: '', obvezno: 'DA' });
  renderTplKeep(); window.scrollTo(0, document.body.scrollHeight);
}
function moveItem(i, d) {
  const j = i + d; if (j < 0 || j >= T.postavke.length || T.postavke[i].sp) return;
  if (d > 0 && T.postavke[j].sp) {   /* čez »Drugo« v naslednji sklop */
    const nasl = T.postavke[j + 1]; if (!nasl || nasl.sz) return;
    const [p] = T.postavke.splice(i, 1); p.sklop = nasl.sklop; T.postavke.splice(j, 0, p); return renderTplKeep();
  }
  if (T.postavke[j].sklop !== T.postavke[i].sklop) T.postavke[i].sklop = T.postavke[j].sklop;
  else { const a = T.postavke[i]; T.postavke[i] = T.postavke[j]; T.postavke[j] = a; }
  renderTplKeep();
}
const zBesedilom = t => t.postavke.filter(p => String(p.besedilo).trim());   /* prazne točke se ne shranijo */
function tplValid(t) {
  if (!t.naziv.trim()) return 'Vpiši naziv predloge.';
  if (!zBesedilom(t).some(p => !p.sp)) return 'Predloga nima nobene točke z besedilom.';
  return '';
}
async function saveTpl(zapri) {
  const err = tplValid(T); if (err) return toast(err, 4000);
  T.postavke = zBesedilom(T);
  urediDrugo(T.postavke);
  const stara = S.proj.predloge.find(x => x.id === T.id), izg = stara ? await izgubljeniSklopi(S.proj, stara, T.postavke) : [];
  if (izg.length) return sklopOpozorilo(izg);
  const t = clone(T); delete t.isNew; delete t.kratko; delete t.kopija; delete t.skomX; t.verzija = (t.verzija || 0) + 1;
  /* predloga = skupina con: vsaka predloga ima svoj tip (ustvari se sam), kratko ime je naziv tipa */
  const P = S.proj, ime = (T.kratko || '').trim() || (T.tip ? tipNaziv(T.tip) : '') || t.naziv.replace(/^.*:\s*/, '').trim() || 'Predloga';
  if (!t.tip || P.predloge.some(x => x.id !== t.id && x.tip === t.tip)) {
    t.tip = novTip(P, ime);
  } else { const x = P.tipi.find(x => x.tip === t.tip); if (x) x.naziv = ime; else P.tipi.push({ tip: t.tip, naziv: ime }); }
  const i = S.proj.predloge.findIndex(x => x.id === t.id);
  if (i >= 0) S.proj.predloge[i] = t; else S.proj.predloge.push(t);
  if (stara) skomNaDrugo(P, t, stara.postavke);
  const skD = T.skomX ? dodajSkom(P, t, T.skomX) : 0; delete T.skomX;
  await saveProj(); if (skD) await skomApplyProject(P); toast('Predloga shranjena (v' + t.verzija + ')' + (skD ? ', dodano: ' + skomN(skD) : '') + '.');
  if (i >= 0) await ponudiUskladitev(P, t);
  if (zapri) return renderProj('predloge');
  Object.assign(T, { tip: t.tip, verzija: t.verzija, isNew: false }); delete T.kopija; T0 = tplSnap();   /* ostane odprta; ✕ zdaj zapre brez vprašanja */
  renderTplKeep();
}
async function tplUskladi() {
  if (tplDirty()) return toast('Najprej shrani predlogo.');
  await ponudiUskladitev(S.proj, S.proj.predloge.find(x => x.id === T.id), true);
}
async function copyTpl() {
  T = Object.assign(clone(T), { id: 't_' + uid(), tip: '', kratko: tipNaziv(T.tip) + ' (kopija)', naziv: T.naziv + ' (kopija)', verzija: 0, isNew: true, kopija: true });
  renderTpl();
}
async function delTpl() {
  if (!await smemIzbrisatiTpl(T)) return;
  if (!await sure('Izbrišem predlogo »' + T.naziv + '«?', 'Izbriši', true)) return;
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
  z.file('xl/worksheets/sheet1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0">${freeze ? `<pane ySplit="${freeze}" topLeftCell="A${freeze + 1}" activePane="bottomLeft" state="frozen"/>` : ''}</sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${sheet}</sheetData></worksheet>`);
  return z.generateAsync({ type: 'base64', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

function tplToXlsx(t) {
  /* splošni komentarji nad tabelo: besedilo | številka točke (prazno = »Druge opombe«) */
  const sk = ((S.proj && S.proj.skom) || []).filter(k => k.tip === t.tip).map(k => { const p = t.postavke.find(q => q.st === k.st); return [['Splošni komentar', 1], [k.opis], [p ? ozP(p) : '']]; });
  const rows = [
    [['Naziv predloge', 1], [t.naziv]],
    [['Tip', 1], [tipNaziv(t.tip)]],
    [['Uvodno besedilo', 1], [t.uvod || '']],
    ...sk,
    [],
    [['Sklop', 2], ['Točka', 2], ['Besedilo', 2], ['Obvezno', 2]]
  ].concat(t.postavke.map(p => [[p.sklop], [ozP(p)], [p.besedilo], [p.obvezno === 'NE' ? 'NE' : 'DA']]));
  return makeXlsx(rows, [34, 10, 70, 10], sk.length ? 0 : 5, 'Predloga');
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
  const t = { naziv: '', tip: '', uvod: '', postavke: [], skom: [] };
  let hdr = -1, cols = null;
  const norm = s => String(s || '').toLowerCase().replace(/[čć]/g, 'c').replace(/š/g, 's').replace(/ž/g, 'z').trim();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] || [];
    const a = norm(r[0]);
    if (hdr < 0) {
      if (a.startsWith('naziv')) t.naziv = r[1] || '';
      else if (a === 'tip') t.tip = r[1] || '';
      else if (a.startsWith('uvod')) t.uvod = r[1] || '';
      else if (/^splosni komentar/.test(a) && String(r[1] || '').trim()) t.skom.push({ opis: String(r[1]).trim(), oz: String(r[2] || '').trim() });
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
  t.skom = t.skom.map(k => { const p = k.oz && t.postavke.find(q => q.st === k.oz); return { opis: k.opis, tocka: p ? pTxt(p) : '' }; });
  t.postavke.forEach(p => { if (!p.st) p.st = novKljuc('T'); });   /* številke se določijo same */
  const tl = norm(t.tip);
  const tip = S.proj.tipi.find(x => norm(x.tip) === tl || norm(x.naziv) === tl);
  t.tipIme = tip ? '' : String(t.tip || '').trim(); t.tipNeznan = !tip;   /* neznan tip: ustvari se ob uvozu */
  t.tip = tip ? tip.tip : (S.tip || (S.proj.tipi[0] || {}).tip);
  return t;
}

/* koda tipa za novo predlogo; ime = kratko ime predloge */
function novTip(P, ime) {
  const base = ime.normalize('NFD').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'P'; let code = base, k = 2;
  while (P.tipi.some(x => x.tip === code)) code = base + k++;
  P.tipi.push({ tip: code, naziv: ime }); return code;
}
/* uvožena nova predloga: če njenega tipa v projektu ni, se ustvari (prej je tiho dobila tip druge predloge) */
function tipUvoza(P, t) {
  if (t.tipNeznan && (t.tipIme || P.predloge.some(x => x.tip === t.tip))) t.tip = novTip(P, t.tipIme || t.naziv.replace(/^.*:\s*/, '').trim() || 'Predloga');
  delete t.tipIme; delete t.tipNeznan; return t.tip;
}
async function applyImportedTpl(t, fileName) {
  if (!t.naziv) t.naziv = (fileName || 'Uvožena predloga').replace(/\.xlsx$/i, '');
  if (!t.postavke.length) return toast('V Excelu ni nobene točke.');
  const ex = S.proj.predloge.find(x => x.naziv.trim().toLowerCase() === t.naziv.trim().toLowerCase());
  if (ex) {
    t.postavke = poveziUvoz(ex.postavke, t.postavke);   /* iste točke obdržijo ključ */
    const oldMap = {}; ex.postavke.forEach(p => oldMap[p.st] = p);
    const newSt = new Set(t.postavke.map(p => p.st));
    const add = t.postavke.filter(p => !oldMap[p.st]).length, del = ex.postavke.filter(p => !newSt.has(p.st)).length;
    const chg = t.postavke.filter(p => oldMap[p.st] && postSig([oldMap[p.st]]) !== postSig([p])).length;
    const a = await choose(`Predloga »${ex.naziv}« že obstaja.\nSpremembe: +${add} novih, −${del} odstranjenih, ${chg} spremenjenih točk.${(n => n ? `\nDodajo se tudi ${skomN(n)}.` : '')(skomNovi(S.proj, ex.tip, t.skom).length)}`, ['Zamenjaj obstoječo (nova verzija)', 'Dodaj kot novo predlogo']);
    if (a === null) return;
    if (a === 0) {
      if (!await smemUvoziti(S.proj, ex, t.postavke)) return;
      const stare = ex.postavke;
      Object.assign(ex, { tip: t.tipNeznan ? ex.tip : t.tip, uvod: t.uvod || ex.uvod, postavke: t.postavke, verzija: ex.verzija + 1 });
      skomNaDrugo(S.proj, ex, stare);
      const skD = dodajSkom(S.proj, ex, t.skom);
      await saveProj(); if (skD) await skomApplyProject(S.proj); toast('Predloga posodobljena (v' + ex.verzija + ')' + (skD ? ', dodano: ' + skomN(skD) : '') + '.'); await ponudiUskladitev(S.proj, ex); return renderProj('predloge');
    }
    t.naziv += ' (uvoz)';
  }
  urediDrugo(t.postavke); tipUvoza(S.proj, t);
  S.proj.predloge.push({ id: 't_' + uid(), tip: t.tip, naziv: t.naziv, verzija: 1, uvod: t.uvod || window.QI_DEFAULTS.predloge[0].uvod, postavke: t.postavke });
  if (dodajSkom(S.proj, t, t.skom)) await skomApplyProject(S.proj);
  await saveProj(); toast('Predloga »' + t.naziv + '« uvožena (' + sklon(t.postavke.length, 'točka', 'točki', 'točke', 'točk') + ').', 3500);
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
  const b64 = await tplToXlsx(Object.assign(clone(T), { postavke: zBesedilom(T) }));
  await shareFile(b64ToBlob(b64, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'), xlsxName(T));
}

function b64ToBlob(b64, mime) { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type: mime }); }
/* shranjevanje datoteke: v Claude predogledu prek »downloads«, na napravi okno »Deli« (Shrani v Datoteke),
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

async function tplSkom() { if (await sure('Zapustim urejanje predloge brez shranjevanja?', 'Naprej')) renderSkomTpl(T.tip); }
