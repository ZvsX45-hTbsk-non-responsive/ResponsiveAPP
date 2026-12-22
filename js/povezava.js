'use strict';
/* ================================================================ povezava točk predloge s seznami
   p.st = stalen ključ točke (ocene, opravila, splošni komentarji in časovni žigi so vezani nanj); nikoli se ne spremeni.
   p.oz = vidna številka točke (sklop.točka, npr. 2.3), p.sklop = »2. Ime«, p.si = ime sklopa brez številke. Številke se določijo same po vrstnem redu.
   Stare točke imajo ključ = nekdanja oznaka (T1.2 …), zato se ujemajo na vseh napravah.
   Odprti seznami se po shranjevanju predloge (s potrditvijo) uskladijo z njo; zaključeni se vsebinsko nikoli ne spremenijo.
     r.idv = 1       točke seznama so že povezane s predlogo
     r.nep           nepotrjene povezave starih seznamov: [{ st, t }] – ista oznaka, drugo besedilo (vprašamo ob prvi uskladitvi)
     r.prek          preimenovani ključi: [{ from, to, t }] – da se pri združevanju poravna tudi seznam z druge naprave
     r.predlogaTs    čas zadnje uskladitve s predlogo (pri združevanju obvelja novejša) */
const ozP = p => (p && (p.oz || String(p.st || '').split('~')[0])) || '';
const stOz = (r, st) => ozP(((r && r.predloga && r.predloga.postavke) || []).find(p => p.st === st) || { st });
const novKljuc = oz => `${oz || 'T'}~${uid()}`;
const pNorm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const BREZ_ST = /^\s*\d+\s*\.\s+/;
const skNorm = p => pNorm(p.si || String(p.sklop || '').replace(BREZ_ST, ''));   /* ime sklopa brez številke */
const pTxt = p => skNorm(p) + '|' + pNorm(p.besedilo);
const vsebSig = p => JSON.stringify([skNorm(p), p.besedilo, p.obvezno === 'NE' ? 'NE' : 'DA']);
const pHash = s => { let h = 5381; for (const c of String(s)) h = ((h * 33) ^ c.codePointAt(0)) >>> 0; return h.toString(36); };
const postSig = L => JSON.stringify(L.map(p => [p.sklop, ozP(p), p.besedilo, p.obvezno === 'NE' ? 'NE' : 'DA']));
const jeZakljucen = r => r.stanje === 'Zaključeno';

/* predloga, iz katere je seznam (po ID; če je ni več – npr. znova uvožena – po skupini con) */
function tplOf(P, r) {
  return P.predloge.find(t => t.id === r.predloga.id) || P.predloge.find(t => t.tip === r.tip) || null;
}

/* ================================================================ točka »Drugo«: p.sp = 1
   Vsak sklop predloge ima natanko eno, samodejno in vedno zadnjo. Ni je mogoče izbrisati; opravila izbrisanih točk sklopa gredo nanjo.
   Njen ključ je hkrati stalna oznaka sklopa (tudi če sklop preimenuješ). */
const DRUGO_TXT = 'Drugo', DRUGO_STARO = /^drugo \(opiši v opombi\)$/i;
const jeDrugo = p => /^drugo\s*(\(.*\))?\s*[.:]?$/i.test(String(p.besedilo || '').trim());
/* zadnji sklop predloge je vedno »Drugo« z eno točko »Druge opombe« (p.sz = 1) – za vse, kar ne spada v noben sklop */
const DRUGO_SKLOP = 'Drugo', DRUGE_OPOMBE = 'Druge opombe', DRUGO_KLJUC = 'druge-opombe';
function urediSklopDrugo(L) {
  let z = L.find(p => p.sz);
  if (!z) {
    const G = L.filter(p => skNorm(p) === 'drugo');   /* ročno narejen sklop »Drugo« prevzame posebni status */
    z = G.find(p => jeDrugo(p) || pNorm(p.besedilo) === 'druge opombe') || (G.length === 1 ? G[0] : null);
    if (!z) { z = { sklop: DRUGO_SKLOP, si: DRUGO_SKLOP, st: L.some(p => p.st === DRUGO_KLJUC) ? novKljuc(DRUGO_KLJUC) : DRUGO_KLJUC, besedilo: DRUGE_OPOMBE, obvezno: 'NE' }; if (G.length) { z.sklop = G[0].sklop; if (G[0].si) z.si = G[0].si; else delete z.si; } L.push(z); }
    if (jeDrugo(z)) z.besedilo = DRUGE_OPOMBE;
  }
  L.forEach(p => { if (p !== z) delete p.sz; });
  L.forEach(p => { if (p.sklop === z.sklop) delete p.sp; });
  z.sz = z.sp = 1;
  const zad = L.filter(p => p.sklop === z.sklop), ost = L.filter(p => p.sklop !== z.sklop);
  L.splice(0, L.length, ...ost, ...zad);
}
/* opravila starih seznamov »brez točke« gredo na »Druge opombe« */
function splNaDrugo(r) {
  const z = r.predloga.postavke.find(p => p.sz); if (!z || jeZakljucen(r)) return 0;
  const L = r.opombe.filter(n => n.st === SPL), now = Date.now(); if (!L.length) return 0;
  r.ts = r.ts || {};
  L.forEach(n => { n.st = z.st; zigDelov(r, n.id, ['to'], now); });
  if (imaTocke(r) && L.some(n => n.stanje !== 'Odpravljeno')) { r.odg = r.odg || {}; r.odg[z.st] = Object.assign(r.odg[z.st] || {}, { o: 'Neustrezno' }); r.ts['o.' + z.st] = now; }
  return L.length;
}
/* splošni komentarji ob zaključku: zaključen seznam obdrži, kar je veljalo takrat; ob ponovnem odprtju spet veljajo trenutni */
function zamrzniSkom(r, P) { r.skomZ = clone(((P || S.proj).skom || []).filter(k => k.tip === r.tip)); }
const skomZa = r => jeZakljucen(r) && r.skomZ ? r.skomZ : (S.proj.skom || []).filter(k => k.tip === r.tip);

/* splošni komentar je vedno vezan na točko; kar nima svojega sklopa, gre na »Druge opombe« */
const stDrugo = L => (L.find(p => p.sz) || L.filter(p => p.sp).pop() || L[L.length - 1] || { st: SPL }).st;
function skomSplNaDrugo(P) {
  let n = 0;
  for (const k of (P.skom || [])) if (!k.st || k.st === SPL) { const t = P.predloge.find(x => x.tip === k.tip), st = t && stDrugo(t.postavke); if (st && st !== SPL) { k.st = st; n++; } }
  return n;
}

/* točka splošnega komentarja; če je v seznamu še ni (starejša različica predloge), jo vzame iz predloge */
function skomTocka(r, st) {
  const f = L => L.find(p => p.st === st), t = f(r.predloga.postavke) ? null : tplOf(S.proj, r);
  return f(r.predloga.postavke) || (t && f(t.postavke)) || null;
}
/* odprt seznam: točke s splošnim komentarjem, ki jih v njem še ni, doda iz predloge */
function dodajSkomTocke(r) {
  const L = r.predloga.postavke, t = tplOf(S.proj, r); let n = 0;
  if (t) for (const k of (S.proj.skom || [])) if (k.tip === r.tip && k.st && k.st !== SPL && !L.some(p => p.st === k.st)) { const p = t.postavke.find(q => q.st === k.st); if (p) { vstaviTocko(L, p, t.postavke); n++; } }
  if (n) r.predlogaTs = Date.now();
  return n;
}

/* samodejne številke po vrstnem redu: sklop »2. Ime«, točka 2.3 */
function ostevilci(L) {
  const G = []; L.forEach(p => { const g = G[G.length - 1]; if (g && g[0].sklop === p.sklop) g.push(p); else G.push([p]); });
  const ime = G.map(g => (g.find(p => p.sp && p.si) || g.find(p => p.si) || {}).si || null);
  /* ročno vpisane številke (»1. Vrata«) odstrani, če jih ima večina sklopov; »2. nadstropje« med neoštevilčenimi ostane */
  const novi = G.map((g, i) => i).filter(i => ime[i] == null), zSt = novi.filter(i => BREZ_ST.test(G[i][0].sklop));
  const brez = novi.map(i => pNorm(G[i][0].sklop.replace(BREZ_ST, ''))), odstrani = zSt.length * 2 > novi.length && new Set(brez).size === brez.length;
  novi.forEach(i => { const s = String(G[i][0].sklop || '').trim(); ime[i] = (odstrani ? s.replace(BREZ_ST, '').trim() : s) || 'Sklop'; });
  G.forEach((g, i) => g.forEach((p, j) => { p.si = ime[i]; p.sklop = `${i + 1}. ${ime[i]}`; p.oz = `${i + 1}.${j + 1}`; }));
}
/* uredi točke predloge: enolični ključi, »Drugo« v vsakem sklopu, številke. Poskrbi za »Drugo« v vsakem sklopu; det = enak ključ na vseh napravah (prvi prehod obstoječih predlog) */
function urediDrugo(L, det) {
  const sig = () => JSON.stringify(L.map(p => [p.st, p.sp ? 1 : 0, p.sz ? 1 : 0, p.besedilo, p.obvezno, p.sklop, p.oz, p.si])), prej = sig(), kljuci = new Set();
  L.forEach(p => { let st = p.st, n = 2; while (kljuci.has(st)) st = p.st + '~' + n++; p.st = st; kljuci.add(st); });
  urediSklopDrugo(L);
  for (const sk of [...new Set(L.map(p => p.sklop))]) {
    const G = L.filter(p => p.sklop === sk);
    let d = G.find(p => p.sp) || G.filter(jeDrugo).pop();   /* ročno vpisano »Drugo« prevzame posebni status, da se ne podvoji */
    if (!d) {
      let st = 'drugo~' + pHash(skNorm({ sklop: sk })); if (!det || L.some(p => p.st === st)) st = novKljuc('drugo');
      d = { sklop: sk, st, besedilo: DRUGO_TXT, obvezno: 'NE' };
      const im = (G.find(p => p.si) || {}).si; if (im) d.si = im;
    }
    G.forEach(p => { if (p !== d) delete p.sp; });
    d.sp = 1; d.obvezno = 'NE'; if (DRUGO_STARO.test(d.besedilo)) d.besedilo = DRUGO_TXT;
    const i = L.indexOf(d); if (i >= 0) L.splice(i, 1);
    let k = L.length; const zadnji = L.map(p => p.sklop).lastIndexOf(sk);
    if (zadnji >= 0) k = zadnji + 1; else if (i >= 0) k = i;
    L.splice(k, 0, d);
  }
  ostevilci(L);
  return sig() !== prej;
}
/* sklop v L, kamor spada točka st iz starega seznama vir (po sosedah, sicer po imenu) */
function ciljSklop(L, vir, st) {
  const p = vir.find(q => q.st === st); if (!p) return null;
  const by = new Map(L.map(q => [q.st, q])), c = {};
  vir.forEach(q => { if (q.sklop === p.sklop && by.has(q.st)) { const s = by.get(q.st).sklop; c[s] = (c[s] || 0) + 1; } });
  const s = Object.keys(c).sort((a, b) => c[b] - c[a])[0];
  return s != null ? s : (L.find(q => skNorm(q) === skNorm(p)) || { sklop: null }).sklop;
}
function ciljDrugo(L, vir, st) { const s = ciljSklop(L, vir, st); return s == null ? null : L.find(q => q.sp && q.sklop === s && q.st !== st) || null; }

/* opravila, oceno »Neustrezno« in komentar izbrisane točke p prestavi na »Drugo« (d) istega sklopa; vrne število opravil */
function prestaviNaDrugo(r, p, d) {
  const now = Date.now(), ime = `${ozP(p)} ${p.besedilo}`.trim(), L = (r.opombe || []).filter(n => n.st === p.st), a = (r.odg || {})[p.st] || {};
  r.ts = r.ts || {}; r.odg = r.odg || {};
  for (const n of L) {
    n.st = d.st;
    zigDelov(r, n.id, ['to', 'km'], now);
  }
  if (imaTocke(r)) {
    const nok = isNok(a.o) && !a.skom, zapis = a.k ? `${ime}: ${a.k}` : nok && !L.length ? `${ime}: Neustrezno` : '';
    const b = r.odg[d.st] || {};
    if (zapis && !String(b.k || '').includes(zapis)) { b.k = [b.k, zapis].filter(Boolean).join('; '); r.ts['k.' + d.st] = now; r.odg[d.st] = b; }
    if ((nok || L.some(n => n.stanje !== 'Odpravljeno')) && !isNok(b.o)) { b.o = 'Neustrezno'; r.ts['o.' + d.st] = now; r.odg[d.st] = b; }
  }
  delete r.odg[p.st];
  return L.length;
}

/* ---------------- zaščita pred brisanjem */
async function seznamiPredloge(P, tid) { return (await pregledi(P.id)).filter(r => (tplOf(P, r) || {}).id === tid); }
/* isto opravilo, preneseno v kasnejšo fazo, šteje enkrat */
function enkrat(L) { const ids = new Set(L.flatMap(r => r.opombe.map(n => n.id))); return n => !(n.izvor && ids.has(n.izvor)); }
/* število opravil po sklopih shranjene predloge (ključ = »Drugo« sklopa), tudi iz zaključenih seznamov */
async function opravilaSklopov(P, t) {
  const m = {}, by = new Map(t.postavke.map(p => [p.st, p]));
  const L = await seznamiPredloge(P, t.id), prvo = enkrat(L);
  for (const r of L) for (const n of r.opombe) {
    if (!n.st || n.st === SPL || !prvo(n)) continue;
    const s = by.has(n.st) ? by.get(n.st).sklop : ciljSklop(t.postavke, r.predloga.postavke, n.st), d = s != null && t.postavke.find(p => p.sp && p.sklop === s);
    if (d) m[d.st] = (m[d.st] || 0) + 1;
  }
  return m;
}
/* sklopi z opravili, ki jih v novih točkah ni več → sprememba ni dovoljena */
async function izgubljeniSklopi(P, t, nove) {
  const m = await opravilaSklopov(P, t), st = new Set(nove.map(p => p.st));
  return t.postavke.filter(p => p.sp && m[p.st] && !st.has(p.st)).map(p => ({ sklop: p.sklop, n: m[p.st] }));
}
const oprN = n => `${n} ${n % 100 === 1 ? 'opravilo' : n % 100 === 2 ? 'opravili' : n % 100 === 3 || n % 100 === 4 ? 'opravila' : 'opravil'}`;
const opozorilo = t => dialog(t, { ok: 'V redu', cancel: 'Zapri' });
const sklopOpozorilo = L => opozorilo(`Sklopa ni mogoče izbrisati, ker so nanj vezana opravila (opombe):\n\n${L.map(x => `• ${x.sklop} – ${oprN(x.n)}`).join('\n')}\n\nIzbrišeš lahko posamezne točke. Njihova opravila se prestavijo na točko »Drugo« istega sklopa.`);
/* preverjanje uvoza točk (Excel): izg = manjkajoči sklopi z opravili (uvoz ni dovoljen), brez = manjkajoči sklopi brez opravil,
   tocke = manjkajoče točke z opravili (prestavijo se na »Drugo«) */
async function preveriUvoz(P, t, nove) {
  const st = new Set(nove.map(p => p.st)), izg = await izgubljeniSklopi(P, t, nove), tocke = [];
  const L = await seznamiPredloge(P, t.id), prvo = enkrat(L);
  for (const p of t.postavke) {
    if (p.sp || st.has(p.st) || !ciljDrugo(nove, t.postavke, p.st)) continue;
    const n = L.reduce((a, r) => a + r.opombe.filter(x => x.st === p.st && prvo(x)).length, 0);
    if (n) tocke.push({ p, n, sklop: ciljSklop(nove, t.postavke, p.st) });
  }
  const brez = t.postavke.filter(p => p.sp && !st.has(p.st) && !izg.some(x => x.sklop === p.sklop)).map(p => p.sklop);
  return { izg, brez, tocke };
}
const uvozTocke = L => L.map(x => `• ${ozP(x.p)} ${x.p.besedilo} – ${oprN(x.n)} → »Drugo« (${x.sklop})`).join('\n');
/* opozorila pred uvozom v obstoječo predlogo; false = uvoz se ne izvede */
async function smemUvoziti(P, t, nove) {
  const q = await preveriUvoz(P, t, nove);
  if (q.izg.length) {
    await opozorilo(`Uvoz ni mogoč. V Excelu manjkajo sklopi, na katere so vezana opravila (opombe):\n\n${q.izg.map(x => `• ${x.sklop} – ${oprN(x.n)}`).join('\n')}\n\nPredloga ostane nespremenjena. Sklope dodaj v Excel in uvozi znova.`);
    return false;
  }
  const v = [];
  if (q.tocke.length) v.push(`V Excelu ni točk, na katere so vezana opravila. Opravila bodo prestavljena na »Drugo«:\n${uvozTocke(q.tocke)}\n\nV zaključenih seznamih ostanejo, kot so.`);
  if (q.brez.length) v.push(`Izbrisani bodo sklopi brez opravil:\n${q.brez.map(s => '• ' + s).join('\n')}`);
  return !v.length || !!(await sure(v.join('\n\n'), 'Vseeno uvozi'));
}
/* predloga z druge naprave: sklopi, na katere so pri meni vezana opravila, ostanejo; vrne njihova imena */
async function ohraniSklope(P, t, nove) {
  const izg = await izgubljeniSklopi(P, t, nove);
  for (const x of izg) for (const p of t.postavke) if (p.sklop === x.sklop && !nove.some(q => q.st === p.st)) nove.push(clone(p));
  if (izg.length) urediDrugo(nove);
  return izg.map(x => x.sklop);
}
/* splošni komentarji izbrisanih točk gredo na »Drugo« istega sklopa */
function skomNaDrugo(P, t, stare) {
  const st = new Set(t.postavke.map(p => p.st));
  for (const k of (P.skom || [])) if (k.tip === t.tip && k.st && k.st !== SPL && !st.has(k.st)) { const d = ciljDrugo(t.postavke, stare, k.st); if (d) k.st = d.st; }
}

/* sočasna zamenjava ključev v seznamu; map = { from: { to, t } } */
function rekey(r, map) {
  const to = st => Object.prototype.hasOwnProperty.call(map, st) ? map[st].to : st;
  r.predloga.postavke.forEach(p => { if (to(p.st) !== p.st) { p.oz = ozP(p); p.st = to(p.st); } });
  const odg = {}; for (const st in (r.odg || {})) odg[to(st)] = r.odg[st]; r.odg = odg;
  const ts = {}; for (const k in (r.ts || {})) { const m = /^([ok])\.(.*)$/.exec(k); ts[m ? m[1] + '.' + to(m[2]) : k] = r.ts[k]; } r.ts = ts;
  (r.opombe || []).forEach(n => { n.st = to(n.st); });
  r.prek = (r.prek || []).concat(Object.keys(map).map(from => ({ from, to: map[from].to, t: map[from].t })));
}
/* izvor »odg:<točka>« kaže na točko prejšnje faze – sledi njenim novim ključem */
function izvorSledi(r, src) {
  let ch = false;
  for (const n of r.opombe) {
    if (!n.izvor) continue;
    if (String(n.izvor).startsWith('odg:')) {
      const m = (src.prek || []).find(x => 'odg:' + x.from === n.izvor);
      if (m) { n.izvor = 'odg:' + m.to; if (!jeZakljucen(r) && n.st === m.from) n.st = m.to; ch = true; }
    } else {
      const o = src.opombe.find(x => x.id === n.izvor);
      if (o && !jeZakljucen(r) && (src.prek || []).some(m => m.from === n.st && m.to === o.st)) { n.st = o.st; ch = true; }
    }
  }
  return ch;
}

/* primerja star seznam s predlogo: map = zanesljivo iste točke pod drugo oznako, nep = ista oznaka, drugo besedilo */
function primerjaj(r, t) {
  const L = r.predloga.postavke, U = t.postavke, uBy = new Map(U.map(p => [p.st, p]));
  /* preimenovan sklop: starega imena v predlogi ni več, vse skupne točke pa so v istem novem sklopu */
  const sk = {}; L.forEach(p => { const u = uBy.get(p.st); if (u && pNorm(u.besedilo) === pNorm(p.besedilo)) (sk[p.sklop] = sk[p.sklop] || new Set()).add(u.sklop); });
  const isti = p => { const u = uBy.get(p.st); return !!u && pNorm(u.besedilo) === pNorm(p.besedilo) && (skNorm(u) === skNorm(p) || (sk[p.sklop].size === 1 && !U.some(q => skNorm(q) === skNorm(p)))); };
  const cnt = (A, x) => A.filter(p => pTxt(p) === x).length;
  const map = {}, nep = [], zasedeni = new Set(L.filter(isti).map(p => p.st));
  const ostali = L.filter(p => !isti(p));
  for (const p of ostali) {
    const x = pTxt(p), u = U.find(q => pTxt(q) === x);
    if (u && u.st !== p.st && cnt(L, x) === 1 && cnt(U, x) === 1 && !zasedeni.has(u.st)) { map[p.st] = { to: u.st, t: pNorm(p.besedilo) }; zasedeni.add(u.st); }
  }
  for (const p of ostali) {
    if (map[p.st]) continue;
    const u = uBy.get(p.st);
    if (zasedeni.has(p.st)) map[p.st] = { to: p.st + '~' + pHash(pTxt(p)), t: pNorm(p.besedilo) };   /* njen ključ pripada drugi točki */
    else if (u) nep.push({ st: p.st, t: u.besedilo, sk: u.sklop });
  }
  return { map, nep };
}

/* enkratna povezava vseh starih seznamov projekta (vidna vsebina se ne spremeni) */
/* P.imena = { staro: novo }: poenotena imena avtorjev v odprtih seznamih in splošnih komentarjih (brez časovnih žigov, enako na vseh napravah) */
/* točka z odprtim opravilom je vedno ocenjena: prazna ocena → Neustrezno. Vpisane ocene ne prepiše. */
function oceniOpravila(r) {
  if (!imaTocke(r)) return false;
  let ch = false; r.odg = r.odg || {}; r.ts = r.ts || {};
  for (const n of (r.opombe || [])) {
    if (!n.st || n.st === SPL || n.stanje === 'Odpravljeno' || (r.odg[n.st] || {}).o || !r.predloga.postavke.some(p => p.st === n.st)) continue;
    r.odg[n.st] = Object.assign(r.odg[n.st] || {}, { o: 'Neustrezno' }); r.ts['o.' + n.st] = Math.max(r.ts['o.' + n.st] || 0, r.ts['n.' + n.id] || 0); ch = true;
  }
  return ch;
}
/* odprti seznami: ocene točk z opravili in krajše besedilo »Drugo« */
async function urediSezname(P) {
  let c = 0;
  for (const r of (await DB.all('preg')).filter(r => r.proj === P.id)) if (brezPrest(r)) await DB.put('preg', r.id, r);
  for (const r of await pregledi(P.id)) {
    if (jeZakljucen(r) || !r.predloga) continue;
    let ch = oceniOpravila(r);
    for (const p of r.predloga.postavke) if (DRUGO_STARO.test(p.besedilo)) { p.besedilo = DRUGO_TXT; ch = true; }
    if (ch) { r.dirty = true; await DB.put('preg', r.id, r); c++; }
  }
  return c;
}
async function popraviImena(P) {
  const M = P.imena || {}, ima = o => !!o && typeof o.avtor === 'string' && Object.prototype.hasOwnProperty.call(M, o.avtor.trim()); if (!Object.keys(M).length) return 0;
  const fix = o => { if (!ima(o)) return false; o.avtor = M[o.avtor.trim()]; return true; };
  if (ima({ avtor: CFG.user })) { CFG.user = M[CFG.user.trim()]; saveCfg(); }
  if ((P.skom || []).map(fix).some(Boolean)) { await DB.put('proj', P.id, P); if (S.projSnapId === P.id) snapProj(P); }
  let n = 0;
  for (const r of await pregledi(P.id)) {
    if (jeZakljucen(r)) continue;
    const ch = [r, ...(r.opombe || []), ...(r.opombe || []).flatMap(o => o.komentarji || [])].map(fix).some(Boolean);
    if (ch) { r.dirty = true; await DB.put('preg', r.id, r); n++; }
  }
  return n;
}
async function poveziProjekt(P) {
  await popraviImena(P); await urediSezname(P);
  if (P.predloge.map(t => urediDrugo(t.postavke, true)).some(Boolean)) { await DB.put('proj', P.id, P); if (S.projSnapId === P.id) snapProj(P); }
  const all = await pregledi(P.id), ch = new Set();
  for (const r of all) if (jeZakljucen(r) && !r.skomZ) { zamrzniSkom(r, P); ch.add(r); }
  for (const r of ch) await DB.put('preg', r.id, r);
  if (skomSplNaDrugo(P)) { await DB.put('proj', P.id, P); if (S.projSnapId === P.id) snapProj(P); await skomApplyProject(P); all.splice(0, all.length, ...await pregledi(P.id)); }
  for (const r of all) {
    if (r.idv) continue;
    const t = tplOf(P, r);
    if (t) { const q = primerjaj(r, t); if (Object.keys(q.map).length) rekey(r, q.map); if (q.nep.length) r.nep = q.nep; }
    r.idv = 1; ch.add(r);
  }
  if (!ch.size) return 0;
  for (const r of all) { const src = r.izvor && all.find(x => x.id === r.izvor); if (src && izvorSledi(r, src)) ch.add(r); }
  for (const r of ch) await DB.put('preg', r.id, r);
  return ch.size;
}

/* vpraša za nepotrjene točke seznamov te predloge; false = preklicano */
async function potrdiPovezave(P, t) {
  const all = await pregledi(P.id), L = all.filter(r => r.nep && r.nep.length && tplOf(P, r) === t);
  if (!L.length) return true;
  const odgovor = {}, key = (p, n) => n.st + '|' + pTxt(p) + '|' + pNorm(n.t);
  const pari = new Map();
  for (const r of L) for (const n of r.nep) { const p = r.predloga.postavke.find(x => x.st === n.st); if (p) pari.set(key(p, n), { p, n }); }
  const K = [...pari.keys()]; let vse = false;
  for (let i = 0; i < K.length; i++) {
    const { p, n } = pari.get(K[i]);
    if (vse) { odgovor[K[i]] = true; continue; }
    const a = await choose(`Je ${ozP(p)} ista točka? (${i + 1}/${K.length})\n\nV že ustvarjenem seznamu:\n${p.sklop} – ${p.besedilo}\n\nV predlogi:\n${n.sk || ''} – ${n.t}`,
      ['Da, ista točka', 'Ne, to sta različni točki'].concat(K.length - i > 1 ? [`Da, ista – tudi vseh preostalih ${K.length - i - 1}`] : []));
    if (a == null) return false;
    odgovor[K[i]] = a !== 1; if (a === 2) vse = true;
  }
  const ch = new Set(L);
  for (const r of L) {
    const map = {};
    for (const n of r.nep) { const p = r.predloga.postavke.find(x => x.st === n.st); if (p && odgovor[key(p, n)] === false) map[p.st] = { to: p.st + '~' + pHash(pTxt(p)), t: pNorm(p.besedilo) }; }
    if (Object.keys(map).length) rekey(r, map);
    delete r.nep;
  }
  for (const r of all) { const src = r.izvor && all.find(x => x.id === r.izvor); if (src && izvorSledi(r, src)) { urediTocke(r, [src]); ch.add(r); } }
  for (const r of ch) { r.dirty = true; await DB.put('preg', r.id, r); }
  if (S.preg) S.preg = null;   /* v pomnilniku je stara različica seznama */
  return true;
}

/* točka ima ročno oceno, komentar ali opravilo */
function tockaVRabi(r, st) {
  const a = (r.odg || {})[st] || {};
  return !!((a.o && !a.skom) || a.k || (r.opombe || []).some(n => n.st === st));
}
/* vstavi točko k njenim sosedam iz starega seznama (vir), da ostane v istem sklopu */
function vstaviTocko(out, p, vir) {
  const by = st => out.findIndex(q => q.st === st), sos = vir.filter(q => q.sklop === p.sklop && by(q.st) >= 0);
  p = clone(p);
  if (sos.length) {
    const c = {}; sos.forEach(q => { const s = out[by(q.st)].sklop; c[s] = (c[s] || 0) + 1; });
    p.sklop = Object.keys(c).sort((a, b) => c[b] - c[a])[0];   /* sklop je lahko preimenovan */
    const i0 = vir.findIndex(q => q.st === p.st), S0 = sos.filter(q => out[by(q.st)].sklop === p.sklop);
    const prej = S0.filter(q => vir.indexOf(q) < i0).pop();
    out.splice(prej ? by(prej.st) + 1 : by(S0[0].st), 0, p);
    return;
  }
  const iz = out.findIndex(q => q.sz); let i = iz >= 0 ? iz : out.length; for (let k = out.length - 1; k >= 0; k--) if (skNorm(out[k]) === skNorm(p)) { i = k + 1; p.sklop = out[k].sklop; break; }
  out.splice(i, 0, p);
}
/* točke, ki jih seznam uporablja, a jih v njem ni (npr. izbrisane iz predloge pred prenosom v PRIM), dopolni iz drugih seznamov */
function dopolniPostavke(r, viri) {
  const L = r.predloga.postavke, sts = new Set((r.opombe || []).map(n => n.st).concat(Object.keys(r.odg || {}).filter(st => tockaVRabi(r, st))));
  let n = 0;
  for (const st of sts) {
    if (!st || st === SPL || L.some(p => p.st === st)) continue;
    const v = viri.find(x => x && x.predloga.postavke.some(p => p.st === st)); if (!v) continue;
    vstaviTocko(L, v.predloga.postavke.find(p => p.st === st), v.predloga.postavke); n++;
  }
  return n;
}

/* odprt seznam: opravila točk, ki jih ni več, gredo na »Drugo« svojega sklopa; če sklopa ni, se točka ohrani */
function urediTocke(r, viri) {
  const L = r.predloga.postavke; let n = 0;
  if (!jeZakljucen(r)) for (const st of new Set((r.opombe || []).map(x => x.st).concat(Object.keys(r.odg || {})))) {
    if (!st || st === SPL || L.some(p => p.st === st)) continue;
    const v = viri.find(x => x && x.predloga.postavke.some(p => p.st === st)), d = v && ciljDrugo(L, v.predloga.postavke, st);
    if (d) { prestaviNaDrugo(r, v.predloga.postavke.find(p => p.st === st), d); n++; }
  }
  return n + dopolniPostavke(r, viri);
}

/* odprt seznam uskladi s predlogo; vrne povzetek ali null, če sprememb ni */
function uskladiSeznam(r, t) {
  const cur = r.predloga.postavke, out = clone(t.postavke), has = new Set(out.map(p => p.st)), old = new Map(cur.map(p => [p.st, p]));
  const q = { nove: 0, sprem: 0, stev: 0, odstr: 0, prest: 0, ohr: 0 };
  for (const p of cur) if (!has.has(p.st)) {
    const d = ciljDrugo(out, cur, p.st);
    if (d) { q.prest += prestaviNaDrugo(r, p, d); q.odstr++; }
    else if (tockaVRabi(r, p.st)) { vstaviTocko(out, p, cur); q.ohr++; } else q.odstr++;
  }
  for (const p of t.postavke) { const o = old.get(p.st); if (!o) q.nove++; else if (vsebSig(o) !== vsebSig(p)) q.sprem++; else if (ozP(o) !== ozP(p)) q.stev++; }
  if (q.ohr) ostevilci(out);
  const spl = !!out.find(p => p.sz) && r.opombe.some(n => n.st === SPL);
  if (!spl && postSig(cur) === postSig(out) && cur.every((p, i) => p.st === out[i].st && !p.sp === !out[i].sp)) return null;
  const v = new Set(out.map(p => p.st));
  for (const st in r.odg) if (!v.has(st)) delete r.odg[st];
  Object.assign(r.predloga, { id: t.id, naziv: t.naziv, verzija: t.verzija, postavke: out });
  splNaDrugo(r);
  r.predlogaTs = Date.now();
  return q;
}

/* po spremembi predloge: vpraša in uskladi odprte sezname. rocno = tudi sporoči, če ni kaj posodobiti */
async function ponudiUskladitev(P, t, rocno) {
  await poveziProjekt(P);
  const odprti = (await pregledi(P.id)).filter(r => !jeZakljucen(r) && tplOf(P, r) === t);
  const L = odprti.filter(r => (r.nep && r.nep.length) || uskladiSeznam(clone(r), t));
  if (!L.length) { if (rocno) toast(odprti.length ? 'Vsi odprti seznami so že posodobljeni.' : 'Ni odprtih seznamov te predloge.', 3000); return 0; }
  const s = { nove: 0, sprem: 0, stev: 0, odstr: 0, prest: 0, ohr: 0 };
  L.forEach(r => { const q = uskladiSeznam(clone(r), t); if (q) for (const k in s) s[k] = k === 'prest' ? s[k] + q[k] : Math.max(s[k], q[k]); });
  const vrst = [s.stev && `nove številke točk: ${s.stev}`, s.sprem && `spremenjene točke: ${s.sprem}`, s.nove && `nove točke: ${s.nove}`, s.odstr && `odstranjene točke: ${s.odstr}`, s.ohr && `izbrisane, a ostanejo zaradi ocene ali opravila: ${s.ohr}`].filter(Boolean);
  if (!await sure(`Posodobim odprte sezname »${tipNaziv(t.tip)}« po predlogi? (${L.length})\n\nNajveč v enem seznamu:\n• ${vrst.join('\n• ') || 'vrstni red in točke »Drugo«'}${s.prest ? `\n\nNa »Drugo« istega sklopa se prestavi: ${oprN(s.prest)}.` : ''}\n\nOpravila in fotografije ostanejo. Ocena »Ustrezno« izbrisane točke se odstrani. Zaključeni seznami se ne spremenijo.`, 'Posodobi')) return 0;
  if (!await potrdiPovezave(P, t)) { toast('Seznami niso posodobljeni.', 3000); return 0; }
  let n = 0;
  for (const r of await pregledi(P.id)) {
    if (jeZakljucen(r) || tplOf(P, r) !== t || !uskladiSeznam(r, t)) continue;
    r.dirty = true; await DB.put('preg', r.id, r); n++;
  }
  S.preg = null;
  await skomApplyProject(P);
  toast(`Posodobljeni odprti seznami: ${n}.`, 3500);
  return n;
}

/* splošni komentarji iz Excela predloge: [{ opis, tocka }] → projekt; že obstoječih (isto besedilo) ne podvoji. Vrne število dodanih. */
const skomNovi = (P, tip, L) => (L || []).filter((k, i, A) => A.findIndex(x => pNorm(x.opis) === pNorm(k.opis)) === i && !(P.skom || []).some(x => x.tip === tip && pNorm(x.opis) === pNorm(k.opis)));
function dodajSkom(P, t, L) {
  const N = skomNovi(P, t.tip, L); P.skom = P.skom || [];
  for (const k of N) { const p = k.tocka && t.postavke.find(q => pTxt(q) === k.tocka); P.skom.push({ id: 'k_' + uid(), tip: t.tip, st: p ? p.st : stDrugo(t.postavke), opis: k.opis, datum: today(), avtor: CFG.user }); }
  return N.length;
}
const skomN = n => `${n} ${n % 100 === 1 ? 'splošni komentar' : n % 100 === 2 ? 'splošna komentarja' : n % 100 === 3 || n % 100 === 4 ? 'splošni komentarji' : 'splošnih komentarjev'}`;

/* uvoz točk iz Excela v obstoječo predlogo: iste točke obdržijo ključ */
function poveziUvoz(stare, nove) {
  const prosti = new Set(stare), out = nove.map(p => Object.assign({}, p, { st: '', oz: ozP(p) }));
  const vzemi = (p, s) => { p.st = s.st; prosti.delete(s); };
  const najdi = f => out.forEach(p => { if (p.st) return; const L = [...prosti].filter(s => f(s, p)); if (L.length === 1) vzemi(p, L[0]); });
  najdi((s, p) => ozP(s) === p.oz && pTxt(s) === pTxt(p));
  najdi((s, p) => ozP(s) === p.oz && pNorm(s.besedilo) === pNorm(p.besedilo));
  najdi((s, p) => pTxt(s) === pTxt(p));
  najdi((s, p) => ozP(s) === p.oz);
  najdi((s, p) => s.st === p.oz && /[a-z]/i.test(p.oz));   /* Excel, izvožen pred samodejnimi številkami (T1.2) */
  out.forEach(p => { if (!p.st) p.st = novKljuc(p.oz); });
  /* »Drugo« obdrži ključ, tudi če ga v Excelu ni */
  for (const s of stare.filter(q => q.sp)) {
    const p = out.find(q => q.st === s.st); if (p) { p.sp = 1; if (s.sz) p.sz = 1; continue; }
    if (s.sz) { out.push(clone(s)); continue; }
    const sk = ciljSklop(out, stare, s.st); if (sk != null && !out.some(q => q.sp && q.sklop === sk)) { const n = Object.assign(clone(s), { sklop: sk }); delete n.si; out.push(n); }
  }
  urediDrugo(out);
  return out;
}

/* ---------------- združevanje z druge naprave */
/* seznam druge strani, ki še ima stare ključe, poravna s preimenovanji te strani */
function poravnajKljuce(X, Y) {
  const map = {};
  for (const m of (X.prek || [])) {
    if ((Y.prek || []).some(q => q.from === m.from && q.to === m.to)) continue;
    const p = Y.predloga.postavke.find(q => q.st === m.from);
    if (p && pNorm(p.besedilo) === m.t && !Y.predloga.postavke.some(q => q.st === m.to && !(X.prek || []).some(w => w.from === m.to))) map[m.from] = { to: m.to, t: m.t };
  }
  if (Object.keys(map).length) rekey(Y, map);
}
/* katera različica točk obvelja: pri zaključenem seznamu tista s strani, ki ga je zaključila; sicer novejša uskladitev */
function zdruziPostavke(res, L, R) {
  const tl = L.predlogaTs || 0, tr = R.predlogaTs || 0; let v = tr > tl ? R : L;
  if (jeZakljucen(res)) {
    if (jeZakljucen(L) !== jeZakljucen(R)) v = jeZakljucen(L) ? L : R;
    else v = ((R.ts || {})['h.stanje'] || 0) > ((L.ts || {})['h.stanje'] || 0) ? R : L;
  }
  const sPrej = JSON.stringify(L.skomZ || 0), prej = postSig(L.predloga.postavke) + L.predloga.postavke.map(p => p.st);
  res.predloga = clone(v.predloga); if (v.tip) res.tip = v.tip;   /* seznam je lahko prestavljen pod drugo predlogo */
  if (v.predlogaTs) res.predlogaTs = v.predlogaTs; else delete res.predlogaTs;
  const sz = v.skomZ || L.skomZ || R.skomZ; if (jeZakljucen(res) && sz) res.skomZ = clone(sz); else delete res.skomZ;
  urediTocke(res, [L, R]);
  return postSig(res.predloga.postavke) + res.predloga.postavke.map(p => p.st) !== prej || JSON.stringify(res.skomZ || 0) !== sPrej ? 1 : 0;
}
