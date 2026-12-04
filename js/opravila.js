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
  const cone = [...new Set(all.map(r => r.cona))].sort((a, b) => a.localeCompare(b, 'sl', { numeric: true }));
  const rows = [];
  for (const c of cone) {
    const L = await opravilaCone(P, c, all); if (!L.length) continue;
    const cnt = s => L.filter(x => x.status === s).length;
    rows.push({ c, n: L.length, open: cnt('Odprto'), nok: cnt('Ni odpravljeno'), ok: cnt('Odpravljeno') });
  }
  render(head(`<button onclick="renderProj('pregledi')">Nazaj</button>`, 'Opravila po conah', '') + `
  <main>
    <div class="hint">Vse pomanjkljivosti iz pregledov, po conah. Stanje določi PRIM; dokler ni preverjeno, je opravilo »Odprto«.</div>
    <div class="sec">${rows.length ? rows.map(x => `
      <div class="li" onclick="renderOpravila('${esc(x.c)}')"><div class="m"><b>${esc(x.c)}</b>
        <small>${x.n} opravil · ${x.open} odprtih${x.nok ? ` · ${x.nok} ni odpravljenih` : ''} · ${x.ok} odpravljenih</small></div><span class="chev">›</span></div>`).join('')
      : '<div class="empty">Ni še nobenih pomanjkljivosti.</div>'}</div>
  </main>`);
}

/* opravila ene cone */
async function renderOpravila(cona, back) {
  const P = S.proj, L = await opravilaCone(P, cona);
  const c = P.cone.find(x => x.ime === cona) || {};
  S.oprBack = back || S.oprBack || 'vse';
  const cnt = s => L.filter(x => x.status === s).length;
  const backJs = S.oprBack === 'preg' ? `openPreg('${esc(S.preg && S.preg.id || '')}')` : S.oprBack === 'cone' ? `renderProj('tlorisi')` : 'renderOpravilaVse()';
  render(head(`<button onclick="${backJs}">Nazaj</button>`, 'Opravila · ' + cona, '') + `
  <main>
    <div class="sec">
      <div class="row"><span class="k">Cona</span><span class="v"><b>${esc(cona)}</b>${c.naziv ? '<br><small style="color:var(--mut)">' + esc(c.naziv) + '</small>' : ''}</span></div>
      <div class="row"><span class="k">Opravila</span><span class="v">${L.length} skupaj · ${cnt('Odprto')} odprtih · ${cnt('Ni odpravljeno')} ni odpravljenih · ${cnt('Odpravljeno')} odpravljenih</span></div>
    </div>
    <div class="sec">${L.length ? L.map(x => {
      const it = { besedilo: stText(x.r, x.n.st) };
      return `<div class="opr ${x.status === 'Odpravljeno' ? 'done' : ''}" onclick="openOpravilo('${esc(x.r.id)}','${esc(x.n.id)}')">
        <div class="ksk">${esc(stSklop(x.r, x.n.st))}</div>
        <div class="oh"><b>${esc(stLabel(x.n.st))}</b><span class="ot">${esc(it.besedilo || '')}</span><span class="ost ${OPR_CLS[x.status]}">${x.status}</span></div>
        ${x.n.opis ? `<div class="oo">${esc(x.n.opis)}</div>` : ''}
        <div class="om">${[x.datum ? 'Ugotovljeno ' + fmtDate(x.datum) : '', x.n.oseba ? 'Odgovorna oseba: ' + esc(x.n.oseba) : '', x.n.rok ? 'Rok ' + fmtDate(x.n.rok) : '', x.n.foto.length ? x.n.foto.length + ' foto' : '', x.r.vrsta === 'KONČNI' ? 'PRIM' : 'QAC'].filter(Boolean).join(' · ')}</div>
      </div>`;
    }).join('') : '<div class="empty">Ta cona nima pomanjkljivosti.</div>'}</div>
  </main>`);
}
async function openOpravilo(rid, nid) {
  await openPreg(rid);
  if (R().opombe.some(n => n.id === nid)) openNap(nid);
}
