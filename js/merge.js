'use strict';
/* ================================================================ združevanje pregledov z več telefonov
   Vsaka posamezna odločitev ima svoj časovni žig (r.ts[ključ] = ms):
     h.datum / h.rok / h.stanje / h.zakljucil   glava pregleda
     p.<podpisnik>                               prisotni
     o.<točka>  k.<točka>                        ocena in komentar točke
     n.<id opombe>                               opomba (izbrisana = žig brez opombe)
   Pri združevanju za vsak ključ obvelja tista stran, ki ima novejši žig – ne glede na telefon. */

const HKEYS = ['datum', 'rok', 'stanje', 'zakljucil', 'splosno'];
function pregKeys(r) {
  const m = {};
  HKEYS.forEach(k => m['h.' + k] = JSON.stringify(r[k] == null ? '' : r[k]));
  Object.keys(r.prisotni || {}).forEach(p => m['p.' + p] = JSON.stringify(r.prisotni[p] || ''));
  Object.keys(r.podpisi || {}).forEach(p => m['s.' + p] = JSON.stringify(r.podpisi[p] || ''));
  Object.keys(r.odg || {}).forEach(st => { const a = r.odg[st] || {}; m['o.' + st] = JSON.stringify(a.o || ''); m['k.' + st] = JSON.stringify(a.k || ''); });
  (r.opombe || []).forEach(n => m['n.' + n.id] = JSON.stringify(n));
  return m;
}
/* ob vsakem shranjevanju: označi spremenjene ključe s trenutnim časom */
function stampPreg(r) {
  const cur = pregKeys(r), old = S.pregSnap;
  if (old && S.pregSnapId === r.id) {
    const now = Date.now(); r.ts = r.ts || {};
    for (const k in cur) if (cur[k] !== old[k]) r.ts[k] = now;
    for (const k in old) if (!(k in cur) && k[0] === 'n') r.ts[k] = now;   // izbrisana opomba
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

/* vrne {r: združen pregled, n: število prevzetih sprememb z druge strani} */
function mergePreg(L, R) {
  L = clone(L); R = clone(R); poravnajKljuce(L, R); poravnajKljuce(R, L);
  const res = clone(L), LT = L.ts || {}, RT = R.ts || {};
  res.ts = Object.assign({}, LT);
  const keys = new Set([...Object.keys(pregKeys(L)), ...Object.keys(pregKeys(R)), ...Object.keys(LT), ...Object.keys(RT)]);
  let n = 0;
  for (const k of keys) {
    const tl = LT[k] || 0, tr = RT[k] || 0, vl = getVal(L, k), vr = getVal(R, k);
    if (tr > tl) { if (!same(vl, vr)) { setVal(res, k, vr); n++; } res.ts[k] = tr; }
    else if (!tl && !tr && k[0] === 'n' && vl === undefined && vr !== undefined) { setVal(res, k, vr); n++; }   // stara opomba brez žiga
    else if (!tl && !tr && (vl === '' || vl == null) && vr) { setVal(res, k, vr); n++; }                     // prazno ← izpolnjeno
  }
  /* komentarji: ohranijo se z obeh naprav, tudi če je opravilo spremenjeno na eni sami */
  for (const o of res.opombe) for (const X of [L, R]) { const v = X.opombe.find(x => x.id === o.id); if (v) dopolniKom(o, v); }
  for (const o of res.opombe) { const l = L.opombe.find(x => x.id === o.id); if (l && komList(o).length !== komList(l).length) n++; }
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
  for (const id in (R0.fotoData || {})) if (!(await imgHas(id))) await imgPutRaw('data:image/jpeg;base64,' + R0.fotoData[id], id);
}
async function fetchMissingPhotos(r) {
  for (const n of r.opombe) for (const f of napFoto(n)) {
    if (await imgGet(f.a)) { if (!f.o || !(await imgGet(f.o))) f.o = f.a; continue; }
  }
}
const pregFolder = r => `${r.cona} ${fazaTok(r)}`;


/* pregledi iz uvoženega projekta */
async function applyRemotePregs(P, list) {
  await poveziProjekt(P);
  const all = await pregledi(P.id);
  let nNew = 0, nUpd = 0, miss = [];
  for (let R0 of list) {
    const loc = all.find(x => x.id === R0.id) || all.filter(x => x.cona === R0.cona && fazaId(x) === fazaId(R0)).sort((a, b) => a.created < b.created ? 1 : -1)[0];
    if (!P.cone.some(c => c.ime === R0.cona)) continue;
    loading(true, 'Pregled ' + R0.cona + ' …');
    if (R0._photos) await R0._photos();                                         // fotografije iz zipa naravnost v shrambo, ena naenkrat
    else if (R0._load) R0 = JSON.parse(new TextDecoder().decode(await R0._load()));
    await putEmbedded(R0);
    if (!loc) {
      const r = clone(R0);
      delete r.projekt; delete r.fotoDrive; delete r.fotoData; delete r.fotoFiles;
      if (all.some(x => x.id === r.id)) r.id = 'r_' + uid();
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
  await komPrenesi(P);
  return { nNew, nUpd, miss };
}
async function countRemotePregs(P, list) {
  const all = await pregledi(P.id); let n = 0;
  for (const R0 of list) {
    if (!P.cone.some(c => c.ime === R0.cona)) continue;
    const loc = all.find(x => x.id === R0.id) || all.find(x => x.cona === R0.cona && fazaId(x) === fazaId(R0));
    if (!loc || mergePreg(loc, R0).n) n++;
  }
  return n;
}
