'use strict';
/* ================================================================ opravila (pomanjkljivosti) po conah
   Status opravila:
   - Odpravljeno / Ni odpravljeno  … kot je označeno v končnem pregledu
   - Odprto                        … še ni preverjeno v končnem pregledu (rok je le podatek) */

const OPR_ORDER = { 'Ni odpravljeno': 0, 'Odprto': 1, 'Odpravljeno': 2 };
const OPR_CLS = { 'Ni odpravljeno': 'nok', 'Odprto': 'open', 'Odpravljeno': 'ok' };

/* vsa opravila cone: vsaka pomanjkljivost enkrat, s stanjem iz zadnjega končnega pregleda */
async function opravilaCone(P, cona, all) {
  all = all || await pregledi(P.id);
  const prs = all.filter(r => r.cona === cona).sort((a, b) => (a.datum || '') < (b.datum || '') ? -1 : 1);
  const koncni = prs.filter(r => r.vrsta === 'KONČNI');
  const zadnji = koncni[koncni.length - 1];
  const out = [], seen = new Set();
  const status = (n, prev) => {
    const st = n.stanje || (prev && prev.stanje) || '';
    if (st === 'Odpravljeno' || st === 'Ni odpravljeno') return st;
    return 'Odprto';
  };
  /* najprej iz zadnjega končnega (ima najnovejše stanje), nato še iz ostalih */
  for (const r of [zadnji, ...prs.slice().reverse()].filter(Boolean)) {
    for (const n of r.opombe) {
      const key = n.izvor || n.id;
      if (seen.has(key) || seen.has(n.id)) continue;
      seen.add(key); seen.add(n.id); if (String(n.izvor || '').startsWith('odg:')) seen.add(n.izvor);
      out.push({ n, r, status: status(n), datum: n.datum || r.datum || '' });
    }
  }
  /* točke, ocenjene kot Neustrezno brez opombe (še niso v končnem) */
  for (const r of prs.filter(x => x.vrsta === 'PRVI').reverse()) {
    for (const it of r.predloga.postavke) {
      const o = r.odg[it.st] || {};
      if (!isNok(o.o) || r.opombe.some(n => n.st === it.st) || seen.has('odg:' + it.st)) continue;
      seen.add('odg:' + it.st);
      out.push({ n: { id: 'odg:' + it.st, st: it.st, opis: o.k || 'Ocenjeno kot neustrezno (brez opombe).', oseba: '', rok: r.rok || '', foto: [] }, r, status: 'Odprto', datum: r.datum || '' });
    }
  }
  return out.sort((a, b) => OPR_ORDER[a.status] - OPR_ORDER[b.status] ||  a.n.st.localeCompare(b.n.st, 'sl', { numeric: true }));
}

/* seznam con z opravili */
async function renderOpravilaVse() {
  const P = S.proj, all = await pregledi(P.id);
  S.rerender = renderOpravilaVse; S.fold = S.fold || {};
  if (S.oprOdpr == null) S.oprOdpr = true;
  const cone = [...new Set(all.map(r => r.cona))], rows = {};
  for (const c of cone) {
    const L = await opravilaCone(P, c, all); if (!L.length) continue;
    const cnt = s => L.filter(x => x.status === s).length;
    rows[c] = { n: L.length, open: cnt('Odprto'), nok: cnt('Ni odpravljeno'), ok: cnt('Odpravljeno') };
  }
  const q = (S.oq || '').trim().toLowerCase();
  const show = c => { const x = rows[c], z = P.cone.find(k => k.ime === c) || {}; return x && (!S.oprOdpr || x.open + x.nok) && (!q || [c, z.naziv].join(' ').toLowerCase().includes(q)); };
  const crow = c => { const x = rows[c], z = P.cone.find(k => k.ime === c) || {}, od = x.open + x.nok;
    return nrow({ dot: x.nok ? 'var(--pnok)' : x.open ? 'var(--opn)' : 'var(--ok)', title: esc(c), sub: esc([z.naziv, `${x.n} opravil` + (x.ok ? ` · ${x.ok} odpravljenih` : '')].filter(Boolean).join(' · ')), right: od || '✓', rcls: od ? 'warn' : 'okc', on: `renderOpravila('${esc(c)}','vse')` }); };
  const sorted = Object.keys(rows).filter(show).sort((a, b) => a.localeCompare(b, 'sl', { numeric: true }));
  const et = P.etaze.map(e => ({ e, L: sorted.filter(c => (P.cone.find(k => k.ime === c) || {}).etaza === e.id) })).filter(x => x.L.length);
  const brez = sorted.filter(c => !P.etaze.some(e => (P.cone.find(k => k.ime === c) || {}).etaza === e.id));
  const tot = Object.values(rows).reduce((a, x) => a + x.open + x.nok, 0);
  render(head(`<button onclick="pregBack()">Nazaj</button>`, 'Opravila', '') + `
  <main>
    ${srchBox(S.oq, 'S.oq', 'Iskanje cone')}
    <div class="fchips"><button class="fchip${S.oprOdpr ? ' on' : ''}" onclick="S.oprOdpr=!S.oprOdpr;renderOpravilaVse()">Samo z odprtimi${S.oprOdpr ? ' ✕' : ''}</button><span class="fsum">${tot} odprtih skupaj</span></div>
    <div class="sec tree${q ? " flat" : ""}">${sorted.length ? (q ? sorted.map(crow).join('') : et.map(x => { const k = 'o' + x.e.id, open = S.fold[k] !== false;
      return `<div class="tnode f" onclick="S.fold['${k}']=${open ? 'false' : 'true'};renderOpravilaVse()"><span class="tw">${open ? '⌄' : '›'}</span>${ICO.folder}<b>${esc(x.e.ime)}</b><span class="tc">${x.L.reduce((a, c) => a + rows[c].open + rows[c].nok, 0) || ''}</span></div>` + (open ? x.L.map(crow).join('') : ''); }).join('') + brez.map(crow).join(''))
      : `<div class="empty">${Object.keys(rows).length ? 'Ni odprtih opravil.' : 'Ni še nobenih pomanjkljivosti.'}</div>`}</div>
  </main>
  <div class="bar"><button class="btn" onclick="exportOpravila(true)">Excel – odprta</button><button class="btn" onclick="exportOpravila(false)">Excel – vsa</button></div>`);
}

/* opravila ene cone */
async function renderOpravila(cona, back) {
  S.oprCona = cona;
  const P = S.proj, L = await opravilaCone(P, cona);
  const c = P.cone.find(x => x.ime === cona) || {};
  S.oprBack = back || S.oprBack || 'vse';
  const cnt = s => L.filter(x => x.status === s).length;
  const backJs = S.oprBack === 'preg' ? `openPreg('${esc(S.preg && S.preg.id || '')}')` : S.oprBack === 'stanje' ? 'renderStanje()' : S.oprBack === 'cone' ? `renderProj('tlorisi')` : 'renderOpravilaVse()';
  render(head(`<button onclick="${backJs}">Nazaj</button>`, 'Opravila · ' + cona, '') + `
  <main>
    <div class="sec">
      <div class="row"><span class="k">Cona</span><span class="v"><b>${esc(cona)}</b>${c.naziv ? '<br><small style="color:var(--mut)">' + esc(c.naziv) + '</small>' : ''}</span></div>
      <div class="row"><span class="k">Opravila</span><span class="v">${L.length} skupaj · ${cnt('Odprto')} odprtih · ${cnt('Ni odpravljeno')} ni odpravljenih · ${cnt('Odpravljeno')} odpravljenih</span></div>
    </div>
    <div class="sec">${L.length ? L.map(x => {
      const f = (x.n.foto || [])[0];
      const odg = String(x.n.id).startsWith('odg:');
      const html = `<div class="orow" onclick="openOpravilo('${esc(x.r.id)}','${esc(x.n.id)}')">
        <i class="odot ${OPR_CLS[x.status]}"></i>
        <div class="ob"><b>${esc(x.n.oznaka || stLabel(x.n.st))}</b>
          <div class="ot">${esc(x.n.st === SPL ? (x.n.opis || 'Splošno') : x.n.st + ' ' + stText(x.r, x.n.st) + ' – ' + stSklop(x.r, x.n.st))}</div>
          <small>${esc([relDate(x.datum), x.status === 'Odprto' ? '' : x.status.toLowerCase()].filter(Boolean).join(' · '))}</small></div>
        ${f ? `<span class="oth" data-img="${esc(f.a)}"></span>` : '<span class="oth none"></span>'}
      </div>`;
      return odg || x.r.stanje === 'Zaključeno' ? html : swipe(html, [['Izbriši', `delOpr('${esc(x.r.id)}','${esc(x.n.id)}')`, 'del']]);
    }).join('') : '<div class="empty">Ta cona nima pomanjkljivosti.</div>'}</div>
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
async function fillThumbs() {
  for (const el of document.querySelectorAll('.oth[data-img]')) {
    const src = await imgGet(el.dataset.img); if (!src || !el.isConnected) continue;
    el.style.backgroundImage = `url("${src}")`; el.removeAttribute('data-img');
  }
}
async function openOpravilo(rid, nid) {
  await openPreg(rid);
  if (R().opombe.some(n => n.id === nid)) openNap(nid);
}

/* ================================================================ izvoz opravil v Excel (za izvajalca) */
async function exportOpravila(samoOdprta) {
  const P = S.proj, all = await pregledi(P.id), rows = [];
  const cone = [...new Set(all.map(r => r.cona))].sort((a, b) => a.localeCompare(b, 'sl', { numeric: true }));
  for (const c of cone) {
    const z = P.cone.find(x => x.ime === c) || {}, et = (P.etaze.find(e => e.id === z.etaza) || {}).ime || '';
    for (const x of await opravilaCone(P, c, all)) {
      if (samoOdprta && x.status === 'Odpravljeno') continue;
      rows.push([[c], [et], [tipNaziv(z.tip || x.r.tip)], [x.r.vrsta === 'KONČNI' ? 'PRIM' : 'QAC'], [x.n.oznaka || ''], [stSklop(x.r, x.n.st)], [stLabel(x.n.st)], [stText(x.r, x.n.st)], [x.n.opis || ''], [x.datum ? fmtDate(x.datum) : ''], [x.status, x.status === 'Odpravljeno' ? 0 : 1], [x.n.kom || ''], [String(x.n.foto.length || '')]]);
    }
  }
  if (!rows.length) return toast(samoOdprta ? 'Ni odprtih opravil.' : 'Ni opravil.');
  const head = ['Cona', 'Etaža', 'Tip', 'Faza', 'Oznaka', 'Sklop', 'Točka', 'Besedilo točke', 'Opis pomanjkljivosti', 'Ugotovljeno', 'Stanje', 'Komentar', 'Fotografij'];
  const b64 = await makeXlsx([[[P.ime + ' – ' + (samoOdprta ? 'odprta opravila' : 'vsa opravila'), 1]], [['Izvoženo ' + nowStr() + ' · ' + rows.length + ' opravil', 3]], [], head.map(h => [h, 2])].concat(rows.map(r => r.map(c => [c[0]]))), [12, 14, 14, 7, 9, 30, 7, 40, 44, 12, 14, 30, 9], 4, 'Opravila');
  await shareFile(b64ToBlob(b64, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'), safeName(`${P.ime} ${samoOdprta ? 'odprta opravila' : 'opravila'} ${today()}`) + '.xlsx', `Seznam opravil (${rows.length}) je pripravljen.`);
}
