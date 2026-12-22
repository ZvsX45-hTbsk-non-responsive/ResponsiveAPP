'use strict';
/* ================================================================ oseba, ki uporablja aplikacijo (obvezno), in zaklep izvoženega projekta */

/* ---------------- ime, priimek, institucija: ob prvem odprtju in enkrat po posodobitvi; brez vnosa ni naprej */
const OSEBA_V = 1;
const osebaOk = () => CFG.osebaV === OSEBA_V && !!CFG.user && !!CFG.ust;
function osebaVnos(obvezno) {
  return new Promise(res => {
    const d = $('#dlg'), w = String(CFG.user || '').trim().split(/\s+/), v = { ime: w[0] || '', priimek: w.slice(1).join(' '), ust: CFG.ust || '' };
    const POLJA = [['ime', 'Ime', 'given-name'], ['priimek', 'Priimek', 'family-name'], ['ust', 'Institucija ali podjetje', 'organization']];
    d.classList.toggle('poln', !!obvezno);
    d.innerHTML = `<form class="box" novalidate><div class="q"><b>${obvezno ? 'Kdo uporablja aplikacijo?' : 'Tvoji podatki'}</b>\nPodatki se izpišejo v zapisnikih, pri opravilih in komentarjih.</div>
      ${POLJA.map(([k, t, ac]) => `<div class="f"><label for="os_${k}">${t}</label><input type="text" id="os_${k}" autocomplete="${ac}" value="${esc(v[k])}"><small class="oerr" id="oe_${k}" role="alert"></small></div>`).join('')}
      <div class="b">${obvezno ? '' : '<button type="button" class="btn" id="osNe">Prekliči</button>'}<button class="btn pri">${obvezno ? 'Nadaljuj' : 'Shrani'}</button></div></form>`;
    d.style.display = 'flex';
    const konec = x => { d.style.display = 'none'; d.innerHTML = ''; d.classList.remove('poln'); res(x); };
    if (!obvezno) $('#osNe').onclick = () => konec(false);
    d.querySelector('form').onsubmit = e => {
      e.preventDefault(); const o = {}; let prvi = null;
      for (const [k, t] of POLJA) { o[k] = $('#os_' + k).value.trim().replace(/\s+/g, ' '); const nap = o[k].length < 2 ? `Vpiši: ${t.toLowerCase()}.` : ''; $('#oe_' + k).textContent = nap; if (nap && !prvi) prvi = $('#os_' + k); }
      if (prvi) return prvi.focus();
      CFG.user = o.ime + ' ' + o.priimek; CFG.ust = o.ust; CFG.osebaV = OSEBA_V; saveCfg(); konec(true);
    };
    setTimeout(() => { const p = POLJA.map(x => $('#os_' + x[0])).find(x => x && !x.value) || $('#os_ime'); if (p) p.focus(); }, 60);
  });
}
async function osebaUredi() { if (await osebaVnos(false)) renderSettings(); }
/* »Ime Priimek, Institucija« – institucija je znana za osebe, ki so projekt izvozile, in za to napravo */
function ustOsebe(ime) { return ime ? (ime === CFG.user && CFG.ust) || ((S.proj && S.proj.osebe) || {})[ime] || '' : ''; }
const osebaTxt = ime => [ime, ustOsebe(ime)].filter(Boolean).join(', ');

/* ---------------- zaklep
   def.zaklep / P.zaklep = { s: sol, h: zgoščena vrednost gesla, kdo, cas }. Geslo samo se v zip nikoli ne zapiše.
   P.zakOdkl = h → na tej napravi odklenjeno (se ne izvozi). P.gesla = [{ cas, geslo }] → gesla mojih izvozov, samo na tej napravi.
   V zaklenjenem projektu se dajo dodajati le komentarji in slike k obstoječim opravilom.
   To je varovalka pred nenamernim spreminjanjem, ne šifriranje. */
const zaklenjen = P => { P = P || S.proj; return !!(P && P.zaklep && P.zakOdkl !== P.zaklep.h); };
async function zakHash(geslo, s) {
  const t = new TextEncoder();
  if (!(window.crypto && crypto.subtle)) return 'x' + pHash(s + '|' + geslo);
  const k = await crypto.subtle.importKey('raw', t.encode(geslo), 'PBKDF2', false, ['deriveBits']);
  const b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: t.encode(s), iterations: 100000 }, k, 256);
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
/* pred izvozom: vrne zaklep, null (brez zaklepa) ali undefined (preklicano) */
async function zakIzvoz(P) {
  if (zaklenjen(P)) return P.zaklep;
  const a = await choose('Zaklenem izvožen projekt?\n\nKdor ga uvozi, brez gesla lahko dodaja samo komentarje in slike. Tvoj projekt na tej napravi ostane odklenjen. Izvozita se dva zipa: odklenjen zate in zaklenjen za pošiljanje.', ['Da, zakleni z geslom', 'Ne, brez zaklepa']);
  if (a == null) return undefined;
  if (a === 1) return null;
  for (let nap = ''; ;) {
    const f = await form(`Geslo za odklepanje${nap ? '\n\n' + nap : ''}`, [{ key: 'a', label: 'Geslo (vsaj 4 znaki)', type: 'password' }, { key: 'b', label: 'Ponovi geslo', type: 'password' }], 'Zakleni in izvozi');
    if (!f) return undefined;
    if (f.a.length < 4) { nap = 'Geslo mora imeti vsaj 4 znake.'; continue; }
    if (f.a !== f.b) { nap = 'Gesli se ne ujemata.'; continue; }
    const s = uid() + uid(), cas = nowStr();
    P.gesla = (P.gesla || []).concat({ cas, geslo: f.a }).slice(-20); await DB.put('proj', P.id, P);
    return { s, h: await zakHash(f.a, s), kdo: osebaTxt(CFG.user), cas };
  }
}
/* zaklenjen zip iz že zapisanega odklenjenega: enake datoteke, nov je le konec (projekt.json z zaklepom in kazalo).
   Fotografije se ne prepisujejo še enkrat, zato drugi zip ne potrebuje dodatnega časa in prostora. */
async function zakZip(f, zw, root, def, ime) {
  const i = zw.entries.findIndex(e => e.name === root + '_aplikacija/projekt.json'), off = zw.entries[i].off, za = zw.entries.slice(i + 1);
  const rep = memSink(ime), w = new ZipWriter(rep);
  w.pos = off; w.entries = zw.entries.slice(0, i); w.names = new Set(w.entries.map(e => e.name));
  await w.add(root + '_aplikacija/projekt.json', JSON.stringify(def));
  for (const e of za) await w.add(e.name, await zipSliceBytes(f, e.off + 30 + e.nb.length, e.off + 30 + e.nb.length + e.size));
  await w.finish();
  const out = new File([f.slice(0, off), await rep.file('application/zip')], ime, { type: 'application/zip' });
  const L = await zipReadDir(out), p = L.find(e => e.name === root + '_aplikacija/projekt.json');
  if (L.length !== zw.entries.length || !p || !JSON.parse(new TextDecoder().decode(await zipReadEntry(out, p))).zaklep) throw new Error('Zaklenjenega zipa ni bilo mogoče preveriti.');
  return out;
}
async function odkleni() {
  const P = S.proj; if (!zaklenjen(P)) return true;
  for (let nap = ''; ;) {
    const f = await form(`Projekt je zaklenjen${P.zaklep.kdo ? ` (${P.zaklep.kdo})` : ''}.\n\nBrez gesla lahko dodajaš komentarje in slike k opravilom.${nap ? '\n\n' + nap : ''}`, [{ key: 'g', label: 'Geslo', type: 'password' }], 'Odkleni');
    if (!f) return false;
    if (await zakHash(f.g, P.zaklep.s) !== P.zaklep.h) { nap = 'Geslo ni pravilno.'; continue; }
    P.zakOdkl = P.zaklep.h; await DB.put('proj', P.id, P); await loadProjects(); toast('Projekt je odklenjen.', 2500);
    if (S.preg) await openPreg(S.preg.id); else renderProj(S.tab);
    return true;
  }
}
async function pokaziGesla() {
  const L = (S.proj.gesla || []).slice().reverse();
  await dialog(`Gesla mojih izvozov\n\n${L.map(g => `${komCas(g.cas)}   ${g.geslo}`).join('\n')}\n\nShranjena so samo na tej napravi, v izvoženem zipu jih ni.`, { ok: 'V redu', samoOk: true });
}
/* uvoz v obstoječ projekt: kdor je imel projekt odklenjen, ga ima še naprej */
function zakPrevzemi(L, def) {
  if (!L.zaklep) return false;
  const odkl = !zaklenjen(L);
  if (def.zaklep) { if (def.zaklep.h === L.zaklep.h) return false; L.zaklep = clone(def.zaklep); if (odkl) L.zakOdkl = L.zaklep.h; else delete L.zakOdkl; }
  else { delete L.zaklep; delete L.zakOdkl; }
  return true;
}
/* zip iz zaklenjenega projekta prinese samo nove komentarje s slikami */
async function zdruziKomentarje(P, pregs) {
  const all = await pregledi(P.id); let n = 0;
  for (const R0 of pregs) {
    const r = all.find(x => x.id === R0.id) || all.filter(x => x.cona === R0.cona && fazaId(x) === fazaId(R0)).sort((a, b) => a.created < b.created ? 1 : -1)[0]; if (!r) continue;   /* seznam, ustvarjen na dveh napravah, ima lahko drug id */
    if (R0._photos) await R0._photos();
    let ch = 0;
    for (const o of r.opombe) { const v = R0.opombe.find(x => x.id === o.id), k = komList(o).length; if (v && dopolniKom(o, v)) ch += komList(o).length - k; }
    if (ch) { r.dirty = true; await DB.put('preg', r.id, r); n += ch; }
  }
  if (n) await komPrenesi(P);
  return n;
}
/* shranjevanje v zaklenjenem projektu: v shrambo gredo samo novi komentarji */
async function shraniKomentarje(r) {
  try {
  const s = await DB.get('preg', r.id); if (!s) throw new Error('seznama ni več na tej napravi');
  let ch = false; for (const o of s.opombe) { const v = r.opombe.find(x => x.id === o.id); if (v && dopolniKom(o, v)) ch = true; }
  if (ch) { s.dirty = true; s.updated = nowStr(); await DB.put('preg', s.id, s); }
  return true;
  } catch (e) { napakaShrambe(e); return false; }
}

/* vsa urejanja razen komentarjev */
(() => {
  const F = `editProjField setTipi renderNovi ustvari novoChoose renameEtaza nadEtaza delEtaza delCona delTplId delPreg fazaMenu fazaEdit
    onTlorisFile onPlanReplace etazaMenu zoneForm newZone zoneMenu zoneEditShape zMoveDone renderCopyZones copyZones importZonesFile
    newTpl importIntoTpl tplField itemMenu tplDelItem editItem sklopRename sklopDel sklopMenu renameSklop addItem addSklop moveItem saveTpl tplUskladi copyTpl delTpl importTplFile updateFromFiles
    addSkom delSkom setTaskSt taskKom newQacTask newKoncniTask markRest setAns editKom finishPreg reopenPreg placePin pinMenu setNapSt newNap saveNap delOpr moveOpr delNap signPerson sigSave sigDel tlNovSez obhodAt`.split(/\s+/);
  for (const f of F) {
    const g = window[f]; if (typeof g !== 'function') { console.warn('zaklep: ni funkcije', f); continue; }
    window[f] = function (...a) {
      if (!zaklenjen() || (f === 'signPerson' && !a[1] && S.preg && (S.preg.podpisi || {})[podpisnikiOf(S.preg)[a[0]]])) return g.apply(this, a);   /* podpis se sme pogledati */
      if (a[0] && a[0].type === 'file') a[0].value = '';
      odkleni(); return Promise.resolve(null);
    };
  }
  const zm = window.zMode; window.zMode = m => { if (m !== 'pan' && zaklenjen()) { odkleni(); return; } return zm(m); };
  for (const f of ['reAnnotate', 'removePhoto']) { const g = window[f]; window[f] = i => { if (!S.fotoKom && zaklenjen()) { odkleni(); return; } return g(i); }; }
  const ri = window.runImport; window.runImport = async (P, items, nov) => { if (!nov && zaklenjen(P)) throw new Error('projekt je zaklenjen'); return ri(P, items, nov); };
  const rn = window.render; window.render = html => { rn(html);
    if (!zaklenjen()) return; const h = app().querySelector('header'); if (!h) return;
    h.insertAdjacentHTML('afterend', '<div class="zakl"><span>Zaklenjeno. Dodajaš lahko komentarje in slike.</span><button onclick="odkleni()">Odkleni</button></div>'); };
})();
