'use strict';
/* ================================================================ 1) varnostna kopija
   P.lastExport (ms) se nastavi ob uspešnem izvozu zipa. Opozorilo, ko so spremembe in je od izvoza minilo > 1 dan. */
async function backupInfo(P) {
  const all = await pregledi(P.id), dirty = all.filter(r => r.dirty).length;
  const age = P.lastExport ? Date.now() - P.lastExport : Infinity;
  return { dirty, age, need: (dirty > 0 || P.dirty) && age > 24 * 3600e3 };
}
const agoTxt = ms => ms === Infinity ? 'še nikoli' : ms < 3600e3 ? 'pred manj kot uro' : ms < 86400e3 ? 'pred ' + Math.round(ms / 3600e3) + ' h' : 'pred ' + Math.round(ms / 86400e3) + ' dnevi';
async function backupBanner(P) {
  const b = await backupInfo(P);
  if (!b.need) return '';
  return `<div class="bkp2" onclick="exportZip()"><span>Varnostna kopija: zadnji izvoz ${agoTxt(b.age)}${b.dirty ? ' · ' + sklon(b.dirty, 'sprememba', 'spremembi', 'spremembe', 'sprememb') : ''}</span><b>Izvozi</b></div>`;
}
async function askBackupAfterFinish(id) {
  const P = S.proj; if (!P) return; const b = await backupInfo(P);
  if (S.proj !== P || !S.preg || S.preg.id !== id || S.preg.stanje !== 'Zaključeno' || vidno('#dlg') || vidno('#ov') || STK.zapri) return;   /* uporabnik že dela nekaj drugega */
  if (b.age < 2 * 3600e3) return;
  if (await sure(`Pregled je zaključen.\n\nShranim varnostno kopijo projekta (zip)? Zadnji izvoz: ${agoTxt(b.age)}.\nShrani jo npr. v iCloud ali na Drive.`, 'Izvozi')) exportZip();
}

/* ================================================================ 3) tloris stanja
   barva cone: siva = ni pregleda, modra = v teku, oranžna = odprta opravila, zelena = zaključeno brez odprtih opravil */
const ST_COL = { none: '#b9b9b9', run: '#4a78b5', open: '#e08a1e', ok: '#2f6f4e' };
const ST_TXT = { none: 'ni pregleda', run: 'v teku', open: 'odprta opravila', ok: 'zaključeno' };
async function coneStanja(P) {
  const all = await pregledi(P.id), out = {};
  for (const c of P.cone) {
    const prs = poConi(all, c.ime);
    if (!prs.length) { out[c.ime] = { s: 'none', prs }; continue; }
    const L = await opravilaCone(P, c.ime, all), open = L.filter(x => x.status !== 'Odpravljeno').length;
    const allDone = prs.every(r => r.stanje === 'Zaključeno');
    out[c.ime] = { s: open ? 'open' : allDone ? 'ok' : 'run', open, prs };
  }
  return out;
}
/* ================================================================ Tloris: cone, seznami (oznaka na sredini cone) in opravila na enem mestu
   tap na cono → njen seznam in opravila spodaj · tap na številko → opravilo · + → tapni mesto → novo opravilo (obhod) */
async function renderStanje(etazaId) {
  const P = S.proj;
  if (!P.etaze.length) {   /* prikaz na tlorisu ni mogoč: nazaj na vrstice, sicer se zaslon ne da več zapustiti */
    S.pgView = 'list'; S.tlAdd = false; toast('Projekt še nima tlorisov. Dodaš jih z zobnikom → Tlorisi in cone.', 4500); return renderPg();
  }
  const e = P.etaze.find(x => x.id === etazaId) || P.etaze.find(x => x.id === S.stEtaza) || P.etaze[0];
  const z0 = $('#zone'), keep = z0 && S.stEtaza === e.id && S.zoom !== 1 ? [z0.scrollLeft, z0.scrollTop, z0.style.maxHeight] : null;
  if (S.stEtaza !== e.id) { S.tlIzb = null; S.tlNear = null; S.zoom = 1; }
  S.stEtaza = e.id;
  const all = await pregledi(P.id), src = await imgGet(e.img), SEZ = (S.pgKind || 'sez') === 'sez';
  S.tab = 'pregledi'; S.pgView = 'map'; S.seznam = false;
  const preds = P.predloge.filter(t => P.cone.some(c => c.etaza === e.id && c.tip === t.tip));
  if (S.tlPred && !preds.some(t => t.tip === S.tlPred)) S.tlPred = '';
  const zs = P.cone.filter(c => c.etaza === e.id && c.pts && c.pts.length > 2 && (!S.tlPred || c.tip === S.tlPred));
  const sel = zs.find(c => c.ime === S.tlIzb) || zs.find(c => c.ime === S.tlSel) || null;   /* tlIzb = izbrana cona (dotik), tlSel = filter */
  const fz = SEZ && (S.tlFaza || S.tlDat || S.tlAvt) ? new Set((() => { const a = S.tlSel, b = S.tlSt; S.tlSel = null; S.tlSt = ''; try { return pgFilterPreg(all); } finally { S.tlSel = a; S.tlSt = b; } })().map(r => r.id)) : null;
  const poly = c => c.pts.map(p => (p[0] * 1000).toFixed(1) + ',' + (p[1] * 1000 * e.h / e.w).toFixed(1)).join(' ');
  const cen = c => [c.pts.reduce((a, p) => a + p[0], 0) / c.pts.length, c.pts.reduce((a, p) => a + p[1], 0) / c.pts.length];
  const PIN = { 'Ni odpravljeno': 'var(--pnok)', 'Odprto': 'var(--opn)', 'Odpravljeno': 'var(--ok)' };
  const info = {};
  let pins = ''; const near = [];
  for (const c of zs) {
    const vsi = poConi(all, c.ime), prs = vsi.filter(x => !fz || fz.has(x.id)).sort((a, b) => fazaIx(b) - fazaIx(a) || (a.created < b.created ? 1 : -1));
    const r = prs[0];   /* PRIM, če obstaja, sicer QAC */
    if (S.tlSt && (r ? stanjeTxt(r) : 'Brez seznama') !== S.tlSt) { info[c.ime] = { r, L: [], open: 0, skip: true }; continue; }
    if (fz && !prs.length) { info[c.ime] = { r, L: [], open: 0, skip: true }; continue; }
    const L = (await opravilaCone(P, c.ime, all)).filter(x => (!S.tlFaza || fazaId(x.r) === S.tlFaza) && tlDatumOk(x.n.datum) && (!S.tlAvt || x.n.avtor === S.tlAvt)), open = L.filter(x => x.status !== 'Odpravljeno').length;
    info[c.ime] = { r, L, open, prs };
    if (SEZ) continue;
    const b = c.box || coneBox(c), dim = sel && sel !== c ? ' dim' : '';
    for (const x of L) {
      if (!ptsOf(x.n).length && x.n.oznaka) {   /* opravilo brez lokacije: črtkano na sredini cone */
        const [px, py] = cen(c); near.push({ x: px, y: py, o: x, c });
        pins += `<i class="tld nolok${dim}" style="left:${px * 100}%;top:${py * 100}%;border-color:${PIN[x.status]}"></i>`;
      }
      for (const q of ptsOf(x.n)) {
        const px = b[0] + q.x * (b[2] - b[0]), py = b[1] + q.y * (b[3] - b[1]);
        near.push({ x: px, y: py, o: x, c });
        pins += `<i class="tld${dim}" style="left:${px * 100}%;top:${py * 100}%;background:${PIN[x.status]}"></i>`;   /* majhna pika brez številke; tap → seznam najbližjih spodaj */
      }
    }
  }
  /* seznam = majhen kvadratek na sredini cone (brez napisov); tap na tloris pokaže najbližje sezname in opravila */
  const lab = c => { const i = info[c.ime], [x, y] = cen(c), r = i.r;
    const cls = !r ? 'none' : r.stanje === 'Zaključeno' && !i.open ? 'z' : '';
    return ''; };   /* seznam nima lokacije – na tlorisu ga ne kažemo */
  const labs = zs.filter(c => !info[c.ime].skip).map(lab).join('');
  let sheet;
  if (SEZ) {   /* izvoz s tlorisa: vsi seznami projekta; omejijo ga le vklopljeni filtri, ne staro iskanje iz seznama ali izbrana cona */
    const f = S.tlFaza || S.tlPred || S.tlSt || S.tlDat || S.tlAvt, iz = S.tlSel; S.tlSel = null;
    S.sezShown = f ? pgFilterPreg(all).map(r => r.id) : null; S.tlSel = iz;
  }
  S.oprShown = SEZ ? null : zs.flatMap(c => (info[c.ime].L || []).map(x => Object.assign(x, { cona: c.ime })));
  if (SEZ && sel) {
    const i = info[sel.ime];
    sheet = `<div class="sec tlsheet"><div class="tlh"><div><b>${esc(sel.ime)}</b>${sel.naziv ? ' · ' + esc(sel.naziv) : ''}<small>${esc(tipNaziv(sel.tip))}${i.prs && i.prs.length ? '' : ' · še brez seznama'}</small></div><button class="btn mini" onclick="tlSelect(null)">✕</button></div>
      ${i.prs && i.prs.length ? pregRows(i.prs, true) : `<div class="acts" style="padding-top:6px"><button class="btn pri" onclick="tlNovSez(${jsq(sel.ime)})">+ Nov seznam</button></div>`}</div>`;
  } else if (SEZ) sheet = `<div class="tlleg"><span><i class="g"></i>brez seznama</span><span><i class="y"></i>odprt</span><span><i class="z"></i>zaključen</span></div><div class="hint" style="padding:4px 16px 10px">${tp(isPC() ? 'Tapni cono – desno se pokažejo njeni seznami.' : 'Tapni cono – spodaj se pokažejo njeni seznami.')}</div>`;
  else if (sel) {
    const i = info[sel.ime], r = i.r, L = i.L.filter(x => x.n.oznaka).sort((a, b) => OPR_ORDER[a.status] - OPR_ORDER[b.status] || oznN(a.n) - oznN(b.n));
    const brez = i.L.filter(x => !x.n.oznaka).map(x => stLabel(x.n.st, x.r));   /* neustrezne točke brez opravila */
    sheet = `<div class="sec tlsheet">
      <div class="tlh"><div><b>${esc(sel.ime)}</b>${sel.naziv ? ' · ' + esc(sel.naziv) : ''}<small>${esc(tipNaziv(sel.tip))} · ${r ? `${fazaKr(r)} · ${esc(stanjeTxt(r))}${r.updated ? ' · ' + esc(fmtDate(r.updated) + r.updated.slice(10)) : ''}` : 'še brez seznama'}</small></div><button class="btn mini" onclick="tlSelect(null)">✕</button></div>
      ${L.length ? L.map(x => `<div class="tlr" onclick="openOpravilo(${jsq(x.r.id)},${jsq(x.n.id)})"><i style="background:${PIN[x.status]}"></i><b>${esc(x.n.oznaka)}</b><span>${esc(stLabel(x.n.st, x.r))} ${esc(x.n.opis || '')}</span></div>`).join('') : '<div class="hint" style="padding:8px 0">Ni opravil.</div>'}
      ${brez.length ? `<div class="tlr" style="cursor:default"><i style="background:var(--opn)"></i><span>Neustrezno brez opravila: ${esc(brez.join(', '))}</span></div>` : ''}
      <div class="acts" style="padding-top:10px">${r ? `<button class="btn pri" onclick="openPreg(${jsq(r.id)})">Odpri seznam</button>` : ''}<button class="btn" onclick="S.tlAdd=true;renderStanje()">+ Opravilo v coni</button></div></div>`;
  } else if (S.tlNear) {
    const k = e.h / e.w, d = q => Math.hypot(q.x - S.tlNear.x, (q.y - S.tlNear.y) * k);
    const L = near.sort((a, b) => d(a) - d(b)).slice(0, 12);
    /* seznam cone, v katero si tapnil (če obstaja) */
    const zc = zs.filter(c => inPoly(S.tlNear.x, S.tlNear.y, c.pts)).sort((a, b) => polyArea(a.pts) - polyArea(b.pts))[0], zi = zc && info[zc.ime];
    sheet = `<div class="sec tlsheet"><div class="tlh"><div><b>Najbližje</b><small>po oddaljenosti od izbranega mesta</small></div><button class="btn mini" onclick="S.tlNear=null;renderStanje()">✕</button></div>
      ${L.map(q => q.r ? `<div class="tlr" onclick="openPreg(${jsq(q.r.id)})"><i class="sq ${q.r.stanje === 'Zaključeno' ? 'z' : ''}"></i><b>${esc(q.c.ime)}</b><span>${fazaKr(q.r)} seznam · ${esc(stanjeTxt(q.r))}${q.i.open ? ' · ' + odprtih(q.i.open) : ''}</span></div>`
        : `<div class="tlr" onclick="openOpravilo(${jsq(q.o.r.id)},${jsq(q.o.n.id)})"><i style="background:${PIN[q.o.status]}"></i><b>${esc(q.o.n.oznaka)}</b><span>${esc(q.c.ime)} · ${esc(stLabel(q.o.n.st, q.o.r))} ${esc(q.o.n.opis || '')}</span></div>`).join('') || '<div class="hint">Nič v bližini.</div>'}</div>`;
  } else sheet = `<div class="hint" style="padding:10px 16px">${tp(`Tapni piko ali mesto na tlorisu – ${isPC() ? 'desno' : 'spodaj'} se pokažejo najbližja opravila · <b>+ Nov</b> za novo opravilo.`)}</div>`;
  const zcls = c => { const i = info[c.ime]; if (!i || i.skip) return 'skip'; const p = i.prs || []; return !p.length ? 'g' : p.every(r => r.stanje === 'Zaključeno') ? 'z' : 'y'; };
  const polys = SEZ ? zs.filter(c => zcls(c) !== 'skip').map(c => `<polygon points="${poly(c)}" class="st ${zcls(c)}${sel === c ? ' sel' : ''}"></polygon>`).join('')
    : (sel ? [sel] : S.tlPred ? zs : []).map(c => `<polygon points="${poly(c)}" class="on"></polygon>`).join('');
  pgShell(`
    ${etTabs(e)}
    ${S.tlAdd ? `<div class="tladd">${tp('Tapni mesto novega opravila')} <button onclick="S.tlAdd=false;renderStanje()">Prekliči</button></div>` : ''}
    <div class="tlgrid"><div class="tlmap">    <div style="position:relative"><div class="zone tlz${S.tlAdd ? ' add' : ''}" id="zone" style="max-height:none"><div class="in" style="width:100%" onclick="tlTap(event,${jsq(e.id)})">
      <img class="plan-t" data-et="${esc(e.id)}" src="${src}" draggable="false">
      <svg viewBox="0 0 1000 ${(1000 * e.h / e.w).toFixed(1)}" preserveAspectRatio="none" style="pointer-events:none"><defs><filter id="tlf" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="8"/></filter></defs><g>${polys}</g></svg>
      ${labs}${pins}${S.tlNear && !sel && !SEZ ? `<div class="tlmark" style="left:${S.tlNear.x * 100}%;top:${S.tlNear.y * 100}%"></div>` : ''}
    </div></div><div class="zgumbi"><button aria-label="Povečaj" onclick="zoomZone($('#zone'),(S.zoom||1)*1.5)">+</button><button aria-label="Pomanjšaj" onclick="zoomZone($('#zone'),(S.zoom||1)/1.5)">−</button></div></div>
    ${zs.length ? '' : `<div class="empty">${S.tlPred ? 'Na tem tlorisu ni con izbrane predloge.' : 'Na tem tlorisu še ni con. Narišeš jih z zobnikom → Tlorisi in cone.'}</div>`}</div>
    <div class="tlside">${sheet}</div></div>`);
  const img = $('#zone img'), inn = $('#zone .in');
  if (keep) { const z = $('#zone'); inn.style.width = (S.zoom * 100) + '%'; z.style.maxHeight = keep[2]; requestAnimationFrame(() => { z.scrollLeft = keep[0]; z.scrollTop = keep[1]; }); }
  const fit = () => { if (S.zoom === 1) stanjeFit(sel && !SEZ ? [sel] : zs, e); spreadPins(inn); };
  if (img.complete) fit(); else img.onload = fit;
}
const ICO_FUN = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" style="vertical-align:-4px"><path d="M4 5h16l-6 7.5V19l-4-2v-4.5z"/></svg>';
const tlDatumOk = d => !S.tlDat || ((d || '') >= S.tlDat.od && (d || '') <= S.tlDat.do);
function tlClear() { S.tlFaza = ''; S.tlNear = null; S.tlSel = null; S.tlIzb = null; S.tlPred = ''; S.tlSt = ''; S.tlDat = null; S.tlAvt = ''; S.zoom = 1; renderPg(); }
/* en gumb (lijak) → meni: cona, predloga, status seznama, datum ugotovitve, avtor */
async function tlFilterMenu() {
  const P = S.proj, map = S.pgView === 'map', e = P.etaze.find(x => x.id === S.stEtaza) || P.etaze[0] || {}, all = await pregledi(P.id);
  const cone = P.cone.filter(c => (!map || c.etaza === e.id) && (!map || (c.pts && c.pts.length > 2))).sort((a, b) => a.ime.localeCompare(b.ime, 'sl', { numeric: true }));
  const preds = P.predloge.filter(t => cone.some(c => c.tip === t.tip));
  const avt = [...new Set(all.filter(r => cone.some(c => c.ime === r.cona)).flatMap(r => r.opombe.map(n => n.avtor)).filter(Boolean))].sort();
  const d0 = n => addDays(new Date(), -n);
  const DAT = { '': 'Vsi', d0: 'Danes', d7: 'Zadnjih 7 dni', d30: 'Zadnjih 30 dni', dan: 'Izbran dan' };
  const f = await dialog('Filter', { fields: [
    { key: 'cona', label: 'Cona', value: S.tlSel || '', choices: [{ v: '', t: 'Vse' }].concat(cone.map(c => ({ v: c.ime, t: c.ime + (c.naziv ? ' – ' + c.naziv : '') }))) },
    { key: 'pred', label: 'Predloga', value: S.tlPred || '', choices: [{ v: '', t: 'Vse' }].concat(preds.map(t => ({ v: t.tip, t: tipNaziv(t.tip) }))) },
    { key: 'fz', label: 'Faza', value: S.tlFaza || '', choices: [{ v: '', t: 'Vse' }].concat(fazeP().map(f => ({ v: f.id, t: f.kr + ' – ' + f.ime }))) },
    { key: 'st', label: 'Status seznama', value: S.tlSt || '', choices: [{ v: '', t: 'Vsi' }, { v: 'Odprto', t: 'Odprto' }, { v: 'Zaključeno', t: 'Zaključeno' }, { v: 'Brez seznama', t: 'Brez seznama' }] },
    { key: 'dat', label: 'Datum ugotovitve', value: S.tlDat ? S.tlDat.k : '', choices: Object.keys(DAT).map(k => ({ v: k, t: DAT[k] })) },
    { key: 'dan', label: 'Dan', type: 'date', showIf: { key: 'dat', v: 'dan' }, value: S.tlDat && S.tlDat.k === 'dan' ? S.tlDat.od : today() },
    { key: 'avt', label: 'Avtor opravila', value: S.tlAvt || '', choices: [{ v: '', t: 'Vsi' }].concat(avt.map(a => ({ v: a, t: a }))) }
  ], ok: 'Filtriraj' });
  if (!f) return;
  S.tlIzb = null; S.tlSel = f.cona || null; S.tlPred = f.pred; S.tlFaza = f.fz; S.tlSt = f.st; S.tlAvt = f.avt; S.zoom = 1;
  S.tlDat = !f.dat ? null : f.dat === 'dan' ? { k: 'dan', od: f.dan, do: f.dan, t: fmtDate(f.dan) }
    : { k: f.dat, od: d0(+f.dat.slice(1)), do: today(), t: DAT[f.dat] };
  if (S.tlSel && S.tlPred && (cone.find(c => c.ime === S.tlSel) || {}).tip !== S.tlPred) S.tlSel = null;
  renderPg();
}
function tlSelect(ime) { if (!ime && !S.tlIzb) S.tlSel = null; S.tlIzb = ime; S.tlNear = null; S.zoom = 1; renderStanje(); }
/* tap na tloris: v načinu + novo opravilo, sicer izbira cone */
function tlTap(ev, etazaId) {
  const img = $('#zone img'), rc = img.getBoundingClientRect();
  const fx = (ev.clientX - rc.left) / rc.width, fy = (ev.clientY - rc.top) / rc.height;
  if (S.tlAdd) { S.tlAdd = false; return obhodAt(fx, fy, etazaId); }
  if ((S.pgKind || 'sez') === 'sez') {   /* seznami: tap izbere cono */
    const P = S.proj, c = P.cone.filter(z => z.etaza === etazaId && z.pts && z.pts.length > 2 && inPoly(fx, fy, z.pts)).sort((a, b) => polyArea(a.pts) - polyArea(b.pts))[0];
    S.tlIzb = c ? c.ime : null; S.tlNear = null; return renderStanje(etazaId);
  }
  S.tlIzb = null; S.tlNear = { x: fx, y: fy }; renderStanje(etazaId);
}
/* okvir izreza cone (kot v makeCrop), za stare cone brez shranjenega okvirja */
function coneBox(c) {
  const xs = c.pts.map(p => p[0]), ys = c.pts.map(p => p[1]), pad = 0.03;
  return [Math.max(0, Math.min(...xs) - pad), Math.max(0, Math.min(...ys) - pad), Math.min(1, Math.max(...xs) + pad), Math.min(1, Math.max(...ys) + pad)];
}
/* povečaj na območje con */
function stanjeFit(zs, e) {
  const el = $('#zone'), inn = el && el.querySelector('.in'); if (!inn || !zs.length) return;
  const xs = zs.flatMap(c => c.pts.map(p => p[0])), ys = zs.flatMap(c => c.pts.map(p => p[1]));
  const x0 = Math.max(0, Math.min(...xs) - .02), x1 = Math.min(1, Math.max(...xs) + .02), y0 = Math.max(0, Math.min(...ys) - .03), y1 = Math.min(1, Math.max(...ys) + .03);
  const vw = el.clientWidth, vh = isPC() ? window.innerHeight - el.getBoundingClientRect().top - 90 : Math.min(window.innerHeight * .62, 900);
  const z = Math.max(1, Math.min(6, 1 / (x1 - x0), vh / ((y1 - y0) * vw * e.h / e.w)));
  S.zoom = z; inn.style.width = (z * 100) + '%';
  el.style.maxHeight = vh + 'px';
  requestAnimationFrame(() => { el.scrollLeft = x0 * inn.clientWidth; el.scrollTop = y0 * inn.clientHeight; });
}
async function stanjeCona(cona) {
  const P = S.proj, st = (await coneStanja(P))[cona];
  const prs = st.prs.slice().sort((a, b) => a.vrsta > b.vrsta ? -1 : 1);
  const opts = prs.map(r => `${fazaKr(r)} – ${stanjeTxt(r)}`).concat(['Opravila cone' + (st.open ? ` (${odprtih(st.open)})` : '')]);
  const a = await meni(`${cona} · ${ST_TXT[st.s]}`, opts);
  if (a === null) return;
  if (a < prs.length) return openPreg(prs[a].id);
  renderOpravila(cona, 'stanje');
}

/* ================================================================ 2) prostor na napravi */
async function storageLine() {
  try {
    const e = await navigator.storage.estimate(), mb = x => (x / 1048576).toFixed(0);
    const pct = e.quota ? e.usage / e.quota : 0;
    return nrow({ title: 'Prostor na napravi', sub: `${mb(e.usage)} MB od ${mb(e.quota)} MB${pct > .8 ? ' · skoraj poln – izvozi in izbriši stare projekte' : ''}`, right: (pct * 100).toFixed(1) + ' %', cls: 'static' });
  } catch (er) { return ''; }
}

/* ================================================================ 4) obhod po tlorisu
   tap na tloris → cona iz lege → opravilo v QAC te cone (če seznama ni, se ustvari) s to lokacijo */
function inPoly(x, y, pts) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const polyArea = pts => Math.abs(pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
async function obhodAt(fx, fy, etazaId) {
  const P = S.proj;
  const hits = P.cone.filter(c => c.etaza === etazaId && (!S.tlPred || c.tip === S.tlPred) && c.pts && c.pts.length > 2 && inPoly(fx, fy, c.pts)).sort((a, b) => polyArea(a.pts) - polyArea(b.pts));
  if (!hits.length) { renderStanje(etazaId); return toast('Na tem mestu ni cone.'); }
  const c = hits[0], all = await pregledi(P.id);
  /* opravilo se doda v zadnjo fazo cone (prejšnje so zamrznjene) */
  let r = all.filter(x => x.cona === c.ime).sort((a, b) => fazaIx(b) - fazaIx(a) || (a.created < b.created ? 1 : -1))[0];
  let st = ''; S.obhodZak = null;
  const tocka = async () => { const f = await izberiTocko(r, `${c.ime} – novo opravilo`); return f ? f.st : ''; };   /* pred zapisom: preklic ne spremeni ničesar */
  if (r && r.stanje === 'Zaključeno') {
    if (!await sure(`${fazaKr(r)} cone ${c.ime} je zaključen.\n\nGa ponovno odprem in dodam opravilo?`, 'Odpri')) return renderStanje(etazaId);
    if (!(st = await tocka())) return renderStanje(etazaId);
    const zak = { id: r.id, skomZ: r.skomZ }; S.obhodZak = zak;
    r.stanje = 'Odprto'; delete r.skomZ; stampPreg(r); r.dirty = true; await DB.put('preg', r.id, r);
  }
  if (!r) {
    const tpl = P.predloge.find(t => t.tip === c.tip);
    if (!tpl) { renderStanje(etazaId); return toast(`Cona ${c.ime} nima predloge.`); }
    const F0 = fazeP(P)[0];
    if (!await sure(`Cona ${c.ime}${c.naziv ? ' – ' + c.naziv : ''} še nima seznama.\n\nUstvarim ${F0.kr}?`, 'Ustvari')) return renderStanje(etazaId);
    r = { id: 'r_' + uid(), proj: P.id, cona: c.ime, tip: c.tip, vrsta: F0.vrsta, faza: F0.id, stanje: 'Odprto',
      predloga: { id: tpl.id, naziv: tpl.naziv, verzija: tpl.verzija, uvod: tpl.uvod, postavke: clone(tpl.postavke) }, idv: 1,
      datum: today(), rok: '', prisotni: {}, odg: {}, opombe: [], izvor: '', created: nowStr(), avtor: CFG.user, dirty: true, sync: {}, ts: {} };
    await DB.put('preg', r.id, r);
  }
  const b = c.box || coneBox(c);
  const lx = +((fx - b[0]) / (b[2] - b[0])).toFixed(4), ly = +((fy - b[1]) / (b[3] - b[1])).toFixed(4);
  await openPreg(r.id);
  if (!st) { r = R(); if (!(st = await tocka())) return renderStanje(etazaId); }
  S.obhod = etazaId; S.tlIzb = c.ime;   /* točka postane Neustrezno šele ob Shrani */
  await newNap(st);
  S.nap.x = lx; S.nap.y = ly;
  renderNap();
  if (canCam()) camFlow();
}

/* nov QAC za cono s tlorisa (seznami) */
async function tlNovSez(ime) {
  const c = S.proj.cone.find(x => x.ime === ime); if (!c) return toast(`Cone ${ime} ni več v projektu, zato novega seznama zanjo ni mogoče ustvariti.`, 4500);
  const F = fazeP(), ix = Math.max(-1, ...(await pregledi(S.proj.id)).filter(r => r.cona === ime).map(r => fazaIx(r)));   /* predlagaj naslednjo fazo cone */
  if (ix >= 0 && ix >= F.length - 1) return toast(`Cona ${ime} že ima zadnjo fazo (${F[F.length - 1].kr}). Novo fazo dodaš z zobnikom → Faze.`, 5000);
  S.tip = c.tip; S.seznam = false; S.novCona = ime; S.novFaza = F[ix + 1].id; renderNovi();
}

/* zavihki nadstropij; če ima nadstropje več risb, druga vrstica z risbami */
const nadOf = x => x.nad || x.ime;
function etTabs(e) {
  const P = S.proj, nads = [...new Set(P.etaze.map(nadOf))], ris = P.etaze.filter(x => nadOf(x) === nadOf(e));
  const pick = n => { const L = P.etaze.filter(x => nadOf(x) === n); return (L.find(x => x.id === (S.nadRis || {})[n]) || L[0]).id; };
  S.nadRis = S.nadRis || {}; S.nadRis[nadOf(e)] = e.id;
  return (nads.length > 1 ? `<div class="tabs" style="border-top:0">${nads.map(n => `<button class="${n === nadOf(e) ? 'on' : ''}" onclick="renderStanje(${jsq(pick(n))})">${esc(n)}</button>`).join('')}</div>` : '')
    + (ris.length > 1 ? `<div class="tabs ris">${ris.map(x => `<button class="${x.id === e.id ? 'on' : ''}" onclick="renderStanje(${jsq(x.id)})">${esc(x.ime)}</button>`).join('')}</div>` : '');
}
