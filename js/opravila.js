'use strict';
/* ================================================================ opravila (pomanjkljivosti) po conah
   Status opravila:
   - Odpravljeno / Ni odpravljeno  … kot je označeno v končnem pregledu
   - Odprto                        … še ni preverjeno v končnem pregledu (rok je le podatek) */

const OPR_ORDER = { 'Ni odpravljeno': 0, 'Odprto': 1, 'Odpravljeno': 2 };
const OPR_CLS = { 'Ni odpravljeno': 'nok', 'Odprto': 'open', 'Odpravljeno': 'ok' };

/* pregledi cone; razvrstitev po conah se za isti seznam naredi enkrat */
const PO_CONI = new WeakMap();
function poConi(all, cona) {
  let m = PO_CONI.get(all); if (!m) { m = new Map(); all.forEach(r => { if (!m.has(r.cona)) m.set(r.cona, []); m.get(r.cona).push(r); }); PO_CONI.set(all, m); }
  return m.get(cona) || [];
}
/* vsa opravila cone: vsaka pomanjkljivost enkrat, s stanjem iz zadnjega končnega pregleda */
async function opravilaCone(P, cona, all) {
  all = all || await pregledi(P.id);
  const prs = poConi(all, cona).slice().sort((a, b) => (a.datum || '') < (b.datum || '') ? -1 : 1);
  /* najkasnejša faza ima najnovejše stanje vsakega prevzetega opravila */
  const poFazi = prs.slice().sort((a, b) => fazaIx(b) - fazaIx(a) || ((a.created || '') < (b.created || '') ? 1 : -1));
  const out = [], seen = new Set();
  const status = (n, prev) => {
    const st = n.stanje || (prev && prev.stanje) || '';
    if (st === 'Odpravljeno' || st === 'Ni odpravljeno') return st;
    return 'Odprto';
  };
  /* najprej iz zadnjega končnega (ima najnovejše stanje), nato še iz ostalih */
  for (const r of poFazi) {
    for (const n of r.opombe) {
      const key = n.izvor || n.id;
      if (seen.has(key) || seen.has(n.id)) { seen.add(key); continue; }
      seen.add(key); seen.add(n.id); if (String(n.izvor || '').startsWith('odg:')) seen.add(n.izvor);
      out.push({ n, r, status: status(n), datum: n.datum || r.datum || '' });
    }
  }
  /* samo ustvarjena opravila – ocena Neustrezno brez opravila ni opravilo */
  return out.sort((a, b) => OPR_ORDER[a.status] - OPR_ORDER[b.status] ||  stOz(a.r, a.n.st).localeCompare(stOz(b.r, b.n.st), 'sl', { numeric: true }));
}

/* Pregledi · Opravila · vrstice: po conah, skupen filter */
async function renderOpravilaVse() {
  S.rerender = renderOpravilaVse; S.tab = 'pregledi'; S.pgKind = 'opr'; S.pgView = 'list';
  const { L, tot, odpr } = await oprPrikazana();
  pgShell(`${srchBox(S.oq, 'S.oq', 'Iskanje')}${oprCip(tot, odpr)}
    <div class="sec">${oprVrstice(L, tot, odpr)}</div>`);
  vrsticeVezi(); fillThumbs();
}
const oprCip = (tot, odpr) => `<div class="fchips">
      <button class="fchip${S.oprOdpr ? ' on' : ''}" onclick="S.oprOdpr=!S.oprOdpr;renderPg()">Samo odprta${S.oprOdpr ? ' ✕' : ''}</button>
      <span class="fsum">${odprtih(odpr)} · ${tot} vseh</span>
    </div>`;
/* izvoz: ista opravila in isti filter, s kljukicami */
const oprKljuc = x => x.r.id + '|' + x.n.id;
async function renderIzvozOpr() {
  const { L, tot, odpr } = await oprPrikazana(); if (!S.izv) return;
  S.izvL = L.map(oprKljuc);
  izvZaslon(oprVrstice(L, tot, odpr, true), oprCip(tot, odpr));
  vrsticeVezi(); fillThumbs();
}
/* opravila, ki ustrezajo filtru, iskanju in gumbu »Samo odprta« */
async function oprPrikazana() {
  const P = S.proj, all = await pregledi(P.id);
  if (S.oprOdpr == null) S.oprOdpr = true;
  const cz = {}; P.cone.forEach(c => cz[c.ime] = c);
  let L = [];
  for (const c of [...new Set(all.map(r => r.cona))]) {
    if (!vFiltru(S.tlSel, c)) continue;
    if (!vFiltru(S.tlPred, (cz[c] || {}).tip)) continue;
    for (const x of await opravilaCone(P, c, all)) L.push(Object.assign(x, { cona: c }));
  }
  L = L.filter(x => (!S.tlFaza || fazaId(x.r) === S.tlFaza) && (!S.tlSt || (S.tlSt !== 'Brez seznama' && stanjeTxt(x.r) === S.tlSt)) && tlDatumOk(x.n.datum || x.datum) && (!S.tlAvt || x.n.avtor === S.tlAvt));
  const tot = L.length, odpr = L.filter(x => x.status !== 'Odpravljeno').length;
  if (S.oprOdpr) L = L.filter(x => x.status !== 'Odpravljeno');
  const q = (S.oq || '').trim().toLowerCase();
  if (q) L = L.filter(x => [x.cona, x.n.oznaka, x.n.opis, stOz(x.r, x.n.st), stText(x.r, x.n.st), stSklop(x.r, x.n.st), x.n.kom, ...(x.n.komentarji || []).flatMap(k => [k.t, k.avtor, k.vloga])].join(' ').toLowerCase().includes(q));
  L.sort((a, b) => a.cona.localeCompare(b.cona, 'sl', { numeric: true }) || OPR_ORDER[a.status] - OPR_ORDER[b.status] || oznN(a.n) - oznN(b.n));
  return { L, tot, odpr };
}
function oprVrstice(L, tot, odpr, izb) {
  const cz = {}; S.proj.cone.forEach(c => cz[c.ime] = c);
  let last = null; const vrs = [], st = {}; L.forEach(x => { st[x.cona] = (st[x.cona] || 0) + 1; });
  for (const x of L) {
    let html = '';
    if (x.cona !== last) { last = x.cona; const c = cz[x.cona] || {}, n = st[x.cona];
      html += `<div class="ogrp${izb ? ' nofold' : ''}"${izb ? '' : ` onclick="renderOpravila(${jsq(x.cona)},'vse')"`}><b>${esc(x.cona)}</b>${c.naziv ? ' · ' + esc(c.naziv) : ''}<span>${n}</span></div>`; }
    vrs.push(html + oprRow(x, false, izb));
  }
  return vrs.length ? vrsticePo(vrs, [izb ? 'izv' : '', S.oprOdpr, S.oq, S.tlSel, S.tlPred, S.tlFaza, S.tlSt, S.tlAvt].join('|')) : `<div class="empty">${tot ? S.oprOdpr && !odpr ? 'Vsa opravila so odpravljena.' : 'Ni zadetkov.' : 'Ni opravil. Dodaš jih s + Nov ali v seznamu cone.'}</div>`;
}
/* dolg seznam se izriše po delih, ko se približaš koncu */
const VRS = { L: [], n: 0, k: '' };
function vrsticePo(L, k) { VRS.n = VRS.k === k ? Math.max(120, VRS.n) : 120; VRS.k = k; VRS.L = L; return L.slice(0, VRS.n).join('') + (L.length > VRS.n ? '<div id="vrsVec" style="height:60px"></div>' : ''); }
function vrsticeVezi() {
  const el = $('#vrsVec'); if (!el) return;
  new IntersectionObserver((e, io) => { if (!e.some(x => x.isIntersecting)) return; io.disconnect(); if (!el.isConnected) return;
    const d = VRS.L.slice(VRS.n, VRS.n + 120); VRS.n += d.length; el.insertAdjacentHTML('beforebegin', d.join('')); if (VRS.n < VRS.L.length) vrsticeVezi(); else el.remove(); if (S.izv) izvKljukice(); fillThumbs(); }, { rootMargin: '1200px' }).observe(el);
}
async function oprEtaza() {
  if (S.oprEt) { S.oprEt = null; return renderOpravilaVse(); }
  const a = await meni('Etaža', S.proj.etaze.map(e => e.ime)); if (a == null) return;
  S.oprEt = S.proj.etaze[a].id; renderOpravilaVse();
}
/* vrstica opravila: pika · oznaka · točka · opis · datum (cona) · sličica */
function oprRow(x, zCono, izb) {
  const f = (x.n.foto || [])[0], odg = String(x.n.id).startsWith('odg:');
  const html = `${izb ? `<label class="orow izv"><input type="checkbox" value="${esc(oprKljuc(x))}"${S.izv.has(oprKljuc(x)) ? ' checked' : ''} onchange="izvOznaci(this)">` : `<div class="orow" onclick="openOpravilo(${jsq(x.r.id)},${jsq(x.n.id)})">`}
    <i class="odot ${OPR_CLS[x.status]}"></i>
    <div class="ob"><b>${esc(x.n.oznaka || stLabel(x.n.st, x.r))}</b>
      <div class="ot2">${esc(x.n.st === SPL ? 'Splošno' : stOz(x.r, x.n.st) + ' ' + stText(x.r, x.n.st) + ' – ' + stSklop(x.r, x.n.st))}</div>
      ${x.n.opis && !odg ? `<div class="oo2">${esc(x.n.opis)}</div>` : ''}
      ${(x.n.komentarji || []).length ? `<div class="oo2 okm">${esc((k => (k.avtor ? k.avtor + ': ' : '') + (k.t || 'slika'))(x.n.komentarji[x.n.komentarji.length - 1]))}${x.n.komentarji.length > 1 ? ' (+' + (x.n.komentarji.length - 1) + ')' : ''}</div>` : ''}
      ${x.n.sp ? `<small class="osp">${esc(spTxt(x.n, true))}</small>` : ''}
      <small>${esc([(x.n.sp && x.datum ? 'Ugotovljeno ' : '') + relDate(x.datum), zCono ? x.cona : '', x.status === 'Odprto' ? '' : x.status.toLowerCase()].filter(Boolean).join(' · '))}</small></div>
    ${f ? `<span class="oth" data-img="${esc(f.a)}"></span>` : '<span class="oth none"></span>'}
  </${izb ? 'label' : 'div'}>`;
  return izb || odg || x.r.stanje === 'Zaključeno' ? html : swipe(html, [['Izbriši', `delOpr(${jsq(x.r.id)},${jsq(x.n.id)})`, 'del']]);
}

/* opravila ene cone */
async function renderOpravila(cona, back) {
  S.oprCona = cona;
  const P = S.proj, L = await opravilaCone(P, cona);
  const c = P.cone.find(x => x.ime === cona) || {};
  S.oprBack = back || S.oprBack || 'vse'; if (back === 'preg' && S.preg) S.oprPreg = S.preg.id;
  const cnt = s => L.filter(x => x.status === s).length;
  const backJs = S.oprBack === 'preg' ? `openPreg(${jsq(S.oprPreg || '')})` : S.oprBack === 'stanje' ? 'renderStanje()' : S.oprBack === 'cone' ? `renderProj('tlorisi')` : 'renderOpravilaVse()';
  render(head(`<button onclick="${backJs}">Nazaj</button>`, 'Opravila · ' + cona, '') + `
  <main id="oprStran">
    <div class="sec">
      <div class="row"><span class="k">Cona</span><span class="v"><b>${esc(cona)}</b>${c.naziv ? '<br><small style="color:var(--mut)">' + esc(c.naziv) + '</small>' : ''}</span></div>
      <div class="row"><span class="k">Opravila</span><span class="v">${L.length} skupaj · odprto: ${cnt('Odprto')} · ni odpravljeno: ${cnt('Ni odpravljeno')} · odpravljeno: ${cnt('Odpravljeno')}</span></div>
    </div>
    <div class="sec">${L.length ? L.map(x => oprRow(x, false)).join('') : '<div class="empty">Ni opravil.</div>'}</div>
  </main>`);
  fillThumbs();
}
/* »danes«, »včeraj«, »pred 3 dnevi«, sicer datum */
function relDate(iso) {
  if (!iso) return '';
  const d = Math.round((new Date(today() + 'T12:00:00') - new Date(String(iso).slice(0, 10) + 'T12:00:00')) / 864e5);
  return d === 0 ? 'danes' : d === 1 ? 'včeraj' : d === 2 ? 'predvčerajšnjim' : d > 2 && d < 7 ? `pred ${d} dnevi` : fmtDate(iso);
}
/* sličice fotografij po izrisu (iz IndexedDB) */
const SLIC = new Map();   /* pomanjšane sličice (največ 600); polne fotografije se za seznam ne držijo v pomnilniku */
async function slicica(id) {
  if (SLIC.has(id)) return SLIC.get(id);
  const u = await imgRaw(id); if (!u) return null;
  const im = await loadImage(u), c = document.createElement('canvas'), s = Math.min(im.naturalWidth, im.naturalHeight); c.width = c.height = 176;
  c.getContext('2d').drawImage(im, (im.naturalWidth - s) / 2, (im.naturalHeight - s) / 2, s, s, 0, 0, 176, 176);
  if (SLIC.size > 600) SLIC.delete(SLIC.keys().next().value);
  const t = c.toDataURL('image/jpeg', .7); SLIC.set(id, t); return t;
}
let slicIO = null;
function fillThumbs() {
  if (slicIO) slicIO.disconnect();
  slicIO = new IntersectionObserver(L => L.forEach(async e => {
    const el = e.target; if (!e.isIntersecting || !el.dataset.img) return; slicIO.unobserve(el);
    const id = el.dataset.img; el.removeAttribute('data-img');
    try { const src = await slicica(id); if (src && el.isConnected) el.style.backgroundImage = `url("${src}")`; } catch (x) { console.warn(x); }
  }), { rootMargin: '300px' });
  document.querySelectorAll('.oth[data-img]').forEach(el => slicIO.observe(el));
}
async function openOpravilo(rid, nid) {
  const back = { y: window.scrollY, cona: $('#oprStran') ? S.oprCona : null };   /* odprto s seznama opravil / tlorisa: po Shrani/Prekliči nazaj tja */
  await openPreg(rid);
  if (R().opombe.some(n => n.id === nid)) { openNap(nid); S.napBack = back; }
}

/* ================================================================ izvoz opravil v Excel (za izvajalca) */
async function exportOpravila(izbrana) {
  const P = S.proj, all = await pregledi(P.id), rows = [];
  const cone = [...new Set(all.map(r => r.cona))].sort((a, b) => a.localeCompare(b, 'sl', { numeric: true }));
  for (const c of cone) {
    const z = P.cone.find(x => x.ime === c) || {}, et = (P.etaze.find(e => e.id === z.etaza) || {}).ime || '';
    for (const x of await opravilaCone(P, c, all)) {
      if (!izbrana.has(oprKljuc(x))) continue;
      rows.push([[c], [et], [tipNaziv(z.tip || x.r.tip)], [fazaKr(x.r)], [x.n.oznaka || ''], [stSklop(x.r, x.n.st)], [stLabel(x.n.st, x.r)], [stText(x.r, x.n.st)], [x.n.opis || ''], [x.datum ? fmtDate(x.datum) : ''], [x.status, x.status === 'Odpravljeno' ? 0 : 1], [[x.n.kom || ''].concat((x.n.komentarji || []).map(k => komCas(k.d) + [k.avtor, k.vloga].filter(Boolean).map(s => ', ' + s).join('') + ': ' + (k.t || '') + ((k.foto || []).length ? ` [${k.foto.length} foto]` : ''))).filter(Boolean).join('\n')], [String(x.n.foto.length || '')]]);
    }
  }
  if (!rows.length) { toast('Ni opravil.'); return false; }
  const head = ['Cona', 'Etaža', 'Predloga', 'Faza', 'Oznaka', 'Sklop', 'Točka', 'Besedilo točke', 'Opis pomanjkljivosti', 'Ugotovljeno', 'Stanje', 'Komentar', 'Fotografij'];
  const b64 = await makeXlsx([[[P.ime + ' – ' + 'opravila', 1]], [['Izvoženo ' + nowStr() + ' · ' + rows.length + ' opravil', 3]], [], head.map(h => [h, 2])].concat(rows.map(r => r.map(c => [c[0]]))), [12, 14, 14, 7, 9, 30, 7, 40, 44, 12, 14, 30, 9], 4, 'Opravila');
  return await shareFile(b64ToBlob(b64, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'), safeName(`${P.ime} opravila ${today()}`) + '.xlsx', `Seznam opravil (${rows.length}) je pripravljen.`);
}
