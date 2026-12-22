'use strict';
/* ================================================================ združevanje pregledov z več telefonov
   Vsaka posamezna odločitev ima svoj časovni žig (r.ts[ključ] = ms):
     h.datum / h.rok / h.stanje / h.zakljucil   glava pregleda
     p.<podpisnik>                               prisotni
     o.<točka>  k.<točka>                        ocena in komentar točke
     n.<id opombe>                               opomba kot celota (izbrisana = žig brez opombe)
     d.<del>.<id opombe>                         posamezen del opombe (opis, lokacija, stanje … glej NDEL)
     d.f:<fotografija>.<id opombe>               fotografija (izbrisana = žig brez fotografije)
   Pri združevanju za vsak ključ obvelja tista stran, ki ima novejši žig – ne glede na telefon. */

const HKEYS = ['datum', 'rok', 'stanje', 'zakljucil', 'splosno'];
/* deli opombe, ki se združujejo vsak zase: eden spremeni lokacijo, drugi opis → obveljata obe spremembi */
const NDEL = { op: n => n.opis || '', lo: n => [n.x == null ? '' : n.x, n.y == null ? '' : n.y, n.tocke || []], sj: n => n.stanje || '', kp: n => n.kom || '', to: n => n.st || '', da: n => n.datum || '', km: n => komList(n).map(k => k.id + (k.po ? '!' : '')) };
const NPUT = {
  op: (n, v) => { n.opis = v.opis || ''; }, sj: (n, v) => { n.stanje = v.stanje || ''; }, kp: (n, v) => { n.kom = v.kom || ''; }, to: (n, v) => { n.st = v.st; }, da: (n, v) => { n.datum = v.datum || ''; },
  lo: (n, v) => { n.x = v.x; n.y = v.y; if (v.tocke) n.tocke = clone(v.tocke); else delete n.tocke; } };
/* stalen ključ fotografije: izvirnik; k = ključ izvirnika, ki ga na tej napravi ni (starejši zipi ga niso imeli) */
const fotoKl = f => 'f:' + (f.k || f.o || f.a);
const delKl = (d, id) => 'd.' + d + '.' + id;
/* žigi delov opombe; prej neoznačeni deli dobijo dosedanji čas opombe */
function zigDelov(r, id, deli, now) {
  const T = r.ts = r.ts || {}, prej = T['n.' + id] || 0;
  if (prej) for (const d in NDEL) if (!T[delKl(d, id)]) T[delKl(d, id)] = prej;
  deli.forEach(d => { T[delKl(d, id)] = now; }); T['n.' + id] = now;
}
/* čas dela opombe. Če je opombo spreminjala starejša različica aplikacije (celota novejša od vseh delov), velja čas celote. */
function casi(r, id) {
  const T = r.ts || {}, n = T['n.' + id] || 0, suf = '.' + id; let mx = 0, ima = false;
  for (const k in T) if (k[0] === 'd' && k[1] === '.' && k.endsWith(suf)) { ima = true; if (T[k] > mx) mx = T[k]; }
  const cel = !ima || n > mx;
  return d => cel && d[1] !== ':' ? n : T[delKl(d, id)] || 0;
}
/* združi opombo, ki je na obeh straneh; W = stran, katere celota je novejša (za dele brez razlike v času) */
function zdruziOpombo(o, l, d, L, R, W, ts) {
  const tl = casi(L, l.id), tr = casi(R, l.id), jedro = W === R ? d : l;
  for (const k in NPUT) {
    const a = tl(k), b = tr(k);
    if (!same(NDEL[k](l), NDEL[k](d))) NPUT[k](o, a === b ? jedro : b > a ? d : l);
    if (Math.max(a, b)) ts[delKl(k, l.id)] = Math.max(a, b);
  }
  /* fotografije: ohranijo se dodane z obeh naprav; izbrisana ostane izbrisana */
  const drugo = jedro === l ? d : l, vse = (jedro.foto || []).concat((drugo.foto || []).filter(f => !(jedro.foto || []).some(g => fotoKl(g) === fotoKl(f))));
  o.foto = vse.map(f => {
    const k = fotoKl(f), a = (l.foto || []).find(g => fotoKl(g) === k), b = (d.foto || []).find(g => fotoKl(g) === k), ta = tl(k), tb = tr(k);
    if (a && b) return same(a, b) ? a : ta === tb ? (a.o !== a.a && b.o === b.a ? a : b.o !== b.a && a.o === a.a ? b : f) : tb > ta ? b : a;
    return a ? (tb > ta ? null : a) : (ta > tb ? null : b);
  }).filter(Boolean).map(clone);
  for (const X of [l, d]) dopolniKom(o, X);
  const s = spNovejsi(l.sp, d.sp); if (s) o.sp = clone(s);
}
function pregKeys(r) {
  const m = {};
  HKEYS.forEach(k => m['h.' + k] = JSON.stringify(r[k] == null ? '' : r[k]));
  Object.keys(r.prisotni || {}).forEach(p => m['p.' + p] = JSON.stringify(r.prisotni[p] || ''));
  Object.keys(r.podpisi || {}).forEach(p => m['s.' + p] = JSON.stringify(r.podpisi[p] || ''));
  Object.keys(r.odg || {}).forEach(st => { const a = r.odg[st] || {}; m['o.' + st] = JSON.stringify(a.o || ''); m['k.' + st] = JSON.stringify(a.k || ''); });
  (r.opombe || []).forEach(n => { m['n.' + n.id] = JSON.stringify(n); for (const d in NDEL) m[delKl(d, n.id)] = JSON.stringify(NDEL[d](n)); (n.foto || []).forEach(f => m[delKl(fotoKl(f), n.id)] = JSON.stringify(f)); });
  return m;
}
/* ob vsakem shranjevanju: označi spremenjene ključe s trenutnim časom */
function stampPreg(r) {
  const cur = pregKeys(r), old = S.pregSnap;
  if (old && S.pregSnapId === r.id) {
    const now = Date.now(); r.ts = r.ts || {};
    for (const n of (r.opombe || [])) {   /* najprej deli opomb, dokler je znan prejšnji čas celote */
      const kn = 'n.' + n.id; if (cur[kn] === old[kn]) continue;
      const suf = '.' + n.id, deli = Object.keys(NDEL).filter(d => cur[delKl(d, n.id)] !== old[delKl(d, n.id)]);
      for (const f of (n.foto || [])) if (cur[delKl(fotoKl(f), n.id)] !== old[delKl(fotoKl(f), n.id)]) deli.push(fotoKl(f));
      for (const k in old) if (k.startsWith('d.f:') && k.endsWith(suf) && !(k in cur)) deli.push(k.slice(2, -suf.length));   /* izbrisana fotografija */
      zigDelov(r, n.id, deli.length ? deli : ['km'], now);
    }
    /* prazno, ki ga prej ni bilo, ni sprememba: ocena točke ne sme povoziti komentarja z druge naprave (in obratno) */
    for (const k in cur) if (k[0] !== 'd' && cur[k] !== (old[k] === undefined ? '""' : old[k])) r.ts[k] = now;
    for (const k in old) if (!(k in cur) && 'nsp'.includes(k[0])) r.ts[k] = now;   // izbrisana opomba, podpis ali prisotni
  }
  S.pregSnap = cur; S.pregSnapId = r.id;
}
function snapPreg(r) { S.pregSnap = pregKeys(r); S.pregSnapId = r.id; }

function getVal(r, k) {
  const t = k[0], x = k.slice(2);
  if (t === 'h') return r[x] == null ? '' : r[x];
  if (t === 'p') return (r.prisotni || {})[x] || '';
  if (t === 's') return (r.podpisi || {})[x] || '';
  if (t === 'o' || t === 'k') return ((r.odg || {})[x] || {})[t] || '';
  return (r.opombe || []).find(n => n.id === x);
}
function setVal(r, k, v) {
  const t = k[0], x = k.slice(2);
  if (t === 'h') r[x] = v;
  else if (t === 's') { r.podpisi = r.podpisi || {}; if (v) r.podpisi[x] = v; else delete r.podpisi[x]; }
  else if (t === 'p') { r.prisotni = r.prisotni || {}; if (v) r.prisotni[x] = v; else delete r.prisotni[x]; }
  else if (t === 'o' || t === 'k') { r.odg = r.odg || {}; (r.odg[x] = r.odg[x] || {})[t] = v || ''; }
  else { r.opombe = (r.opombe || []).filter(n => n.id !== x); if (v) r.opombe.push(clone(v)); }
}
const same = (a, b) => JSON.stringify(a == null ? '' : a) === JSON.stringify(b == null ? '' : b);

/* žig ocene ali komentarja točke. Do 6.10.1 je prvi vnos označil oboje hkrati: prazno z istim časom ni prava sprememba */
function zigTocke(r, k) {
  const T = r.ts || {}, t = T[k] || 0; if (!t || (k[0] !== 'o' && k[0] !== 'k') || getVal(r, k)) return t;
  return T[(k[0] === 'o' ? 'k' : 'o') + k.slice(1)] === t ? 0 : t;
}
/* ista fotografija (isti prikaz), a brez izvirnika na eni strani: dobi ključ druge strani */
function poravnajFoto(X, Y) {
  for (const n of X.opombe || []) { const m = (Y.opombe || []).find(q => q.id === n.id); if (!m) continue;
    for (const f of n.foto || []) if (f.o === f.a && !f.k) { const g = (m.foto || []).find(q => q.a === f.a && fotoKl(q) !== fotoKl(f)); if (g) f.k = fotoKl(g).slice(2); } }
}
/* vrne {r: združen pregled, n: število prevzetih sprememb z druge strani} */
function mergePreg(L, R) {
  L = clone(L); R = clone(R); poravnajKljuce(L, R); poravnajKljuce(R, L); poravnajFoto(L, R); poravnajFoto(R, L);
  const res = clone(L), LT = L.ts || {}, RT = R.ts || {};
  res.ts = Object.assign({}, LT);
  const keys = new Set([...Object.keys(pregKeys(L)), ...Object.keys(pregKeys(R)), ...Object.keys(LT), ...Object.keys(RT)]);
  let n = 0;
  for (const k of keys) {
    if (/^..(__proto__|constructor|prototype)$/.test(k)) continue;
    if (k[0] === 'd') { if ((RT[k] || 0) > (res.ts[k] || 0)) res.ts[k] = RT[k]; continue; }   /* deli opomb: spodaj */
    const tl = zigTocke(L, k), tr = zigTocke(R, k), vl = getVal(L, k), vr = getVal(R, k);
    if (tr > tl) { if (!same(vl, vr)) { setVal(res, k, vr); n++; } res.ts[k] = tr; }
    else if (!tl && !tr && k[0] === 'n' && vl === undefined && vr !== undefined) { setVal(res, k, vr); n++; }   // stara opomba brez žiga
    else if (!tl && !tr && (vl === '' || vl == null) && vr) { setVal(res, k, vr); n++; }                     // prazno ← izpolnjeno
  }
  /* oznaka samodejne ocene (splošni komentar) sledi strani, katere ocena je novejša */
  for (const st in (res.odg || {})) if ((RT['o.' + st] || 0) > (LT['o.' + st] || 0)) { if (((R.odg || {})[st] || {}).skom) res.odg[st].skom = true; else delete res.odg[st].skom; }
  /* opombe po delih; komentarji in dodane fotografije se ohranijo z obeh naprav */
  for (const o of res.opombe) {
    const l = L.opombe.find(x => x.id === o.id), d = R.opombe.find(x => x.id === o.id); if (!l || !d) continue;
    zdruziOpombo(o, l, d, L, R, (RT['n.' + o.id] || 0) > (LT['n.' + o.id] || 0) ? R : L, res.ts);
    if (!same(o, l)) n++;
  }
  n += zdruziPostavke(res, L, R);
  renumber(res);
  res.sync = Object.assign({}, L.sync || {});
  res.sync.files = Object.assign({}, R.fotoDrive || {}, (L.sync || {}).files || {});
  return { r: res, n };
}
/* dve opombi z isto oznako (npr. O1 z dveh telefonov): starejša jo obdrži, novejša dobi naslednjo prosto številko */
function renumber(r) {
  const ts = n => (r.ts || {})['n.' + n.id] || 0;
  const list = r.opombe.slice().sort((a, b) => ts(a) - ts(b) || (a.id < b.id ? -1 : 1));
  const used = new Set(), max = {};
  const pre = n => (/^([A-Z]+)\d+$/.exec(n.oznaka || '') || [0, 'O'])[1];
  list.forEach(n => { const m = /^([A-Z]+)(\d+)$/.exec(n.oznaka || ''); if (m) max[m[1]] = Math.max(max[m[1]] || 0, +m[2]); });
  list.forEach(n => { if (used.has(n.oznaka)) { const p = pre(n); max[p] = (max[p] || 0) + 1; n.oznaka = p + max[p]; } used.add(n.oznaka); });
  const ord = n => (pre(n) === 'PRIM' ? 1000 : 0) + +(/\d+/.exec(n.oznaka || '') || [0])[0];
  r.opombe.sort((a, b) => ord(a) - ord(b));
}
/* fotografije, vgrajene v pregled.json */
async function putEmbedded(R0) {
  for (const id in (R0.fotoData || {})) if (!(await imgHas(id))) { if (!/^[A-Za-z0-9+/=\s]*$/.test(R0.fotoData[id])) continue; await imgPutRaw('data:image/jpeg;base64,' + R0.fotoData[id], id); }
}
async function fetchMissingPhotos(r) {
  for (const n of r.opombe) for (const f of napFoto(n)) {
    if (await imgHas(f.a) && f.o !== f.a && !(f.o && await imgHas(f.o))) { if (f.o && !f.k) f.k = f.o; f.o = f.a; }
  }
}
const pregFolder = r => `${r.cona} ${fazaTok(r)}`;


/* pregledi iz uvoženega projekta */
async function applyRemotePregs(P, list) {
  await poveziProjekt(P);
  const all = await pregledi(P.id), vZipu = new Set(list.map(r => r.id));
  let nNew = 0, nUpd = 0, miss = [], brezCone = [];   /* brezCone: seznami con, ki jih na tej napravi ni – ostanejo vidni v skupini »Brez cone« */
  for (let R0 of list) {
    const loc = all.find(x => x.id === R0.id) || all.filter(x => !vZipu.has(x.id) && x.cona === R0.cona && fazaId(x) === fazaId(R0)).sort((a, b) => a.created < b.created ? 1 : -1)[0];
    if (!P.cone.some(c => c.ime === (loc || R0).cona)) brezCone.push(R0.cona);
    loading(true, 'Pregled ' + R0.cona + ' …');
    if (R0._photos) await R0._photos();                                         // fotografije iz zipa naravnost v shrambo, ena naenkrat
    else if (R0._load) R0 = JSON.parse(new TextDecoder().decode(await R0._load()));
    await putEmbedded(R0);
    if (!loc) {
      const r = clone(R0);
      delete r.projekt; delete r.fotoDrive; delete r.fotoData; delete r.fotoFiles; delete r.fotoManj;
      if (await DB.get('preg', r.id)) r.id = 'r_' + uid();   /* isti id ima seznam drugega projekta */
      Object.assign(r, { proj: P.id, dirty: false, sync: { folder: pregFolder(R0), files: Object.assign({}, R0.fotoDrive || {}) }, ts: R0.ts || {} });
      await fetchMissingPhotos(r);
      await DB.put('preg', r.id, r); nNew++;
    } else {
      const m = mergePreg(loc, R0);
      if (!m.n) { R0 = null; imgTrim(); continue; }
      m.r.dirty = loc.dirty;
      await fetchMissingPhotos(m.r);
      await DB.put('preg', m.r.id, m.r); nUpd++;
    }
    // preverjanje: vse fotografije iz datoteke so res zapisane na napravi
    for (const id of new Set([...Object.keys(R0.fotoData || {}), ...Object.keys(R0.fotoFiles || {})])) if (!(await imgHas(id))) miss.push(R0.cona);
    R0 = null; imgTrim();
  }
  await popraviImena(P); await popraviPodpisnike(P); await urediSezname(P);
  await komPrenesi(P);
  return { nNew, nUpd, miss, brezCone: [...new Set(brezCone)] };
}
/* podpisnik je bil preimenovan na eni napravi, na drugi pa je bilo medtem vpisano ime ali podpis: gre k novemu nazivu */
async function popraviPodpisnike(P) {
  const M = Object.entries(P.podpIme || {}).filter(([s, n]) => !P.podpisniki.includes(s) && P.podpisniki.includes(n)); if (!M.length) return;
  for (const r of await pregledi(P.id)) { let ch = false; const T = r.ts = r.ts || {};
    for (const [s, n] of M) for (const [k, t] of [['prisotni', 'p.'], ['podpisi', 's.']]) { const v = (r[k] || {})[s]; if (!v) continue;
      if (!r[k][n] || (T[t + s] || 0) > (T[t + n] || 0)) { r[k][n] = v; T[t + n] = Math.max(T[t + s] || 0, T[t + n] || 0); } delete r[k][s]; ch = true; }
    if (ch) await DB.put('preg', r.id, r); }
}
async function countRemotePregs(P, list) {
  const all = await pregledi(P.id); let n = 0;
  for (const R0 of list) {
    const loc = all.find(x => x.id === R0.id) || all.find(x => x.cona === R0.cona && fazaId(x) === fazaId(R0));
    if (!loc || mergePreg(loc, R0).n) n++;
  }
  return n;
}
