'use strict';
/* ================================================================ projekt kot ZIP ali mapa
   <Projekt>/Projekt.xlsx, Tlorisi/, Predloge/, Cone/Cone.xlsx,
   Pregledi/<cona prvi>/pregled.json + Fotografije/ + zapisnik PDF,
   _aplikacija/projekt.json (natančni podatki z ID-ji in časovnimi žigi)
   Uvoz: izbereš zip ali mapo. Če projekt z istim imenom obstaja → »Združi« (obvelja novejša sprememba). */

/* ---------------- časovni žigi sprememb projekta (cone, etaže, predloge, podatki) */
/* podatki projekta, tipi con in faze imajo vsak svoj žig (g. polje, i. tip, v. faza), da dve napravi ne povozita druga druge.
   Skupna žiga h in f ostaneta zaradi starejših različic aplikacije. n = kratko ime projekta, r.<id> = izbrisan seznam. */
function projDeli(P) {
  const m = {}, faze = fazeP(P);
  for (const k in (P.nast || {})) m['g.' + k] = JSON.stringify(P.nast[k] || '');
  m['g.podpisniki'] = JSON.stringify(P.podpisniki); P.tipi.forEach(t => m['i.' + t.tip] = JSON.stringify(t.naziv || '')); m.i_red = JSON.stringify(P.tipi.map(t => t.tip));
  faze.forEach(f => m['v.' + f.id] = JSON.stringify(f)); m.v_red = JSON.stringify(faze.map(f => f.id));
  return m;
}
const projSk = k => /^[gi][._]/.test(k) ? 'h' : /^v[._]/.test(k) ? 'f' : '';
/* čas dela projekta; če ga je spreminjala starejša različica (skupni žig novejši od vseh delov), velja skupni */
function projCasi(T, sk) {
  const L = Object.keys(T).filter(k => projSk(k) === sk), mx = Math.max(0, ...L.map(k => T[k])), cel = !L.length || (T[sk] || 0) > mx;
  return k => cel ? T[sk] || 0 : T[k] || 0;
}
/* združi seznam z ključi (tipi, faze): dodano z obeh naprav ostane; izbriše se le, kar je bilo izrecno izbrisano in ni v rabi */
function zdruziSeznam(A, B, id, pf, red, ta, tb, TA, TB, vRabi) {
  const M = L => new Map(L.map(x => [id(x), x])), a = M(A), b = M(B), out = new Map();
  for (const k of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(k), y = b.get(k), z = pf + k;
    if (x && y) out.set(k, tb(z) > ta(z) ? y : x);
    else if (x ? (TB[z] || 0) > ta(z) && !vRabi(k) : (TA[z] || 0) > tb(z) && !vRabi(k)) continue;
    else out.set(k, x || y);
  }
  const nov = tb(red) > ta(red), O = (nov ? B : A).map(id).filter(k => out.has(k)), D = (nov ? A : B).map(id);
  D.forEach((k, i) => { if (!out.has(k) || O.includes(k)) return; let j = -1; for (let q = i - 1; q >= 0 && j < 0; q--) j = O.indexOf(D[q]); O.splice(j + 1, 0, k); });
  return O.map(k => clone(out.get(k)));
}
async function zdruziPodatke(L, def, pregs, zigi) {
  const LT = L.ts || {}, RT = def.ts || {}, J = x => JSON.stringify(x), D = { nast: def.nast || {}, podpisniki: def.podpisniki, tipi: def.tipi || [], faze: def.faze || [] };
  const h1 = projCasi(LT, 'h'), h2 = projCasi(RT, 'h'), f1 = projCasi(LT, 'f'), f2 = projCasi(RT, 'f'), prej = J([L.nast, L.podpisniki, L.tipi, fazeP(L), L.ime]), sez = (await pregledi(L.id)).concat(pregs || []);
  for (const k of Object.keys(D.nast)) if (h2('g.' + k) > h1('g.' + k)) L.nast[k] = D.nast[k];
  if ((D.podpisniki || []).length && h2('g.podpisniki') > h1('g.podpisniki')) L.podpisniki = clone(D.podpisniki);
  const tipi = new Set([...L.cone, ...def.cone, ...L.predloge, ...def.predloge, ...sez].map(x => x.tip)), faze = new Set(sez.map(fazaId));
  L.tipi = zdruziSeznam(L.tipi, D.tipi, t => t.tip, 'i.', 'i_red', h1, h2, LT, RT, k => tipi.has(k));
  if (D.faze.length) L.faze = zdruziSeznam(fazeP(L), D.faze, f => f.id, 'v.', 'v_red', f1, f2, LT, RT, k => faze.has(k));
  if (def.id === L.id && def.ime && (RT.n || 0) > (LT.n || 0) && !S.projects.some(p => p.id !== L.id && nrm(p.ime) === nrm(def.ime))) L.ime = def.ime;
  for (const k of new Set([...Object.keys(projDeli(L)), ...Object.keys(LT), ...Object.keys(RT)])) { const s = projSk(k); if (!s) continue; const c = s === 'h' ? Math.max(h1(k), h2(k)) : Math.max(f1(k), f2(k)), t = Math.max(LT[k] || 0, RT[k] || 0, c); if (t) zigi[k] = t; }
  return J([L.nast, L.podpisniki, L.tipi, L.faze, L.ime]) !== prej;
}
/* zapiše samo našteta polja projekta: spremembe iz drugega zavihka ostanejo */
async function projPolja(P, polja) {
  Object.assign(P, polja);
  await DB.spremeni('proj', P.id, d => !d || d._v === P._v ? P : Object.assign(d, clone(polja)));
}
function projKeys(P) {
  const m = { ...projDeli(P), n: JSON.stringify(P.ime), h: JSON.stringify({ nast: P.nast, podpisniki: P.podpisniki, tipi: P.tipi }), f: JSON.stringify(P.faze || []) };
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
    for (const s of ['h', 'f']) if (cur[s] !== old[s] && P.ts[s]) for (const k in Object.assign({}, old, cur)) if (projSk(k) === s && !P.ts[k]) P.ts[k] = P.ts[s];   /* nespremenjeni deli obdržijo dosedanji čas */
    for (const k in cur) if (cur[k] !== old[k]) P.ts[k] = now;
    for (const k in old) if (!(k in cur)) P.ts[k] = now;
  }
  S.projSnap = cur; S.projSnapId = P.id;
}
function snapProj(P) { S.projSnap = projKeys(P); S.projSnapId = P.id; }

/* ---------------- izvoz */
/* Izvoz v en zip: datoteke se zapisujejo sproti (na disk, kjer brskalnik to omogoča), v pomnilniku je vedno le ena.
   Fotografije gredo v zip bajt za bajtom (brez stiskanja, brez izgube kakovosti). Na koncu se zip prebere nazaj in preveri. */
async function pregZipFiles(r, P, mape) {
  let m = safeName(pregFolder(r)); if (mape) { if (mape.has(m.toLowerCase())) m += ' ' + r.id.slice(-6); mape.add(m.toLowerCase()); }   /* dva seznama z enakim imenom mape (A/1 in A:1) ne smeta v isto mapo */
  const dir = 'Pregledi/' + m + '/', out = [];
  const data = Object.assign(clone(r), { projekt: P.ime, fotoFiles: {}, fotoManj: [] });   /* fotoManj: že zmanjšane, ob uvozu zamenjajo večje */
  delete data.merged; delete data._v;
  for (const n of r.opombe) for (let j = 0; j < n.foto.length; j++) {
    const f = n.foto[j], s = await imgRaw(f.a); if (!s) continue;
    loading(true, `${r.cona}: fotografija ${n.oznaka} …`);
    const fn = 'Fotografije/' + safeName(`${n.oznaka}_${stOz(r, n.st)}_${j + 1}_${f.a.slice(-4)}`) + '.jpg';
    out.push([dir + fn, dataUrlBytes(s)]); data.fotoFiles[f.a] = fn; if (jeStisnjena(s)) data.fotoManj.push(f.a);
    /* neoznačen izvirnik: tudi na drugi napravi se dajo oznake urejati */
    const iz = f.o && f.o !== f.a && !data.fotoFiles[f.o] && await imgRaw(f.o); if (!iz) continue;
    const fi = 'Fotografije/Izvirniki/' + safeName(`${n.oznaka}_${j + 1}_${f.o.slice(-4)}`) + '.jpg';
    out.push([dir + fi, dataUrlBytes(iz)]); data.fotoFiles[f.o] = fi; if (jeStisnjena(iz)) data.fotoManj.push(f.o);
  }
  /* slike komentarjev, ločeno od fotografij napake */
  for (const n of r.opombe) for (let i = 0; i < komList(n).length; i++) for (let j = 0; j < (n.komentarji[i].foto || []).length; j++) {
    const f = n.komentarji[i].foto[j], s = await imgRaw(f.a); if (!s) continue;
    const fn = 'Fotografije/' + safeName(`${n.oznaka}_komentar ${i + 1}_${j + 1}_${f.a.slice(-4)}`) + '.jpg';
    out.push([dir + fn, dataUrlBytes(s)]); data.fotoFiles[f.a] = fn; if (jeStisnjena(s)) data.fotoManj.push(f.a);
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
  const P = S.proj, zak = await zakIzvoz(P); if (zak === undefined) return;
  if (!await stiskIzvoz(P)) return;
  await saveProj(P);
  const root = safeName(P.ime) + '/', jeZakl = zaklenjen(P), ime = safeName(`${P.ime} ${stampName()}`), name = `${ime} ${jeZakl ? 'zaklenjen' : 'odklenjen'}.zip`;
  await zipTmpClean();
  let file, file2 = null, ZW, DEF;
  try {
    file = await run(async () => {
      const sink = await zipSink(name), zw = new ZipWriter(sink);
      try {
        const keep = S.proj; S.proj = P; let def;
        try {
          def = projectDef(P, e => 'Tlorisi/' + safeName(pad2n(P.etaze.indexOf(e) + 1) + ' ' + e.ime) + '.jpg');
          def.verzija = 2; def.ts = P.ts || {};
          for (const e of P.etaze) { loading(true, 'Tloris ' + e.ime + ' …'); const s = await imgRaw(e.img); if (s) await zw.add(root + def.etaze.find(x => x.id === e.id).file, dataUrlBytes(s)); }
          await zw.add(root + 'Projekt.xlsx', await projToXlsx(P), { base64: true });
          for (const t of P.predloge) await zw.add(root + 'Predloge/' + safeName('Predloga ' + t.naziv) + '.xlsx', await tplToXlsx(t), { base64: true });
          if (P.cone.length) await zw.add(root + 'Cone/Cone.xlsx', await zonesToXlsx(), { base64: true });
        } finally { S.proj = keep; }
        const list = await pregledi(P.id), mape = new Set();
        for (let i = 0; i < list.length; i++) {
          const files = await pregZipFiles(list[i], P, mape); imgTrim();
          loading(true, `Zapisujem pregled ${i + 1} od ${list.length} …`);
          for (const [p, d] of files) await zw.add(root + p, d);
        }
        await zw.add(root + '_aplikacija/projekt.json', JSON.stringify(def));
        await zw.add(root + 'PREBERI.txt', 'Projekt aplikacije QI pregledi.\n\nV aplikaciji: »Uvozi projekt« in izberi ta zip.\nČe projekt na napravi že obstaja, izberi »Združi« – za vsako cono, predlogo, točko in opombo obvelja zadnja sprememba.\n\nExcel datoteke (Projekt, Predloge, Cone) lahko urejaš in jih ponovno uvoziš.\nOpis zgradbe: https://github.com/ZvsX45-hTbsk-non-responsive/ResponsiveAPP/blob/main/FORMAT.md\n');
        loading(true, 'Zaključujem zip …');
        await zw.finish(); ZW = zw; DEF = def;
        const pr = x => loading(true, `Preverjam zip … ${Math.round(x * 100)} %`);
        pr(0);
        if (sink.verify) await sink.verify(zw.entries, pr);   /* na disku: preveri delavec */
        const f = await sink.file('application/zip');
        if (!sink.verify) await zipVerify(f, zw.entries, pr);
        if (zak && !jeZakl) { loading(true, 'Pripravljam zaklenjen zip …'); file2 = await zakZip(f, ZW, root, Object.assign({}, DEF, { zaklep: zak }), `${ime} zaklenjen.zip`); }
        return f;
      } catch (e) { await sink.abort(); throw e; }
    }, 'Pripravljam zip …');
  } catch (e) { imgTrim(); return; }
  imgTrim();
  const mb = `(${(file.size / 1048576).toFixed(1)} MB)`;
  const ok = await shareFile(file, name, file2 ? `1 od 2: ODKLENJEN zip ${mb}\n\nTvoja varnostna kopija. Shrani jo zase in je ne pošiljaj naprej.` : `Projekt »${P.ime}« je pripravljen in preverjen ${mb}.`);
  if (file2) await shareFile(file2, file2.name, `2 od 2: ZAKLENJEN zip ${mb}\n\nTa je za pošiljanje drugim. Brez gesla se dajo dodajati samo komentarji in slike.`);
  if (ok) {
    for (const r of await pregledi(P.id)) if (r.dirty) await DB.spremeni('preg', r.id, d => Object.assign(d || r, { dirty: false }));
    await projPolja(P, { lastExport: Date.now(), dirty: false });
    if (S.view === 'proj') renderProj(S.tab); toast(file2 ? 'Izvožena sta dva zipa: odklenjen zate in zaklenjen za pošiljanje.' : 'Projekt izvožen.', file2 ? 6000 : 3000);
  }
  setTimeout(() => zipTmpClean(), 120000);   // začasni zip na disku pobrišemo, ko ga deljenje ne potrebuje več
}

/* ---------------- vhod: zip ali mapa → seznam datotek {path, name, get()} */
/* bere samo kazalo; vsaka datoteka se prebere šele, ko je potrebna (z File.slice), s preverjanjem CRC */
async function entriesFromZip(file) {
  let out = [];
  try {
    for (const e of await zipReadDir(file)) if (!e.dir && !/(^|\/)(__MACOSX|\.)/.test(e.name)) out.push({ path: e.name, get: () => zipReadEntry(file, e) });
  } catch (err) {
    // nenavaden zip: rezervna pot prek JSZip (naloži cel zip)
    if (!file.size) throw new Error('datoteka je prazna.');
    let z; try { z = await JSZip.loadAsync(file); } catch (e) { console.warn(e); throw new Error(new Uint8Array(await file.slice(0, 2).arrayBuffer()).join() === '80,75' ? 'zip je nepopoln ali poškodovan. Prenesi ga znova.' : 'to ni zip datoteka.'); }
    out = [];
    z.forEach((p, f) => { if (!f.dir && !/(^|\/)(__MACOSX|\.)/.test(p)) out.push({ path: p, get: () => f.async('arraybuffer') }); });
  }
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
  S.zipBatch = fs.length > 1 ? { i: 0, n: fs.length, st: 0, nNew: 0, nUpd: 0, miss: [], pid: null } : null;
  try {
    for (let i = 0; i < fs.length; i++) {
      const f = fs[i]; let ents;
      if (S.zipBatch) S.zipBatch.i = i;
      try { ents = await run(() => entriesFromZip(f), fs.length > 1 ? `Berem del ${i + 1} od ${fs.length} …` : 'Berem zip …'); }
      catch (e) { return toast(`${f.name}: ${errMsg(e)}` + (i ? `\nDeli 1–${i} so že uvoženi; uvozi preostale.` : ''), 8000); }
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
      if (def.format !== 'qi-projekt' && def.format !== 'qi-dopolnitev') throw new Error('To ni projekt aplikacije QI pregledi.');
      await importDef(def, ents, target); return true;
    }
    // samo mapa z Excel datotekami in tlorisi (pripravljena ročno)
    const items = ents.filter(e => !/^_aplikacija\//.test(e.path)).map(e => ({ name: e.name, mime: '', get: JE_PREG.test(e.name) ? () => withPhotos(e, ents) : e.get }));
    if (!items.some(i => isPlanFile(i.name) || isXlsx(i.name) || /\.json$/i.test(i.name))) throw new Error('V izbiri ni tlorisov, Excel datotek ali pregledov.');
    if (ents.some(e => PREG_POT.test(e.path)) && !ents.some(e => /^_aplikacija\//.test(e.path))) toast('V zipu ni zapisa projekta (_aplikacija/projekt.json). Morda je nepopoln.', 6000);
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
/* do 6.13.1 sta se dva seznama z enakim imenom mape zapisala skupaj: drugi kot »pregled (2).json«, njegove datoteke z isto končnico */
const PREG_POT = /^Pregledi\/.+\/pregled( \(\d+\))?\.json$/, JE_PREG = /pregled( \(\d+\))?\.json$/i;
function zipDatoteka(e, pot, najdi) {
  const m = /\((\d+)\)\.json$/.exec(e.path), dir = e.path.replace(/[^/]*$/, '');
  for (let k = m ? +m[1] : 1; k > 1; k--) { const f = najdi(dir + String(pot).replace(/(\.[^./]*)?$/, x => ` (${k})` + x)); if (f) return f; }
  return najdi(dir + pot);
}
async function withPhotos(e, ents) {
  const j = JSON.parse(await txt(e));
  j.fotoData = j.fotoData || {};
  for (const id in (j.fotoFiles || {})) {
    const f = zipDatoteka(e, j.fotoFiles[id], p => ents.find(x => x.path === p));
    if (f && !j.fotoData[id]) j.fotoData[id] = b64ofBuf(await f.get());
  }
  return new TextEncoder().encode(JSON.stringify(j)).buffer;
}
/* fotografije pregleda iz zipa naravnost v shrambo, ena naenkrat (brez velikega JSON z vsemi fotografijami v pomnilniku) */
async function zipPhotosToDb(j, e, ents) {
  const ids = Object.keys(j.fotoFiles || {});
  const byPath = new Map(ents.map(x => [x.path, x]));
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i], f = zipDatoteka(e, j.fotoFiles[id], p => byPath.get(p));
    if (await imgHas(id)) {
      if (f && (j.fotoManj || []).includes(id)) { if (i % 5 === 0) loading(true, `Pregled ${j.cona}: fotografija ${i + 1} od ${ids.length} …`); try { await zamenjajVecjo(id, f); } catch (e) { console.warn(e); } }
      continue;
    }
    if (!f) continue;
    if (i % 5 === 0) loading(true, `Pregled ${j.cona}: fotografija ${i + 1} od ${ids.length} …`);
    try { await imgPutRaw('data:image/jpeg;base64,' + b64ofBuf(await f.get()), id); } catch (err) { /* manjkajoče sporoči preverjanje po uvozu */ }
  }
}
function b64ofBuf(buf) { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(s); }
async function zipMissWarn(miss) {
  if (!miss || !miss.length) return;
  const cone = [...new Set(miss)];
  await dialog(`Pozor: ${miss.length} fotografij ni bilo mogoče zapisati na napravo (cone: ${cone.slice(0, 10).join(', ')}${cone.length > 10 ? ' …' : ''}).\n\nVzrok je pomanjkanje prostora ali poškodovana fotografija v zipu. Sprosti prostor in uvozi isti zip še enkrat – manjkajoče se dopolnijo, ostalo ostane.`, { ok: 'V redu', samoOk: true });
}
async function askMerge(ime) {
  const a = await choose(`Projekt »${ime}« že obstaja na tej napravi.`, ['Združi (obvelja zadnja sprememba)', 'Uvozi kot nov projekt']);
  if (a === null) throw new Error('preklicano');
  return a === 0;
}

/* uvoz kot nov projekt: vsi id-ji (projekt, etaže, cone, seznami, slike) so novi, zato se z izvirnikom na napravi nič ne deli.
   M = preslikava starih id-jev v nove; pri zipu v več delih je za vse dele ista */
function kopijaId(def, pregs, M) {
  const nov = (id, pf) => { if (id && !M.has(id)) M.set(id, pf + uid()); };
  nov(def.id, 'p_'); def.etaze.forEach(e => nov(e.id, 'e_')); def.cone.forEach(c => nov(c.id, 'c_')); (def.zdruzeni || []).forEach(m => { nov(m.iz, 'r_'); nov(m.v, 'r_'); });
  for (const r of pregs) { nov(r.id, 'r_'); nov(r.izvor, 'r_');
    const s = [...Object.keys(r.fotoFiles || {}), ...Object.keys(r.fotoData || {}), ...Object.values(r.podpisi || {})]; (r.opombe || []).forEach(n => napFoto(n).forEach(f => s.push(f.a, f.o, f.k))); s.forEach(id => nov(id, 'i_')); }
  const kl = k => M.get(k) || (/[.:]/.test(k) ? k.split(/([.:])/).map(x => M.get(x) || x).join('') : k);
  const zam = x => {
    if (Array.isArray(x)) { x.forEach((v, i) => { if (typeof v === 'string') x[i] = M.get(v) || v; else zam(v); }); return; }
    if (!x || typeof x !== 'object') return;
    for (const k of Object.keys(x)) { let v = x[k]; if (typeof v === 'string') v = M.get(v) || v; else zam(v); const q = kl(k); if (q !== k) delete x[k]; x[q] = v; }
  };
  zam(def); pregs.forEach(zam);
}
/* podatki iz zipa so tuji: števila so res števila, kratice faz brez znakov za HTML, slike le slike */
function ocistiUvoz(def, pregs) {
  const st = v => v === '' || v == null ? '' : Number.isFinite(+v) ? +v : '', cisto = s => String(s == null ? '' : s).replace(/[<>"'&`]/g, '');
  for (const k of ['etaze', 'cone', 'predloge', 'faze', 'skom', 'zdruzeni']) if (!Array.isArray(def[k])) def[k] = [];   /* nepopoln zip */
  def.nast = def.nast || {}; if (!(def.podpisniki || []).length) def.podpisniki = window.QI_DEFAULTS.podpisniki.slice();
  if (!(def.tipi || []).length) def.tipi = def.predloge.map(t => ({ tip: t.tip, naziv: t.naziv }));
  (def.faze || []).forEach(f => { f.kr = cisto(f.kr); f.id = cisto(f.id); }); (def.predloge || []).forEach(t => { t.verzija = +t.verzija || 1; });
  (def.etaze || []).forEach(e => { e.w = +e.w || 1; e.h = +e.h || 1; }); (def.cone || []).forEach(c => { if (Array.isArray(c.pts)) c.pts = c.pts.map(p => [+p[0] || 0, +p[1] || 0]); });
  for (const r of pregs) {
    if (r.faza) r.faza = cisto(r.faza); if (r.vrsta) r.vrsta = cisto(r.vrsta);
    r.prisotni = r.prisotni || {}; r.opombe = r.opombe || []; r.odg = r.odg || {}; r.predloga = r.predloga || { postavke: [] }; r.predloga.verzija = +r.predloga.verzija || 1;
    for (const n of r.opombe) { n.x = st(n.x); n.y = st(n.y); if (n.tocke) n.tocke = n.tocke.map(q => ({ x: st(q.x), y: st(q.y) })).filter(q => q.x !== '' && q.y !== ''); n.foto = n.foto || []; }
  }
}
/* seznam pošiljatelja je na coni, ki je tukaj preimenovana: poveže ju id cone */
function coneUvoza(def, L, pregs) {
  for (const j of pregs) { const d = def.cone.find(c => c.ime === j.cona), l = d && L.cone.find(c => c.id === d.id); if (l && l.ime !== j.cona) j.cona = l.ime; }
}
const brezConeTxt = L => L && L.length ? `\n\nSeznami con, ki jih na tej napravi ni: ${L.join(', ')}. Najdeš jih v Seznamih, v skupini »Brez cone«.` : '';
/* ---------------- uvoz natančnega opisa projekta (iz izvoza aplikacije) */
/* združena seznama dveh con: P.zdruzeni = [{ iz, v, cas }]. Star seznam se odstrani šele, ko so vsa njegova opravila v novem
   in po združitvi (cas) ni bilo sprememb; sicer ostane in vrne se ime cone. */
async function pocistiZdruzene(P) {
  const ost = [];
  for (const m of (P.zdruzeni || [])) {
    const a = await DB.get('preg', m.iz), b = await DB.get('preg', m.v); if (!a || !b) continue;
    const novo = Object.keys(a.ts || {}).some(k => /^[nksp]\./.test(k) && a.ts[k] > m.cas) || a.opombe.some(n => !b.opombe.some(x => x.id === n.id));
    if (novo) ost.push(a.cona); else { await DB.del('preg', a.id); if (S.preg && S.preg.id === a.id) S.preg = null; }
  }
  return ost;
}
async function importDef(def, ents, target) {
  const delni = def.format === 'qi-dopolnitev';   /* samo spremembe obstoječega projekta */
  const get = p => ents.find(e => e.path === p);
  const getPlan = async e => { const f = get(e.file) || get('tlorisi/' + e.file.split('/').pop()); if (!f) throw new Error('Manjka tloris ' + e.file); return 'data:image/jpeg;base64,' + b64ofBuf(await f.get()); };
  // pregledi: nov format (Pregledi/*/pregled.json) ali star (pregledi.json + slike/)
  let pregs = [];
  for (const e of ents.filter(e => PREG_POT.test(e.path))) { const j = JSON.parse(await txt(e)); Object.defineProperty(j, '_photos', { value: () => zipPhotosToDb(j, e, ents), enumerable: false }); pregs.push(j); }
  const old = get('pregledi.json');
  if (old) {
    pregs = JSON.parse(await txt(old));
    for (const r of pregs) { r.fotoData = {}; for (const n of r.opombe) for (const f of napFoto(n)) for (const id of [f.a, f.o]) { const x = get('slike/' + id + '.jpg'); if (x && !r.fotoData[id]) r.fotoData[id] = b64ofBuf(await x.get()); } }
  }
  ocistiUvoz(def, pregs);
  const B0 = S.zipBatch;
  if (B0 && B0.kopija) { kopijaId(def, pregs, B0.kopija); def.ime = B0.ime; }
  let L = target ? await DB.get('proj', target) : (await DB.get('proj', def.id)) || null;
  if (!L) { const ex = S.projects.find(p => nrm(p.ime) === nrm(def.ime)); if (ex) L = await DB.get('proj', ex.id); }
  if (delni) {
    if (!L) throw new Error(`Ta zip vsebuje samo spremembe. Najprej uvozi celoten projekt »${def.ime}«.`);
    if (!await sure(`Dopolnim projekt »${L.ime}«?\n\n${def.povzetek || ''}`, 'Dopolni')) return;
  } else {
    let kopija = false;
    if (L && target) {
      if (!(B0 && B0.pid) && def.id !== L.id && nrm(def.ime) !== nrm(L.ime)) {   /* zip drugega projekta */
        const a = await choose(`V zipu je drug projekt: »${def.ime}«.\n\nOdprt je projekt »${L.ime}«. Če ju združiš, se cone, tlorisi in podatki pomešajo in tega ni mogoče razveljaviti.`, ['Uvozi kot samostojen projekt', `Vseeno združi v »${L.ime}«`]);
        if (a === null) throw new Error('preklicano');
        if (a === 0) { L = (await DB.get('proj', def.id)) || null; if (L && !await askMerge(L.ime)) kopija = true; }
      }
    } else if (L && !await askMerge(L.ime)) kopija = true;   /* Prekliči = napaka »preklicano«, uvoz se konča */
    if (kopija) { const im = new Set((await DB.all('proj')).map(p => nrm(p.ime))); let k = 2; while (im.has(nrm(`${def.ime} (${k})`))) k++; def.ime += ` (${k})`; }
    /* tudi brez istega projekta: če so id-ji seznamov ali etaž že v rabi v drugem projektu, dobi uvoz nove */
    if (!L || kopija) {
      const et = new Set((await DB.all('proj')).flatMap(p => p.etaze.map(e => e.id)));
      if (!kopija) kopija = def.etaze.some(e => et.has(e.id)) || (await Promise.all(pregs.map(r => DB.get('preg', r.id)))).some(Boolean);
      if (kopija) { const M = new Map(); kopijaId(def, pregs, M); if (B0) { B0.kopija = M; B0.ime = def.ime; } }
      L = null;
    }
  }
  if (!L) {
    const kl = () => DB.tx('img', 'readonly', s => s.getAllKeys()), prejS = new Set(await kl());
    const P = await run(() => buildProjectFromDef(def, getPlan, { ts: def.ts || {}, dirty: false }), 'Uvažam projekt …').catch(async e => { await imgPocisti((await kl()).filter(k => !prejS.has(k))); throw e; });   /* neuspel uvoz ne pusti slik */
    await DB.put('proj', P.id, P);
    const res = await run(() => applyRemotePregs(P, pregs), 'Uvažam preglede …');
    await skomApplyProject(P);
    await loadProjects();
    const B = S.zipBatch;
    if (B) { B.pid = P.id; B.nNew += res.nNew; B.nUpd += res.nUpd; B.miss.push(...res.miss); if (B.i < B.n - 1) return true; res.nNew = B.nNew; res.miss = B.miss; }
    await zipMissWarn(res.miss);
    await dialog(`Projekt »${P.ime}« je na tej napravi.\n\n• etaž: ${P.etaze.length}\n• con: ${P.cone.length}\n• predlog: ${P.predloge.length}\n• pregledov: ${res.nNew}` + brezConeTxt(res.brezCone) + (B ? `\n\nUvoženih delov: ${B.n}` : ''), { ok: 'V redu', samoOk: true });
    return openProject(P.id, P.cone.length ? 'pregledi' : 'tlorisi');
  }
  if (def.samoKom && !delni) {   /* vrnjen zaklenjen projekt: iz njega gredo samo komentarji */
    const nk = await run(() => zdruziKomentarje(L, pregs), 'Združujem komentarje …'), B = S.zipBatch;
    if (B) { B.pid = L.id; B.nUpd += nk; if (B.i < B.n - 1) return true; }
    await loadProjects(); const v = B ? B.nUpd : nk;
    await dialog(v ? `Projekt »${L.ime}«: novi komentarji: ${v}.\n\nZip je zaklenjen, zato drugih sprememb iz njega ne prevzamem.` : `Ni novih komentarjev za projekt »${L.ime}«.`, { ok: 'V redu', samoOk: true });
    return openProject(L.id, S.tab || 'pregledi');
  }
  await poveziProjekt(L);
  if (!delni && zakPrevzemi(L, def)) await DB.put('proj', L.id, L);
  const st = await run(() => mergeProjDef(L, def, getPlan, pregs), 'Združujem projekt …');
  /* seznami, ki so bili tukaj izbrisani, v zipu pa po izbrisu niso bili spremenjeni: sami od sebe se ne vrnejo */
  const tukaj = new Set((await pregledi(L.id)).map(r => r.id)), izb = pregs.filter(r => !tukaj.has(r.id) && (L.ts['r.' + r.id] || 0) > Math.max(0, ...Object.values(r.ts || {})));
  if (izb.length) {
    if (await sure(`V zipu so seznami, ki so bili v tem projektu izbrisani: ${izb.slice(0, 10).map(r => `${r.cona} (${(L.faze.find(f => f.id === fazaId(r)) || {}).kr || fazaId(r)})`).join(', ')}${izb.length > 10 ? ' …' : ''}.\n\nJih vrnem iz zipa?`, 'Vrni sezname')) { izb.forEach(r => delete L.ts['r.' + r.id]); await DB.put('proj', L.id, L); }
    else pregs = pregs.filter(r => !izb.includes(r));
  }
  coneUvoza(def, L, pregs);
  const res = await run(() => applyRemotePregs(L, pregs), 'Združujem preglede …');
  const neZdr = await pocistiZdruzene(L);
  await skomApplyProject(await DB.get('proj', L.id) || L);
  await loadProjects();
  const B = S.zipBatch;
  if (B) { B.pid = L.id; B.st += st.n; B.nNew += res.nNew; B.nUpd += res.nUpd; B.miss.push(...res.miss); if (B.i < B.n - 1) return true; st.n = B.st; res.nNew = B.nNew; res.nUpd = B.nUpd; res.miss = B.miss; }
  await zipMissWarn(res.miss);
  const ch = st.n + res.nNew + res.nUpd;
  await dialog(ch ? `Projekt »${L.ime}« združen. Obveljale so zadnje spremembe.\n\n• spremembe projekta (etaže, cone, predloge): ${st.n}\n• pregledov novih: ${res.nNew}\n• pregledov posodobljenih: ${res.nUpd}${brezConeTxt(res.brezCone)}`
    : `Ni novosti – projekt »${L.ime}« je že posodobljen.${brezConeTxt(res.brezCone)}`, { ok: 'V redu', samoOk: true });
  if (neZdr.length) await opozorilo(`Seznam cone ${neZdr.join(', ')} ima novejše spremembe, zato ni bil odstranjen. Njegova prejšnja opravila so že v združeni coni.`);
  if (st.ohranjeno.length) await opozorilo(`V predlogi z druge naprave manjkajo sklopi, na katere so tukaj vezana opravila. Sklopi zato ostanejo:\n\n• ${st.ohranjeno.join('\n• ')}`);
  await openProject(L.id, S.tab || 'pregledi');
  if (st.n && !delni) for (const t of S.proj.predloge.slice()) if (await ponudiUskladitev(S.proj, t)) renderProj();   /* predloge s kolegove naprave → moji odprti seznami */
}

async function mergeProjDef(L, def, getPlan, pregs) {
  const LT = L.ts || {}, RT = def.ts || {};
  const tl = k => LT[k] || 0, tr = k => RT[k] || 0;
  const ohranjeno = [], novTs = {};   /* sklopi, ki jih je kolega izbrisal, pri meni pa imajo opravila */
  let n = 0;
  // etaže: po ID ali imenu
  const emap = {}, novTloris = new Set();
  for (const e of def.etaze) {
    const loc = L.etaze.find(x => x.id === e.id) || L.etaze.find(x => nrm(x.ime) === nrm(e.ime));
    if (loc) { emap[e.id] = loc.id; if (loc.id === e.id && tr('e.' + e.id) > tl('e.' + e.id) && (loc.ime !== e.ime || (loc.nad || '') !== (e.nad || ''))) { loc.ime = e.ime; loc.nad = e.nad || ''; n++; }
      /* zamenjan tloris: obvelja novejši, cone ostanejo na istih mestih */
      if ((e.ver || 0) > (loc.ver || 0)) {
        loading(true, 'Tloris ' + e.ime + ' …');
        const u = await getPlan(e); loc.img = await imgPut(u, loc.img || 'plan_' + loc.id);
        Object.assign(loc, { w: e.w, h: e.h, ver: e.ver, posodobljen: e.posodobljen || '' }); delete loc.pdf; novTloris.add(loc.id); n++;
      }
      continue; }
    if (tl('e.' + e.id) > tr('e.' + e.id)) continue;   // pri meni izbrisana kasneje
    loading(true, 'Tloris ' + e.ime + ' …');
    const img = await imgPut(await getPlan(e), 'plan_' + e.id);
    L.etaze.push(Object.assign({ id: e.id, ime: e.ime, nad: e.nad || '', w: e.w, h: e.h, img }, e.ver ? { ver: e.ver, posodobljen: e.posodobljen } : {})); emap[e.id] = e.id; n++;
  }
  for (const m of (def.zdruzeni || [])) if (!(L.zdruzeni || []).some(x => x.iz === m.iz)) { (L.zdruzeni = L.zdruzeni || []).push(clone(m)); n++; }
  L.osebe = Object.assign({}, L.osebe, def.osebe); L.podpIme = Object.assign({}, L.podpIme, def.podpIme);
  for (const k in (def.imena || {})) if ((L.imena || {})[k] !== def.imena[k]) { L.imena = Object.assign({}, L.imena, { [k]: def.imena[k] }); n++; }
  // podatki projekta
  if (await zdruziPodatke(L, def, pregs, novTs)) n++;
  // cone in predloge
  const keep = S.proj, novaImena = {}; S.proj = L;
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
          if (lc.ime !== rc.ime) novaImena[lc.ime] = rc.ime;
          Object.assign(lc, { ime: rc.ime, tip: rc.tip, naziv: rc.naziv, etaza: rc.etaza, pts: rc.pts });
          if (shape) lc.crop = await makeCrop(lc);
          n++;
        }
      }
    }
    await preimenujCone(L, novaImena);
    for (const c of L.cone) if (novTloris.has(c.etaza)) { loading(true, 'Izrezujem ' + c.ime + ' …'); c.crop = await makeCrop(c); }
    const tids = new Set([...def.predloge.map(t => t.id), ...Object.keys(RT).filter(k => k.startsWith('t.')).map(k => k.slice(2))]);
    for (const id of tids) {
      const k = 't.' + id, rt = def.predloge.find(t => t.id === id), lt = L.predloge.find(t => t.id === id);
      if (rt && !lt) { if (tl(k) > tr(k)) continue; const same = L.predloge.find(t => nrm(t.naziv) === nrm(rt.naziv)); if (same && JSON.stringify(same.postavke) === JSON.stringify(rt.postavke)) continue; L.predloge.push(clone(rt)); n++; }
      else if (lt && tr(k) > tl(k)) {
        if (!rt) { if ((await seznamiPredloge(L, lt.id)).length) continue; L.predloge = L.predloge.filter(t => t !== lt); n++; }   /* predloga s seznami ostane */
        else if (JSON.stringify(lt) !== JSON.stringify(rt)) {
          const nt = clone(rt); urediDrugo(nt.postavke, true);
          const ohr = await ohraniSklope(L, lt, nt.postavke), stare = lt.postavke;
          if (ohr.length) { ohranjeno.push(`${nt.naziv}: ${ohr.join(', ')}`); novTs[k] = Date.now(); }
          Object.assign(lt, nt); skomNaDrugo(L, lt, stare); n++;
        }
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
  Object.assign(L.ts, novTs);
  L.updated = nowStr();
  await DB.put('proj', L.id, L);
  if (S.projSnapId === L.id) snapProj(L);
  return { n, ohranjeno };
}
