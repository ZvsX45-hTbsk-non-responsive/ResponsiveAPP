'use strict';
/* ================================================================ projekt */
const TABS = [['projekt', 'Projekt'], ['tlorisi', 'Tlorisi in cone'], ['predloge', 'Predloge'], ['pregledi', 'Pregledi']];
const tipNaziv = t => ((S.proj.tipi.find(x => x.tip === t) || {}).naziv || t);

async function renderProj(tab) {
  if (tab) S.tab = tab;
  if (!S.tab || S.tab === 'nast') S.tab = S.tab || 'pregledi';
  if (S.tab === 'nast') return renderProjSet();
  const P = S.proj;
  let body = '', bar = '';
  if (S.tab === 'pregledi') {
    S.seznam = false;
    if (S.pgKind === 'opr' || S.pgView === 'map') return renderPg();
    const all = await pregledi(P.id), coneTip = {}; P.cone.forEach(c => coneTip[c.ime] = c.tip);
    const tipOf = r => r.tip || coneTip[r.cona];
    const q = (S.pq || '').trim().toLowerCase();
    /* vrstica = cona: pika stanja, ime, naziv, faze desno */
    const pf = pgFilterOn() ? new Set(pgFilterPreg(all).map(r => r.id)) : null;
    const rows = [];
    for (const c of P.cone) {
      const prs = all.filter(r => r.cona === c.ime).sort((a, b) => fazaIx(a) - fazaIx(b) || ((a.created || '') < (b.created || '') ? -1 : 1));
      if (!vFiltru(S.tlSel, c.ime)) continue;
      if (!vFiltru(S.tlPred, c.tip)) continue;
      if (S.tlSt === 'Brez seznama' ? prs.length : !prs.length || (pf && !prs.some(r => pf.has(r.id)))) continue;   /* samo cone s seznami; cona je le filter */
      if (q && ![c.ime, c.naziv, tipNaziv(c.tip)].join(' ').toLowerCase().includes(q) && !searchPreg(prs, q).length) continue;
      rows.push({ c, prs });
    }
    /* seznami izbrisanih con ostanejo dosegljivi v skupini »Brez cone« */
    for (const ime of [...new Set(all.map(r => r.cona))].filter(x => !(x in coneTip))) {
      const prs = all.filter(r => r.cona === ime).sort((a, b) => fazaIx(a) - fazaIx(b) || ((a.created || '') < (b.created || '') ? -1 : 1)), c = { ime, naziv: '', tip: prs[0].tip, brez: 1 };
      if (!vFiltru(S.tlSel, ime) || !vFiltru(S.tlPred, c.tip) || S.tlSt === 'Brez seznama' || (pf && !prs.some(r => pf.has(r.id))) || (q && !ime.toLowerCase().includes(q) && !searchPreg(prs, q).length)) continue;
      rows.push({ c, prs });
    }
    const eIx = id => P.etaze.findIndex(e => e.id === id);
    const tIx = t => P.tipi.findIndex(x => x.tip === t);
    rows.sort((a, b) => (a.c.brez || 0) - (b.c.brez || 0) || tIx(a.c.tip) - tIx(b.c.tip) || eIx(a.c.etaza) - eIx(b.c.etaza) || a.c.ime.localeCompare(b.c.ime, 'sl', { numeric: true }));   /* po nadstropjih, nato po imenu – skupine se ne ponavljajo */
    const etN = (id, brez) => { if (brez) return 'Brez cone (izbrisana ali je ni v projektu)'; const e = P.etaze.find(x => x.id === id); if (!e) return ''; const n = e.nad || e.ime; return P.etaze.filter(x => (x.nad || x.ime) === n).length > 1 ? n + ' · ' + e.ime : n; };   /* več risb v nadstropju: »Pritličje · Objekt A« */
    /* skupine: tip seznama (Stanovanja, Skupni deli …), znotraj nadstropja */
    let html = '', last = null, lastT = null;
    const multiT = new Set(rows.map(x => x.c.tip)).size > 1;
    for (const { c, prs } of rows) {
      const g = etN(c.etaza, c.brez);
      if (multiT && c.tip !== lastT) { lastT = c.tip; last = null; html += `<div class="tgrp"><b>${esc(tipNaziv(c.tip))}</b><span>${rows.filter(x => x.c.tip === c.tip).length}</span></div>`; }
      if (g !== last) { last = g; html += `<div class="ogrp nofold"><b>${esc(g)}</b><span>${rows.filter(x => x.c.tip === c.tip && etN(x.c.etaza, x.c.brez) === g).length}</span></div>`; }
      const r = prs[prs.length - 1], open = prs.length ? (await opravilaCone(P, c.ime, all)).filter(x => x.status !== 'Odpravljeno' && x.n.oznaka).length : 0;
      const dot = !r ? 'none' : prs.every(p => p.stanje === 'Zaključeno') ? 'z' : 'v';
      const faze = prs.map(p => `<span class="fz${p.stanje === 'Zaključeno' ? ' z' : ''}">${esc(fazaKr(p))}</span>`).join('');
      html += `<div class="crow" onclick="openCona(${jsq(c.ime)})"><i class="sdot ${dot}"></i><div class="nb"><b>${esc(c.ime)}</b><small>${esc(c.naziv || tipNaziv(c.tip))}</small></div>
        <div class="cr"><span class="fzs">${faze || '<span class="fz no">brez seznama</span>'}</span>${open ? `<small>${odprtih(open)}</small>` : ''}</div></div>`;
    }
    body = pgTop() + `<div class="srch">${ICO.search}<input type="search" placeholder="Iskanje" value="${esc(S.pq || '')}" oninput="S.pq=this.value;clearTimeout(S.pqT);S.pqT=setTimeout(()=>{renderProj();const i=$('.srch input');if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length)}},250)"></div>
      <div class="sec">${html || `<div class="empty">${pf || q || S.tlSt ? 'Ni zadetkov.' : !P.cone.length ? 'Projekt še nima con. Najprej dodaj tloris in na njem nariši cone.<br><br><button class="btn pri" onclick="renderProj(\'tlorisi\')">Tlorisi in cone</button>' : 'Ni še seznamov. Prvega ustvariš s + Nov.'}</div>`}</div>`;
    bar = pgBar();
  } else if (S.tab === 'tlorisi') {
    S.fold = S.fold || {}; S.rerender = () => renderProj();
    const q = (S.cq || '').trim().toLowerCase();
    const crow = (c, e) => lp(nrow({ dot: zCol(c.tip), title: esc(c.ime), sub: esc([c.naziv, tipNaziv(c.tip), q ? e.ime : ''].filter(Boolean).join(' · ')), on: `openEtaza(${jsq(e.id)})` }), `lpCona(${jsq(c.id)})`);
    body = (P.etaze.length ? srchBox(S.cq, 'S.cq', 'Iskanje con') : '') + `
      <div class="sec tree${q ? " flat" : ""}">${!P.etaze.length ? '<div class="empty">Ni še tlorisov.</div>'
        : q ? (P.etaze.flatMap(e => P.cone.filter(c => c.etaza === e.id && [c.ime, c.naziv, tipNaziv(c.tip)].join(' ').toLowerCase().includes(q)).map(c => crow(c, e))).join('') || '<div class="empty">Ni zadetkov.</div>')
        : P.etaze.map(e => {
          const n = P.cone.filter(c => c.etaza === e.id).sort((a, b) => a.ime.localeCompare(b.ime, 'sl', { numeric: true })), open = S.fold['e' + e.id];
          return lp(fnode('e' + e.id, esc(e.nad ? e.nad + ' · ' + e.ime : e.ime), n.length || '', open), `lpEtaza(${jsq(e.id)})`) + (open ? `<div class="tsub">${nrow({ ico: 'plan', title: 'Tloris in cone', sub: n.length ? 'uredi cone' : 'še brez con', on: `openEtaza(${jsq(e.id)})`, cls: 'act' })}${n.map(c => crow(c, e)).join('')}</div>` : '');
        }).join('')}</div>
      ${P.etaze.length ? `<div class="hint" style="text-align:center">${tp('Pridrži za urejanje ali izbris.')}</div>` : ''}
      ${P.etaze.length ? `<div class="sec">
        ${nrow({ ico: 'xls', title: 'Izvozi cone', on: 'exportZones()' })}
        <label class="nrow fileb">${ICO.xls}<div class="nb"><b>Uvozi cone</b></div><input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onchange="importZonesFile(this)"></label>
      </div>` : ''}`;
    bar = `<label class="btn pri fileb">+ Dodaj tloris<input type="file" accept="application/pdf,image/*" onchange="onTlorisFile(this)"></label>`;
  } else if (S.tab === 'predloge') {
    body = `<div class="sec" style="margin-top:6px">${P.predloge.length ? P.predloge.map(t => swipe(nrow({ ico: 'list', title: esc(tipNaziv(t.tip)), sub: sklon(t.postavke.length, 'točka', 'točki', 'točke', 'točk') + ((n => n ? ' · splošni komentarji: ' + n : '')((P.skom || []).filter(k => k.tip === t.tip).length)), right: 'v' + (+t.verzija || 1), on: `openTpl(${jsq(t.id)})` }), [['Splošni komentarji', `renderSkomTpl(${jsq(t.tip)})`], ['Izbriši', `delTplId(${jsq(t.id)})`, 'del']])).join('') : '<div class="empty">Ni še predlog.</div>'}</div>
      <div class="sec">${nrow({ ico: 'xls', title: 'Izvozi predloge', on: 'exportAllTpl()' })}<label class="nrow fileb">${ICO.xls}<div class="nb"><b>Uvozi predlogo</b></div><input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onchange="importTplFile(this)"></label></div>
`;
    bar = `<button class="btn pri" onclick="newTpl()">+ Nova predloga</button>`;
  } else {
    const n = P.nast, val = v => v ? esc(v) : '<span class="nv">ni vpisano</span>';
    body = `<div class="sec tree">
        <div class="tnode f nofold">${ICO.proj}<b>Podatki projekta</b></div>
        ${nrow({ title: val(P.ime), sub: 'Kratko ime', on: "editProjField('ime')", cls: 'kv' })}
        ${PROJ_POLJA.map(([k, t]) => nrow({ title: val(n[k]), sub: t, on: `editProjField('${k}')`, cls: 'kv' })).join('')}
        ${nrow({ title: val(P.podpisniki.join(', ')), sub: 'Podpisniki na zapisniku', on: "editProjField('podpisniki')", cls: 'kv' })}
      </div>
      <div class="sec tree">
        <div class="tnode f nofold" id="uvIzv">${ICO.zip}<b>Uvoz in izvoz</b></div>
        ${nrow({ title: 'Izvozi projekt', sub: 'zadnji izvoz: ' + esc(agoTxt(P.lastExport ? Date.now() - P.lastExport : Infinity)), on: 'exportZip()' })}
        ${(P.gesla || []).length ? nrow({ title: 'Gesla mojih izvozov', sub: 'samo na tej napravi', on: 'pokaziGesla()' }) : ''}
        <label class="nrow fileb"><div class="nb"><b>Uvozi projekt</b><small>obvelja zadnja sprememba</small></div><input type="file" multiple accept=".zip,application/zip,application/x-zip-compressed" onchange="openZipInput(this, S.proj.id)"></label>
      </div>
      <div class="sec">
        <!--prostor-->
        ${nrow({ title: '<span style="color:var(--red)">Izbriši projekt z naprave</span>', sub: 'najprej izvozi zip', on: 'deleteProject()' })}
      </div>`;
  }
  if (S.tab === 'projekt') body = (await backupBanner(P)) + body;
  if (S.tab === 'projekt') body = body.replace('<!--prostor-->', await storageLine());
  const naslov = { projekt: 'Podatki projekta', tlorisi: 'Tlorisi in cone', predloge: 'Predloge' }[S.tab];
  render(S.tab === 'pregledi' ? pgHead() + `<main>${body}</main>` + (bar ? `<div class="bar">${bar}</div>` : '')
    : head(`<button onclick="S.tab='pregledi';renderProjSet()">Nazaj</button>`, naslov, '') + `<main>${body}</main>` + (bar ? `<div class="bar">${bar}</div>` : ''));
  S.view = 'proj';
}

const PROJ_POLJA = [['PROJEKT', 'Polni naziv projekta'], ['INVESTITOR', 'Investitor'], ['IZVAJALEC', 'Izvajalec'], ['KRAJ', 'Kraj']];
async function editProjField(k) {
  const P = S.proj, f = PROJ_POLJA.find(x => x[0] === k);
  if (k === 'ime') { const v = await ask('Kratko ime projekta', P.ime); if (v == null || !v.trim()) return; P.ime = v.trim(); }
  else if (k === 'podpisniki') { const v = await ask('Podpisniki na zapisniku – vsak v svoji vrstici', P.podpisniki.join('\n'), true); if (v == null) return; const L = v.split('\n').map(s => s.trim()).filter(Boolean); if (!L.length) return toast('Potreben je vsaj en podpisnik.'); const S0 = P.podpisniki; P.podpisniki = [...new Set(L)]; await preimenujPodpisnike(P, S0, L); }
  else if (k === 'tipi') { const v = await ask('Tipi con – »koda = naziv«, vsak v svoji vrstici', P.tipi.map(t => t.tip + ' = ' + t.naziv).join('\n'), true); if (v == null) return; return setTipi(v), renderProj(); }
  else { const v = await ask(f[1], P.nast[k] || '', k !== 'KRAJ'); if (v == null) return; P.nast[k] = v.trim(); }
  await saveProj(); renderProj();
}
/* preimenovan podpisnik (ista vrstica, novo ime): imena in podpisi v vseh seznamih gredo z njim */
async function preimenujPodpisnike(P, stari, novi) {
  if (stari.length !== novi.length) return;
  const M = stari.map((s, i) => [s, novi[i]]).filter(([s, n]) => s !== n && !novi.includes(s) && !stari.includes(n)); if (!M.length) return;
  P.podpIme = Object.assign({}, P.podpIme); M.forEach(([s, n]) => { P.podpIme[s] = n; delete P.podpIme[n]; });   /* za sezname z drugih naprav */
  for (const r of await pregledi(P.id)) { let ch = false; const now = Date.now(); r.ts = r.ts || {};
    for (const [s, n] of M) for (const [k, t] of [['prisotni', 'p.'], ['podpisi', 's.']]) if ((r[k] || {})[s]) { r[k][n] = r[k][s]; delete r[k][s]; r.ts[t + n] = r.ts[t + s] = now; ch = true; }
    if (ch) { r.dirty = true; await DB.put('preg', r.id, r); } }
}
function setTipi(v) {
  const t = v.split('\n').map(s => s.trim()).filter(Boolean).map(s => { const m = s.split('='); return { tip: m[0].trim(), naziv: (m[1] || m[0]).trim() }; });
  if (!t.length) return toast('Potreben je vsaj en tip.');
  S.proj.tipi = t; saveProj();
}

async function deleteProject(potrjeno) {
  if (!potrjeno && !await sureHard(`Izbrišem projekt »${S.proj.ime}« z vsemi pregledi in fotografijami s te naprave?\n\nČe projekta nisi izvozil (zip), ga ne bo mogoče vrniti.`, 'Da, projekt trajno izbriši')) return;
  const P = S.proj, list = await pregledi(P.id);
  const sl = list.flatMap(r => r.opombe.flatMap(n => napFoto(n).flatMap(f => [f.a, f.o])).concat(Object.values(r.podpisi || {}))).concat(P.etaze.flatMap(e => [e.img, e.pdf && e.pdf.k]), P.cone.map(c => c.crop));
  await run(async () => { for (const r of list) await DB.del('preg', r.id); await DB.del('proj', P.id); await imgPocisti(sl); }, 'Brišem projekt …');   /* slike, ki jih uporablja drug projekt, ostanejo */
  await renderHome();
}

/* ================================================================ novi pregledi */
async function renderNovi() {
  const P = S.proj;
  const pred = P.predloge.filter(t => t.tip === S.tip);
  const cone = P.cone.filter(c => c.tip === S.tip).sort((a, b) => a.ime.localeCompare(b.ime, 'sl', { numeric: true }));
  if (!pred.length) return toast('Za tip »' + tipNaziv(S.tip) + '« ni predloge. Dodaj jo v zavihku Predloge.', 4500);
  if (!cone.length) return toast('Ni con tipa »' + tipNaziv(S.tip) + '«. Določi jih na tlorisu.', 4500);
  S.novPred = pred.some(t => t.id === S.novPred) ? S.novPred : pred[0].id;
  const FZ = fazeP(P);
  if (!FZ.some(f => f.id === S.novFaza)) S.novFaza = FZ[0].id;
  const F = FZ.find(f => f.id === S.novFaza);
  const all = await pregledi(P.id);
  const ima = (cona, id) => all.some(r => r.cona === cona && fazaId(r) === id);
  render(head(XBTN('pregBack()'), 'Nov seznam – ' + tipNaziv(S.tip)) + `
  <main>
    <div class="lbl">Faza</div>
    <div class="pad"><div class="seg" style="margin:0;flex-wrap:wrap">${FZ.map(f => `<button class="${f.id === S.novFaza ? 'on' : ''}" onclick="S.novFaza=${jsq(f.id)};renderNovi()">${esc(f.kr)}</button>`).join('')}</div>
    <div class="hint" style="padding:6px 0 0">${esc(F.ime)} · ${F.vrsta === 'KONČNI' ? 'samo preverjanje opravil' : 'ocenjevanje točk'} · prevzame odprta opravila iz zadnje faze cone, ki se zaključi</div></div>
    ${pred.length > 1 ? `<div class="lbl">Predloga</div><div class="pad"><select onchange="S.novPred=this.value">${pred.map(t => `<option value="${esc(t.id)}" ${t.id === S.novPred ? 'selected' : ''}>${esc(t.naziv)} (v${+t.verzija || 1}, ${sklon(t.postavke.length, 'točka', 'točki', 'točke', 'točk')})</option>`).join('')}</select></div>` : ''}
    <div class="lbl">Cona</div>
    <div class="sec">${cone.map(c => { const ex = ima(c.ime, F.id);
      return `<label class="nrow chk${ex ? ' dim' : ''}"><input type="radio" name="ce" class="ce" value="${esc(c.ime)}" ${ex ? 'disabled' : S.novCona === c.ime ? 'checked' : ''}>
        <div class="nb"><b>${esc(c.ime)}</b><small>${esc(c.naziv || '')}${ex ? ' · že ima ' + esc(F.kr) : ''}</small></div></label>`; }).join('')}</div>
  </main>
  <div class="bar"><button class="btn pri" onclick="ustvari()">Ustvari in odpri</button></div>`);
}
/* samo dve stanji: Odprto (dokler ni zaključen) in Zaključeno; stari »Ni začeto«/»Začeto« = Odprto */
const stanjeTxt = r => r.stanje === 'Zaključeno' ? 'Zaključeno' : 'Odprto';
const etazaIme = id => ((S.proj.etaze.find(e => e.id === id) || {}).ime || '');

async function ustvari() {
  if (S.ustvarjam) return; S.ustvarjam = true;     /* dvojni dotik ne ustvari dveh seznamov */
  try { await ustvari1(); } finally { S.ustvarjam = false; }
}
async function ustvari1() {
  const P = S.proj, sel = $$('.ce:checked').map(c => c.value).slice(0, 1);
  if (!sel.length) return toast('Izberi cono.');
  const tpl = P.predloge.find(t => t.id === S.novPred);
  await poveziProjekt(P);
  if (!await potrdiPovezave(P, tpl)) return;   /* sicer bi se opravila lahko prenesla k napačni točki */
  const all = await pregledi(P.id);
  let novi = null;
  for (const cona of sel) {
    const c = P.cone.find(x => x.ime === cona);
    const F = fazeP(P).find(f => f.id === S.novFaza) || fazeP(P)[0], fi = fazeP(P).indexOf(F);
    const prs = all.filter(x => x.cona === cona);
    if (prs.some(x => fazaId(x) === F.id)) return toast('Ta cona že ima ' + F.kr + '.');
    const kasn = prs.find(x => fazaIx(x) > fi);
    if (kasn) return toast(`Cona ${cona} že ima kasnejšo fazo ${fazaKr(kasn)} – ${F.kr} ne more priti za njo.`, 4500);
    const r = {
      id: 'r_' + uid(), proj: P.id, cona, tip: c.tip, vrsta: F.vrsta, faza: F.id, stanje: 'Odprto',
      predloga: { id: tpl.id, naziv: tpl.naziv, verzija: tpl.verzija, uvod: tpl.uvod, postavke: clone(tpl.postavke) }, idv: 1,
      datum: today(), rok: '', prisotni: {}, odg: {}, opombe: [], izvor: '', created: nowStr(), avtor: CFG.user, dirty: true, sync: {}, ts: {}
    };
    /* prevzem iz zadnje faze cone; ta se zaključi in zaklene (ostane kot zapisnik) */
    const prej = prs.slice().sort((a, b) => fazaIx(b) - fazaIx(a) || (a.created < b.created ? 1 : -1))[0];
    if (prej) {
      if (prej.stanje !== 'Zaključeno') {
        const np = brezPodpisa(prej), mk = missing(prej).concat(prej.vrsta !== 'KONČNI' && brezPrisotnih(prej) ? ['prisotni'] : [], np.length ? ['podpisi (' + np.join(', ') + ')'] : [], brezOcene(prej).map(ozP)), ne = mk.length ? `\n\nV ${fazaKr(prej)} še manjka: ${mk.slice(0, 12).join(', ')}${mk.length > 12 ? ` in še ${mk.length - 12}` : ''}. Pozneje tega ne bo mogoče dopolniti.` : '';
        if (!await sure(`${fazaKr(prej)} cone ${cona} se zaključi in zaklene.${ne}\n\nOd zdaj urejaš samo v ${F.kr}, ${fazaKr(prej)} ostane kot zapisnik.`, 'Nadaljuj')) return;
        prej.stanje = 'Zaključeno'; zamrzniSkom(prej); prej.zakljucil = (CFG.user || '') + ', ' + nowStr(); stampPreg(prej); prej.dirty = true; await DB.put('preg', prej.id, prej);
      }
      r.izvor = prej.id; carryPrej(r, prej); urediTocke(r, [prej].concat(prs)); splNaDrugo(r); prefillOdg(r, prs);
      if (prej.prisotni) r.prisotni = clone(prej.prisotni);
    }
    await DB.put('preg', r.id, r); novi = r.id;
  }
  S.seznam = false;
  await openPreg(novi);   /* nov seznam se takoj odpre */
}

/* ================================================================ seznami pregledov: drevo → seznam (iskanje, filtri) */
const ICO = {
  people: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19.5c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5M15.5 5.6a3.2 3.2 0 0 1 0 5.8M17.5 14.8c1.6.7 2.7 2.3 3 4.7"/></svg>',
  note: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4.5h14v11l-4 4H5z"/><path d="M15 19.5v-4h4M8.5 9h7M8.5 12.5h5"/></svg>',
  cal: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/></svg>',
  task: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><path d="M12 7.5v5l3 2"/></svg>',
  edit: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/></svg>',
  plan: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="M3.5 12h8v7.5M11.5 4.5V9M15 12h5.5"/></svg>',
  xls: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5h8l4 4V20a.5.5 0 0 1-.5.5h-11A.5.5 0 0 1 6 20z"/><path d="M14 3.5V8h4M9.5 12l4 5M13.5 12l-4 5"/></svg>',
  zip: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/></svg>',
  proj: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M4 20V9l8-5 8 5v11z"/><path d="M9.5 20v-6h5v6"/></svg>',
  folder: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.4l2 2.2h8.6A1.5 1.5 0 0 1 21 8.7v9.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/></svg>',
  list: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="4.5" width="14" height="16.5" rx="2"/><path d="M9 3h6v3H9zM8.5 10.5h.01M11 10.5h5M8.5 14h.01M11 14h5M8.5 17.5h.01M11 17.5h5"/></svg>',
  search: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>'
};
/* enotna vrstica seznama: ikona ali pika · naslov · podnaslov · številka desno */
function nrow(o) {
  return `<div class="nrow${o.cls ? ' ' + o.cls : ''}"${o.on ? ` onclick="${o.on}"` : ''}>${o.ico ? ICO[o.ico] : o.dot ? `<i class="sdot" style="background:${o.dot}"></i>` : ''}
    <div class="nb"><b>${o.title}</b>${o.sub ? `<small>${o.sub}</small>` : ''}</div>${o.right != null && o.right !== '' ? `<span class="nr${o.rcls ? ' ' + o.rcls : ''}">${o.right}</span>` : ''}</div>`;
}
function fnode(key, title, right, open, sub) {
  return `<div class="tnode f" onclick="S.fold[${jsq(key)}]=!S.fold[${jsq(key)}];${S.view === 'proj' ? 'renderProj()' : 'S.rerender()'}"><span class="tw">${open ? '⌄' : '›'}</span>${ICO.folder}<b>${title}</b><span class="tc">${right}</span></div>`;
}
/* naslov razdelka v enakem slogu kot mape */
function shead(ico, title, right, extra) {
  return `<div class="tnode f nofold">${ICO[ico] || ''}<b>${title}</b>${right != null && right !== '' ? `<span class="tc">${right}</span>` : ''}${extra || ''}</div>`;
}
function srchBox(val, js, ph) {
  return `<div class="srch">${ICO.search}<input type="search" placeholder="${ph || 'Iskanje'}" value="${esc(val || '')}" oninput="${js}=this.value;clearTimeout(S.pqT);S.pqT=setTimeout(()=>{Promise.resolve(S.rerender()).then(()=>{const i=$('.srch input');if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length)}})},250)"></div>`;
}
function pregBack() { S.seznam ? renderSeznam() : renderPg(); }
function openSeznam(v, tip) { S.faza = v; S.tip = tip; S.sezF = {}; S.sq = ''; renderSeznam(); }
function searchPreg(all, q) {
  const k = q.toLowerCase(), P = S.proj;
  return all.filter(r => {
    const c = P.cone.find(x => x.ime === r.cona) || {};
    return [r.cona, c.naziv, Object.values(r.prisotni || {}).join(' '), r.splosno, r.opombe.map(n => n.opis + ' ' + n.oznaka).join(' ')].join(' ').toLowerCase().includes(k);
  }).sort((a, b) => a.cona.localeCompare(b.cona, 'sl', { numeric: true }));
}
/* ena vrstica pregleda: pika stanja · cona · datum · povzetek */
function pregRows(L, showVrsta) {
  const P = S.proj;
  return L.map(r => {
    const c = P.cone.find(x => x.ime === r.cona) || {}, n = r.predloga.postavke.length, d = r.predloga.postavke.filter(it => (r.odg[it.st] || {}).o).length;
    const odpr = r.opombe.filter(x => x.stanje !== 'Odpravljeno').length;
    const pris = podpisnikiOf(r).map(p => (r.prisotni || {})[p]).filter(Boolean);
    const meta = [
      r.vrsta === 'KONČNI' ? (r.opombe.length ? `${r.opombe.length - odpr}/${r.opombe.length} odpravljenih` : '') : `${d}/${n} točk`,
      r.vrsta !== 'KONČNI' && r.opombe.length ? `<span class="on">${sklon(r.opombe.length, 'opravilo', 'opravili', 'opravila', 'opravil')}</span>` : '',
      r.vrsta === 'KONČNI' && odpr ? `<span class="on">${odprtih(odpr)}</span>` : ''
    ].filter(Boolean).join(' · ');
    return swipe(`<div class="prow2" onclick="openPreg(${jsq(r.id)})">
      <i class="sdot ${r.stanje === 'Zaključeno' ? 'z' : 'v'}"></i>
      <div class="pb"><div class="p1"><b>${esc(r.cona)}</b>${showVrsta ? `<span class="vr">${esc(fazaKr(r))}</span>` : ''}<span class="dt" title="Zadnja sprememba">${r.updated || r.datum ? esc(fmtDate(r.updated || r.datum) + (r.updated && r.updated.length > 10 ? r.updated.slice(10) : '')) : ''}</span></div>
        ${c.naziv || pris.length ? `<div class="p2">${esc([c.naziv, pris.join(', ')].filter(Boolean).join(' · '))}</div>` : ''}
        <div class="p3">${esc(stanjeTxt(r))}${meta ? ' · ' : ''}${meta}</div></div>
    </div>`, [['Izbriši', `delPreg(${jsq(r.id)})`, 'del']]);
  }).join('');
}
async function renderSeznam() {
  const P = S.proj, all = await pregledi(P.id), coneTip = {}, coneEt = {};
  P.cone.forEach(c => { coneTip[c.ime] = c.tip; coneEt[c.ime] = c.etaza; });
  S.seznam = true; S.sezF = S.sezF || {};
  const f = S.sezF, v = S.faza || 'PRVI';
  let L = all.filter(r => r.vrsta === v && (r.tip || coneTip[r.cona]) === S.tip);
  const tot = L.length;
  if (f.st) L = L.filter(r => stanjeTxt(r) === f.st);
  if (f.et) L = L.filter(r => coneEt[r.cona] === f.et);
  if (f.op) L = L.filter(r => r.opombe.some(n => n.stanje !== 'Odpravljeno'));
  if (S.sq) { const k = new Set(searchPreg(L, S.sq).map(r => r.id)); L = L.filter(r => k.has(r.id)); }
  L.sort((a, b) => a.cona.localeCompare(b.cona, 'sl', { numeric: true }));
  const chip = (key, label, on) => `<button class="fchip${on ? ' on' : ''}" onclick="sezFilter('${key}')">${esc(label)}${on ? ' ✕' : ''}</button>`;
  render(head(`<button onclick="S.seznam=false;renderProj('pregledi')">Nazaj</button>`, tipNaziv(S.tip) + ' · ' + (v === 'KONČNI' ? 'PRIM' : 'QAC'), `<button class="r plus" onclick="S.novVrsta=${jsq(v)};renderNovi()" aria-label="Nov pregled">+</button>`) + `
  <main>
    <div class="srch">${ICO.search}<input type="search" placeholder="Iskanje" value="${esc(S.sq || '')}" oninput="S.sq=this.value;clearTimeout(S.pqT);S.pqT=setTimeout(()=>{renderSeznam().then(()=>{const i=$('.srch input');if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length)}})},250)"></div>
    <div class="fchips">
      ${chip('st', f.st || 'Stanje', !!f.st)}
      ${P.etaze.length > 1 ? chip('et', f.et ? etazaIme(f.et) : 'Etaža', !!f.et) : ''}
      ${chip('op', 'Z odprtimi opravili', !!f.op)}
    </div>
    <div class="sec">${L.length ? pregRows(L) : `<div class="empty">${tot ? 'Ni zadetkov.' : 'Še ni pregledov.'}</div>`}</div>
    ${tot ? `<div class="hint" style="text-align:center">${L.length}${L.length !== tot ? ' od ' + tot : ''} ${obl(tot, 'seznam', 'seznama', 'seznami', 'seznamov')}</div>` : ''}
  </main>
  <div class="bar"><button class="btn" onclick="renderStanje()">Tloris</button><button class="btn" onclick="renderOpravilaVse()">Opravila</button><button class="btn" onclick="pdfZbirni()">Izvozi</button><button class="btn pri" onclick="S.novVrsta=${jsq(v)};renderNovi()">+ Nov ${v === 'KONČNI' ? 'PRIM' : 'QAC'}</button></div>`);
}
async function sezFilter(key) {
  const f = S.sezF, P = S.proj;
  if (f[key]) { delete f[key]; return renderSeznam(); }
  if (key === 'op') { f.op = 1; return renderSeznam(); }
  if (key === 'st') { const o = ['Odprto', 'Zaključeno'], a = await meni('Stanje', o); if (a == null) return; f.st = o[a]; }
  if (key === 'et') { const a = await meni('Etaža', P.etaze.map(e => e.ime)); if (a == null) return; f.et = P.etaze[a].id; }
  renderSeznam();
}
/* »+ Nov pregled« iz drevesa: izberi vrsto in tip */
async function novoChoose() {
  const P = S.proj, T = P.tipi.filter(t => P.cone.some(c => c.tip === t.tip));
  if (!T.length) { if (await sure('Projekt še nima con.\n\nSeznam se ustvari za cono, zato najprej dodaj tloris in na njem nariši cone.', 'Tlorisi in cone')) renderProj('tlorisi'); return; }
  const a = T.length === 1 ? 0 : await meni('Nov seznam – predloga', T.map(t => t.naziv));
  if (a == null) return;
  S.tip = T[a].tip; S.seznam = false; S.novCona = null;
  renderNovi();
}

/* ================================================================ poteg v levo (kot na iPhonu): Preimenuj / Izbriši */
function swipe(row, acts) {
  return `<div class="swr">${row}<div class="swa">${acts.map(a => `<button class="${a[2] || ''}" onclick="event.stopPropagation();swClose();${a[1]}">${a[0]}</button>`).join('')}</div></div>`;
}
function swClose() { if (S.swOpen) { S.swOpen.style.transform = ''; S.swOpen = null; } }
(function () {
  let st = null;
  const rowOf = t => t && t.closest && t.closest('.swr > :first-child');
  document.addEventListener('pointerdown', e => {
    const row = rowOf(e.target);
    if (!row) { if (!(e.target.closest && e.target.closest('.swa'))) swClose(); return; }
    if (S.swOpen && S.swOpen !== row) swClose();
    const w = row.nextElementSibling.offsetWidth;
    st = { row, x: e.clientX, y: e.clientY, w, base: row === S.swOpen ? -w : 0, drag: false, x2: 0 };
  }, true);
  document.addEventListener('pointermove', e => {
    if (!st) return;
    const dx = e.clientX - st.x, dy = e.clientY - st.y;
    if (!st.drag) {
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.3) { st.drag = true; st.row.style.transition = 'none'; }
      else if (Math.abs(dy) > 10) { st = null; return; } else return;
    }
    st.x2 = Math.max(-st.w - 40, Math.min(0, st.base + dx));
    st.row.style.transform = `translateX(${st.x2}px)`;
  }, true);
  const end = () => {
    if (!st) return; const s = st; st = null;
    if (!s.drag) return;
    S.swDrag = Date.now(); s.row.style.transition = '';
    if (s.x2 < -s.w / 2) { s.row.style.transform = `translateX(${-s.w}px)`; S.swOpen = s.row; }
    else { s.row.style.transform = ''; if (S.swOpen === s.row) S.swOpen = null; }
  };
  document.addEventListener('pointerup', end, true);
  document.addEventListener('pointercancel', () => { if (st && st.drag) { st.row.style.transition = ''; st.row.style.transform = st.base ? `translateX(${st.base}px)` : ''; } st = null; }, true);
  document.addEventListener('click', e => {
    if (S.swDrag && Date.now() - S.swDrag < 400) { e.stopPropagation(); e.preventDefault(); return; }
    const row = rowOf(e.target);
    if (row && S.swOpen === row) { e.stopPropagation(); e.preventDefault(); swClose(); }
  }, true);
  /* na računalniku: desni klik odpre iste možnosti */
  document.addEventListener('contextmenu', e => {
    const row = rowOf(e.target); if (!row) return;
    e.preventDefault(); swClose();
    row.style.transform = `translateX(${-row.nextElementSibling.offsetWidth}px)`; S.swOpen = row;
  });
})();

/* brisanje / preimenovanje iz seznamov */
async function renameEtaza(id) {
  const e = S.proj.etaze.find(x => x.id === id); if (!e) return;
  const n = await ask('Ime tlorisa (etaže):', e.ime); if (!n || !n.trim()) return;
  e.ime = n.trim(); await saveProj(); S.view === 'proj' ? renderProj() : renderEtaza();
}
/* več risb v istem nadstropju (npr. Objekt A, Objekt B): risbe z enakim »nadstropjem« so en zavihek, risbe pa druga vrstica */
async function nadEtaza(id) {
  const P = S.proj, e = P.etaze.find(x => x.id === id); if (!e) return;
  const obst = [...new Set(P.etaze.map(x => x.nad).filter(Boolean))];
  const f = await dialog('Nadstropje risbe »' + e.ime + '«\n\nRisbe z enakim nadstropjem so na tlorisu en zavihek, risbe pa druga vrstica. Prazno = samostojen tloris.', { fields: [
    { key: 'nad', label: 'Nadstropje' + (obst.length ? ' (obstoječa: ' + obst.join(', ') + ')' : ''), value: e.nad || '', ph: 'npr. Pritličje' }
  ], ok: 'Shrani' });
  if (!f) return;
  e.nad = (f.nad || '').trim();
  await saveProj(); renderProj();
}
async function delEtaza(id) {
  const P = S.proj, e = P.etaze.find(x => x.id === id); if (!e) return;
  const cone = P.cone.filter(c => c.etaza === id);
  if (!await sureHard(`Izbrišem tloris »${e.ime}«${cone.length ? ` in njegove cone (${cone.length})` : ''}?\n\nSeznami in opravila ostanejo v skupini »Brez cone«, cone pa izginejo s tlorisa. Tega ni mogoče razveljaviti.`)) return;
  P.cone = P.cone.filter(c => c.etaza !== id); P.etaze = P.etaze.filter(x => x.id !== id);
  await saveProj(); await imgPocisti([e.img, e.pdf && e.pdf.k, ...cone.map(c => c.crop)]); toast('Tloris izbrisan.'); renderProj('tlorisi');
}
async function delCona(id) {
  const P = S.proj, c = P.cone.find(x => x.id === id); if (!c) return;
  const n = (await pregledi(P.id)).filter(r => r.cona === c.ime).length;
  if (!await sureHard(`Izbrišem cono ${c.ime}?${n ? `\n\nNjeni seznami (${n}) ostanejo v skupini »Brez cone«, a brez tlorisa.` : ''}`)) return;
  P.cone = P.cone.filter(x => x.id !== id);
  await saveProj(); await imgPocisti([c.crop]); S.view === 'proj' ? renderProj() : renderEtaza();
}
async function delProjekt(id) {
  S.proj = await DB.get('proj', id); if (!S.proj) return;
  await deleteProject();
  S.proj = null;
}
async function delTplId(id) {
  const P = S.proj, t = P.predloge.find(x => x.id === id); if (!t) return;
  if (!await smemIzbrisatiTpl(t)) return;
  if (!await sure(`Izbrišem predlogo »${t.naziv}«?`, 'Izbriši', true)) return;
  P.predloge = P.predloge.filter(x => x.id !== id); await saveProj(); renderProj('predloge');
}
async function delPreg(id) {
  const all = await pregledi(S.proj.id), r = all.find(x => x.id === id); if (!r) return;
  if (!await sure(`Izbrišem kontrolni seznam ${r.cona} (${fazaKr(r)})${r.opombe.length ? ` z vsemi opravili (${r.opombe.length}) in fotografijami` : ''}?\n\nTega ni mogoče razveljaviti.`, 'Izbriši', true)) return;
  await DB.del('preg', id); (S.proj.ts = S.proj.ts || {})['r.' + id] = Date.now(); await saveProj();
  await imgPocisti(r.opombe.flatMap(n => napFoto(n).flatMap(f => [f.a, f.o])).concat(Object.values(r.podpisi || {}))); toast('Seznam izbrisan.');
  if (S.preg && S.preg.id === id) S.preg = null;
  pregBack();
}

/* ================================================================ dolg pritisk: meni za pomembne elemente (projekt, tloris, cona, predloga, pregled, sklop) */
function lp(row, js) { return row.replace(/^(\s*<[a-z0-9]+)/i, `$1 data-lp="${js}"`); }
(function () {
  let t = null, st = null;
  const cancel = () => { clearTimeout(t); t = null; if (st) st.el.classList.remove('lpress'); st = null; };
  document.addEventListener('pointerdown', e => {
    const el = e.target.closest && e.target.closest('[data-lp]'); if (!el || e.button > 0) return;
    cancel(); st = { el, x: e.clientX, y: e.clientY };
    el.classList.add('lpress');
    t = setTimeout(() => {
      const js = el.getAttribute('data-lp'); cancel();
      S.lpAt = Date.now(); S.lpEl = el; if (navigator.vibrate) navigator.vibrate(15);
      (new Function(js))();
    }, 550);
  }, true);
  document.addEventListener('pointermove', e => { if (st && Math.hypot(e.clientX - st.x, e.clientY - st.y) > 10) cancel(); }, true);
  document.addEventListener('pointerup', () => { if (t) cancel(); }, true);
  document.addEventListener('pointercancel', cancel, true);
  document.addEventListener('scroll', cancel, true);
  /* klik, ki sledi dolgemu pritisku na isti vrstici, ne odpre vrstice */
  document.addEventListener('click', e => { if (S.lpAt && Date.now() - S.lpAt < 1500 && S.lpEl && S.lpEl.contains(e.target)) { S.lpAt = 0; e.stopPropagation(); e.preventDefault(); } }, true);
  document.addEventListener('contextmenu', e => {
    const el = e.target.closest && e.target.closest('[data-lp]'); if (!el) return;
    e.preventDefault(); cancel(); (new Function(el.getAttribute('data-lp')))();
  });
})();
/* izbris pomembnega: označi kljukico in potrdi */
const sureHard = (q, chk) => dialog(q, { ok: 'Izbriši', danger: true, check: chk || 'Da, trajno izbriši' });

async function lpProjekt(id) {
  const p = await DB.get('proj', id); if (!p) return;
  const a = await meni(p.ime, ['Izbriši projekt z naprave …']); if (a !== 0) return;
  const n = (await pregledi(id)).length;
  if (!await sureHard(`Izbrišem projekt »${p.ime}« z naprave?\n\nTlorisov: ${p.etaze.length}, con: ${p.cone.length}, seznamov: ${n}, z vsemi fotografijami. Če projekta nisi izvozil (zip), ga ne bo mogoče vrniti.`, 'Da, projekt trajno izbriši')) return;
  S.proj = p; await deleteProject(true); S.proj = null;
}
async function lpEtaza(id) {
  const e = S.proj.etaze.find(x => x.id === id); if (!e) return;
  const a = await meni(e.ime + (e.nad ? ' · ' + e.nad : ''), ['Odpri tloris in cone', 'Preimenuj', 'Nadstropje (več risb) …', 'Izbriši tloris …']);
  if (a === 0) return openEtaza(id);
  if (a === 1) return renameEtaza(id);
  if (a === 2) return nadEtaza(id);
  if (a === 3) return delEtaza(id);
}
async function lpCona(id) {
  const c = S.proj.cone.find(x => x.id === id); if (!c) return;
  const a = await meni('Cona ' + c.ime, ['Opravila cone', 'Izbriši cono …']);
  if (a === 0) return renderOpravila(c.ime, 'cone');
  if (a === 1) return delCona(id);
}

/* uvozi projekt: izbira zip ali mapa (vnos datoteke mora biti v istem dotiku, zato sta izbiri oznaki z vnosom) */
function uvoziProjekt(id) {
  const d = $('#dlg'), a = id ? `, ${jsq(id)}` : '';
  d.innerHTML = `<div class="box"><div class="q">Uvozi projekt</div>
    <label class="btn full fileb" style="margin-top:6px">Zip datoteka<input type="file" multiple accept=".zip,application/zip,application/x-zip-compressed" onchange="$('#dlg').style.display='none';openZipInput(this${a})"></label>
    <label class="btn full fileb" style="margin-top:6px">Mapa<input type="file" webkitdirectory multiple onchange="$('#dlg').style.display='none';openFolderInput(this${a})"></label>
    <div class="b"><button class="btn" onclick="$('#dlg').style.display='none'">Prekliči</button></div></div>`;
  d.style.display = 'flex';
}

/* ================================================================ Pregledi: Seznami | Opravila × vrstice | tloris, skupen filter */
function renderPg() {
  S.tab = 'pregledi'; S.seznam = false;
  if (S.izv) return renderIzvoz();
  if (S.pgView === 'map') return renderStanje();
  if (S.pgKind === 'opr') return renderOpravilaVse();
  return renderProj('pregledi');
}
function pgSet(k, v) { S[k] = v; S.tlNear = null; S.tlAdd = false; S.zoom = 1; renderPg(); }
const ICO_ROWS = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 7h14M5 12h14M5 17h14"/></svg>';
const ICO_MAP = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M3.5 6.5 9 4.5l6 2 5.5-2v13l-5.5 2-6-2-5.5 2z"/><path d="M9 4.5v13M15 6.5v13"/></svg>';
/* filter po conah in predlogah: null ali seznam izbranih */
const vFiltru = (F, v) => !F || F.includes(v);
const pgFilterOn = () => [S.tlSel, S.tlPred, S.tlFaza, S.tlSt, S.tlDat, S.tlAvt].filter(Boolean).length;
const pgFilterTxt = () => [S.tlSel && S.tlSel.join(', '), S.tlPred && S.tlPred.map(tipNaziv).join(', '), S.tlFaza && (fazeP().find(f => f.id === S.tlFaza) || {}).kr, S.tlSt, S.tlDat && S.tlDat.t, S.tlAvt].filter(Boolean).join(' · ');
/* zgornja vrstica: Seznami | Opravila · vrstice / tloris · lijak */
function pgTop() {
  const k = S.pgKind || 'sez', v = S.pgView || 'list', fN = pgFilterOn();
  const t = pgFilterTxt();
  return `<div class="pgtop"><div class="seg"><button class="${k === 'sez' ? 'on' : ''}" onclick="pgSet('pgKind','sez')">Seznami</button><button class="${k === 'opr' ? 'on' : ''}" onclick="pgSet('pgKind','opr')">Opravila</button></div>
    <div class="seg ic2"><button class="${v === 'list' ? 'on' : ''}" onclick="pgSet('pgView','list')" aria-label="Vrstice">${ICO_ROWS}</button><button class="${v === 'map' ? 'on' : ''}" onclick="pgSet('pgView','map')" aria-label="Tloris">${ICO_MAP}</button></div>
    <button class="pgf${fN ? ' on' : ''}" onclick="tlFilterMenu()" aria-label="Filter">${ICO_FUN}${fN ? `<b>${fN}</b>` : ''}</button></div>
    ${fN ? `<div class="tlbar"><span>${esc(t)}</span><button class="fchip" onclick="tlClear()">Počisti</button></div>` : ''}`;
}
function pgBar() {
  const k = S.pgKind || 'sez', map = S.pgView === 'map';
  const nov = k === 'opr' ? (map ? `S.tlAdd=true;renderStanje()` : `S.pgView='map';S.tlAdd=true;renderPg()`) : 'novoChoose()';
  const izv = k === 'opr' ? 'izvZacni(true)' : 'pdfZbirni()';
  return `<button class="btn" onclick="${izv}">Izvozi</button><button class="btn pri" onclick="${nov}">+ Nov</button>`;
}
function pgHead() {
  return head(`<button onclick="renderHome()">Projekti</button>`, S.proj.ime, `<button class="r gear" onclick="renderProjSet()" aria-label="Nastavitve projekta">${GEAR}</button>`);
}
function pgShell(body, extra) {
  render(pgHead() + pgTop() + (extra || '') + `<main>${body}</main><div class="bar">${pgBar()}</div>`);
}
/* zobnik: vse, kar se nastavi enkrat */
async function renderProjSet() {
  const P = S.proj; S.tab = 'pregledi';
  const bi = await backupInfo(P).catch(() => null);
  render(head(`<button onclick="renderPg()">Nazaj</button>`, 'Nastavitve projekta', '') + `<main>
    <div class="sec" style="margin-top:6px">
      ${nrow({ ico: 'proj', title: 'Podatki projekta', sub: 'naziv, investitor, podpisniki', on: "renderProj('projekt')" })}
      ${nrow({ ico: 'plan', title: 'Tlorisi in cone', sub: `${sklon(P.etaze.length, 'tloris', 'tlorisa', 'tlorisi', 'tlorisov')} · ${sklon(P.cone.length, 'cona', 'coni', 'cone', 'con')}`, on: "renderProj('tlorisi')" })}
      ${nrow({ ico: 'task', title: 'Faze', sub: fazeP(P).map(f => f.kr).join(' → '), on: 'renderFaze()' })}
      ${nrow({ ico: 'list', title: 'Predloge', sub: `${sklon(P.predloge.length, 'predloga', 'predlogi', 'predloge', 'predlog')} · splošni komentarji: ${(P.skom || []).length}`, on: "renderProj('predloge')" })}
    </div>
    <div class="sec">
      ${nrow({ ico: 'zip', title: 'Varnostna kopija', sub: (bi && bi.need ? '<b style="color:var(--ink);font-weight:600">priporočen izvoz</b> · ' : '') + 'zadnji izvoz: ' + esc(agoTxt(P.lastExport ? Date.now() - P.lastExport : Infinity)), on: 'naKopijo()' })}
    </div>
    <div class="sec">${nrow({ title: 'Aplikacija', sub: 'tvoje ime, videz, prostor', on: 'renderSettings()' })}</div>
  </main>`);
}
/* skupni filter na pregledih (seznamih) */
function pgFilterPreg(all) {
  const P = S.proj, tipOf = {}; P.cone.forEach(c => tipOf[c.ime] = c.tip);
  return all.filter(r => (!S.tlFaza || fazaId(r) === S.tlFaza) && vFiltru(S.tlSel, r.cona) && vFiltru(S.tlPred, r.tip || tipOf[r.cona])
    && (!S.tlSt || (S.tlSt !== 'Brez seznama' && stanjeTxt(r) === S.tlSt))
    && (!S.tlDat || tlDatumOk((r.updated || r.datum || '').slice(0, 10)))
    && (!S.tlAvt || r.opombe.some(n => n.avtor === S.tlAvt)));
}

/* tap na cono: odpre zadnji seznam cone, sicer ponudi novega */
async function openCona(ime) {
  const prs = (await pregledi(S.proj.id)).filter(r => r.cona === ime).sort((a, b) => fazaIx(a) - fazaIx(b) || ((a.created || '') < (b.created || '') ? -1 : 1));
  if (prs.length) return openPreg(prs[prs.length - 1].id);
  tlNovSez(ime);
}

/* ================================================================ faze projekta: vrstni red, ime, kratica, vrsta */
const FVRSTA = { PRVI: 'točke + prevzeta opravila', 'KONČNI': 'samo prevzeta opravila' };
async function renderFaze() {
  const P = S.proj, F = fazeP(P), all = await pregledi(P.id);
  render(head(`<button onclick="renderProjSet()">Nazaj</button>`, 'Faze', '') + `<main>
    <div class="hint" style="padding:12px 16px 4px">Faze se razlikujejo le po vrstnem redu. Nova faza prevzame odprta opravila iz zadnje faze cone (oznake ostanejo), ta pa se zaključi in zaklene. Fazo lahko preskočiš.</div>
    <div class="sec">${F.map((f, i) => { const n = all.filter(r => fazaId(r) === f.id).length;
      return nrow({ title: `${i + 1}. ${esc(f.kr)} <span style="font-weight:400;color:var(--mut)">· ${esc(f.ime)}</span>`, sub: FVRSTA[f.vrsta] + (n ? ` · ${sklon(n, 'seznam', 'seznama', 'seznami', 'seznamov')}` : ''), on: `fazaMenu(${jsq(f.id)})` }); }).join('')}</div>
  </main><div class="bar"><button class="btn pri" onclick="fazaEdit()">+ Nova faza</button></div>`);
}
async function fazaMenu(id) {
  const P = S.proj, F = fazeP(P), i = F.findIndex(f => f.id === id), f = F[i];
  const a = await meni(f.kr + ' – ' + f.ime, ['Uredi', 'Premakni gor', 'Premakni dol', 'Izbriši']);
  if (a === 0) return fazaEdit(id);
  if (a === 1 && i > 0) { F.splice(i - 1, 0, F.splice(i, 1)[0]); }
  if (a === 2 && i < F.length - 1) { F.splice(i + 1, 0, F.splice(i, 1)[0]); }
  if (a === 3) {
    if ((await pregledi(P.id)).some(r => fazaId(r) === id)) return toast('Faza ima sezname – najprej jih izbriši.');
    if (!await sure(`Izbrišem fazo ${f.kr}?`, 'Izbriši', true)) return;
    F.splice(i, 1);
  }
  if (a == null) return;
  await saveProj(); renderFaze();
}
async function fazaEdit(id) {
  const P = S.proj, F = fazeP(P), f = F.find(x => x.id === id);
  const r = await dialog(f ? 'Uredi fazo' : 'Nova faza', { fields: [
    { key: 'ime', label: 'Ime (npr. Ponovni pregled)', value: f ? f.ime : '', req: true },
    { key: 'kr', label: 'Kratica – tudi predpona oznak opravil (npr. PON)', value: f ? f.kr : '' },
    { key: 'vrsta', label: 'Ocenjevanje točk predloge', value: f ? f.vrsta : 'KONČNI', choices: [{ v: 'PRVI', t: 'Da – točke in prevzeta opravila (kot QAC)' }, { v: 'KONČNI', t: 'Ne – samo prevzeta opravila (kot PRIM)' }] }
  ], ok: 'Shrani' });
  if (!r || !r.ime.trim()) return;
  const kr = (r.kr || r.ime).trim().toUpperCase().replace(/[^A-ZČŠŽ0-9]/g, '').slice(0, 6) || 'F' + (F.length + 1);
  if (F.some(x => x !== f && x.kr === kr)) return toast('Kratica ' + kr + ' že obstaja.');
  if (f) Object.assign(f, { ime: r.ime.trim(), kr, vrsta: r.vrsta });
  else F.push({ id: 'f_' + uid(), ime: r.ime.trim(), kr, vrsta: r.vrsta });
  await saveProj(); renderFaze();
}

/* Varnostna kopija: podatki projekta, pomaknjeni na uvoz in izvoz */
async function naKopijo() { await renderProj('projekt'); const e = $('#uvIzv'); if (e) e.scrollIntoView({ block: 'center' }); }
