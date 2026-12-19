'use strict';
/* ================================================================ projekt kot ZIP ali mapa
   <Projekt>/Projekt.xlsx, Tlorisi/, Predloge/, Cone/Cone.xlsx,
   Pregledi/<cona prvi>/pregled.json + Fotografije/ + zapisnik PDF,
   _aplikacija/projekt.json (natančni podatki z ID-ji in časovnimi žigi)
   Uvoz: izbereš zip ali mapo. Če projekt z istim imenom obstaja → »Združi« (obvelja novejša sprememba). */

/* ---------------- časovni žigi sprememb projekta (cone, etaže, predloge, podatki) */
function projKeys(P) {
  const m = { h: JSON.stringify({ nast: P.nast, podpisniki: P.podpisniki, tipi: P.tipi }), f: JSON.stringify(P.faze || []) };
  P.etaze.forEach(e => m['e.' + e.id] = JSON.stringify({ ime: e.ime, nad: e.nad || '' }));
  P.cone.forEach(c => m['z.' + c.id] = JSON.stringify({ ime: c.ime, tip: c.tip, naziv: c.naziv || '', etaza: c.etaza, pts: c.pts }));
  (P.skom || []).forEach(k => m['k.' + k.id] = JSON.stringify(k));
  P.predloge.forEach(t => m['t.' + t.id] = JSON.stringify({ tip: t.tip, naziv: t.naziv, uvod: t.uvod, postavke: t.postavke }));
  return m;
}
function stampProj(P) {
  const cur = projKeys(P), old = S.projSnap;
  if (old && S.projSnapId === P.id) {
    const now = Date.now(); P.ts = P.ts || {};
    for (const k in cur) if (cur[k] !== old[k]) P.ts[k] = now;
    for (const k in old) if (!(k in cur)) P.ts[k] = now;
  }
  S.projSnap = cur; S.projSnapId = P.id;
}
function snapProj(P) { S.projSnap = projKeys(P); S.projSnapId = P.id; }

/* ---------------- izvoz */
/* Velik projekt se razdeli na več samostojnih zipov (do ~190 MB), da telefon ne ostane brez pomnilnika.
   Vsak del ima projekt (tlorise, cone, predloge) in svoje preglede s fotografijami – lahko se uvozi sam ali vsi skupaj.
   Fotografije gredo v zip bajt za bajtom (brez ponovnega stiskanja, brez izgube kakovosti). */
const ZIP_PART_MAX = 190 * 1048576;
const zsize = d => d == null ? 0 : (d.byteLength != null ? d.byteLength : d.size != null ? d.size : d.length || 0);
async function pregZipFiles(r, P) {
  const dir = 'Pregledi/' + safeName(pregFolder(r)) + '/', out = [];
  const data = Object.assign(clone(r), { projekt: P.ime, fotoFiles: {} });
  delete data.merged;
  for (const n of r.opombe) for (let j = 0; j < n.foto.length; j++) {
    const f = n.foto[j], s = await imgRaw(f.a); if (!s) continue;
    loading(true, `${r.cona}: fotografija ${n.oznaka} …`);
    const fn = 'Fotografije/' + safeName(`${n.oznaka}_${n.st}_${j + 1}_${f.a.slice(-4)}`) + '.jpg';
    out.push([dir + fn, dataUrlBytes(s)]); data.fotoFiles[f.a] = fn;
  }
  for (const who in (r.podpisi || {})) { const s = await imgRaw(r.podpisi[who]); if (!s) continue; const fn = 'Podpisi/' + safeName(who) + '.jpg'; out.push([dir + fn, dataUrlBytes(s)]); data.fotoFiles[r.podpisi[who]] = fn; }
  out.push([dir + 'pregled.json', JSON.stringify(data, null, 1)]);
  if (r.stanje === 'Zaključeno') {
    loading(true, `${r.cona}: PDF zapisnik …`);
    const kp = S.preg, kj = S.proj; S.preg = r; S.proj = P;
    try { out.push([dir + pdfName(r), await buildPdf(r)]); } finally { S.preg = kp; S.proj = kj; }
  }
  return out;
}
async function exportZip() {
  const P = S.proj;
  await saveProj(P);
  const root = safeName(P.ime) + '/', base = safeName(`${P.ime} ${today()}`);
  let def, common;
  try {
    common = await run(async () => {
      const out = [], keep = S.proj; S.proj = P;
      try {
        def = projectDef(P, e => 'Tlorisi/' + safeName(pad2n(P.etaze.indexOf(e)) + ' ' + e.ime) + '.jpg');
        def.verzija = 2; def.ts = P.ts || {};
        for (const e of P.etaze) { loading(true, 'Tloris ' + e.ime + ' …'); const s = await imgRaw(e.img); if (s) out.push([def.etaze.find(x => x.id === e.id).file, dataUrlBytes(s)]); }
        out.push(['Projekt.xlsx', await projToXlsx(P), { base64: true }]);
        for (const t of P.predloge) out.push(['Predloge/' + safeName('Predloga ' + t.naziv) + '.xlsx', await tplToXlsx(t), { base64: true }]);
        if (P.cone.length) out.push(['Cone/Cone.xlsx', await zonesToXlsx(), { base64: true }]);
      } finally { S.proj = keep; }
      return out;
    }, 'Pripravljam zip …');
  } catch (e) { return; }
  const list = await pregledi(P.id);
  let idx = 0, part = 0, allOk = true, totalMB = 0;
  while (true) {
    part++;
    let res;
    try {
      res = await run(async () => {
        const z = new JSZip(); let size = 0, i = idx, nPreg = 0;
        for (const [p, d, o] of common) { z.file(root + p, d, o); size += zsize(d); }
        for (; i < list.length; i++) {
          const files = await pregZipFiles(list[i], P); imgTrim();
          const sz = files.reduce((a, f) => a + zsize(f[1]), 0);
          if (nPreg && size + sz > ZIP_PART_MAX) break;      // ta pregled gre v naslednji del
          for (const [p, d] of files) z.file(root + p, d);
          size += sz; nPreg++;
        }
        const more = i < list.length;
        z.file(root + '_aplikacija/projekt.json', JSON.stringify(def));
        z.file(root + '_aplikacija/del.json', JSON.stringify({ del: part, zadnji: !more, pregledov: nPreg }));
        z.file(root + 'PREBERI.txt', 'Projekt aplikacije QI pregledi.\n\nV aplikaciji: »Uvozi projekt« in izberi ta zip.\nČe projekt na napravi že obstaja, izberi »Združi« – za vsako cono, predlogo, točko in opombo obvelja zadnja sprememba.\n\nExcel datoteke (Projekt, Predloge, Cone) lahko urejaš in jih ponovno uvoziš.\nOpis zgradbe: https://github.com/ZvsX45-hTbsk-non-responsive/ResponsiveAPP/blob/main/FORMAT.md\n' + (part > 1 || more ? '\nTa projekt je razdeljen na več delov (zip). Pri uvozu izberi vse dele hkrati ali enega za drugim – vsak del je samostojen.\n' : ''));
        loading(true, part > 1 || more ? `Pakiram del ${part} …` : 'Pakiram …');
        const blob = await z.generateAsync({ type: 'blob', mimeType: 'application/zip', compression: 'STORE', streamFiles: true },
          m => loading(true, `Pakiram${part > 1 || more ? ' del ' + part : ''} … ${Math.round(m.percent)} %`));
        return { blob, next: i, more };
      }, part > 1 ? `Pripravljam del ${part} …` : 'Pripravljam zip …');
    } catch (e) { allOk = false; break; }
    const multi = part > 1 || res.more;
    const name = multi ? `${base} del ${part}.zip` : `${base}.zip`;
    const mb = (res.blob.size / 1048576).toFixed(1); totalMB += +mb;
    const msg = multi
      ? `Projekt »${P.ime}« – del ${part} je pripravljen (${mb} MB).` + (res.more ? '\nPo shranjevanju pripravim naslednji del.' : '\nTo je zadnji del.')
      : `Projekt »${P.ime}« je pripravljen (${mb} MB).`;
    const ok = await shareFile(res.blob, name, msg);
    res.blob = null;
    if (!ok) { allOk = false; if (multi) toast(`Del ${part} ni bil shranjen – izvoz prekinjen. Poskusi znova.`, 7000); break; }
    idx = res.next;
    if (!res.more) break;
  }
  imgTrim();
  if (allOk) {
    for (const r of await pregledi(P.id)) if (r.dirty) { r.dirty = false; await DB.put('preg', r.id, r); }
    P.lastExport = Date.now(); P.dirty = false; await DB.put('proj', P.id, P);
    if (S.view === 'proj') renderProj(S.tab);
    toast(part > 1 ? `Projekt izvožen v ${part} delih (${totalMB.toFixed(0)} MB).` : 'Projekt izvožen.', 4000);
  }
}

/* ---------------- vhod: zip ali mapa → seznam datotek {path, name, get()} */
async function entriesFromZip(file) {
  const z = await JSZip.loadAsync(file), out = [];
  z.forEach((p, f) => { if (!f.dir && !/(^|\/)(__MACOSX|\.)/.test(p)) out.push({ path: p, get: () => f.async('arraybuffer') }); });
  return stripRoot(out);
}
function entriesFromFiles(files) {
  return stripRoot([...files].filter(f => !/(^|\/)\./.test(f.webkitRelativePath || f.name))
    .map(f => ({ path: f.webkitRelativePath || f.name, get: () => f.arrayBuffer() })));
}
function stripRoot(list) {
  // odstrani skupno zgornjo mapo (npr. »Projekt/«), dokler ni najden projekt
  for (let i = 0; i < 3; i++) {
    const top = new Set(list.map(e => e.path.split('/')[0]));
    if (top.size !== 1 || list.some(e => !e.path.includes('/'))) break;
    const t = [...top][0];
    if (/^(Tlorisi|Predloge|Cone|Pregledi|_aplikacija|tlorisi|slike)$/.test(t)) break;
    list.forEach(e => { e.root = (e.root || '') + t + '/'; e.path = e.path.slice(t.length + 1); });
  }
  list.forEach(e => e.name = e.path.split('/').pop());
  return list.sort((a, b) => a.path.localeCompare(b.path, 'sl', { numeric: true }));
}
const txt = async e => new TextDecoder().decode(await e.get());

/* ---------------- gumbi */
/* en ali več zipov (deli velikega izvoza »… del 1.zip«, »… del 2.zip«) – uvozijo se po vrsti, en naenkrat */
async function openZipInput(input, target) {
  const fs = [...(input.files || [])].sort((a, b) => a.name.localeCompare(b.name, 'sl', { numeric: true })); input.value = '';
  if (!fs.length) return;
  S.zipBatch = fs.length > 1 ? { i: 0, n: fs.length, st: 0, nNew: 0, nUpd: 0, pid: null } : null;
  try {
    for (let i = 0; i < fs.length; i++) {
      const f = fs[i]; let ents;
      if (S.zipBatch) S.zipBatch.i = i;
      try { ents = await run(() => entriesFromZip(f), fs.length > 1 ? `Berem del ${i + 1} od ${fs.length} …` : 'Berem zip …'); }
      catch (e) { return toast(`${f.name}: to ni veljaven zip – ${errMsg(e)}` + (i ? `\nDeli 1–${i} so že uvoženi; uvozi preostale.` : ''), 8000); }
      const ok = await openEntries(ents, target, f.name.replace(/(\s+del\s+\d+)?\.zip$/i, ''));
      ents = null; imgTrim();
      if (!ok) { if (i) toast(`Uvoz se je ustavil pri ${f.name}. Deli 1–${i} so uvoženi; ponovno izberi preostale.`, 8000); return; }
      if (S.zipBatch && S.zipBatch.pid) target = S.zipBatch.pid;
    }
  } finally { S.zipBatch = null; }
}
async function openFolderInput(input, target) {
  const files = [...(input.files || [])]; input.value = '';
  if (!files.length) return;
  if (files.length === 1 && /\.zip$/i.test(files[0].name)) { const ents = await run(() => entriesFromZip(files[0]), 'Berem zip …'); return openEntries(ents, target, files[0].name.replace(/\.zip$/i, '')); }
  const ents = entriesFromFiles(files);
  await openEntries(ents, target, (ents[0] && ents[0].root || '').replace(/\/$/, ''));
}

async function openEntries(ents, target, guessName) {
  try {
    const pj = ents.find(e => e.path === '_aplikacija/projekt.json') || ents.find(e => e.path === 'projekt.json');
    if (pj) {
      const def = JSON.parse(await txt(pj));
      if (def.format !== 'qi-projekt') throw new Error('To ni projekt aplikacije QI pregledi.');
      await importDef(def, ents, target); return true;
    }
    // samo mapa z Excel datotekami in tlorisi (pripravljena ročno)
    const items = ents.filter(e => !/^_aplikacija\//.test(e.path)).map(e => ({ name: e.name, mime: '', get: /pregled\.json$/i.test(e.name) ? () => withPhotos(e, ents) : e.get }));
    if (!items.some(i => isPlanFile(i.name) || isXlsx(i.name) || /\.json$/i.test(i.name))) throw new Error('V izbiri ni tlorisov, Excel datotek ali pregledov.');
    let P = target ? await DB.get('proj', target) : null;
    if (!P) {
      let ime = '';
      for (const it of items.filter(i => isXlsx(i.name))) { try { const rows = await xlsxRows(await it.get()); if (isProjRows(rows)) { ime = rowsToProj(rows).ime || ''; break; } } catch (e) {} }
      ime = ime || guessName || await ask('Ime projekta:', '');
      if (!ime) return;
      const ex = S.projects.find(p => nrm(p.ime) === nrm(ime));
      if (ex && await askMerge(ime)) P = await DB.get('proj', ex.id);
      else return runImport(emptyProject(ex ? ime + ' (2)' : ime), items, true);
    }
    await runImport(P, items, false);
    return true;
  } catch (e) { if (e && e.message === 'preklicano') return false; toast('Uvoz ni uspel: ' + errMsg(e), 7000); return false; }
}
async function withPhotos(e, ents) {
  const j = JSON.parse(await txt(e)), dir = e.path.replace(/[^/]*$/, '');
  j.fotoData = j.fotoData || {};
  for (const id in (j.fotoFiles || {})) {
    const f = ents.find(x => x.path === dir + j.fotoFiles[id]);
    if (f && !j.fotoData[id]) j.fotoData[id] = b64ofBuf(await f.get());
  }
  return new TextEncoder().encode(JSON.stringify(j)).buffer;
}
function b64ofBuf(buf) { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(s); }
async function askMerge(ime) {
  const a = await choose(`Projekt »${ime}« že obstaja na tej napravi.`, ['Združi (obvelja zadnja sprememba)', 'Uvozi kot nov projekt']);
  if (a === null) throw new Error('preklicano');
  return a === 0;
}

/* ---------------- uvoz natančnega opisa projekta (iz izvoza aplikacije) */
async function importDef(def, ents, target) {
  const get = p => ents.find(e => e.path === p);
  const getPlan = async e => { const f = get(e.file) || get('tlorisi/' + e.file.split('/').pop()); if (!f) throw new Error('Manjka tloris ' + e.file); return 'data:image/jpeg;base64,' + b64ofBuf(await f.get()); };
  // pregledi: nov format (Pregledi/*/pregled.json) ali star (pregledi.json + slike/)
  let pregs = [];
  for (const e of ents.filter(e => /^Pregledi\/.+\/pregled\.json$/.test(e.path))) { const j = JSON.parse(await txt(e)); Object.defineProperty(j, '_load', { value: () => withPhotos(e, ents), enumerable: false }); pregs.push(j); }
  const old = get('pregledi.json');
  if (old) {
    pregs = JSON.parse(await txt(old));
    for (const r of pregs) { r.fotoData = {}; for (const n of r.opombe) for (const f of n.foto) for (const id of [f.a, f.o]) { const x = get('slike/' + id + '.jpg'); if (x && !r.fotoData[id]) r.fotoData[id] = b64ofBuf(await x.get()); } }
  }
  let L = target ? await DB.get('proj', target) : (await DB.get('proj', def.id)) || null;
  if (!L) { const ex = S.projects.find(p => nrm(p.ime) === nrm(def.ime)); if (ex) L = await DB.get('proj', ex.id); }
  if (L && !target && !await askMerge(L.ime).catch(() => null)) { if (L === null) return; def = Object.assign({}, def, { id: 'p_' + uid(), ime: def.ime + ' (2)' }); L = null; }
  if (!L) {
    const P = await run(() => buildProjectFromDef(def, getPlan, { ts: def.ts || {}, dirty: false }), 'Uvažam projekt …');
    await DB.put('proj', P.id, P);
    const res = await run(() => applyRemotePregs(P, pregs), 'Uvažam preglede …');
    await skomApplyProject(P);
    await loadProjects();
    const B = S.zipBatch;
    if (B) { B.pid = P.id; B.nNew += res.nNew; B.nUpd += res.nUpd; if (B.i < B.n - 1) return true; res.nNew = B.nNew; }
    await dialog(`Projekt »${P.ime}« je na tej napravi.\n\n• etaž: ${P.etaze.length}\n• con: ${P.cone.length}\n• predlog: ${P.predloge.length}\n• pregledov: ${res.nNew}` + (B ? `\n\nUvoženih delov: ${B.n}` : ''), { ok: 'V redu' });
    return openProject(P.id, P.cone.length ? 'pregledi' : 'tlorisi');
  }
  const st = await run(() => mergeProjDef(L, def, getPlan), 'Združujem projekt …');
  const res = await run(() => applyRemotePregs(L, pregs), 'Združujem preglede …');
  await skomApplyProject(await DB.get('proj', L.id) || L);
  await loadProjects();
  const B = S.zipBatch;
  if (B) { B.pid = L.id; B.st += st.n; B.nNew += res.nNew; B.nUpd += res.nUpd; if (B.i < B.n - 1) return true; st.n = B.st; res.nNew = B.nNew; res.nUpd = B.nUpd; }
  const ch = st.n + res.nNew + res.nUpd;
  await dialog(ch ? `Projekt »${L.ime}« združen. Obveljale so zadnje spremembe.\n\n• spremembe projekta (etaže, cone, predloge): ${st.n}\n• pregledov novih: ${res.nNew}\n• pregledov posodobljenih: ${res.nUpd}`
    : `Ni novosti – projekt »${L.ime}« je že posodobljen.`, { ok: 'V redu' });
  openProject(L.id, S.tab || 'pregledi');
}

async function mergeProjDef(L, def, getPlan) {
  const LT = L.ts || {}, RT = def.ts || {};
  const tl = k => LT[k] || 0, tr = k => RT[k] || 0;
  let n = 0;
  // etaže: po ID ali imenu
  const emap = {};
  for (const e of def.etaze) {
    const loc = L.etaze.find(x => x.id === e.id) || L.etaze.find(x => nrm(x.ime) === nrm(e.ime));
    if (loc) { emap[e.id] = loc.id; if (loc.id === e.id && tr('e.' + e.id) > tl('e.' + e.id) && (loc.ime !== e.ime || (loc.nad || '') !== (e.nad || ''))) { loc.ime = e.ime; loc.nad = e.nad || ''; n++; } continue; }
    if (tl('e.' + e.id) > tr('e.' + e.id)) continue;   // pri meni izbrisana kasneje
    loading(true, 'Tloris ' + e.ime + ' …');
    const img = await imgPut(await getPlan(e), 'plan_' + e.id);
    L.etaze.push({ id: e.id, ime: e.ime, nad: e.nad || '', w: e.w, h: e.h, img }); emap[e.id] = e.id; n++;
  }
  // podatki projekta
  if (def.faze && def.faze.length && tr('f') > tl('f') && JSON.stringify(def.faze) !== JSON.stringify(L.faze || [])) { L.faze = clone(def.faze); n++; }
  if (tr('h') > tl('h')) { const h = JSON.stringify({ nast: def.nast, podpisniki: def.podpisniki, tipi: def.tipi }); if (h !== JSON.stringify({ nast: L.nast, podpisniki: L.podpisniki, tipi: L.tipi })) { Object.assign(L, { nast: def.nast, podpisniki: def.podpisniki, tipi: def.tipi }); n++; } }
  // cone in predloge
  const keep = S.proj; S.proj = L;
  try {
    const ids = new Set([...def.cone.map(c => c.id), ...Object.keys(RT).filter(k => k.startsWith('z.')).map(k => k.slice(2))]);
    for (const id of ids) {
      const k = 'z.' + id, rc = def.cone.find(c => c.id === id), lc = L.cone.find(c => c.id === id);
      if (rc) rc.etaza = emap[rc.etaza] || rc.etaza;
      if (rc && !lc) { if (tl(k) > tr(k) || !L.etaze.some(e => e.id === rc.etaza)) continue; if (L.cone.some(c => c.ime === rc.ime)) continue; const z = clone(rc); loading(true, 'Cona ' + z.ime + ' …'); z.crop = await makeCrop(z); L.cone.push(z); n++; }
      else if (lc && tr(k) > tl(k)) {
        if (!rc) { L.cone = L.cone.filter(c => c !== lc); n++; }
        else if (JSON.stringify([lc.ime, lc.tip, lc.naziv || '', lc.etaza, lc.pts]) !== JSON.stringify([rc.ime, rc.tip, rc.naziv || '', rc.etaza, rc.pts])) {
          const shape = JSON.stringify(lc.pts) !== JSON.stringify(rc.pts) || lc.etaza !== rc.etaza;
          if (lc.ime !== rc.ime) for (const r of await pregledi(L.id)) if (r.cona === lc.ime) { r.cona = rc.ime; await DB.put('preg', r.id, r); }
          Object.assign(lc, { ime: rc.ime, tip: rc.tip, naziv: rc.naziv, etaza: rc.etaza, pts: rc.pts });
          if (shape) lc.crop = await makeCrop(lc);
          n++;
        }
      }
    }
    const tids = new Set([...def.predloge.map(t => t.id), ...Object.keys(RT).filter(k => k.startsWith('t.')).map(k => k.slice(2))]);
    for (const id of tids) {
      const k = 't.' + id, rt = def.predloge.find(t => t.id === id), lt = L.predloge.find(t => t.id === id);
      if (rt && !lt) { if (tl(k) > tr(k)) continue; const same = L.predloge.find(t => nrm(t.naziv) === nrm(rt.naziv)); if (same && JSON.stringify(same.postavke) === JSON.stringify(rt.postavke)) continue; L.predloge.push(clone(rt)); n++; }
      else if (lt && tr(k) > tl(k)) {
        if (!rt) { L.predloge = L.predloge.filter(t => t !== lt); n++; }
        else if (JSON.stringify(lt) !== JSON.stringify(rt)) { Object.assign(lt, clone(rt)); n++; }
      }
    }
    /* splošni komentarji */
    L.skom = L.skom || [];
    const kids = new Set([...(def.skom || []).map(k => k.id), ...Object.keys(RT).filter(k => k.startsWith('k.')).map(k => k.slice(2))]);
    for (const id of kids) {
      const key = 'k.' + id, rk = (def.skom || []).find(k => k.id === id), lk = L.skom.find(k => k.id === id);
      if (rk && !lk) { if (tl(key) <= tr(key)) { L.skom.push(clone(rk)); n++; } }
      else if (lk && tr(key) > tl(key)) { if (!rk) L.skom = L.skom.filter(k => k !== lk); else Object.assign(lk, clone(rk)); n++; }
    }
  } finally { S.proj = keep; }
  L.ts = Object.assign({}, LT);
  for (const k in RT) if (RT[k] > (L.ts[k] || 0)) L.ts[k] = RT[k];
  L.updated = nowStr();
  await DB.put('proj', L.id, L);
  if (S.projSnapId === L.id) snapProj(L);
  return { n };
}
