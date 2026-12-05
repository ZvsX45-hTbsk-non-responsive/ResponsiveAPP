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
  return `<div class="bkp"><div><b>Varnostna kopija</b><br><small>Zadnji izvoz: ${agoTxt(b.age)}${b.dirty ? ' · ' + b.dirty + ' spremenjenih pregledov' : ''}. Podatki so samo na tej napravi.</small></div>
    <button class="btn mini pri" onclick="exportZip()">Izvozi zip</button></div>`;
}
async function askBackupAfterFinish() {
  const P = S.proj, b = await backupInfo(P);
  if (b.age < 2 * 3600e3) return;
  if (await sure(`Pregled je zaključen.\n\nShranim varnostno kopijo projekta (zip)? Zadnji izvoz: ${agoTxt(b.age)}.\nShrani jo npr. v iCloud ali na Drive.`, 'Izvozi zip')) exportZip();
}

/* ================================================================ 3) tloris stanja
   barva cone: siva = ni pregleda, modra = v teku, oranžna = odprta opravila, zelena = zaključeno brez odprtih opravil */
const ST_COL = { none: '#b9b9b9', run: '#4a78b5', open: '#e08a1e', ok: '#2f6f4e' };
const ST_TXT = { none: 'ni pregleda', run: 'v teku', open: 'odprta opravila', ok: 'zaključeno' };
async function coneStanja(P) {
  const all = await pregledi(P.id), out = {};
  for (const c of P.cone) {
    const prs = all.filter(r => r.cona === c.ime);
    if (!prs.length) { out[c.ime] = { s: 'none', prs }; continue; }
    const L = await opravilaCone(P, c.ime, all), open = L.filter(x => x.status !== 'Odpravljeno').length;
    const allDone = prs.every(r => r.stanje === 'Zaključeno');
    out[c.ime] = { s: open ? 'open' : allDone ? 'ok' : 'run', open, prs };
  }
  return out;
}
async function renderStanje(etazaId) {
  const P = S.proj;
  if (!P.etaze.length) return toast('Projekt nima tlorisov.');
  const e = P.etaze.find(x => x.id === etazaId) || P.etaze.find(x => x.id === S.stEtaza) || P.etaze[0];
  S.stEtaza = e.id; S.zoom = 1;
  const st = await coneStanja(P), src = await imgGet(e.img);
  S.stTip = S.stTip || S.tip || (P.tipi[0] || {}).tip;
  const zs = P.cone.filter(c => c.etaza === e.id && c.tip === S.stTip);
  const cnt = k => zs.filter(c => st[c.ime].s === k).length;
  const poly = c => c.pts.map(p => (p[0] * 1000).toFixed(1) + ',' + (p[1] * 1000 * e.h / e.w).toFixed(1)).join(' ');
  const cen = c => [c.pts.reduce((a, p) => a + p[0], 0) / c.pts.length, c.pts.reduce((a, p) => a + p[1], 0) / c.pts.length];
  const opr = S.stMode === 'opr';
  /* opravila etaže kot pike: lokacija je shranjena glede na izrez cone (c.box) → preračun na tloris etaže */
  let pins = [], brez = 0;
  if (opr) {
    const all = await pregledi(P.id);
    for (const c of zs) {
      const b = c.box || coneBox(c);
      for (const x of await opravilaCone(P, c.ime, all)) {
        if (x.status === 'Odpravljeno' && !S.stDone) continue;
        if (x.n.x === '' || x.n.x == null) { brez++; continue; }
        pins.push({ x: b[0] + x.n.x * (b[2] - b[0]), y: b[1] + x.n.y * (b[3] - b[1]), st: x.status, rid: x.r.id, nid: x.n.id });
      }
    }
    pins.sort((a, b) => OPR_ORDER[b.st] - OPR_ORDER[a.st]);   /* rdeče na vrhu */
  }
  const PIN = { 'Ni odpravljeno': 'var(--red)', 'Odprto': 'var(--acc)', 'Odpravljeno': 'var(--ok)' };
  render(head(`<button onclick="renderProj('pregledi')">Nazaj</button>`, 'Stanje · ' + e.ime, '') + `
  <div class="tabs" style="border-top:0">${P.etaze.map(x => `<button class="${x.id === e.id ? 'on' : ''}" onclick="renderStanje('${esc(x.id)}')">${esc(x.ime)}</button>`).join('')}</div>
  <div class="tabs" style="border-top:0">${P.tipi.filter(t => P.cone.some(c => c.etaza === e.id && c.tip === t.tip)).map(t => `<button class="${t.tip === S.stTip ? 'on' : ''}" onclick="S.stTip='${esc(t.tip)}';renderStanje()">${esc(t.naziv)}</button>`).join('')}</div>
  <main>
    <div class="seg" style="padding-top:10px"><button class="${opr ? '' : 'on'}" onclick="S.stMode='cone';renderStanje()">Stanje con</button><button class="${opr ? 'on' : ''}" onclick="S.stMode='opr';renderStanje()">Opravila na tlorisu</button></div>
    ${opr ? `<div class="stleg"><span><i class="dotp" style="background:var(--acc)"></i>odprto</span><span><i class="dotp" style="background:var(--red)"></i>ni odpravljeno</span><label style="margin-left:auto"><input type="checkbox" ${S.stDone ? 'checked' : ''} onchange="S.stDone=this.checked;renderStanje()"> odpravljena</label></div>`
      : `<div class="stleg">${Object.keys(ST_COL).map(k => `<span><i style="background:${ST_COL[k]}"></i>${ST_TXT[k]} <b>${cnt(k)}</b></span>`).join('')}</div>`}
    <div class="zone" id="zone" style="max-height:none"><div class="in" style="width:100%">
      <img src="${src}">
      <svg viewBox="0 0 1000 ${(1000 * e.h / e.w).toFixed(1)}" preserveAspectRatio="none">
        ${opr ? zs.map(c => `<polygon points="${poly(c)}" fill="none" stroke="#8a8f98" stroke-width="1.5" stroke-dasharray="6 4"></polygon>`).join('')
          : zs.map(c => `<polygon points="${poly(c)}" fill="${ST_COL[st[c.ime].s]}" fill-opacity=".38" stroke="${ST_COL[st[c.ime].s]}" stroke-width="3" onclick="stanjeCona('${esc(c.ime)}')" style="cursor:pointer"></polygon>`).join('')}
      </svg>
      ${opr ? pins.map(p => `<i class="opin" style="left:${p.x * 100}%;top:${p.y * 100}%;background:${PIN[p.st]}" onclick="openOpravilo('${esc(p.rid)}','${esc(p.nid)}')"></i>`).join('')
        : zs.map(c => { const [x, y] = cen(c), s = st[c.ime]; return `<div class="stlab" style="left:${x * 100}%;top:${y * 100}%;border-color:${ST_COL[s.s]}" onclick="stanjeCona('${esc(c.ime)}')">${esc(c.ime)}${s.open ? `<em>${s.open}</em>` : ''}</div>`; }).join('')}
    </div></div>
    ${zs.length ? '' : '<div class="empty">Na tej etaži ni con tega tipa.</div>'}
    <div class="hint">${opr ? (pins.length ? 'Tapni piko, da odpreš opravilo.' : 'Na tej etaži ni odprtih opravil.') + (brez ? ` ${brez} opravil nima lokacije (glej seznam Opravila).` : '') : 'Tapni cono za njene preglede in opravila.'} Povečava: ${isTouchDevice() ? 'razmakni dva prsta' : 'Ctrl + kolešček'}.</div>
  </main>`);
  const img = $('#zone img'); const fit = () => stanjeFit(zs, e); if (img.complete) fit(); else img.onload = fit;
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
  const vw = el.clientWidth, vh = Math.min(window.innerHeight * .62, 900);
  const z = Math.max(1, Math.min(6, 1 / (x1 - x0), vh / ((y1 - y0) * vw * e.h / e.w)));
  S.zoom = z; inn.style.width = (z * 100) + '%';
  el.style.maxHeight = vh + 'px';
  requestAnimationFrame(() => { el.scrollLeft = x0 * inn.clientWidth; el.scrollTop = y0 * inn.clientHeight; });
}
async function stanjeCona(cona) {
  const P = S.proj, st = (await coneStanja(P))[cona];
  const prs = st.prs.slice().sort((a, b) => a.vrsta > b.vrsta ? -1 : 1);
  const opts = prs.map(r => `${r.vrsta === 'KONČNI' ? 'PRIM' : 'QAC'} – ${r.stanje}`).concat(['Opravila cone' + (st.open ? ` (${st.open} odprtih)` : '')]);
  const a = await choose(`${cona} · ${ST_TXT[st.s]}`, opts);
  if (a === null) return;
  if (a < prs.length) return openPreg(prs[a].id);
  renderOpravila(cona, 'stanje');
}

/* ================================================================ 2) prostor na napravi */
async function storageLine() {
  try {
    const e = await navigator.storage.estimate(), mb = x => (x / 1048576).toFixed(0);
    const pct = e.quota ? e.usage / e.quota : 0;
    return `<div class="li" style="cursor:default"><div class="m"><b>Prostor na napravi</b><small>${mb(e.usage)} MB od ${mb(e.quota)} MB (${(pct * 100).toFixed(1)} %)${pct > .8 ? ' · <span style="color:var(--red)">skoraj poln – izvozi in izbriši stare projekte</span>' : ''}</small></div></div>`;
  } catch (er) { return ''; }
}
