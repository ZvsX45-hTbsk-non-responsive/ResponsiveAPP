'use strict';
/* ================================================================ povezava točk predloge s seznami
   p.st = stalen ključ točke (ocene, opravila, splošni komentarji in časovni žigi so vezani nanj); nikoli se ne spremeni.
   p.oz = vidna oznaka (T7, T8 …), če se razlikuje od ključa. Stare točke imajo ključ = oznaka, zato se ujemajo na vseh napravah.
   Odprti seznami se po shranjevanju predloge (s potrditvijo) uskladijo z njo; zaključeni se vsebinsko nikoli ne spremenijo.
     r.idv = 1       točke seznama so že povezane s predlogo
     r.nep           nepotrjene povezave starih seznamov: [{ st, t }] – ista oznaka, drugo besedilo (vprašamo ob prvi uskladitvi)
     r.prek          preimenovani ključi: [{ from, to, t }] – da se pri združevanju poravna tudi seznam z druge naprave
     r.predlogaTs    čas zadnje uskladitve s predlogo (pri združevanju obvelja novejša) */
const ozP = p => (p && (p.oz || String(p.st || '').split('~')[0])) || '';
const stOz = (r, st) => ozP(((r && r.predloga && r.predloga.postavke) || []).find(p => p.st === st) || { st });
const novKljuc = oz => `${oz || 'T'}~${uid()}`;
const pNorm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const pTxt = p => pNorm(p.sklop) + '|' + pNorm(p.besedilo);
const pHash = s => { let h = 5381; for (const c of String(s)) h = ((h * 33) ^ c.codePointAt(0)) >>> 0; return h.toString(36); };
const postSig = L => JSON.stringify(L.map(p => [p.sklop, ozP(p), p.besedilo, p.obvezno === 'NE' ? 'NE' : 'DA']));
const jeZakljucen = r => r.stanje === 'Zaključeno';

/* predloga, iz katere je seznam (po ID; če je ni več – npr. znova uvožena – po skupini con) */
function tplOf(P, r) {
  return P.predloge.find(t => t.id === r.predloga.id) || P.predloge.find(t => t.tip === r.tip) || null;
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
      if (m) { n.izvor = 'odg:' + m.to; if (!jeZakljucen(r)) n.st = m.to; ch = true; }
    } else {
      const o = src.opombe.find(x => x.id === n.izvor);
      if (o && o.st !== n.st && !jeZakljucen(r)) { n.st = o.st; ch = true; }
    }
  }
  return ch;
}

/* primerja star seznam s predlogo: map = zanesljivo iste točke pod drugo oznako, nep = ista oznaka, drugo besedilo */
function primerjaj(r, t) {
  const L = r.predloga.postavke, U = t.postavke, uBy = new Map(U.map(p => [p.st, p]));
  /* preimenovan sklop: starega imena v predlogi ni več, vse skupne točke pa so v istem novem sklopu */
  const sk = {}; L.forEach(p => { const u = uBy.get(p.st); if (u && pNorm(u.besedilo) === pNorm(p.besedilo)) (sk[p.sklop] = sk[p.sklop] || new Set()).add(u.sklop); });
  const isti = p => { const u = uBy.get(p.st); return !!u && pNorm(u.besedilo) === pNorm(p.besedilo) && (pNorm(u.sklop) === pNorm(p.sklop) || (sk[p.sklop].size === 1 && !U.some(q => pNorm(q.sklop) === pNorm(p.sklop)))); };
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
async function poveziProjekt(P) {
  const all = await pregledi(P.id), ch = new Set();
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
  for (const r of all) { const src = r.izvor && all.find(x => x.id === r.izvor); if (src && izvorSledi(r, src)) { dopolniPostavke(r, [src]); ch.add(r); } }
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
  let i = out.length; for (let k = out.length - 1; k >= 0; k--) if (out[k].sklop === p.sklop) { i = k + 1; break; }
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

/* odprt seznam uskladi s predlogo; vrne povzetek ali null, če sprememb ni */
function uskladiSeznam(r, t) {
  const cur = r.predloga.postavke, out = clone(t.postavke), has = new Set(out.map(p => p.st)), old = new Map(cur.map(p => [p.st, p]));
  const q = { nove: 0, sprem: 0, odstr: 0, ohr: 0 };
  for (const p of cur) if (!has.has(p.st)) { if (tockaVRabi(r, p.st)) { vstaviTocko(out, p, cur); q.ohr++; } else q.odstr++; }
  for (const p of t.postavke) { const o = old.get(p.st); if (!o) q.nove++; else if (postSig([o]) !== postSig([p])) q.sprem++; }
  if (postSig(cur) === postSig(out) && cur.every((p, i) => p.st === out[i].st)) return null;
  const v = new Set(out.map(p => p.st));
  for (const st in r.odg) if (!v.has(st)) delete r.odg[st];
  Object.assign(r.predloga, { id: t.id, naziv: t.naziv, verzija: t.verzija, postavke: out });
  r.predlogaTs = Date.now();
  return q;
}

/* po spremembi predloge: vpraša in uskladi odprte sezname. rocno = tudi sporoči, če ni kaj posodobiti */
async function ponudiUskladitev(P, t, rocno) {
  await poveziProjekt(P);
  const odprti = (await pregledi(P.id)).filter(r => !jeZakljucen(r) && tplOf(P, r) === t);
  const L = odprti.filter(r => (r.nep && r.nep.length) || uskladiSeznam(clone(r), t));
  if (!L.length) { if (rocno) toast(odprti.length ? 'Vsi odprti seznami so že posodobljeni.' : 'Ni odprtih seznamov te predloge.', 3000); return 0; }
  const s = { nove: 0, sprem: 0, odstr: 0, ohr: 0 };
  L.forEach(r => { const q = uskladiSeznam(clone(r), t); if (q) for (const k in s) s[k] = Math.max(s[k], q[k]); });
  const vrst = [s.sprem && `spremenjene točke: ${s.sprem}`, s.nove && `nove točke: ${s.nove}`, s.odstr && `odstranjene točke: ${s.odstr}`, s.ohr && `izbrisane, a ostanejo zaradi ocene ali opravila: ${s.ohr}`].filter(Boolean);
  if (!await sure(`Posodobim odprte sezname »${tipNaziv(t.tip)}« po predlogi? (${L.length})\n\nNajveč v enem seznamu:\n• ${vrst.join('\n• ') || 'vrstni red točk'}\n\nOcene, opravila in fotografije ostanejo. Zaključeni seznami se ne spremenijo.`, 'Posodobi')) return 0;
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

/* uvoz točk iz Excela v obstoječo predlogo: iste točke obdržijo ključ */
function poveziUvoz(stare, nove) {
  const prosti = new Set(stare), out = nove.map(p => Object.assign({}, p, { st: '', oz: ozP(p) }));
  const vzemi = (p, s) => { p.st = s.st; prosti.delete(s); };
  const najdi = f => out.forEach(p => { if (p.st) return; const L = [...prosti].filter(s => f(s, p)); if (L.length === 1) vzemi(p, L[0]); });
  najdi((s, p) => ozP(s) === p.oz && pTxt(s) === pTxt(p));
  najdi((s, p) => ozP(s) === p.oz && pNorm(s.besedilo) === pNorm(p.besedilo));
  najdi((s, p) => pTxt(s) === pTxt(p));
  najdi((s, p) => ozP(s) === p.oz);
  out.forEach(p => { if (!p.st) p.st = novKljuc(p.oz); });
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
  const prej = postSig(L.predloga.postavke) + L.predloga.postavke.map(p => p.st);
  res.predloga = clone(v.predloga);
  if (v.predlogaTs) res.predlogaTs = v.predlogaTs; else delete res.predlogaTs;
  dopolniPostavke(res, [L, R]);
  return postSig(res.predloga.postavke) + res.predloga.postavke.map(p => p.st) !== prej ? 1 : 0;
}
