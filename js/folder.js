'use strict';
/* ================================================================ projekt = mapa na Google Drive
   <Projekt>/Projekt.xlsx          podatki projekta (naziv, investitor, podpisniki …)
   <Projekt>/Tlorisi/*.pdf|jpg     vsaka datoteka (stran) = ena etaža, ime iz imena datoteke
   <Projekt>/Predloge/*.xlsx       vsaka datoteka = ena predloga
   <Projekt>/Cone/*.xlsx           seznam con (ID, Etaža, Cona, Tip, Opis, Oblika)
   <Projekt>/Pregledi/…            zapisniki in fotografije (piše aplikacija) */

const XMIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const nrm = s => String(s || '').toLowerCase().replace(/[čć]/g, 'c').replace(/š/g, 's').replace(/ž/g, 'z').replace(/\s+/g, ' ').trim();
const isPlanFile = n => /\.(pdf|jpe?g|png)$/i.test(n);
const isXlsx = n => /\.xlsx$/i.test(n);

/* ---------------- Projekt.xlsx */
const PFIELDS = [['ime', 'Kratko ime projekta'], ['PROJEKT', 'Polni naziv projekta'], ['INVESTITOR', 'Investitor'], ['IZVAJALEC', 'Izvajalec'],
  ['KRAJ', 'Kraj'], ['ODGOVORNA_OSEBA', 'Privzeta odgovorna oseba'], ['podpisniki', 'Podpisniki (ločeni s ;)'], ['tipi', 'Tipi con (koda = naziv; …)']];
function projToXlsx(P) {
  const val = k => k === 'ime' ? P.ime : k === 'podpisniki' ? P.podpisniki.join('; ') : k === 'tipi' ? P.tipi.map(t => t.tip + ' = ' + t.naziv).join('; ') : (P.nast[k] || '');
  return makeXlsx([[['Projekt aplikacije QI pregledi', 1]], [['Vrednosti v stolpcu B lahko urejaš.', 3]], [], [['Polje', 2], ['Vrednost', 2]]]
    .concat(PFIELDS.map(([k, l]) => [[l, 1], [val(k)]])), [34, 90], 4, 'Projekt');
}
function rowsToProj(rows) {
  const out = {};
  rows.forEach(r => {
    const a = nrm((r || [])[0]); const v = String((r || [])[1] || '').trim();
    const f = PFIELDS.find(([, l]) => nrm(l) === a || a.startsWith(nrm(l).split(' (')[0]));
    if (f && v) out[f[0]] = v;
  });
  return out;
}
const isProjRows = rows => rows.some(r => /^kratko ime projekta|^polni naziv projekta/.test(nrm((r || [])[0])));
const isTplRows = rows => rows.some(r => { const x = (r || []).map(nrm); return x.includes('tocka') && x.includes('besedilo'); });
const isZoneRows = rows => rows.some(r => { const x = (r || []).map(nrm); return x.includes('cona') && x.includes('etaza'); });

/* ---------------- oblika cone v Excelu: "x,y; x,y; …" (deleži širine/višine tlorisa) */
const shapeToStr = pts => pts.map(p => p[0].toFixed(4) + ',' + p[1].toFixed(4)).join('; ');
function strToShape(s) {
  const pts = String(s || '').split(';').map(x => x.split(',').map(Number)).filter(p => p.length === 2 && p.every(v => isFinite(v) && v >= 0 && v <= 1));
  return pts.length >= 3 ? pts : null;
}

function projDiff(P, q) {
  const cur = rowsToProj(PFIELDS.map(([k, l]) => [l, k === 'ime' ? P.ime : k === 'podpisniki' ? P.podpisniki.join('; ') : k === 'tipi' ? P.tipi.map(t => t.tip + ' = ' + t.naziv).join('; ') : (P.nast[k] || '')]));
  return Object.keys(q).some(k => k !== 'ime' && nrm(q[k]) !== nrm(cur[k]));
}
/* ---------------- načrt uvoza: kaj je novo / spremenjeno */
async function planImport(P, items) {
  const plan = { proj: null, plans: [], tpls: [], zoneRows: null, pregs: [], skipped: [], notes: [] };
  const haveFloors = new Set(P.etaze.map(e => nrm(e.ime)));
  for (const it of items) {
    if (/\.json$/i.test(it.name)) {
      try { const j = JSON.parse(new TextDecoder().decode(await it.get())); if (j && j.cona && j.odg) plan.pregs.push(j); else plan.skipped.push(it.name); }
      catch (e) { plan.skipped.push(it.name); }
    } else if (isPlanFile(it.name)) {
      if (haveFloors.has(nrm(planName(it.name)))) plan.notes.push('tloris »' + planName(it.name) + '« že obstaja');
      else plan.plans.push(it);
    } else if (isXlsx(it.name)) {
      let rows;
      try { rows = await xlsxRows(await it.get()); } catch (e) { plan.skipped.push(it.name + ' (ni Excel)'); continue; }
      if (isProjRows(rows)) { const q = rowsToProj(rows); if (projDiff(P, q)) plan.proj = q; }
      else if (isZoneRows(rows)) plan.zoneRows = (plan.zoneRows || []).concat(rows);
      else if (isTplRows(rows)) {
        const keep = S.proj; S.proj = P;
        try { const t = rowsToTpl(rows); if (!t.naziv) t.naziv = it.name.replace(/\.xlsx$/i, '').replace(/^predloga\s+/i, ''); if (t.postavke.length) plan.tpls.push(t); else plan.skipped.push(it.name + ' (brez točk)'); }
        finally { S.proj = keep; }
      } else plan.skipped.push(it.name + ' (neznana vsebina)');
    } else plan.skipped.push(it.name);
  }
  if (plan.zoneRows && P.cone.length) { const z = zoneOps(P, plan.zoneRows); if (!z.ops.length && !z.fatal) plan.zoneRows = null; }
  plan.pregN = plan.pregs.length ? (P.cone.length ? await countRemotePregs(P, plan.pregs) : plan.pregs.length) : 0;
  plan.tplNew = plan.tpls.filter(t => !P.predloge.some(x => nrm(x.naziv) === nrm(t.naziv))).length;
  plan.tplUpd = plan.tpls.filter(t => { const x = P.predloge.find(y => nrm(y.naziv) === nrm(t.naziv)); return x && JSON.stringify(x.postavke) !== JSON.stringify(t.postavke); }).length;
  return plan;
}

async function applyImport(P, plan) {
  const keep = S.proj; S.proj = P;
  const res = { floors: 0, tplNew: 0, tplUpd: 0, zones: 0, nNew: 0, nUpd: 0, err: [] };
  try {
    if (plan.proj) {
      const q = plan.proj;
      ['PROJEKT', 'INVESTITOR', 'IZVAJALEC', 'KRAJ', 'ODGOVORNA_OSEBA'].forEach(k => { if (q[k] != null) P.nast[k] = q[k]; });
      if (q.podpisniki) P.podpisniki = q.podpisniki.split(/[;\n]/).map(x => x.trim()).filter(Boolean);
      if (q.tipi) { const t = q.tipi.split(/[;\n]/).map(x => x.split('=').map(y => y.trim())).filter(x => x[0]).map(x => ({ tip: x[0], naziv: x[1] || x[0] })); if (t.length) P.tipi = t; }
    }
    for (const it of plan.plans) {
      loading(true, 'Tloris ' + it.name + ' …');
      const before = P.etaze.length;
      res.floors += await importPlan(await it.get(), it.name, it.mime, true);
      P.etaze.slice(before).forEach(e => e.src = it.name);
    }
    for (const t of plan.tpls) {
      const x = P.predloge.find(y => nrm(y.naziv) === nrm(t.naziv));
      if (!x) { P.predloge.push({ id: 't_' + uid(), tip: t.tip, naziv: t.naziv, verzija: 1, uvod: t.uvod || window.QI_DEFAULTS.predloge[0].uvod, postavke: t.postavke }); res.tplNew++; }
      else if (JSON.stringify(x.postavke) !== JSON.stringify(t.postavke) || x.tip !== t.tip) { Object.assign(x, { tip: t.tip, postavke: t.postavke, uvod: t.uvod || x.uvod, verzija: x.verzija + 1 }); res.tplUpd++; }
    }
    if (plan.zoneRows) {
      const z = zoneOps(P, plan.zoneRows);
      res.err = z.err;
      if (!z.fatal) res.zones = await applyZoneOps(P, z.ops);
    }
    P.updated = nowStr();
    await DB.put('proj', P.id, P);
    if (plan.pregs.length) Object.assign(res, await applyRemotePregs(P, plan.pregs));
  } finally { S.proj = keep; }
  return res;
}

function planText(plan) {
  const L = [];
  if (plan.proj) L.push('podatki projekta (Projekt.xlsx)');
  if (plan.plans.length) L.push(plan.plans.length + ' tlorisov: ' + plan.plans.map(p => planName(p.name)).join(', '));
  if (plan.tplNew) L.push(plan.tplNew + ' novih predlog');
  if (plan.tplUpd) L.push(plan.tplUpd + ' posodobljenih predlog');
  if (plan.zoneRows) L.push('seznam con');
  if (plan.pregN) L.push(plan.pregN + ' pregledov s spremembami z drugih telefonov');
  return L;
}

/* ---------------- viri datotek */
async function driveItems(folder) {
  const out = [];
  const add = (f, path) => out.push({ name: f.name, mime: f.mime, path, get: async () => { const d = await api('get', { id: f.id }); return d.text != null ? new TextEncoder().encode(d.text).buffer : dataUrlBytes('data:x;base64,' + d.b64).buffer; } });
  const root = await api('list', { path: [folder] });
  root.files.filter(f => isPlanFile(f.name) || /\.json$/i.test(f.name)).forEach(f => add(f, 'root'));
  root.files.filter(f => isXlsx(f.name) || /google-apps\.spreadsheet/.test(f.mime)).forEach(f => add(Object.assign({}, f, { name: /\.xlsx$/i.test(f.name) ? f.name : f.name + '.xlsx' }), 'root'));
  for (const sub of ['Tlorisi', 'Predloge', 'Cone']) {
    if (!root.folders.some(x => x.name === sub)) continue;
    const L = await api('list', { path: [folder, sub] });
    L.files.sort((a, b) => a.name.localeCompare(b.name, 'sl', { numeric: true }))
      .forEach(f => add(/google-apps\.spreadsheet/.test(f.mime) && !/\.xlsx$/i.test(f.name) ? Object.assign({}, f, { name: f.name + '.xlsx' }) : f, sub));
  }
  if (root.folders.some(x => x.name === 'Pregledi')) {
    const PR = await api('list', { path: [folder, 'Pregledi'] });
    for (const d of PR.folders) {
      loading(true, 'Pregledi: ' + d.name + ' …');
      const L = await api('list', { path: [folder, 'Pregledi', d.name] });
      L.files.filter(f => /\.json$/i.test(f.name)).forEach(f => add(f, 'Pregledi'));
    }
  }
  return out;
}
function fileItems(files) {
  return [...files].sort((a, b) => a.name.localeCompare(b.name, 'sl', { numeric: true }))
    .map(f => ({ name: f.name, mime: f.type, get: () => f.arrayBuffer() }));
}

function emptyProject(ime) {
  const D = window.QI_DEFAULTS;
  return { id: 'p_' + uid(), ime, created: nowStr(), nast: { PROJEKT: ime, INVESTITOR: D.nast.INVESTITOR || '', IZVAJALEC: '', KRAJ: '', ODGOVORNA_OSEBA: '' },
    podpisniki: D.podpisniki.slice(), tipi: clone(D.tipi), etaze: [], cone: [], predloge: [], sync: {}, driveName: ime };
}

/* skupni potek: items → povzetek → potrditev → uvoz */
async function runImport(P, items, isNew) {
  const plan = await run(() => planImport(P, items), 'Pregledujem datoteke …');
  const L = planText(plan);
  if (!L.length) {
    return dialog((isNew ? 'V izbranih datotekah ni ničesar za uvoz.' : 'Ni novosti – projekt je že posodobljen.') +
      (plan.notes.length ? '\n\nNa telefonu je že ' + plan.notes.length + ' tlorisov z istimi imeni.' : '') + (plan.skipped.length ? '\n\nPreskočeno: ' + plan.skipped.join(', ') : ''), { ok: 'V redu' });
  }
  if (!await sure((isNew ? `Nov projekt »${P.ime}«:` : `Posodobitev projekta »${P.ime}«:`) + '\n• ' + L.join('\n• ') +
    (plan.skipped.length ? '\n\nPreskočeno: ' + plan.skipped.join(', ') : '') + (plan.pregN ? '\n\nPri pregledih za vsako točko in opombo obvelja zadnja sprememba.' : '\n\nTvoji pregledi ostanejo nespremenjeni.'), isNew ? 'Uvozi' : 'Posodobi')) return;
  const res = await run(() => applyImport(P, plan), 'Uvažam …');
  if (isNew && !P.predloge.length) { P.predloge = clone(window.QI_DEFAULTS.predloge); await DB.put('proj', P.id, P); }
  await loadProjects();
  await dialog(`Projekt »${P.ime}« je shranjen na tej napravi.\n\n• etaž: ${P.etaze.length}${res.floors ? ' (+' + res.floors + ')' : ''}\n• con: ${P.cone.length}${res.zones ? ' (+' + res.zones + ')' : ''}\n• predlog: ${P.predloge.length}${res.tplNew + res.tplUpd ? ' (' + res.tplNew + ' novih, ' + res.tplUpd + ' posodobljenih)' : ''}` +
    (res.nNew + res.nUpd ? `\n• pregledov z drugih telefonov: ${res.nNew} novih, ${res.nUpd} posodobljenih` : '') +
    (res.err.length ? '\n\nOpozorila:\n• ' + res.err.slice(0, 8).join('\n• ') : '') + '\n\nDeluje tudi brez interneta.', { ok: 'V redu' });
  openProject(P.id, P.cone.length ? 'pregledi' : 'tlorisi');
}

/* ---------------- gumbi */
async function importFromDrive() {
  if (!needDrive()) return;
  const L = await run(() => api('list', { path: [] }), 'Berem Drive …');
  const fs = L.folders.filter(f => !/^[_.]/.test(f.name)).sort((a, b) => a.name.localeCompare(b.name, 'sl'));
  if (!fs.length) return toast('V mapi na Drivu še ni nobenega projekta.', 4000);
  const a = await choose('Kateri projekt uvozim z Drive?', fs.map(f => f.name));
  if (a === null) return;
  const name = fs[a].name;
  const ex = S.projects.find(p => (p.driveName || p.ime) === name);
  if (ex) { if (!await sure(`Projekt »${name}« že imaš na telefonu. Ga posodobim z Drive?`, 'Posodobi')) return; return updateFromDrive(ex.id); }
  const items = await run(() => driveItems(name), 'Berem mapo ' + name + ' …');
  await runImport(emptyProject(name), items, true);
}
async function updateFromDrive(id) {
  const P = await DB.get('proj', id || S.proj.id);
  if (!needDrive()) return;
  const items = await run(() => driveItems(P.driveName || P.ime), 'Berem Drive …');
  await runImport(P, items, false);
}
async function importFromFiles(input) {
  const files = [...(input.files || [])]; input.value = '';
  if (!files.length) return;
  if (files.length === 1 && /\.zip$/i.test(files[0].name)) return importProjectFile({ files, value: '' });
  const items = fileItems(files);
  let ime = '';
  const pf = items.find(i => isXlsx(i.name));
  for (const it of items.filter(i => isXlsx(i.name))) {
    try { const rows = await xlsxRows(await it.get()); if (isProjRows(rows)) { ime = rowsToProj(rows).ime || ''; break; } } catch (e) {}
  }
  if (!ime) ime = await ask('Ime projekta (npr. Objekt A):', pf ? '' : '');
  if (!ime) return;
  const ex = S.projects.find(p => nrm(p.driveName || p.ime) === nrm(ime));
  if (ex) return runImport(await DB.get('proj', ex.id), items, false);
  await runImport(emptyProject(ime.trim()), items, true);
}
async function updateFromFiles(input) {
  const files = [...(input.files || [])]; input.value = '';
  if (!files.length) return;
  await runImport(await DB.get('proj', S.proj.id), fileItems(files), false);
}

/* ---------------- shrani projekt na Drive v isto strukturo */
const pad2n = n => String(n).padStart(2, '0');
async function saveProjectCore(P) {
  const name = P.driveName = P.driveName || P.ime;
  loading(true, 'Projekt.xlsx …');
  await api('put', { path: [name], name: 'Projekt.xlsx', mime: XMIME, b64: await projToXlsx(P) });
  for (let i = 0; i < P.etaze.length; i++) {
    const e = P.etaze[i];
    if (e.src) continue;
    loading(true, 'Tloris ' + e.ime + ' …');
    const fn = safeName(pad2n(i) + ' ' + e.ime) + '.jpg';
    await api('put', { path: [name, 'Tlorisi'], name: fn, mime: 'image/jpeg', b64: b64of(await imgGet(e.img)) });
    e.src = fn;
  }
  const keep = S.proj; S.proj = P;
  try {
    for (const t of P.predloge) { loading(true, 'Predloga ' + t.naziv + ' …'); await api('put', { path: [name, 'Predloge'], name: safeName('Predloga ' + t.naziv) + '.xlsx', mime: XMIME, b64: await tplToXlsx(t) }); }
    if (P.cone.length) { loading(true, 'Cone …'); await api('put', { path: [name, 'Cone'], name: 'Cone.xlsx', mime: XMIME, b64: await zonesToXlsx() }); }
  } finally { S.proj = keep; }
  P.dirty = false; P.sync = P.sync || {}; P.sync.sent = nowStr();
  await DB.put('proj', P.id, P);
}
/* brez povezave: datoteke projekta prek okna »Deli« → Shrani v Datoteke → Google Drive */
async function shareProject() {
  const P = S.proj;
  const list = await run(async () => {
    const L = [], X = b64 => b64ToBlob(b64, XMIME);
    L.push({ name: 'Projekt.xlsx', blob: X(await projToXlsx(P)) });
    for (const t of P.predloge) L.push({ name: safeName('Predloga ' + t.naziv) + '.xlsx', blob: X(await tplToXlsx(t)) });
    if (P.cone.length) L.push({ name: 'Cone.xlsx', blob: X(await zonesToXlsx()) });
    for (let i = 0; i < P.etaze.length; i++) {
      const e = P.etaze[i]; if (e.src) continue;
      loading(true, 'Tloris ' + e.ime + ' …');
      L.push({ name: safeName(pad2n(i) + ' ' + e.ime) + '.jpg', blob: b64ToBlob(b64of(await imgGet(e.img)), 'image/jpeg'), e });
    }
    return L;
  }, 'Pripravljam datoteke …');
  const ok = await shareFiles(list, `Datoteke projekta »${P.ime}« so pripravljene (${list.length}).`);
  if (ok) { list.forEach(f => { if (f.e) f.e.src = f.name; }); P.dirty = false; P.sync = P.sync || {}; P.sync.sent = nowStr(); await DB.put('proj', P.id, P); toast('Projekt shranjen.', 3000); renderProj('projekt'); }
}
async function sendProject() {
  if (!CFG.api) return shareProject();
  await run(() => saveProjectCore(S.proj), 'Shranjujem projekt na Drive …');
  toast(`Projekt je na Drivu v mapi »${projFolder()}« (Projekt.xlsx, Tlorisi, Predloge, Cone).`, 5000);
  renderProj('projekt');
}

/* ================================================================ cone: operacije iz Excela (skupno za uvoz in posodobitev) */
function zoneOps(P, rows) {
  let hi = -1, col = null;
  for (let i = 0; i < rows.length; i++) {
    const r = (rows[i] || []).map(nrm);
    if (r.includes('cona') && r.includes('etaza')) { hi = i; col = { id: r.indexOf('id'), et: r.indexOf('etaza'), ime: r.indexOf('cona'), tip: r.indexOf('tip'), op: r.indexOf('opis'), sh: r.indexOf('oblika') }; break; }
  }
  if (hi < 0) return { ops: [], err: ['v Excelu ni vrstice z naslovi »Etaža« in »Cona«'], fatal: true };
  const ops = [], err = [], final = new Map(P.cone.map(c => [c.id, c.ime])), added = [];
  for (let i = hi + 1; i < rows.length; i++) {
    const r = rows[i] || [];
    const get = k => col[k] >= 0 ? String(r[col[k]] == null ? '' : r[col[k]]).trim() : '';
    const ime = get('ime'); if (!ime || nrm(ime) === 'cona') continue;
    const et = P.etaze.find(e => nrm(e.ime) === nrm(get('et')));
    if (!et) { err.push(`${ime}: etaža »${get('et')}« ne obstaja`); continue; }
    const tipT = nrm(get('tip'));
    const tip = (P.tipi.find(t => nrm(t.tip) === tipT || nrm(t.naziv) === tipT) || {}).tip;
    const id = get('id'), pts = strToShape(get('sh'));
    let z = id ? P.cone.find(c => c.id === id) : P.cone.find(c => c.etaza === et.id && c.ime === ime);
    const naziv = col.op >= 0 ? get('op') : (z ? z.naziv : '');
    if (z && z.etaza === et.id && !ops.some(o => o.k === 'upd' && o.z === z)) {
      const shapeCh = pts && JSON.stringify(pts) !== JSON.stringify(z.pts.map(p => [+p[0].toFixed(4), +p[1].toFixed(4)]));
      if (z.ime !== ime || (tip && z.tip !== tip) || (z.naziv || '') !== naziv || shapeCh) { ops.push({ k: 'upd', z, ime, tip: tip || z.tip, naziv, pts: shapeCh ? pts : null }); final.set(z.id, ime); }
    } else if (z) { ops.push({ k: 'copy', z, et, ime, tip: tip || z.tip, naziv }); added.push(ime); }
    else if (pts) { ops.push({ k: 'new', id: id && !P.cone.some(c => c.id === id) ? id : 'c_' + uid(), et, ime, tip: tip || (P.tipi[0] || {}).tip, naziv, pts }); added.push(ime); }
    else err.push(`${ime}: ni oblike – nariši jo v aplikaciji`);
  }
  const all = [...final.values(), ...added], dup = [...new Set(all.filter((n, i) => all.indexOf(n) !== i))];
  if (dup.length) return { ops, err: err.concat('podvojene oznake: ' + dup.join(', ')), fatal: true };
  return { ops, err };
}
async function applyZoneOps(P, ops) {
  const prs = await pregledi(P.id);
  let n = 0;
  for (const o of ops) {
    if (o.k === 'upd') {
      if (o.z.ime !== o.ime) for (const r of prs) if (r.cona === o.z.ime) { r.cona = o.ime; await DB.put('preg', r.id, r); }
      Object.assign(o.z, { ime: o.ime, tip: o.tip, naziv: o.naziv });
      if (o.pts) { o.z.pts = o.pts; o.z.crop = await makeCrop(o.z); }
    } else {
      loading(true, `Cona ${o.ime} …`);
      const z = { id: o.k === 'new' ? o.id : 'c_' + uid(), ime: o.ime, tip: o.tip, naziv: o.naziv, etaza: o.et.id, pts: o.k === 'new' ? o.pts : clone(o.z.pts) };
      z.crop = await makeCrop(z); P.cone.push(z); n++;
    }
  }
  return n;
}
