'use strict';
/* ================================================================ projekt v datoteko (brez povezave z Drive) */
const safeName = s => String(s || '').replace(/[\\\/:*?"<>|]/g, '_').trim();

function projectDef(P, fileOf) {
  return {
    format: 'qi-projekt', verzija: 1, id: P.id, ime: P.ime, nast: P.nast, podpisniki: P.podpisniki, tipi: P.tipi,
    etaze: P.etaze.map(e => ({ id: e.id, ime: e.ime, nad: e.nad || '', w: e.w, h: e.h, ver: e.ver || 0, posodobljen: e.posodobljen || '', file: fileOf(e) })),
    cone: P.cone.map(c => ({ id: c.id, ime: c.ime, tip: c.tip, naziv: c.naziv, etaza: c.etaza, pts: c.pts })),
    predloge: P.predloge, skom: P.skom || [], faze: P.faze || [], zdruzeni: P.zdruzeni || [], imena: P.imena || {}, podpIme: P.podpIme || {}, osebe: Object.assign({}, P.osebe, CFG.user && CFG.ust ? { [CFG.user]: CFG.ust } : {}),
    ...(zaklenjen(P) ? { zaklep: P.zaklep, samoKom: true } : {}), shranil: CFG.user, shranjeno: nowStr()
  };
}

/* sestavi projekt iz opisa; getPlan(etaza) vrne dataURL tlorisa */
async function buildProjectFromDef(def, getPlan, extra) {
  const ex = await DB.get('proj', def.id);
  const P = Object.assign({ id: def.id, ime: def.ime, nast: def.nast, podpisniki: def.podpisniki, tipi: def.tipi, predloge: def.predloge, skom: def.skom || [], faze: def.faze || [], zdruzeni: def.zdruzeni || [], imena: def.imena || {}, podpIme: def.podpIme || {}, osebe: def.osebe || {}, ...(def.zaklep ? { zaklep: def.zaklep } : {}),
    etaze: [], cone: [], sync: { files: {} }, created: (ex && ex.created) || nowStr() }, extra || {});
  for (const e of def.etaze) {
    loading(true, 'Tloris »' + e.ime + '« …');
    const img = await imgPut(await getPlan(e), 'plan_' + e.id);
    P.etaze.push(Object.assign({ id: e.id, ime: e.ime, nad: e.nad || '', w: e.w, h: e.h, img }, e.ver ? { ver: e.ver, posodobljen: e.posodobljen } : {}));
  }
  const keep = S.proj; S.proj = P;
  try {
    for (const c of def.cone) { loading(true, 'Cona ' + c.ime + ' …'); const z = Object.assign({}, c); z.crop = await makeCrop(z); P.cone.push(z); }
  } finally { S.proj = keep; }
  P.updated = nowStr();
  return P;
}

async function exportProject() {
  const P = S.proj;
  const a = await meni('Izvoz projekta »' + P.ime + '«', ['Projekt za kolege (tlorisi, cone, predloge)', 'Varnostna kopija (vse, tudi pregledi in fotografije)']);
  if (a === null) return;
  const full = a === 1;
  const blob = await run(async () => {
    const z = new JSZip();
    const fileOf = e => 'tlorisi/' + safeName(e.ime + ' ' + e.id.slice(-4)) + '.jpg';
    for (const e of P.etaze) { loading(true, 'Tloris ' + e.ime + ' …'); z.file(fileOf(e), b64of(await imgGet(e.img)), { base64: true }); }
    z.file('projekt.json', JSON.stringify(projectDef(P, fileOf), null, 1));
    if (full) {
      const list = await pregledi(P.id);
      const ids = new Set(); list.forEach(r => r.opombe.forEach(n => napFoto(n).forEach(f => { ids.add(f.a); ids.add(f.o); })));
      let i = 0;
      for (const id of ids) { i++; loading(true, `Fotografija ${i}/${ids.size} …`); const s = await imgGet(id); if (s) z.file('slike/' + id + '.jpg', b64of(s), { base64: true }); }
      z.file('pregledi.json', JSON.stringify(list));
    }
    z.file('PREBERI.txt', 'Projekt aplikacije QI pregledi.\nV aplikaciji: začetni zaslon → »Uvozi projekt iz datoteke« in izberi to datoteko.\n');
    loading(true, 'Pakiram …');
    return z.generateAsync({ type: 'blob', mimeType: 'application/zip' });
  }, 'Pripravljam datoteko …');
  const name = safeName(`${P.ime} ${full ? 'varnostna kopija' : 'projekt'} ${stampName()}`) + '.zip';
  await shareFile(blob, name, 'Datoteka projekta je pripravljena.');
}

async function importProjectFile(input) {
  const f = input.files && input.files[0]; input.value = '';
  if (!f) return;
  let z, def;
  try {
    z = await run(() => JSZip.loadAsync(f), 'Berem datoteko …');
    const pj = z.file('projekt.json') || z.file(/projekt\.json$/)[0];
    if (!pj) throw new Error('V datoteki ni projekta (projekt.json).');
    def = JSON.parse(await pj.async('string'));
    if (def.format !== 'qi-projekt') throw new Error('To ni projekt aplikacije QI pregledi.');
  } catch (e) { return toast('Uvoz ni uspel: ' + errMsg(e), 6000); }
  const root = (z.file('projekt.json') ? '' : z.file(/projekt\.json$/)[0].name.replace(/projekt\.json$/, ''));
  const ex = await DB.get('proj', def.id);
  if (ex && !await sure(`Projekt »${def.ime}« že imaš na napravi. Posodobim tlorise, cone in predloge? Tvoji pregledi ostanejo.`, 'Posodobi')) return;
  const prf = z.file(root + 'pregledi.json');
  let withPreg = false, preg = [];
  if (prf) {
    preg = JSON.parse(await prf.async('string'));
    withPreg = preg.length ? await sure(`Datoteka vsebuje tudi ${preg.length} pregledov s fotografijami. Jih uvozim? (Pregledi z isto oznako na napravi se zamenjajo.)`, 'Uvozi tudi preglede') : false;
  }
  try {
    const P = await run(() => buildProjectFromDef(def, async e => {
      const fz = z.file(root + e.file); if (!fz) throw new Error('Manjka tloris ' + e.file);
      return 'data:image/jpeg;base64,' + await fz.async('base64');
    }, { driveName: (ex && ex.driveName) || def.ime, sync: (ex && ex.sync) || { files: {} } }), 'Uvažam projekt …');
    P.dirty = false;
    await DB.put('proj', P.id, P);
    if (withPreg) await run(async () => {
      for (const r of preg) {
        for (const n of r.opombe) for (const ph of napFoto(n)) for (const id of [ph.a, ph.o]) {
          if (IMG[id] || await DB.get('img', id)) continue;
          const fz = z.file(root + 'slike/' + id + '.jpg'); if (fz) await imgPut('data:image/jpeg;base64,' + await fz.async('base64'), id);
        }
        r.proj = P.id; await DB.put('preg', r.id, r);
      }
    }, 'Uvažam preglede …');
    await loadProjects();
    toast(`Projekt »${P.ime}« uvožen${withPreg ? ' (' + sklon(preg.length, 'pregled', 'pregleda', 'pregledi', 'pregledov') + ')' : ''}.`, 4000);
    openProject(P.id, 'tlorisi');
  } catch (e) { toast('Uvoz ni uspel: ' + errMsg(e), 6000); }
}
