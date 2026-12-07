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
async function exportZip() {
  const P = S.proj;
  await saveProj(P);
  const blob = await run(async () => {
    const z = new JSZip(), root = safeName(P.ime) + '/';
    const keep = S.proj, keepPreg = S.preg; S.proj = P;
    const def = projectDef(P, e => 'Tlorisi/' + safeName(pad2n(P.etaze.indexOf(e)) + ' ' + e.ime) + '.jpg');
    def.verzija = 2; def.ts = P.ts || {};
    for (const e of P.etaze) { loading(true, 'Tloris ' + e.ime + ' …'); z.file(root + def.etaze.find(x => x.id === e.id).file, b64of(await imgGet(e.img)), { base64: true }); }
    z.file(root + 'Projekt.xlsx', await projToXlsx(P), { base64: true });
    for (const t of P.predloge) z.file(root + 'Predloge/' + safeName('Predloga ' + t.naziv) + '.xlsx', await tplToXlsx(t), { base64: true });
    if (P.cone.length) z.file(root + 'Cone/Cone.xlsx', await zonesToXlsx(), { base64: true });
    const list = await pregledi(P.id);
    for (const r of list) {
      const dir = root + 'Pregledi/' + safeName(pregFolder(r)) + '/';
      const data = Object.assign(clone(r), { projekt: P.ime, fotoFiles: {} });
      delete data.merged;
      for (const n of r.opombe) for (let j = 0; j < n.foto.length; j++) {
        const f = n.foto[j], s = await imgGet(f.a); if (!s) continue;
        loading(true, `${r.cona}: fotografija ${n.oznaka} …`);
        const fn = 'Fotografije/' + safeName(`${n.oznaka}_${n.st}_${j + 1}_${f.a.slice(-4)}`) + '.jpg';
        z.file(dir + fn, b64of(s), { base64: true }); data.fotoFiles[f.a] = fn;
      }
      for (const who in (r.podpisi || {})) { const s = await imgGet(r.podpisi[who]); if (!s) continue; const fn = 'Podpisi/' + safeName(who) + '.jpg'; z.file(dir + fn, b64of(s), { base64: true }); data.fotoFiles[r.podpisi[who]] = fn; }
      z.file(dir + 'pregled.json', JSON.stringify(data, null, 1));
      if (r.stanje === 'Zaključeno') { loading(true, `${r.cona}: PDF zapisnik …`); S.preg = r; z.file(dir + pdfName(r), await buildPdf(r)); }
    }
    S.preg = keepPreg; S.proj = keep;
    z.file(root + '_aplikacija/projekt.json', JSON.stringify(def));
    z.file(root + 'PREBERI.txt', 'Projekt aplikacije QI pregledi.\n\nV aplikaciji: »Uvozi projekt« in izberi ta zip.\nČe projekt na napravi že obstaja, izberi »Združi« – za vsako cono, predlogo, točko in opombo obvelja zadnja sprememba.\n\nExcel datoteke (Projekt, Predloge, Cone) lahko urejaš in jih ponovno uvoziš.\nOpis zgradbe: https://github.com/ZvsX45-hTbsk-non-responsive/ResponsiveAPP/blob/main/FORMAT.md\n');
    loading(true, 'Pakiram …');
    return z.generateAsync({ type: 'blob', mimeType: 'application/zip' });
  }, 'Pripravljam zip …');
  const ok = await shareFile(blob, safeName(`${P.ime} ${today()}`) + '.zip', `Projekt »${P.ime}« je pripravljen (${(blob.size / 1048576).toFixed(1)} MB).`);
  if (ok) {
    for (const r of await pregledi(P.id)) if (r.dirty) { r.dirty = false; await DB.put('preg', r.id, r); }
    P.lastExport = Date.now(); P.dirty = false; await DB.put('proj', P.id, P);
    if (S.view === 'proj') renderProj(S.tab); toast('Projekt izvožen.', 3000); }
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
async function openZipInput(input, target) {
  const f = input.files && input.files[0]; input.value = '';
  if (!f) return;
  let ents;
  try { ents = await run(() => entriesFromZip(f), 'Berem zip …'); } catch (e) { return toast('To ni veljaven zip: ' + errMsg(e), 6000); }
  await openEntries(ents, target, f.name.replace(/\.zip$/i, ''));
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
      return await importDef(def, ents, target);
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
  } catch (e) { if (e && e.message === 'preklicano') return; toast('Uvoz ni uspel: ' + errMsg(e), 7000); }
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
  for (const e of ents.filter(e => /^Pregledi\/.+\/pregled\.json$/.test(e.path))) pregs.push(JSON.parse(new TextDecoder().decode(await withPhotos(e, ents))));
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
    await dialog(`Projekt »${P.ime}« je na tej napravi.\n\n• etaž: ${P.etaze.length}\n• con: ${P.cone.length}\n• predlog: ${P.predloge.length}\n• pregledov: ${res.nNew}`, { ok: 'V redu' });
    return openProject(P.id, P.cone.length ? 'pregledi' : 'tlorisi');
  }
  const st = await run(() => mergeProjDef(L, def, getPlan), 'Združujem projekt …');
  const res = await run(() => applyRemotePregs(L, pregs), 'Združujem preglede …');
  await skomApplyProject(await DB.get('proj', L.id) || L);
  await loadProjects();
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
