'use strict';
/* ================================================================ pregled */
const R = () => S.preg;
const closed = () => R().stanje === 'Zaključeno' || zaklenjen();   /* zaklenjen projekt: samo ogled in komentarji */
const coneOf = r => S.proj.cone.find(c => c.ime === r.cona) || { ime: r.cona, naziv: '', tip: r.tip };

async function openPreg(id) {
  S.preg = await DB.get('preg', id);
  if (!S.preg) return pregBack();
  S.conaPrs = (await pregledi(S.preg.proj)).filter(x => x.cona === S.preg.cona).sort((a, b) => fazaIx(a) - fazaIx(b) || (a.created < b.created ? -1 : 1));
  snapPreg(S.preg);
  if (!S.histSeeded) { S.histSeeded = true; for (const x of (await pregledi(S.preg.proj)).reverse()) { const t = x.predloga.id; for (const k in (x.prisotni || {})) if (!histGet()[hk(t, 'pris', k)]) histAdd(hk(t, 'pris', k), x.prisotni[k]); for (const n of x.opombe) if (n.opis && n.st) histAdd(hk(t, 'opis', n.st), n.opis); } }
  if (!S.preg.datum && S.preg.stanje !== 'Zaključeno') { S.preg.datum = today(); await savePreg(true); }
  S.prviOdg = null; S.itOpen = null;
  {
    const all = await pregledi(S.preg.proj), prs = all.filter(x => x.cona === S.preg.cona);
    /* stari končni pregledi brez povezave: poveži z zadnjo prejšnjo fazo */
    if (!S.preg.izvor && !imaTocke(S.preg)) { const p = prs.filter(x => fazaIx(x) < fazaIx(S.preg)).sort((a, b) => fazaIx(b) - fazaIx(a) || (a.created < b.created ? 1 : -1))[0]; if (p) S.preg.izvor = p.id; }
    const src = S.preg.izvor && all.find(x => x.id === S.preg.izvor);
    const n = src && S.preg.stanje !== 'Zaključeno' ? carryPrej(S.preg, src) : 0;
    /* opravila točk, ki jih v predlogi ni več, gredo na »Drugo« istega sklopa */
    const dop = S.preg.stanje !== 'Zaključeno' ? urediTocke(S.preg, prs.filter(x => x.id !== S.preg.id).reverse()) : 0;
    if (dop && !n) { S.preg.dirty = true; await DB.put('preg', S.preg.id, S.preg); }
    const v = tockeVir(S.preg, prs); S.prviOdg = v ? v.odg : null; S.prviKr = v ? fazaKr(v) : '';
    S.zdaj = zdajStanje(S.preg, prs);
    if (n) { await savePreg(true); setTimeout(() => toast(`Iz ${fazaKr(src)} prevzetih opravil: ${n}`, 4000), 300); }
  }
  if (skomApply(S.preg)) { stampPreg(S.preg); S.preg.dirty = true; await DB.put('preg', S.preg.id, S.preg); }
  const c = coneOf(S.preg);
  S.cropSrc = c.crop ? await imgGet(c.crop) : null;
  { const e = S.proj.etaze.find(x => x.id === c.etaza); S.etSrc = e && e.img && c.pts ? await imgGet(e.img) : null; }
  S.zoom = 1;
  renderPreg();
}
/* splošni komentar s točko: v vseh odprtih QAC pregledih istega tipa je ta točka samodejno »Neustrezno«
   (opravilo lahko dodaš naknadno). Če komentar izbrišeš, se samodejna ocena odstrani. */
function skomApply(r) {
  if (r.vrsta !== 'PRVI' || r.stanje === 'Zaključeno') return false;
  const sts = new Set((S.proj.skom || []).filter(k => k.tip === r.tip && k.st && k.st !== SPL).map(k => k.st));
  let ch = !!dodajSkomTocke(r);
  for (const it of r.predloga.postavke) {
    const a = r.odg[it.st];
    if (sts.has(it.st)) { if (!a || !isNok(a.o)) { r.odg[it.st] = Object.assign(a || {}, { prejO: a && a.o || '', o: 'Neustrezno', skom: true }); ch = true; } }
    else if (a && a.skom) { if (a.prejO) a.o = a.prejO; else delete a.o; delete a.skom; delete a.prejO; ch = true; }   /* brez splošnega komentarja velja prejšnja ocena */
  }
  return ch;
}
/* točka s splošnim komentarjem je zaklenjena na »Neustrezno« (spremeniš jo le z izbrisom komentarja) */
function skomLocked(r, st) {
  return r.vrsta === 'PRVI' && r.stanje !== 'Zaključeno' && (S.proj.skom || []).some(k => k.tip === r.tip && k.st === st && k.st !== SPL);
}
/* po uvozu projekta: splošne komentarje uveljavi v vseh odprtih QAC pregledih */
async function skomApplyProject(P) {
  const keep = S.proj; S.proj = P; let n = 0;
  try {
    for (const r of await pregledi(P.id)) if (skomApply(r)) { r.ts = r.ts || {}; const now = Date.now();
      for (const k of (P.skom || [])) if (k.tip === r.tip && r.odg[k.st]) r.ts['o.' + k.st] = now;
      r.dirty = true; await DB.put('preg', r.id, r); n++; }
  } finally { S.proj = keep; }
  return n;
}
async function skomApplyAll() {
  const cur = S.preg && S.preg.id;
  for (const r of await pregledi(S.proj.id)) {
    if (r.id === cur || r.tip !== R().tip) continue;
    if (skomApply(r)) { stampPreg(r); r.dirty = true; await DB.put('preg', r.id, r); }
  }
  if (skomApply(R())) await savePreg(true);
  renderPregKeep();
}
function fillVars(r) {
  const P = S.proj, c = coneOf(r), v = Object.assign({}, P.nast);
  v.CONA = r.cona; v.NAZIV = c.naziv || r.cona; v.VRSTA = VRSTA(r.vrsta).toUpperCase();
  v.DATUM = r.datum ? fmtDate(r.datum) : '[DATUM]'; v.ROK = r.rok ? fmtDate(r.rok) : '[DATUM]';
  return String(r.predloga.uvod || '').replace(/\{([A-Z0-9_]+)\}/g, (a, k) => (v[k] !== undefined && v[k] !== '') ? v[k] : a);
}
const opts = () => ['Ustrezno', 'Neustrezno'];

function itemHtml(it, i) {
  const r = R(), a = r.odg[it.st] || {}, nap = r.opombe.filter(n => n.st === it.st);
  const req = it.obvezno !== 'NE', lock = skomLocked(r, it.st) || tockaOdprta(r, it.st);
  const more = !closed() && S.itOpen === i;
  const dt = a.o && (r.ts || {})['o.' + it.st] ? addDays(new Date(r.ts['o.' + it.st]), 0).split('-').reverse().map(Number).join('. ') : '';
  const acts = [nap.map(taskChip).join(''),
    more ? `<span class="chip" onclick="newNap(${jsq(it.st)})">+ opravilo</span>` : '',
    a.k ? `<span class="chip" onclick="${closed() ? '' : `editKom(${i})`}">✎ ${esc(a.k.slice(0, 40))}</span>` : (more ? `<span class="chip" onclick="editKom(${i})">+ komentar</span>` : '')].join('');
  /* kompaktno: besedilo levo, dva majhna gumba ✓ / ✗ desno */
  return `<div class="item cmp" id="it-${i}">
    <div class="t ${req ? 'req' : ''}" onclick="itToggle(${i})"><span><b class="ist">${esc(ozP(it))}</b> ${esc(it.besedilo)}${S.prviOdg && (S.prviOdg[it.st] || {}).o ? `<em class="prv ${isNok(S.prviOdg[it.st].o) ? 'nok' : ''}">${esc(S.prviKr || 'prej')}: ${esc(S.prviOdg[it.st].o)}</em>` : ''}${skomLocked(r, it.st) ? '<em class="skl">splošni komentar</em>' : tockaOdprta(r, it.st) ? '<em class="skl">odprto opravilo</em>' : ''}</span></div>
    <div class="seg yn">${opts().map(o => {
      const on = a.o === o, nok = isNok(o);
      return `<button class="cb${on ? ' on ' + (nok ? 'nok' : 'ok') : ''}" aria-label="${o}" title="${o}" ${closed() || (lock && !nok) ? 'disabled' : ''} onclick="setAns(${i},'${o}')">${o}</button>`;
    }).join('')}</div>
    ${acts ? `<div class="acts">${acts}</div>` : ''}</div>`;
}

/* tap na besedilo točke pokaže »+ opravilo / + komentar« */
function itToggle(i) {
  if (closed()) return;
  const prev = S.itOpen; S.itOpen = prev === i ? null : i;
  const its = R().predloga.postavke;
  [prev, S.itOpen].forEach(k => { if (k != null && its[k] && $('#it-' + k)) $('#it-' + k).outerHTML = itemHtml(its[k], k); });
}

/* polji »Splošne ugotovitve« in »Splošne pomanjkljivosti« sta ukinjeni; pokažemo samo, kar je bilo v starih seznamih že vpisano */
function stariVnosiHtml(ro) {
  const r = R(), L = r.vrsta === 'KONČNI' ? [] : r.opombe.filter(n => n.st === SPL && !n.izvor);
  return (r.splosno ? `<div class="sec">${shead('note', 'Prej vpisane ugotovitve')}<div class="pad"><textarea ${ro} style="min-height:90px" onchange="R().splosno=this.value.trim();savePreg()">${esc(r.splosno)}</textarea></div></div>` : '')
    + (L.length ? `<div class="sec">${shead('task', 'Prej vpisana opravila brez točke', L.length)}<div class="pad acts">${L.map(taskChip).join('')}</div></div>` : '');
}
function renderPreg() {
  const r = R(), P = S.proj, c = coneOf(r), ro = closed() ? 'disabled' : '';
  let lastSk = null, items = '';
  r.predloga.postavke.forEach((it, i) => {
    if (it.sklop !== lastSk) { lastSk = it.sklop; items += `<div class="grp" data-sk="${esc(it.sklop)}">${grpHead(it.sklop)}</div>`; }
    items += itemHtml(it, i);
  });
  const done = r.predloga.postavke.filter(it => (r.odg[it.st] || {}).o).length;
  const fz = (S.conaPrs || []).filter(x => x.cona === r.cona);
  const ftabs = `<div class="tabs ftabs">${fz.map(x => `<button class="${x.id === r.id ? 'on' : ''}" onclick="${x.id === r.id ? '' : `savePreg(true).then(()=>openPreg(${jsq(x.id)}))`}"><i class="fdot${x.stanje === 'Zaključeno' ? ' z' : ''}"></i>${esc(fazaKr(x))}</button>`).join('')}<button onclick="savePreg(true).then(()=>tlNovSez(${jsq(r.cona)}))" aria-label="Nova faza">+ faza</button></div>`;
  render(head(`<button onclick="leavePreg()">Nazaj</button>`, r.cona + (c.naziv ? '' : ''), `<button class="r" onclick="pregMenu()">Več</button>`) + ftabs + `
  <main>
    <div class="phead">
      <div class="ph1"><b>${esc(c.naziv || r.cona)}</b><span class="pst ${r.stanje === 'Zaključeno' ? 'z' : ''}">${esc(stanjeTxt(r))}</span></div>
      <div class="ph2">${esc(fazaOf(r).ime)} · ${esc(tipNaziv(r.tip))}</div>
    </div>
    <div class="sec">
      <div class="tnode f" onclick="S.pdOpen=!S.pdOpen;renderPregKeep()"><span class="tw">${S.pdOpen ? '⌄' : '›'}</span>${ICO.cal}<b>Podatki zapisnika</b></div>
      ${S.pdOpen ? `<div class="pad"><label class="lbl" style="padding:0 0 4px">Datum pregleda</label><input type="date" ${ro} value="${esc(r.datum)}" onchange="R().datum=this.value;savePreg();$('#uvod').textContent=fillVars(R())"></div>
      <div class="hint" id="uvod" style="padding:4px 16px 12px;white-space:pre-line">${esc(fillVars(r))}</div>
      <div class="hint" style="padding:0 16px 12px">Predloga: ${esc(r.predloga.naziv)} v${r.predloga.verzija}</div>` : `<div id="uvod" hidden></div>`}
    </div>
    <div class="sec" id="skom">${skomHtml()}</div>
    ${r.vrsta === 'KONČNI' ? `<div class="sec" id="kopr">${koncniHtml()}</div>` : `${r.opombe.some(n => n.izvor) ? `<div class="sec" id="kopr">${koncniHtml()}</div>` : ''}<div id="psum" hidden></div>
    <div class="sec">${items}</div>`}
    ${stariVnosiHtml(ro)}
    ${S.cropSrc ? `<div class="sec">${shead('plan', 'Tloris cone ' + esc(r.cona))}<div class="pad">${zoneHtml(null, false)}</div></div>` : ''}
    <div class="sec">
      ${shead('people', 'Prisotni in podpisi', podpisnikiOf(r).filter(p => (r.podpisi || {})[p]).length + '/' + podpisnikiOf(r).length)}
      ${podpisnikiOf(r).map((p, i) => `<div class="prow"><span>${esc(p)}</span><input type="text" ${ro} placeholder="Ime in priimek" autocomplete="off" value="${esc(r.prisotni[p] || '')}" onchange="R().prisotni[${jsq(p)}]=this.value.trim();histAdd(hk(R().predloga.id,'pris',${jsq(p)}),this.value);savePreg()">${histList('dl-p' + i, hk(r.predloga.id, 'pris', p))}<span class="sig ${(r.podpisi || {})[p] ? 'on' : ''}" onclick="signPerson(${i})">${(r.podpisi || {})[p] ? '✓ podpisano' : 'Podpis'}</span></div>`).join('')}
    </div>
  </main>
  <div class="bar">${closed()
    ? `${zaklenjen() ? '' : '<button class="btn" onclick="reopenPreg()">Odpri</button>'}<button class="btn pri" onclick="izvoziSeznam()">Izvozi seznam</button>`
    : `${r.vrsta === 'KONČNI' ? '' : '<button class="btn" onclick="newQacTask()">+ Opravilo</button>'}<button class="btn pri" onclick="finishPreg()">Zaključi</button>`}</div>`);
}
/* ================================================================ splošni komentarji
   Shranjeni v projektu, veljajo za vse preglede istega tipa (npr. vsa stanovanja), tudi zaključene. Brez lokacije. */
/* isti komentarji kot v predlogi: tukaj jih lahko dodaš, urediš ali izbrišeš, sprememba velja povsod */
function skomHtml() {
  const r = R(), L = skomNum(r), ro = closed(), tip = jsq(r.tip);
  if (ro && !L.length) return '';
  const vrsta = k => { const h = `<div class="skom${ro ? ' ro' : ''}"${ro ? '' : ` onclick="addSkom(${jsq(k.id)},${tip},true)"`}><div class="ksk"><b>${k.oz}</b> · ${esc(stSklop(r, k.st))}</div><div>${esc(stLabel(k.st, r))} ${esc(k.st === SPL ? '' : stText(r, k.st))}</div><div class="oo"><b>${esc(k.opis)}</b></div></div>`;
    return ro ? h : swipe(h, [['Izbriši', `delSkom(${jsq(k.id)},${tip},true)`, 'del']]); };
  return `<div class="tnode f" onclick="S.skOpen=!S.skOpen;$('#skom').innerHTML=skomHtml()"><span class="tw">${S.skOpen ? '⌄' : '›'}</span>${ICO.note}<b>Splošni komentarji predloge</b><span class="tc">${L.length || ''}</span></div>
    ${S.skOpen ? L.map(vrsta).join('')
      + `<div class="hint" style="padding:8px 16px 10px">Skupni za vse sezname »${esc(tipNaziv(r.tip))}«. ${ro ? 'Prikazani so komentarji ob zaključku; poznejše spremembe na ta seznam ne vplivajo.' : 'Kar tukaj dodaš, spremeniš ali izbrišeš, velja v predlogi in v vseh seznamih.'}</div>`
      + (ro ? '' : `<div class="pad"><button class="btn" onclick="addSkom(null,${tip},true)">+ Splošni komentar</button></div>`) : ''}`;
}
/* urejanje splošnih komentarjev predloge (Nastavitve → Predloge) */
const skomR = tip => ({ tip, predloga: S.proj.predloge.find(t => t.tip === tip) || { postavke: [] } });
async function renderSkomTpl(tip) {
  const r = skomR(tip), L = skomNum(r);
  render(head(`<button onclick="renderProj('predloge')">Nazaj</button>`, 'Splošni komentarji', '') + `<main>
    <div class="hint" style="padding:12px 16px 4px">Veljajo za vse sezname »${esc(tipNaziv(tip))}«. Točka se v ocenjevanju samodejno označi kot Neustrezno. V PDF so na začetku.</div>
    <div class="sec">${L.map(k => swipe(`<div class="skom" onclick="addSkom(${jsq(k.id)},${jsq(tip)})"><div class="ksk"><b>${k.oz}</b> · ${esc(stSklop(r, k.st))}</div><div>${esc(stLabel(k.st, r))} ${esc(k.st === SPL ? '' : stText(r, k.st))}</div><div class="oo"><b>${esc(k.opis)}</b></div></div>`, [['Izbriši', `delSkom(${jsq(k.id)},${jsq(tip)})`, 'del']])).join('') || '<div class="empty">Ni splošnih komentarjev.</div>'}</div>
  </main><div class="bar"><button class="btn pri" onclick="addSkom(null,${jsq(tip)})">+ Splošni komentar</button></div>`);
}
/* po spremembi splošnih komentarjev: nazaj v seznam ali v predlogo */
async function skomNazaj(tip, vSeznamu) {
  if (!vSeznamu || !S.preg) { await skomApplyProject(S.proj); return renderSkomTpl(tip); }
  const id = S.preg.id, y = window.scrollY;
  await savePreg(true); await skomApplyProject(S.proj); await openPreg(id); window.scrollTo(0, y);
}
async function addSkom(id, tip, vSeznamu) {
  const r = skomR(tip), P = S.proj, k = id ? (P.skom || []).find(x => x.id === id) : null;
  const f = await dialog(k ? 'Uredi splošni komentar' : 'Nov splošni komentar – velja za vse »' + tipNaziv(tip) + '«', { fields: [
    { key: 'st', label: 'Sklop in točka', choices: stChoices(r).slice(1), value: k && k.st !== SPL ? k.st : stDrugo(r.predloga.postavke) },
    { key: 'opis', label: 'Komentar', value: k ? k.opis : '', ph: 'npr. v vseh stanovanjih manjkajo odbojniki vrat', multi: true }], ok: 'Shrani' });
  if (!f || !f.opis.trim()) return;
  P.skom = P.skom || [];
  if (k) Object.assign(k, { st: f.st, opis: f.opis.trim() });
  else P.skom.push({ id: 'k_' + uid(), tip, st: f.st, opis: f.opis.trim(), datum: today(), avtor: CFG.user });
  await saveProj(P); await skomNazaj(tip, vSeznamu);
}
async function delSkom(id, tip, vSeznamu) {
  if (!await sure('Izbrišem splošni komentar?\n\nIzgine iz predloge in iz vseh njenih seznamov.', 'Izbriši', true)) return;
  S.proj.skom = S.proj.skom.filter(x => x.id !== id); await saveProj(S.proj); await skomNazaj(tip, vSeznamu);
}

/* ================================================================ končni pregled (primopredaja): samo opravila */
function koncniHtml() {
  const r = R(), all = r.opombe.filter(n => !imaTocke(r) || n.izvor).sort((a, b) => oznN(a) - oznN(b));
  const odp = all.filter(n => n.stanje === 'Odpravljeno'), show = S.showDone ? all : all.filter(n => n.stanje !== 'Odpravljeno');
  return `${shead('task', imaTocke(r) ? 'Prevzeta opravila' : 'Opravila', `${odprtih(all.length - odp.length)}`, closed() || imaTocke(r) ? '' : '<button class="btn mini pri" style="margin-left:10px" onclick="newKoncniTask()">+ Opravilo</button>')}
    ${odp.length ? `<label class="kshow"><input type="checkbox" ${S.showDone ? 'checked' : ''} onchange="S.showDone=this.checked;$('#kopr').innerHTML=koncniHtml()"> pokaži tudi odpravljena (${odp.length})</label>` : ''}
    ${show.length ? show.map(n => {
      const ro = closed() ? 'disabled' : '';
      const html = `<div class="ktask ${n.stanje === 'Odpravljeno' ? 'done' : n.stanje === 'Ni odpravljeno' ? 'nok' : ''}" id="kt-${esc(n.id)}">
        <div class="kh"><i class="sdot"></i><b>${esc(n.oznaka)}</b><span class="kd">${n.datum ? esc(relDate(n.datum)) : ''}</span></div>
        <div class="kt">${esc(n.st === SPL ? 'Splošno' : stOz(r, n.st) + ' ' + stText(r, n.st))} – ${esc(stSklop(r, n.st))}</div>
        ${n.opis ? `<div class="oo">${esc(n.opis)}</div>` : ''}
        ${n.foto.length ? `<div class="om">${n.foto.length} foto</div>` : ''}
        ${n.kom ? `<div class="kkom">Komentar: ${esc(n.kom)}</div>` : ''}
        ${komList(n).map(k => `<div class="kkom">${esc([k.avtor, k.vloga].filter(Boolean).join(', ') || fmtDate(k.d))}: ${esc(k.t || 'slika')}${(k.foto || []).length ? ` (${k.foto.length} foto)` : ''}</div>`).join('')}
        ${n.sp ? `<div class="om">${esc(spTxt(n, true))}</div>` : ''}
        ${zdajOf(n) ? `<div class="kkom zdaj ${OPR_CLS[zdajOf(n).st]}">Zdaj: ${esc(zdajOf(n).st)} v ${esc(zdajOf(n).kr)}</div>` : ''}
        <div class="kact">
          <div class="seg" style="margin:0">${['Odpravljeno', 'Ni odpravljeno'].map(v => `<button class="${n.stanje === v ? 'on ' + (v === 'Odpravljeno' ? 'ok' : 'nok') : ''}" ${ro} onclick="setTaskSt(${jsq(n.id)},'${v}')">${v}</button>`).join('')}</div>
          ${ro ? '' : `<span class="chip" onclick="taskKom(${jsq(n.id)})">${n.kom ? 'Uredi komentar' : '+ komentar'}</span>`}
          <span class="chip" onclick="openNap(${jsq(n.id)})">Odpri</span>
        </div></div>`
      return ro || n.izvor ? html : swipe(html, [['Izbriši', `delOpr(${jsq(r.id)},${jsq(n.id)})`, 'del']]);
    }).join('') : `<div class="empty">${all.length ? 'Vsa opravila so odpravljena.' : 'Ni prevzetih opravil.'}</div>`}`;
}
const oznN = n => { const m = /^([A-Z]+)(\d+)$/.exec(n.oznaka || ''); return m ? (m[1] === 'PRIM' ? 1000 : 0) + +m[2] : 0; };
async function setTaskSt(id, v) {
  if (closed()) return;
  const n = R().opombe.find(x => x.id === id); if (!n) return;
  n.stanje = n.stanje === v ? '' : v; zabSp(n);
  const r = R();
  if (n.izvor) tockaSledi(r, n.st);
  await savePreg(true);
  if (imaTocke(r)) renderPregKeep(); else $('#kopr').innerHTML = koncniHtml();
  if (n.stanje === 'Odpravljeno' && !S.showDone) toast(n.oznaka + ' odpravljeno.', 1800);
}
async function taskKom(id) {
  const n = R().opombe.find(x => x.id === id); if (!n) return;
  const t = await ask('Komentar k ' + n.oznaka + ' (npr. stanje ob primopredaji)', n.kom || '', true);
  if (t === null) return;
  n.kom = t.trim(); zabSp(n); await savePreg(true); $('#kopr').innerHTML = koncniHtml();
}
function stChoices(r, splLabel) {
  return [{ v: SPL, t: splLabel || 'Splošno (ni vezano na točko)' }].concat(r.predloga.postavke.map(p => ({ v: p.st, g: p.sklop, t: `${ozP(p)} ${p.besedilo}` })));
}
/* novo opravilo je vedno vezano na točko; za ostalo je »Drugo« v vsakem sklopu */
async function izberiTocko(r, naslov) {
  const f = await dialog(naslov, { fields: [{ key: 'st', label: 'Sklop in točka', value: '', choices: [{ v: '', t: 'Izberi točko …' }].concat(stChoices(r).slice(1)) }], ok: 'Naprej' });
  if (!f) return null;
  if (!f.st) { toast('Izberi točko. Če nobena ne ustreza, izberi »Druge opombe« na koncu seznama.', 4000); return izberiTocko(r, naslov); }
  return f;
}
async function newQacTask() {
  const r = R();
  const f = await izberiTocko(r, 'Novo opravilo – izberi točko');
  if (!f) return;
  await newNap(f.st);
  if (canCam()) camFlow();
}
async function newKoncniTask() {
  const r = R();
  const f = await izberiTocko(r, 'Novo opravilo – izberi točko');
  if (!f) return;
  newNap(f.st);
}

/* sklopi: povzetek v glavi */
function grpHead(sk) {
  const r = R(), its = r.predloga.postavke.filter(p => p.sklop === sk);
  const done = its.filter(p => (r.odg[p.st] || {}).o).length, nok = its.filter(p => isNok((r.odg[p.st] || {}).o)).length;
  const k = r.predloga.postavke.findIndex(p => p.sklop === sk);
  /* kot v PDF: ime sklopa, desno glavi stolpcev U (ustrezno) in N (neustrezno) */
  return `<div class="gh"><b>${esc(sk)}</b>${done < its.length && !closed() ? `<button class="gall" onclick="markRest(${k})">ostale ustrezno</button>` : ''}</div>`;
}
function refreshGrp(sk) { $$('.grp').forEach(g => { if (g.dataset.sk === sk) g.innerHTML = grpHead(sk); }); const s = $('#psum'); if (s) s.innerHTML = sumHtml(); }
/* grafični povzetek pregleda */
function sumHtml() {
  const r = R(), its = r.predloga.postavke, n = its.length;
  const nok = its.filter(p => isNok((r.odg[p.st] || {}).o)).length, ok = its.filter(p => { const o = (r.odg[p.st] || {}).o; return o && !isNok(o); }).length, emp = n - ok - nok;
  const pc = x => (n ? x / n * 100 : 0) + '%';
  return `<div class="psum2">
    <div class="pbar"><i class="ok" style="width:${pc(ok)}"></i><i class="nok" style="width:${pc(nok)}"></i></div>
    <div class="pl"><b>${ok + nok}/${n}</b>${nok ? `<span class="cnok">${nok} neustrezno</span>` : ''}
      ${emp && !closed() ? `<button class="btn mini" onclick="markRest(-1)">✓ ostale Ustrezno</button>` : ''}
      ${closed() ? '' : '<button class="btn mini pri" onclick="newQacTask()">+ Opravilo</button>'}</div>
  </div>`;
}
async function markRest(k) {
  if (closed()) return;
  const r = R(), sk = k >= 0 ? r.predloga.postavke[k].sklop : null;
  const list = r.predloga.postavke.filter(p => (sk === null || p.sklop === sk) && !(r.odg[p.st] || {}).o);
  if (!list.length) return;
  if (sk === null && !await sure(`Neocenjenih točk: ${list.length}. Jih označim kot Ustrezno? Neustrezne ostanejo, kot so.`, 'Označi')) return;
  list.forEach(p => { (r.odg[p.st] = r.odg[p.st] || {}).o = 'Ustrezno'; });
  if (!await savePreg(true)) return;
  renderPregKeep();
  toast(`Ustrezno: ${sklon(list.length, 'točka', 'točki', 'točke', 'točk')}.`, 6000, { t: 'Razveljavi', f: async () => {
    if (S.preg !== r || closed()) return;
    list.forEach(p => { const a = r.odg[p.st]; if (a && a.o === 'Ustrezno') a.o = ''; }); await savePreg(true); if ($('#skom')) renderPregKeep(); } });
}
/* rok: hitri gumbi od datuma pregleda (ali danes) */
function addDays(iso, n) { const d = iso instanceof Date ? new Date(iso) : iso ? new Date(iso + 'T12:00:00') : new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function rokBtns(js) {
  return `<div class="rokb">${[7, 14, 30].map(n => `<button class="btn mini" onclick="const v=addDays(R().datum||today(),${n});${esc(js)}">+${n} dni</button>`).join('')}</div>`;
}
/* splošna pomanjkljivost: ni vezana na točko (st = 'SPL') */
const SPL = 'SPL';
const stSklop = (r, st) => st === SPL ? 'Splošne pomanjkljivosti' : ((r.predloga.postavke.find(p => p.st === st) || {}).sklop || '');
const stLabel = (st, r) => st === SPL ? 'Splošno' : stOz(r, st);
const stText = (r, st) => st === SPL ? 'Splošna pomanjkljivost (velja za več mest ali celoten prostor)' : ((r.predloga.postavke.find(p => p.st === st) || {}).besedilo || '');
/* znak opravila: ☐ odprto, ✓ odpravljeno, ✗ ni odpravljeno */
const taskChip = n => { const st = n.stanje === 'Odpravljeno' ? 'ok' : n.stanje === 'Ni odpravljeno' ? 'nok' : 'open';
  const z = zdajOf(n);
  return `<span class="task ${st}" title="${esc(n.opis || '')}" onclick="openNap(${jsq(n.id)})"><i>${st === 'ok' ? '✓' : st === 'nok' ? '✗' : ''}</i>${esc(n.oznaka)}${z ? `<small class="zdaj ${OPR_CLS[z.st]}">zdaj: ${esc(z.st.toLowerCase())} v ${esc(z.kr)}</small>` : ''}</span>`; };
function renderPregKeep() { const y = window.scrollY; renderPreg(); window.scrollTo(0, y); }
async function leavePreg() { if (pregSprem() && !await savePreg(true)) return; pregBack(); }

function setAns(i, o) {
  if (closed()) return;
  const it = R().predloga.postavke[i];
  const a = R().odg[it.st] || (R().odg[it.st] = {});
  if (skomLocked(R(), it.st)) { if (!isNok(a.o)) { a.o = 'Neustrezno'; a.skom = true; savePreg(); $('#it-' + i).outerHTML = itemHtml(it, i); }
    return toast('Točka ima splošni komentar in ostane »Neustrezno«. Za spremembo izbriši splošni komentar.', 4000); }
  if (tockaOdprta(R(), it.st) && !isNok(o)) return toast('Točka ima odprto prevzeto opravilo. Ko ga označiš kot Odpravljeno, postane Ustrezno.', 4500);
  if (R().opombe.some(n => n.st === it.st && !n.izvor && n.stanje !== 'Odpravljeno') && (!isNok(o) || isNok(a.o))) return toast('Točka ima opravilo, zato je »Neustrezno«. Za spremembo najprej izbriši opravilo.', 4000);
  S.ansPrej = { rid: R().id, st: it.st, o: a.o || '' };   /* če pri novem opravilu izbereš drugo točko, se tej vrne prejšnja ocena */
  a.o = a.o === o ? '' : o;
  savePreg(true);
  $('#it-' + i).outerHTML = itemHtml(it, i);
  refreshGrp(it.sklop);
  if (a.o && isNok(a.o) && !R().opombe.some(n => n.st === it.st)) {
    if (canCam()) { newNap(it.st); (async () => { for (let k = 0; k < 40 && !S.nap; k++) await new Promise(r => setTimeout(r, 50)); camFlow(); })(); }
    else { quickCam(); newNap(it.st); }
  }
}
/* kamera takoj ob dotiku (iOS dovoli odpiranje le v istem dotiku) */
function quickCam() {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*'; inp.setAttribute('capture', 'environment');
  inp.style.display = 'none'; document.body.appendChild(inp);
  inp.onchange = async () => { for (let k = 0; k < 40 && !S.nap; k++) await new Promise(r => setTimeout(r, 50)); if (S.nap) await onPhoto(inp); inp.remove(); };
  inp.click();
}
async function editKom(i) {
  const it = R().predloga.postavke[i];
  const a = R().odg[it.st] || (R().odg[it.st] = {});
  const t = await ask('Komentar k ' + ozP(it), a.k || '', true);
  if (t === null) return;
  a.k = t.trim();
  $('#it-' + i).outerHTML = itemHtml(it, i);
  savePreg();
}
async function pregMenu() {
  const a = await meni(R().cona + ' – ' + VRSTA(R().vrsta), ['Izvozi seznam', 'Vsa opravila cone ' + R().cona, 'Izbriši seznam']);
  if (a === 0) izvoziSeznam();
  else if (a === 1) { await savePreg(true); renderOpravila(R().cona, 'preg'); }
  else if (a === 2) { await savePreg(true); return delPreg(R().id); }
}
/* neocenjene obvezne točke, manjkajoči podpisi in (razen v primopredaji) prisotni: samo opozorilo, zaključka ne preprečijo */
const brezOcene = r => r.vrsta === 'KONČNI' ? [] : r.predloga.postavke.filter(it => it.obvezno !== 'NE' && !(r.odg[it.st] || {}).o);
const brezPodpisa = r => podpisnikiOf(r).filter(p => !(r.podpisi || {})[p]);
const brezPrisotnih = r => !Object.values(r.prisotni || {}).some(Boolean);
const nastej = L => L.slice(0, 12).join(', ') + (L.length > 12 ? ` in še ${L.length - 12}` : '');
/* brez tega se pregled ne zaključi */
function missing(r) {
  const m = [];
  if (r.vrsta === 'KONČNI' && brezPrisotnih(r)) m.push('prisotni');
  if (!r.datum) m.push('datum');
  r.opombe.forEach(n => { if (n.izvor && n.stanje !== 'Odpravljeno' && n.stanje !== 'Ni odpravljeno') m.push(n.oznaka + ' (odpravljeno?)'); });
  return m;
}
async function finishPreg() {
  const m = missing(R());
  if (m.length) {
    if (!R().datum) { S.pdOpen = true; renderPreg(); }
    const el = (m.some(x => x.endsWith('(odpravljeno?)')) ? $('#kopr') : m.includes('datum') ? null : $('#app .prow'));
    if (el) el.scrollIntoView({ block: 'center' }); else window.scrollTo(0, 0);
    if (el && el.id !== 'kopr') { el.classList.add('manjka'); setTimeout(() => el.classList.remove('manjka'), 2500); }
    return toast('Manjka: ' + nastej(m), 6000);
  }
  const no = brezOcene(R()), np = brezPodpisa(R());
  const op = (no.length ? `Neocenjene točke: ${nastej(no.map(ozP))}\n\n` : '') + (brezPrisotnih(R()) ? 'Ni vpisanih prisotnih.\n\n' : '') + (np.length ? `Manjkajo podpisi: ${nastej(np)}\n\n` : '');
  if (!await sure(op ? op + 'Vseeno zaključim pregled?' : 'Zaključim pregled? Nato lahko izvoziš zapisnik (PDF ali Word).', op ? 'Vseeno zaključi' : 'Zaključi')) return;
  R().opombe.forEach(n => komList(n).forEach(k => { if (k.po === R().id) delete k.po; }));   /* znova zaključen: komentarji so del zapisnika */
  R().stanje = 'Zaključeno'; zamrzniSkom(R()); R().zakljucil = (CFG.user || '') + ', ' + nowStr();
  if (!await savePreg(true)) { R().stanje = 'Odprto'; return; }
  toast('Zaključeno. Zapisnik (PDF ali Word) dobiš z »Izvozi seznam«.', 4000); renderPreg();
  setTimeout(askBackupAfterFinish, 600, S.preg.id);
}
async function reopenPreg() {
  const later = (S.conaPrs || []).find(x => x.id !== R().id && fazaIx(x) > fazaIx(R()));
  if (later) return toast(`Faza je zamrznjena – cona že ima ${fazaKr(later)}. Urejaš v ${fazaKr(later)}.`, 4500);
  if (!await sure('Ponovno odprem pregled za urejanje?', 'Odpri')) return;
  R().stanje = 'Odprto'; delete R().skomZ; skomApply(R()); await savePreg(true); renderPreg();
}

/* ================================================================ tloris cone s pini */
/* vse točke opravila: glavna (x, y) + zaklenjene dodatne (tocke) */
function ptsOf(n) { return (n.tocke || []).concat(n.x === '' || n.x == null ? [] : [{ x: n.x, y: n.y }]); }
/* maska okolice cone kot slika (zabrisan rob) – enkrat izračunana, pri zoomu se samo raztegne */
const ZMASK = {};
function zoneMask(c, pts) {
  const k = c.id + pts; if (ZMASK[k]) return ZMASK[k];
  const N = 400, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, N, N);
  g.globalCompositeOperation = 'destination-out'; g.filter = 'blur(12px)'; g.beginPath();
  pts.split(' ').forEach((q, i) => { const [x, y] = q.split(',').map(v => v / 1000 * N); i ? g.lineTo(x, y) : g.moveTo(x, y); });
  g.closePath(); g.fill();
  return (ZMASK[k] = cv.toDataURL('image/png'));
}
/* bližnji tloris: čist izsek etaže (brez zapečene obrobe), zunaj cone mehko (feather) zatemnjeno */
function zoneOutline() {
  const c = coneOf(R()); if (!c || !c.pts) return '';
  const b = c.box || coneBox(c), bw = b[2] - b[0], bh = b[3] - b[1];
  const pts = c.pts.map(p => ((p[0] - b[0]) / bw * 1000).toFixed(1) + ',' + ((p[1] - b[1]) / bh * 1000).toFixed(1)).join(' ');
  const bg = S.etSrc ? `<div class="zbg"><img class="plan-t" data-et="${esc(c.etaza)}" src="${S.etSrc}" draggable="false" style="width:${100 / bw}%;left:${-b[0] / bw * 100}%;top:${-b[1] / bh * 100}%"></div>` : '';
  return bg + `<svg class="zwo" viewBox="0 0 1000 1000" preserveAspectRatio="none"><path fill-rule="evenodd" d="M-1000 -1000H2000V2000H-1000Z M${pts.split(' ').join(' L')} Z"/></svg>`;   /* whiteout okolice */
}
function zoneHtml(cur, editable) {
  const r = R();
  const zc = coneOf(r), zb = zc.pts ? (zc.box || coneBox(zc)) : null;
  const sred = zb ? { x: +((zc.pts.reduce((a, p) => a + p[0], 0) / zc.pts.length - zb[0]) / (zb[2] - zb[0])).toFixed(4), y: +((zc.pts.reduce((a, p) => a + p[1], 0) / zc.pts.length - zb[1]) / (zb[3] - zb[1])).toFixed(4) } : { x: .5, y: .5 };
  const pins = cur ? '' : r.opombe.map(n => {   /* pri opravilu samo njegove točke; brez lokacije črtkano na sredini cone */
    if (!ptsOf(n).length) return editable ? '' : `<div class="pin nolok ${n.stanje === 'Odpravljeno' ? 'ok' : ''}" data-x="${sred.x}" data-y="${sred.y}" style="left:${sred.x * 100}%;top:${sred.y * 100}%" title="Brez lokacije" onclick="openNap(${jsq(n.id)})">${esc(n.oznaka)}</div>`;
    return ptsOf(n).map(p => `<div class="pin ${editable ? 'grey' : (n.stanje === 'Odpravljeno' ? 'ok' : '')}" ${editable ? '' : `data-x="${p.x}" data-y="${p.y}"`} style="left:${p.x * 100}%;top:${p.y * 100}%" ${editable ? '' : `onclick="openNap(${jsq(n.id)})"`}>${editable ? '' : esc(n.oznaka)}</div>`).join('');
  }).join('');
  const mine = cur ? (cur.tocke || []).map(p => `<div class="pin dot lock" style="left:${p.x * 100}%;top:${p.y * 100}%"></div>`).join('')
    + (cur.x !== '' && cur.x != null ? `<div class="pin dot" id="mypin" style="left:${cur.x * 100}%;top:${cur.y * 100}%"></div>` : '') : '';
  return `<div style="display:flex;gap:6px;justify-content:flex-end;margin-bottom:6px">
      <button class="btn mini" aria-label="Pomanjšaj" onclick="pZoom(-1)">−</button><button class="btn mini" aria-label="Povečaj" onclick="pZoom(1)">+</button></div>
    <div class="zone" id="pzone"><div class="in" style="width:${S.zoom * 100}%">
      <img class="${S.etSrc ? 'zhit' : ''}" src="${S.cropSrc}" ${editable ? 'onclick="placePin(event)" ondblclick="pinDbl(event)" onpointerdown="pinLp(event)" oncontextmenu="event.preventDefault();if(isPC())pinMenu(this,event.clientX,event.clientY)"' : ''} draggable="false" onload="spreadPins(this.parentNode)">${zoneOutline()}${pins}${mine}</div></div>
    ${editable ? `<div class="hint" style="padding:6px 0">${tp('Tapni mesto opravila. Pridrži za več točk')}${(cur.tocke || []).length ? ` (${sklon(ptsOf(cur).length, 'točka', 'točki', 'točke', 'točk')})` : ''}.</div>` : ''}`;
}
/* oznake opravil na tlorisu: prekrivajoče se razmakni, da je vsaka številka berljiva;
   pravo mesto ostane označeno s piko in tanko črto do oznake */
function spreadPins(inn) {
  if (!inn) return;
  inn.querySelectorAll('.pinlines').forEach(e => e.remove());
  const els = [...inn.querySelectorAll('.pin[data-x]')], W = inn.clientWidth, H = inn.clientHeight;
  if (!els.length || !W || !H) return;
  const obst = [...inn.querySelectorAll('[data-fix]')].map(el => ({ fixed: true, ax: +el.dataset.x * W, ay: +el.dataset.y * H, w: el.offsetWidth + 4, h: el.offsetHeight + 4 }));
  const P = spreadLayout(els.map(el => ({ el, ax: +el.dataset.x * W, ay: +el.dataset.y * H, w: el.offsetWidth + 3, h: el.offsetHeight + 3 })).concat(obst), W, H).filter(p => !p.fixed);
  let svg = '';
  for (const p of P) {
    p.el.style.left = (p.x / W * 100) + '%'; p.el.style.top = (p.y / H * 100) + '%';
    if (Math.hypot(p.x - p.ax, p.y - p.ay) > 4) svg += `<line x1="${p.ax}" y1="${p.ay}" x2="${p.x}" y2="${p.y}"/><circle cx="${p.ax}" cy="${p.ay}" r="3"/>`;
  }
  if (svg) inn.insertAdjacentHTML('afterbegin', `<svg class="pinlines" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${svg}</svg>`);
}
/* dolg pritisk na tloris: dodaj točko / izbriši točko */
function pinLp(e) {
  const img = e.target, x0 = e.clientX, y0 = e.clientY;
  clearTimeout(S.pinT);
  const stop = () => { clearTimeout(S.pinT); img.removeEventListener('pointermove', mv); img.removeEventListener('pointerup', stop); img.removeEventListener('pointercancel', stop); };
  const mv = ev => { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 10) stop(); };
  img.addEventListener('pointermove', mv); img.addEventListener('pointerup', stop); img.addEventListener('pointercancel', stop);
  S.pinT = setTimeout(() => { stop(); S.pinLpAt = Date.now(); if (navigator.vibrate) navigator.vibrate(15); pinMenu(img, x0, y0); }, 550);
}
/* na računalniku: dvoklik odpre isti meni (prej razveljavi premik od obeh klikov) */
function pinDbl(e) {
  e.preventDefault();
  if (S.pinPrev) { S.nap.x = S.pinPrev.x; S.nap.y = S.pinPrev.y; S.pinPrev = null; }
  pinMenu(e.target, e.clientX, e.clientY);
}
async function pinMenu(img, x0, y0) {
  {
    const rc = img.getBoundingClientRect(), x = +((x0 - rc.left) / rc.width).toFixed(4), y = +((y0 - rc.top) / rc.height).toFixed(4);
    const N = S.nap, all = ptsOf(N);
    const hit = all.findIndex(p => Math.hypot((p.x - x) * rc.width, (p.y - y) * rc.height) < 22);
    if (hit >= 0) {
      if (await meni('Točka lokacije', ['Izbriši točko']) !== 0) return;
      const t = N.tocke || [];
      if (hit < t.length) t.splice(hit, 1);
      else if (t.length) { const p = t.pop(); N.x = p.x; N.y = p.y; } else { N.x = ''; N.y = ''; }
      N.tocke = t;
    } else {
      if (await meni('Lokacija', [N.x === '' || N.x == null ? 'Postavi točko' : 'Dodaj točko']) !== 0) return;
      if (N.x !== '' && N.x != null) (N.tocke = N.tocke || []).push({ x: N.x, y: N.y });
      N.x = x; N.y = y;
    }
    renderNapKeep();
  }
}
function pZoom(d) { const el = $('#pzone'); if (el) zoomZone(el, (S.zoom || 1) * (d > 0 ? 1.5 : 1 / 1.5)); }
function placePin(e) {
  if (S.pinLpAt && Date.now() - S.pinLpAt < 900) return;
  if (e.detail === 1) S.pinPrev = { x: S.nap.x, y: S.nap.y };
  else if (e.detail > 1) return;
  const r = e.target.getBoundingClientRect();
  S.nap.x = +((e.clientX - r.left) / r.width).toFixed(4);
  S.nap.y = +((e.clientY - r.top) / r.height).toFixed(4);
  let pin = $('#mypin');
  if (!pin) { pin = document.createElement('div'); pin.className = 'pin dot'; pin.id = 'mypin'; $('#pzone .in').appendChild(pin); }
  pin.style.left = (S.nap.x * 100) + '%'; pin.style.top = (S.nap.y * 100) + '%';
}

/* ================================================================ prevzem iz prejšnje faze
   Nova faza prevzame iz zadnje prejšnje faze cone:
   - vsa neodpravljena opravila (oznaka, fotografije, rok, lokacija ostanejo; stanje se preveri na novo)
   - za vsako neustrezno točko brez opravila samodejno opravilo (brez lokacije – na tlorisu črtkano na sredini cone)
   ID-ji so stalni (n_k_…), zato se ob ponovnem odpiranju nič ne podvoji. */
function carryPrej(r, prej) {
  let add = 0;
  const has = (id, izvor) => r.opombe.some(x => x.id === id || (izvor && x.izvor === izvor));
  for (const n of prej.opombe) {
    if (n.stanje === 'Odpravljeno') continue;
    const id = 'n_k_' + n.id;
    if (has(id, n.id)) continue;
    r.opombe.push(Object.assign(clone(n), { id, izvor: n.id, izvorStanje: n.stanje || 'Odprto', stanje: '', kom: '' })); add++;
  }
  if (imaTocke(prej)) {
    const pf = fazaKr(prej), re = new RegExp('^' + pf + '(\\d+)$');
    let max = Math.max(0, ...prej.opombe.concat(r.opombe).map(n => { const x = re.exec(n.oznaka || ''); return x ? +x[1] : 0; }));
    for (const it of prej.predloga.postavke) {
      const a = prej.odg[it.st] || {};
      if (!isNok(a.o) || a.skom || prej.opombe.some(n => n.st === it.st)) continue;
      const id = 'n_k_odg_' + it.st;
      if (has(id, 'odg:' + it.st)) continue;
      r.opombe.push({ id, izvor: 'odg:' + it.st, st: it.st, oznaka: pf + (++max), opis: a.k || 'Neustrezno v ' + pf + '.', oseba: '', rok: prej.rok || '', datum: prej.datum || '', x: '', y: '', foto: [], izvorStanje: 'Neustrezno', stanje: '', avtor: prej.avtor || '', created: nowStr() }); add++;
    }
  }
  return add;
}
/* zamrznjena faza: trenutno stanje njenih opravil iz najkasnejše faze cone (id opravila → { st, kr }) */
function zdajStanje(r, prs) {
  const i = fazaIx(r), later = prs.filter(x => fazaIx(x) > i).sort((a, b) => fazaIx(a) - fazaIx(b) || (a.created < b.created ? -1 : 1));
  if (!later.length) return null;
  const root = {}, out = {};
  r.opombe.forEach(n => root[n.id] = n.id);
  for (const x of later) for (const n of x.opombe) {
    const k = root[n.izvor]; if (!k) continue;
    root[n.id] = k; out[k] = { st: n.stanje === 'Odpravljeno' || n.stanje === 'Ni odpravljeno' ? n.stanje : 'Odprto', kr: fazaKr(x) };
  }
  return out;
}
const zdajOf = n => S.zdaj && S.preg && S.preg.opombe.some(x => x.id === n.id) ? S.zdaj[n.id] : null;
/* zadnja prejšnja faza cone z ocenjenimi točkami */
function tockeVir(r, prs) {
  const i = fazaIx(r);
  return prs.filter(x => x.id !== r.id && fazaIx(x) < i && imaTocke(x)).sort((a, b) => fazaIx(b) - fazaIx(a) || (a.created < b.created ? 1 : -1))[0] || null;
}
/* ob nastanku faze s točkami: ocene iz zadnje faze s točkami so predizpolnjene;
   neustrezna točka z odprtim prevzetim opravilom je zaklenjena (glej tockaOdprta) */
function prefillOdg(r, prs) {
  if (!imaTocke(r)) return;
  const v = tockeVir(r, prs); if (!v) return;
  for (const it of r.predloga.postavke) { const a = v.odg[it.st]; if (a && a.o && !a.skom && !(r.odg[it.st] || {}).o) r.odg[it.st] = { o: a.o, prej: 1 }; }
}
/* točka ima prevzeto opravilo, ki še ni odpravljeno → ostane Neustrezno */
function tockaSledi(r, st) {   /* točka sledi prevzetim opravilom: odprto → Neustrezno, vsa odpravljena → Ustrezno */
  if (!imaTocke(r) || st === SPL || !r.opombe.some(x => x.izvor && x.st === st)) return;
  const a = r.odg[st] || (r.odg[st] = {});
  if (tockaOdprta(r, st)) a.o = 'Neustrezno';
  else if (isNok(a.o) && !a.skom && !r.opombe.some(x => !x.izvor && x.st === st)) a.o = 'Ustrezno';
}
/* po izbrisu zadnjega opravila točke: ponudi, da se točka označi kot Ustrezno */
async function tockaPoIzbrisu(r, st) {
  const a = r.odg[st];
  if (!imaTocke(r) || st === SPL || !a || !isNok(a.o) || a.skom || r.opombe.some(x => x.st === st)) return;
  if (!await sure(`Točka ${stOz(r, st)} je še Neustrezno – jo označim kot Ustrezno?`, 'Označi Ustrezno')) return;
  a.o = 'Ustrezno'; await savePreg(true);
}
const tockaOdprta = (r, st) => imaTocke(r) && st !== SPL && r.opombe.some(n => n.izvor && n.st === st && n.stanje !== 'Odpravljeno');

/* ================================================================ opomba */
const oznPref = r => fazaKr(r);
function nextOznaka(r) {
  r = r || R(); const pf = oznPref(r);
  const max = r.opombe.reduce((m, n) => { const x = new RegExp('^' + pf + '(\\d+)$').exec(n.oznaka || ''); return x ? Math.max(m, +x[1]) : m; }, 0);
  return pf + (max + 1);
}
function newNap(st) {
  S.napBack = null; S.zoom = 1;
  S.nap = { id: '', st, oznaka: nextOznaka(), opis: '', oseba: S.proj.nast.ODGOVORNA_OSEBA || '', rok: R().rok || '', datum: today(), x: '', y: '', foto: [],
    stanje: R().vrsta === 'KONČNI' ? '' : 'Odprto', avtor: CFG.user, created: nowStr() };
  S.napNew = true; S.komD = null;
  renderNap();
}
function openNap(id) {
  S.napBack = null; S.zoom = 1; const n = R().opombe.find(n => n.id === id); if (!n) return toast('Opravila ni več v tem seznamu.');
  S.nap = clone(n); S.komD = null;
  S.napNew = false;
  renderNap();
}
function renderNap() {
  if (S.nap0of !== S.nap) { S.nap0of = S.nap; S.nap0 = JSON.stringify(S.nap); S.napSl = new Set(); }
  const N = S.nap, r = R(), it = r.predloga.postavke.find(p => p.st === N.st) || {}, ro = closed() ? 'disabled' : '';
  const koncni = r.vrsta === 'KONČNI';
  render(head(XBTN('cancelNap()'), 'Opravilo ' + N.oznaka, closed() ? '' : `<button class="r" onclick="saveNap()">Shrani</button>`) + `
  <main>
    <div class="sec">
      <div class="row"><span class="k">Točka</span><span class="v">${esc(stLabel(N.st, r))} ${esc(stText(r, N.st))}</span></div>
      <div class="row"><span class="k">Cona</span><span class="v">${esc(r.cona)}</span></div>
      <div class="napsp" id="napSp">${esc(spTxt(N))}</div>
      ${zdajOf(N) ? `<div class="row"><span class="k">Zdaj</span><span class="v"><b>${esc(zdajOf(N).st)}</b> v ${esc(zdajOf(N).kr)}</span></div>` : ''}
      ${N.izvor ? `<div class="row"><span class="k">Prej</span><span class="v">${esc(N.izvorStanje || 'Odprto')}</span></div>` : ''}
    </div>
    ${koncni || N.izvor ? `<div class="sec"><div class="lbl ${N.izvor ? 'req' : ''}">${esc(fazaKr(r))} – stanje</div><div class="pad"><div class="seg" style="margin:0">
      ${['Odpravljeno', 'Ni odpravljeno'].map(v => `<button class="${N.stanje === v ? 'on ' + (v === 'Odpravljeno' ? 'ok' : 'nok') : ''}" ${ro} onclick="S.nap.stanje='${v}';renderNapKeep()">${v}</button>`).join('')}
    </div></div><div class="lbl">Komentar ob preverjanju</div><div class="pad"><textarea ${ro} style="min-height:60px" placeholder="npr. odpravljeno delno, ponovno preveriti" oninput="S.nap.kom=this.value">${esc(N.kom || '')}</textarea></div></div>` : ''}
    <div class="sec">
      <div class="lbl ${N.izvor ? "" : "req"}" id="napFot">Fotografije</div>
      <div class="thumbs big" id="thumbs"></div>
      ${closed() ? '' : `<div class="pbtns">
        ${photoBtn()}
        <label class="btn">Iz galerije<input type="file" accept="image/*" multiple onchange="onPhoto(this)"></label>
      </div>`}
    </div>
    <div class="sec">
      <div class="lbl">Datum ugotovitve</div>
      <div class="pad"><input type="date" ${ro} value="${esc(N.datum || '')}" oninput="S.nap.datum=this.value"></div>
      <div class="lbl">Opis</div>
      <div class="pad"><textarea id="napOpis" ${ro} oninput="S.nap.opis=this.value;napSug()" placeholder="Kaj ne ustreza?">${esc(N.opis)}</textarea></div><div id="napSug"></div>${ro ? '' : histChips(hk(r.predloga.id, 'opis', N.st), "S.nap.opis=v;$('#napOpis').value=v")}
    </div>
    ${S.cropSrc ? `<div class="sec" id="napLok">${shead('plan', N.izvor || closed() ? 'Lokacija' : 'Lokacija *')}<div class="pad"><div class="ovw" id="napOvw"></div>${zoneHtml(N, !closed())}</div></div>` : ''}
    <div class="sec" id="napKom">${komHtml(N)}</div>
    ${!S.napNew && !closed() && !N.izvor ? `<div class="pad"><button class="btn full" onclick="moveOpr()">Premakni v drugo cono</button></div>` : ''}
    ${!S.napNew && !closed() && !N.izvor ? `<div class="pad"><button class="btn dan full" onclick="delNap()">Izbriši opravilo</button></div>` : ''}
    ${N.izvor && !closed() ? `<div class="hint" style="padding:4px 16px 12px">Prevzetega opravila ni mogoče izbrisati. Če napake ni, ga označi kot Odpravljeno (po potrebi s komentarjem).</div>` : ''}
  </main>
  ${closed() ? '' : `<div class="bar"><button class="btn pri" onclick="saveNap()">Shrani opravilo</button></div>`}`);
  S.fotoKom = false; refreshThumbs(); napOverview(); komSlike();
}
/* pregled celega tlorisa z označeno cono */
async function napOverview() {
  const el = $('#napOvw'); if (!el) return;
  const c = coneOf(R()), e = S.proj.etaze.find(x => x.id === c.etaza); if (!e || !c.pts) return;
  const src = await imgGet(e.img); if (!src || !el.isConnected) return;
  const b = c.box || coneBox(c), h = 1000 * e.h / e.w;
  el.innerHTML = `<img class="plan-t" src="${src}"><svg viewBox="0 0 1000 ${h.toFixed(1)}" preserveAspectRatio="none"><polygon class="zdash" points="${c.pts.map(p => (p[0] * 1000).toFixed(1) + ',' + (p[1] * h).toFixed(1)).join(' ')}"/></svg><span>${esc(e.ime)}</span>`;
}
/* predlog točke po ključnih besedah: opis ↔ besedilo točk (+ pretekli opisi pri tej točki) */
const sgNorm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
const sgWords = t => sgNorm(t).split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !/^(drugo|opisi|opombi|ter|ali|pri|kjer|vse|povsod|sanirati|urediti|potrebno|manjka|manjkajo)$/.test(w)).map(w => w.slice(0, 5));
function stSuggest(r, text) {
  const q = [...new Set(sgWords(text))]; if (!q.length) return [];
  const h = histGet();
  return r.predloga.postavke.map(p => {
    const own = new Set(sgWords(p.besedilo)), hist = new Set(sgWords((h[hk(r.predloga.id, 'opis', p.st)] || []).join(' ')));
    const sk = new Set(sgWords(p.sklop));
    let sc = 0; q.forEach(w => { if (own.has(w)) sc += 3; else if (hist.has(w)) sc += 2; else if (sk.has(w)) sc += 1; });
    if (/drugo/i.test(p.besedilo)) sc -= 0.5;
    return { p, sc };
  }).filter(x => x.sc >= 2).sort((a, b) => b.sc - a.sc).slice(0, 3).map(x => x.p);
}
function napSug() {
  const el = $('#napSug'), N = S.nap, r = R(); if (!el || !S.napNew || closed()) return;
  const L = stSuggest(r, N.opis).filter(p => p.st !== N.st);
  el.innerHTML = L.length ? `<div class="sug"><span>Predlog točke</span>${L.map(p => `<button onclick="setNapSt(${jsq(p.st)})"><b>${esc(ozP(p))}</b> ${esc(p.besedilo)}</button>`).join('')}</div>` : '';
}
async function setNapSt(st) {
  /* nova točka postane Neustrezno ob Shrani; stari točki se vrne ocena izpred tega opravila */
  const r = R(), q = S.ansPrej, a = q && q.rid === r.id && q.st === S.nap.st && r.odg[q.st];
  if (a && isNok(a.o) && !a.skom && !r.opombe.some(n => n.st === q.st)) { a.o = q.o; await savePreg(true); }
  S.ansPrej = null; S.nap.st = st; renderNapKeep();
}
function renderNapKeep() { const y = window.scrollY; renderNap(); window.scrollTo(0, y); }
async function refreshThumbs() {
  if (S.fotoKom) return komOsvezi();
  const el = $('#thumbs'); if (!el) return;
  if (!fotoL().length) { el.innerHTML = '<div class="hint" style="padding:0">Še ni fotografij.</div>'; return; }
  const srcs = await Promise.all(fotoL().map(f => imgGet(f.a)));
  el.innerHTML = srcs.map((s, i) => s ? `<img src="${s}" onclick="viewPhoto(${i})">` : `<div class="ph">manjka</div>`).join('');
}
function napBack() {
  const b = S.napBack; S.napBack = null; if (!b) return false;
  Promise.resolve(b.cona ? renderOpravila(b.cona) : renderPg()).then(() => window.scrollTo(0, b.y));
  return true;
}
/* izbriše fotografije, ki po shranjevanju ali preklicu niso več v rabi */
async function napPocisti() {
  const n0 = S.nap0 ? JSON.parse(S.nap0) : { foto: [] }, v = R().opombe.find(x => x.id === (S.nap || {}).id), ima = new Set(v ? napFoto(v).flatMap(f => [f.a, f.o]) : []);
  await imgPocisti([...(S.napSl || []), ...napFoto(n0).flatMap(f => [f.a, f.o])].filter(id => !ima.has(id)));
}
async function cancelNap() {
  if (!await komDokoncaj()) return;
  if (closed()) return napLeave();
  await closeEdit(JSON.stringify(S.nap) !== S.nap0, saveNap, napLeave);
}
async function napLeave() {
  await osnBrisi(); await napPocisti();
  if (S.moveFrom && await cancelMove()) return;
  /* obhod: brez novega opravila ostane pregled zaključen, kot je bil */
  const z = S.obhodZak; S.obhodZak = null; if (S.obhod && z && z.id === R().id) { R().stanje = 'Zaključeno'; if (z.skomZ) R().skomZ = z.skomZ; await savePreg(true); }
  if (S.obhod) { const e = S.obhod; S.obhod = null; return renderStanje(e); }
  if (napBack()) return;
  renderPregKeep();
}
async function saveNap() {
  if (S.napShr) return; osnZdaj(); S.napShr = true;
  try { await saveNap1(); } finally { S.napShr = false; }
}
async function saveNap1() {
  if (!await komDokoncaj()) return;
  const N = S.nap, r = R();
  if (N.opis && N.st) histAdd(hk(r.predloga.id, 'opis', N.st), N.opis);
  if (!N.izvor) {
    const m = [];
    if (!N.foto.length) m.push('fotografijo');
    if (S.cropSrc && (N.x === '' || N.x == null)) m.push('lokacijo na tlorisu');
    if (m.length) { const el = $(!N.foto.length ? '#napFot' : '#napLok'); if (el) el.scrollIntoView({ block: 'center' }); return toast('Dodaj še ' + m.join(' in ') + '.', 4000); }
  }
  if (N.id && JSON.stringify(N) !== S.nap0) zabSp(N);
  if (!N.id) { N.id = 'n_' + uid(); r.opombe.push(N); if (imaTocke(r) && N.st && N.st !== SPL && !isNok((r.odg[N.st] || {}).o)) r.odg[N.st] = Object.assign(r.odg[N.st] || {}, { o: 'Neustrezno' }); }
  else { const i = r.opombe.findIndex(n => n.id === N.id); r.opombe[i] = N; }
  if (N.izvor) tockaSledi(r, N.st);
  oceniOpravila(r);
  if (!await savePreg(true)) return;   /* ostane odprto; Shrani se da ponoviti */
  await osnBrisi(); await napPocisti();
  if (S.moveFrom) await finishMove(N);
  else toast('Opravilo ' + N.oznaka + ' je shranjeno na napravi.');
  if (S.obhod) { const e = S.obhod; S.obhod = null; return renderStanje(e); }   /* obhod: nazaj na tloris */
  if (napBack()) return;
  renderPreg();
  const i = r.predloga.postavke.findIndex(p => p.st === N.st);
  const el = $('#it-' + i); if (el) el.scrollIntoView({ block: 'center' });
}
/* izbris opravila iz seznamov (poteg v levo) */
async function delOpr(rid, nid) {
  const cur = S.preg && S.preg.id === rid, r = cur ? R() : await DB.get('preg', rid); if (!r) return;
  const n = r.opombe.find(x => x.id === nid); if (!n) return;
  if (r.stanje === 'Zaključeno') return toast('Pregled je zaključen – najprej ga odpri.');
  if (n.izvor) return toast('Prevzetega opravila ni mogoče izbrisati – označi ga kot Odpravljeno.', 4000);
  if (!await sure(`Izbrišem opravilo ${n.oznaka}${n.foto.length ? ` (${sklon(n.foto.length, 'fotografija', 'fotografiji', 'fotografije', 'fotografij')})` : ''}?\n\nTega ni mogoče razveljaviti.`, 'Izbriši', true)) return;
  r.opombe = r.opombe.filter(x => x.id !== nid);
  if (cur) { if (!await savePreg(true)) return; await imgPocisti(napFoto(n).flatMap(f => [f.a, f.o])); await tockaPoIzbrisu(r, n.st); }
  else { r.dirty = true; (r.ts = r.ts || {})['n.' + nid] = Date.now(); await DB.put('preg', r.id, r); await imgPocisti(napFoto(n).flatMap(f => [f.a, f.o])); }
  const y = window.scrollY;
  if ($('#oprStran')) await renderOpravila(S.oprCona); else if ($('#app .pgtop')) await renderPg(); else return renderPregKeep();
  window.scrollTo(0, y);
  toast(n.oznaka + ' izbrisano.', 1800);
}
/* ================================================================ premik opravila v drugo cono (napačna cona)
   Opravilo (fotografije, komentarji, opis) gre v pregled iste faze izbrane cone; tam dobi novo oznako.
   Lokacija na tlorisu se izbriše (vezana je na staro cono) – označiš jo znova. */
async function moveOpr() {
  const r = R(), P = S.proj, N = S.nap;
  if (closed() || S.napNew || N.izvor) return;
  if (JSON.stringify(N) !== S.nap0) return toast('Najprej shrani spremembe opravila.');
  const cone = P.cone.filter(c => c.ime !== r.cona && (c.tip || '') === (r.tip || '')).sort((a, b) => a.ime.localeCompare(b.ime, 'sl', { numeric: true }));
  if (!cone.length) return toast('Ni drugih con istega tipa.');
  const i = await meni('Premakni ' + N.oznaka + ' v cono', cone.map(c => c.ime + (c.naziv ? ' · ' + c.naziv : ''))); if (i == null) return;
  const cona = cone[i].ime, F = fazaOf(r);
  const prs = (await pregledi(P.id)).filter(x => x.cona === cona);
  let t = prs.find(x => fazaId(x) === F.id);
  if (t && t.stanje === 'Zaključeno') return toast(`${F.kr} cone ${cona} je zaključen – premik ni mogoč.`, 4000);
  if (!t && prs.length) return toast(`Cona ${cona} nima ${F.kr}, ima pa druge faze – najprej v njej ustvari ${F.kr}.`, 4500);
  if (!await sure(`Premaknem ${N.oznaka} iz cone ${r.cona} v cono ${cona}?${t ? '' : `\n\nCona ${cona} še nima pregleda – ustvaril se bo ${F.kr}.`}\n\nV novi coni moraš označiti lokacijo na tlorisu – premik se izvede šele ob Shrani.`, 'Naprej')) return;
  const tNew = !t;
  if (!t) { t = { id: 'r_' + uid(), proj: P.id, cona, tip: r.tip, vrsta: r.vrsta, faza: F.id, stanje: 'Odprto', predloga: clone(r.predloga),
    datum: today(), rok: r.rok || '', prisotni: clone(r.prisotni || {}), odg: {}, opombe: [], izvor: '', created: nowStr(), avtor: CFG.user, dirty: true, sync: {}, ts: {} };
    await DB.put('preg', t.id, t); }
  const n = clone(r.opombe.find(x => x.id === N.id));
  S.moveFrom = { rid: r.id, nid: n.id, cona: r.cona, staro: n.oznaka, st: n.st, tid: t.id, tNew };
  const vir = r.predloga.postavke;
  await openPreg(t.id);
  n.id = ''; n.oznaka = nextOznaka(); n.x = ''; n.y = ''; n.tocke = [];
  if (!R().predloga.postavke.some(p => p.st === n.st)) n.st = (ciljDrugo(R().predloga.postavke, vir, n.st) || { st: SPL }).st;
  S.napBack = null; S.nap = n; S.napNew = true; renderNap();
  toast(`Označi lokacijo v coni ${cona} in shrani – šele takrat se ${S.moveFrom.staro} premakne.`, 5000);
}
/* po Shrani premaknjenega opravila: odstrani ga iz stare cone */
async function finishMove(N) {
  const m = S.moveFrom; S.moveFrom = null; if (!m) return;
  const r = R(), now = Date.now();
  N.komentarji = komList(N).concat({ id: uid(), t: `Premaknjeno iz cone ${m.cona} (prej ${m.staro}).`, d: nowStr(), ms: Date.now(), avtor: CFG.user || '' });
  if (imaTocke(r) && N.st !== SPL && !isNok((r.odg[N.st] || {}).o)) r.odg[N.st] = Object.assign(r.odg[N.st] || {}, { o: 'Neustrezno' });
  await savePreg(true);
  const src = await DB.get('preg', m.rid);
  if (src) {
    src.opombe = src.opombe.filter(x => x.id !== m.nid); src.ts = src.ts || {}; src.ts['n.' + m.nid] = now; src.updated = nowStr(); src.dirty = true; await DB.put('preg', src.id, src);
    /* v stari coni je točka ostala Neustrezno brez opravila */
    const a = (src.odg || {})[m.st];
    if (imaTocke(src) && m.st !== SPL && a && isNok(a.o) && !a.skom && !src.opombe.some(x => x.st === m.st) &&
      await sure(`V coni ${m.cona} točka ${stOz(src, m.st)} nima več opravila, označena pa je Neustrezno. Jo označim kot Ustrezno?`, 'Označi Ustrezno')) { a.o = 'Ustrezno'; src.ts['o.' + m.st] = Date.now(); await DB.put('preg', src.id, src); }
  }
  toast(`${m.staro} premaknjeno v ${r.cona} kot ${N.oznaka}.`, 3500);
}
/* preklic premika: nič se ne premakne; na novo ustvarjen prazen pregled se odstrani */
async function cancelMove() {
  const m = S.moveFrom; S.moveFrom = null; if (!m) return false;
  if (m.tNew) { const t = await DB.get('preg', m.tid); if (t && !t.opombe.length) await DB.del('preg', m.tid); }
  await openPreg(m.rid); openNap(m.nid);
  toast('Premik preklican.', 1800);
  return true;
}
async function delNap() {
  if (S.nap.izvor) return toast('Prevzetega opravila ni mogoče izbrisati – označi ga kot Odpravljeno.', 4000);
  if (!await sure('Izbrišem opravilo ' + S.nap.oznaka + '?\n\nTega ni mogoče razveljaviti.', 'Izbriši', true)) return;
  const st = S.nap.st;
  R().opombe = R().opombe.filter(n => n.id !== S.nap.id);
  if (!await savePreg(true)) return;
  await osnBrisi(); await napPocisti(); await tockaPoIzbrisu(R(), st);
  if (S.obhod) { const e = S.obhod; S.obhod = null; return renderStanje(e); }
  if (napBack()) return;
  renderPreg();
}

/* ---------------- fotografije */
/* vse fotografije so kvadrat (izrez na sredini, največ 1600 px) – predvidljiva oblika v aplikaciji in PDF */
/* z > 1: digitalna povečava – izreže sredino (enako, kot je prikazano v iskalu) */
function sqCrop(src, w, h, z) {
  const s = Math.min(w, h) / Math.max(1, z || 1), o = Math.min(1600, Math.round(s * Math.max(1, z || 1))), c = document.createElement('canvas');
  c.width = c.height = o;
  c.getContext('2d').drawImage(src, (w - s) / 2, (h - s) / 2, s, s, 0, 0, o, o);
  return c;
}
function readPhoto(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const c = sqCrop(img, img.naturalWidth, img.naturalHeight);
      URL.revokeObjectURL(url); res(c);
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error(`Fotografije${file.name ? ' »' + file.name + '«' : ''} ni mogoče prebrati.${!file.size ? ' Datoteka je prazna.' : /\.hei[cf]$/i.test(file.name || '') ? ' Zapisa HEIC ta brskalnik ne podpira – shrani jo kot JPEG.' : ''}`)); };
    img.src = url;
  });
}
/* shrani izvirnik in sliko z oznakami; ob napaki shrambe pokaže okno in vrne false */
async function fotoDodaj(base, res) {
  try {
    const nova = async u => { const id = await imgPut(u); if (S.napSl) S.napSl.add(id); return id; };
    const origId = await nova(base.toDataURL('image/jpeg', 0.85)), aId = res ? await nova(res.url) : origId; [origId, aId].forEach(stisniKmalu);
    fotoL().push({ a: aId, o: origId, s: res ? res.shapes : [] }); refreshThumbs(); osnZdaj(); return true;
  } catch (e) { napakaShrambe(e); return false; }
}
async function onPhoto(input) {
  const files = [...(input.files || [])], N = S.nap, n0 = N ? fotoL().length : 0; let nap = 0;
  const zaprto = () => { if (S.nap === N && napOdprt()) return false; toast('Fotografija ni dodana, ker je bilo opravilo medtem zaprto.', 4000); return true; };
  input.value = '';
  while (files.length) {
    const f = files.shift();
    let base;
    try { base = await readPhoto(f); } catch (e) { nap++; toast(errMsg(e), 6000); continue; }
    if (zaprto()) return;
    AN.nextFiles = null;
    const res = await annotate(base, [], true); if (zaprto()) return;
    if (AN.nextFiles) files.push(...AN.nextFiles);
    if (res === false) continue;
    if (!await fotoDodaj(base, res)) return;
  }
  if (S.nap && !nap && fotoL().length > n0) toast('Fotografij: ' + fotoL().length, 1800);
}
/* ================================================================ kamera v aplikaciji (brez »Use Photo«)
   deluje na https (GitHub); iz datoteke se uporabi sistemska kamera */
const canCam = () => (location.protocol === 'https:' || location.hostname === 'localhost') && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
let CAM = null;
async function camStart() {
  if (CAM && CAM.stream && CAM.stream.active) return CAM.stream;
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1920 } } });
  CAM = { stream }; return stream;
}
function camStop() { if (CAM && CAM.stream) CAM.stream.getTracks().forEach(t => t.stop()); CAM = null; }
function camShot(odprto) {
  return new Promise(async resolve => {
    let stream;
    try { stream = await camStart(); } catch (e) { toast(/NotAllowed|Security/.test(e.name) ? 'Kamera je blokirana. Dovoli jo v nastavitvah brskalnika za to stran ali uporabi »Iz galerije«.' : /NotFound|Overconstrained/.test(e.name) ? 'Naprava nima kamere. Uporabi »Iz galerije«.' : 'Kamera ni dostopna. Morda jo uporablja druga aplikacija.', 6000); return resolve(undefined); }
    for (let k = 0; odprto && k < 20 && !odprto(); k++) await sleep(50);   /* novo opravilo se morda še izrisuje */
    if (odprto && !odprto()) { camStop(); return resolve(undefined); }   /* opravilo je bilo medtem zaprto */
    const ov = $('#ov');
    ov.innerHTML = `<div class="top"><button id="camX">Zavrzi</button><span>${S.nap ? fotoL().length + ' foto' : ''}</span><button id="camOk"><b>Uporabi</b></button></div>
      <div class="cv"><div class="camwrap"><video id="camV" playsinline autoplay muted></video><button class="camz" id="camZ">1×</button></div></div>
      <div class="camstrip" id="camStrip"></div>
      <div class="shut"><label class="camsys" title="Odpri kamero naprave (najboljši fokus, tudi od blizu)">Kamera<br>naprave<input type="file" accept="image/*" capture="environment"></label><button id="camS" aria-label="Fotografiraj"></button><span class="camn"></span></div>`;
    ov.style.display = 'flex';
    const fly = CAM && CAM.fly; if (CAM) CAM.fly = null;
    const fotos = S.nap ? fotoL().slice(0, fly ? -1 : undefined) : [];
    const srcs = await Promise.all(fotos.map(f => imgGet(f.a)));
    const st = $('#camStrip'); if (st) { st.innerHTML = srcs.filter(Boolean).map(s => `<img src="${s}">`).join(''); st.scrollLeft = 1e6; }
    if (fly) camFly(fly);
    const v = $('#camV'); v.srcObject = stream; try { await v.play(); } catch (e) {}
    camTrackSetup(v, stream); camZoomBind(v);
    /* kamera telefona: najboljši samodejni fokus (tudi od blizu, menjava objektivov) – iskalo aplikacije se medtem ustavi */
    const sys = $('#ov .camsys input');
    const resume = async () => {
      if (!sys.isConnected || (CAM && CAM.stream && CAM.stream.active)) return;
      try { const st = await camStart(); v.srcObject = st; try { await v.play(); } catch (e) {} camTrackSetup(v, st); } catch (e) {}
    };
    sys.onclick = () => { camStop(); v.srcObject = null; window.addEventListener('focus', () => setTimeout(() => { if (!sys.files || !sys.files.length) resume(); }, 1200), { once: true }); };
    sys.addEventListener('cancel', resume);
    sys.onchange = async () => {
      const f = sys.files && sys.files[0]; if (!f) return resume();
      let c; try { c = await readPhoto(f); } catch (e) { toast(errMsg(e)); sys.value = ''; return resume(); }
      sys.value = ''; resolve(c);
    };
    $('#camX').onclick = () => { closeOv(); resolve('zavrzi'); };
    $('#camOk').onclick = () => { closeOv(); resolve(null); };
    $('#camS').onclick = () => {
      const w = v.videoWidth, h = v.videoHeight; if (!w) return;
      resolve(sqCrop(v, w, h, CAM && !CAM.hw ? CAM.z : 1));
    };
  });
}
/* povečava v iskalu: razteg z dvema prstoma ali gumb 1× / 2×.
   Kjer kamera podpira optično/strojno povečavo (večina telefonov Android), se uporabi ta; sicer digitalna (izrez sredine). */
const CAMZ_MAX = 8;
/* zmožnosti kamere: strojna povečava, neprekinjen samodejni fokus, fokus na dotik */
function camTrackSetup(v, stream) {
  if (!CAM) return;
  const tr = stream.getVideoTracks()[0];
  let caps = {}; try { caps = tr && tr.getCapabilities ? tr.getCapabilities() : {}; } catch (e) {}
  const hz = caps.zoom && caps.zoom.max > caps.zoom.min ? caps.zoom : null;
  CAM.hw = hz ? { tr, min: hz.min, max: hz.max } : null;
  CAM.zmax = hz ? Math.max(1, Math.min(CAMZ_MAX, hz.max)) : 5;
  CAM.z = Math.min(CAM.z || 1, CAM.zmax);
  camZoom(CAM.z, true);
  const fm = caps.focusMode || [];
  CAM.tr = tr;
  CAM.focusC = fm.includes('continuous');
  const sc = navigator.mediaDevices.getSupportedConstraints ? navigator.mediaDevices.getSupportedConstraints() : {};
  CAM.focusTap = !!sc.pointsOfInterest && (fm.includes('single-shot') || CAM.focusC);
  CAM.focusS = fm.includes('single-shot');
  if (CAM.focusC) tr.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
}
function camZoomBind(v) {
  const cv = $('#ov .cv'); let P = null, tap = null;
  cv.addEventListener('touchstart', e => {
    if (e.touches.length === 2) { e.preventDefault(); tap = null; P = { d: tDist(e.touches), z: CAM ? CAM.z : 1 }; }
    else if (e.touches.length === 1) tap = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, { passive: false });
  cv.addEventListener('touchmove', e => {
    if (P && e.touches.length === 2) { e.preventDefault(); camZoom(P.z * tDist(e.touches) / P.d); }
    else if (tap && e.touches.length === 1 && Math.hypot(e.touches[0].clientX - tap.x, e.touches[0].clientY - tap.y) > 12) tap = null;
  }, { passive: false });
  cv.addEventListener('touchend', e => {
    if (e.touches.length < 2) P = null;
    if (tap && !e.touches.length && e.target === v) camFocusAt(v, tap.x, tap.y);
    tap = null;
  });
  /* računalnik: kolešček miške */
  cv.addEventListener('wheel', e => { e.preventDefault(); if (CAM) camZoom(CAM.z * Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) * 0.01)); }, { passive: false });
  $('#camZ').onclick = () => { if (CAM) camZoom(CAM.z > 1.05 ? 1 : Math.min(2, CAM.zmax)); };
}
/* fokus na mesto dotika (kjer kamera to podpira, npr. Chrome na Androidu); kasneje nazaj na neprekinjen fokus */
function camFocusAt(v, x, y) {
  if (!CAM || !CAM.focusTap || !CAM.tr) return;
  const r = v.parentElement.getBoundingClientRect(), w = v.videoWidth, h = v.videoHeight; if (!w || !h) return;   /* okvir iskala (brez digitalne povečave) */
  const z = CAM.hw ? 1 : CAM.z || 1;
  const nx = 0.5 + ((x - r.left) / r.width - 0.5) / z, ny = 0.5 + ((y - r.top) / r.height - 0.5) / z;
  const sq = Math.min(w, h);
  const px = Math.max(0, Math.min(1, ((w - sq) / 2 + nx * sq) / w)), py = Math.max(0, Math.min(1, ((h - sq) / 2 + ny * sq) / h));
  const tr = CAM.tr;
  tr.applyConstraints({ advanced: [{ pointsOfInterest: [{ x: px, y: py }], focusMode: CAM.focusS ? 'single-shot' : 'continuous' }] }).catch(() => {});
  const ring = document.createElement('div'); ring.className = 'camfoc';
  ring.style.left = x + 'px'; ring.style.top = y + 'px'; document.body.appendChild(ring);
  setTimeout(() => ring.remove(), 900);
  clearTimeout(CAM.focT);
  if (CAM.focusS && CAM.focusC) CAM.focT = setTimeout(() => { if (CAM && CAM.tr === tr) tr.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {}); }, 6000);
}
function camZoom(z, force) {
  if (!CAM) return;
  z = Math.max(1, Math.min(CAM.zmax || 5, z));
  if (!force && Math.abs(z - CAM.z) < 0.01) return;
  CAM.z = z;
  const b = $('#camZ'); if (b) { b.textContent = (Math.round(z * 10) / 10).toString().replace('.', ',') + '×'; b.classList.toggle('on', z > 1.05); }
  const v = $('#camV'); if (!v) return;
  if (CAM.hw) {
    v.style.transform = '';
    const val = Math.max(CAM.hw.min, Math.min(CAM.hw.max, z));
    /* največ ena zahteva hkrati; vmesne vrednosti med raztegom se preskočijo */
    CAM.hwWant = val;
    if (CAM.hwBusy) return;
    const go = () => {
      if (!CAM || !CAM.hw || CAM.hwWant == null) return;
      const w = CAM.hwWant; CAM.hwWant = null; CAM.hwBusy = true;
      CAM.hw.tr.applyConstraints({ advanced: [{ zoom: w }] })
        .catch(() => { if (CAM) { CAM.hw = null; CAM.zmax = 5; camZoom(CAM.z, true); } })   /* strojna povečava ne dela → digitalna */
        .finally(() => { if (CAM) { CAM.hwBusy = false; if (CAM.hwWant != null) go(); } });
    };
    go();
  } else v.style.transform = z > 1 ? `scale(${z})` : '';
}
/* animacija: posnetek se iz celega zaslona pomanjša v sličico */
function camFly(src) {
  const cv = $('#ov .cv'), st = $('#camStrip'); if (!cv || !st) return;
  const slot = document.createElement('img'); slot.style.visibility = 'hidden'; slot.src = src; st.appendChild(slot); st.scrollLeft = 1e6;
  const a = cv.getBoundingClientRect();
  const im = document.createElement('img');
  im.src = src; im.className = 'camfly';
  Object.assign(im.style, { left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px' });
  document.body.appendChild(im);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const t = slot.getBoundingClientRect(), sx = t.width / a.width, sy = t.height / a.height;
    im.style.transform = `translate(${t.left - a.left}px, ${t.top - a.top}px) scale(${sx}, ${sy})`;
    im.style.borderRadius = (6 / Math.min(sx, sy)) + 'px';
    im.style.opacity = '0.9';
  }));
  const done = () => { slot.style.visibility = ''; slot.classList.add('pop'); im.remove(); };
  im.addEventListener('transitionend', done, { once: true });
  setTimeout(() => { if (im.isConnected) done(); }, 800);
}
async function camFlow() {
  if (!S.nap || S.camTece) return; const N = S.nap, odprto = () => S.nap === N && napOdprt();      /* dvojni dotik ne odpre kamere dvakrat */
  const n0 = fotoL().length; S.camTece = true;
  try {
    for (;;) {
      const shot = await camShot(odprto); if (!odprto()) return;
      if (shot === 'zavrzi') {   /* zavrzi vse fotografije tega slikanja */
        const m = fotoL().length - n0;
        if (m && !await sure(`Zavržem ${sklon(m, 'fotografijo', 'fotografiji', 'fotografije', 'fotografij')}?`, 'Zavrzi', true)) continue;
        const nove = fotoL().splice(n0);
        for (const f of nove) { await imgDel(f.a); if (f.o !== f.a) await imgDel(f.o); }
        refreshThumbs(); camStop();
        if (nove.length) toast('Zavrženih fotografij: ' + nove.length, 1800);
        return;
      }
      if (!shot) break;
      AN.nextCam = false;
      const res = await annotate(shot, [], 'cam');
      if (res !== false) {
        if (!await fotoDodaj(shot, res)) return;
        if (CAM) CAM.fly = res ? res.url : shot.toDataURL('image/jpeg', 0.8);
      }
      if (!AN.nextCam) break;
    }
  } finally { camStop(); S.camTece = false; }
  if (S.nap && fotoL().length > n0) toast('Fotografij: ' + fotoL().length, 1800);
}
function photoBtn() {
  return canCam() ? `<button class="btn pri" onclick="camFlow()">Slikaj</button>`
    : `<label class="btn pri">Slikaj<input type="file" accept="image/*" capture="environment" onchange="onPhoto(this)"></label>`;
}

/* ================================================================ podpis s prstom */
/* podpis: čez cel zaslon, vedno ležeče (v pokončnem položaju je vmesnik zasukan za 90°) */
async function signPerson(i, znova) {
  const r = R(), who = podpisnikiOf(r)[i], id = (r.podpisi || {})[who];
  if (closed() && !id) return toast('Pregled je zaključen.');
  if (id && (closed() || !znova)) {      /* obstoječi podpis: najprej samo ogled */
    const src = await imgGet(id), ov = $('#ov');
    ov.innerHTML = `<div class="top"><button onclick="closeOv()">✕ Zapri</button><span>${esc(who)}${r.prisotni[who] ? ' – ' + esc(r.prisotni[who]) : ''}</span><span></span></div>
      <div class="cv">${src ? `<img src="${src}" alt="Podpis" style="max-width:92%;max-height:80%;background:#fff;padding:14px;border-radius:6px">` : '<span style="color:#fff">Slike podpisa ni na tej napravi.</span>'}</div>
      ${closed() ? '' : `<div class="bot"><button class="btn dan" onclick="sigDel(${i})">Izbriši podpis</button><button class="btn" onclick="closeOv();signPerson(${i},true)">Podpiši znova</button></div>`}`;
    ov.style.display = 'flex'; return;
  }
  sigClose();
  const el = document.createElement('div'); el.id = 'sigFs';
  el.innerHTML = `<div class="sgt"><button class="btn" onclick="sigClear()">Počisti</button>
      <span><b>${esc(who)}</b>${r.prisotni[who] ? ' – ' + esc(r.prisotni[who]) : ''}</span>
      <button class="btn" onclick="sigClose()">Prekliči</button><button class="btn pri" onclick="sigSave(${i})">Shrani podpis</button></div>
    <div class="sgc"><canvas id="sigC"></canvas><div class="sgl"><span>Podpis</span></div></div>`;
  document.body.appendChild(el); document.body.style.overflow = 'hidden';
  const c = $('#sigC'), g = c.getContext('2d'), K = S.sigK = 3;   /* 3 slikovne točke na točko zaslona */
  const pen = () => { g.lineWidth = 2.4 * K; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#111'; };
  /* zasuk ureja CSS (@media orientation) v istem trenutku, ko telefon zasuka zaslon; tu le prilagodimo platno */
  const mq = matchMedia('(orientation: portrait)');
  const layout = () => {
    const box = c.parentElement, w = box.clientWidth, h = box.clientHeight;
    if (!w || !h || (c.width === w * K && c.height === h * K)) return;
    let old = null;
    if (S.sigInk && c.width) { old = document.createElement('canvas'); old.width = c.width; old.height = c.height; old.getContext('2d').drawImage(c, 0, 0); }
    c.width = w * K; c.height = h * K; c.style.width = w + 'px'; c.style.height = h + 'px'; pen();
    /* risba ostane v isti velikosti, poravnana na črto podpisa (brez raztegovanja) */
    if (old) g.drawImage(old, Math.round((c.width - old.width) / 2), Math.round(c.height * 0.74 - old.height * 0.74));
  };
  const turn = () => {
    el.classList.add('fade');                       /* med zasukom zaslona miren bel zaslon */
    clearTimeout(S.sigT);
    requestAnimationFrame(() => { layout(); S.sigT = setTimeout(() => { layout(); el.classList.remove('fade'); }, 350); });
  };
  S.sigLayout = turn; S.sigMq = mq;
  mq.addEventListener ? mq.addEventListener('change', turn) : mq.addListener(turn);
  window.addEventListener('resize', turn);
  S.sigInk = false; layout();
  let last = null;
  const pt = ev => {
    const rot = mq.matches;
    /* zasukano za 90° v smeri urinega kazalca: lokalno (u, v) → zaslon (W − v, u) */
    const u = rot ? ev.clientY : ev.clientX - el.getBoundingClientRect().left;
    const v = rot ? window.innerWidth - ev.clientX : ev.clientY;
    return [(u - c.parentElement.offsetLeft) * K, (v - c.parentElement.offsetTop) * K];
  };
  /* gladka črta: vse vmesne točke dotika (coalesced) + krivulje skozi sredine odsekov */
  let mid = null;
  c.onpointerdown = ev => { ev.preventDefault(); c.setPointerCapture(ev.pointerId); last = mid = pt(ev); g.beginPath(); g.arc(last[0], last[1], 1.2 * K, 0, 7); g.fillStyle = '#111'; g.fill(); S.sigInk = true; };
  c.onpointermove = ev => {
    if (!last) return;
    const evs = ev.getCoalescedEvents ? ev.getCoalescedEvents() : [];
    for (const e of (evs.length ? evs : [ev])) {
      const p = pt(e); if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.6 * K) continue;
      const m = [(last[0] + p[0]) / 2, (last[1] + p[1]) / 2];
      g.beginPath(); g.moveTo(...mid); g.quadraticCurveTo(last[0], last[1], m[0], m[1]); g.stroke();
      mid = m; last = p;
    }
    S.sigInk = true;
  };
  c.onpointerup = c.onpointercancel = () => { if (last && mid) { g.beginPath(); g.moveTo(...mid); g.lineTo(...last); g.stroke(); } last = mid = null; };
}
function sigClose() {
  const el = $('#sigFs'); if (el) el.remove();
  if (S.sigLayout) {
    window.removeEventListener('resize', S.sigLayout);
    if (S.sigMq) S.sigMq.removeEventListener ? S.sigMq.removeEventListener('change', S.sigLayout) : S.sigMq.removeListener(S.sigLayout);
    S.sigLayout = S.sigMq = null; clearTimeout(S.sigT);
  }
  document.body.style.overflow = '';
}
function sigClear() { const c = $('#sigC'); if (!c) return; c.getContext('2d').clearRect(0, 0, c.width, c.height); S.sigInk = false; }
async function sigSave(i) {
  if (!S.sigInk) {
    return toast('Podpiši se v belo polje.');
  }
  const c = $('#sigC'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
  for (let y = 0; y < c.height; y += 2) for (let x = 0; x < c.width; x += 2) if (d[(y * c.width + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const m = 8 * (S.sigK || 2); x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(c.width, x1 + m); y1 = Math.min(c.height, y1 + m);
  const o = document.createElement('canvas'); o.width = Math.max(10, x1 - x0); o.height = Math.max(10, y1 - y0);
  const g = o.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, o.width, o.height);
  g.drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
  const r = R(), who = podpisnikiOf(r)[i], star = (r.podpisi || {})[who]; let id;
  try { id = await imgPut(o.toDataURL('image/jpeg', 0.95)); } catch (e) { return napakaShrambe(e); }
  r.podpisi = r.podpisi || {}; r.podpisi[who] = id;
  if (!await savePreg(true)) return;
  if (star) await imgPocisti([star]);
  sigClose(); renderPregKeep(); toast('Podpis shranjen.', 1800);
}
async function sigDel(i) {
  const r = R(), who = podpisnikiOf(r)[i], id = (r.podpisi || {})[who]; if (closed() || !id) return;
  if (!await sure(`Izbrišem podpis: ${who}?\n\nTega ni mogoče razveljaviti.`, 'Izbriši', true)) return;
  delete r.podpisi[who]; if (!await savePreg(true)) return;
  await imgPocisti([id]); closeOv(); sigClose(); renderPregKeep();
}
/* podpisniki projekta + tisti, ki so v tem seznamu že podpisani ali prisotni, v projektu pa jih ni več */
function podpisnikiOf(r) {
  const L = S.proj.podpisniki.slice();
  for (const o of [r.prisotni, r.podpisi]) for (const k in o || {}) if (o[k] && !L.includes(k)) L.push(k);
  return L;
}

async function viewPhoto(i) {
  const f = fotoL()[i], src = await imgGet(f.a); if (!src) return toast('Fotografije ni na tej napravi.');
  const ov = $('#ov');
  ov.innerHTML = `<div class="top"><button onclick="S.fotoKom=false;closeOv()">✕ Zapri</button><span>${i + 1}/${fotoL().length}</span><span></span></div>
    <div class="cv"><img src="${src}" style="max-width:100%;max-height:100%"></div>
    ${closed() && !S.fotoKom ? '' : `<div class="bot"><button class="btn" onclick="reAnnotate(${i})">✎ Uredi oznake</button><button class="btn dan" onclick="removePhoto(${i})">Odstrani</button></div>`}`;
  ov.style.display = 'flex'; slikaZoom(ov.querySelector('.cv img'));
}
async function reAnnotate(i) {
  const f = fotoL()[i];
  const src = await imgGet(f.o) || await imgGet(f.a); if (!src) return toast('Fotografije ni na tej napravi.');
  const img = await loadImage(src);
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0);
  const res = await annotate(c, clone(f.s || []));
  if (res === false) { S.fotoKom = false; return; }
  if (res) { try { f.a = await imgPut(res.url); } catch (e) { return napakaShrambe(e); } if (S.napSl) S.napSl.add(f.a); f.s = res.shapes; } else { f.a = f.o; f.s = []; }
  stisniKmalu(f.a);
  refreshThumbs(); S.fotoKom = false;
}
function removePhoto(i) { fotoL().splice(i, 1); closeOv(); refreshThumbs(); S.fotoKom = false; }
function closeOv() { const ov = $('#ov'); ov.style.display = 'none'; ov.innerHTML = ''; }

/* ---------------- urejevalnik oznak na fotografiji */
const AN = { tool: 'arrow', col: '#e53935', shapes: [], cur: null, base: null, c: null, res: null };
const ANI = {"arrow": "<svg width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M5 19L19 5M9 5h10v10\"/></svg>", "circle": "<svg width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.4\"><circle cx=\"12\" cy=\"12\" r=\"8\"/></svg>", "rect": "<svg width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.4\"><rect x=\"4\" y=\"5\" width=\"16\" height=\"14\" rx=\"1\"/></svg>", "pen": "<svg width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M4 20l4-1 11-11-3-3L5 16z\"/></svg>", "text": "<svg width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.4\" stroke-linecap=\"round\"><path d=\"M5 6V4h14v2M12 4v16M9 20h6\"/></svg>", "undo": "<svg width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M9 14L4 9l5-5\"/><path d=\"M4 9h10a6 6 0 010 12h-3\"/></svg>"};
const COLS = ['#e53935', '#fdd835', '#ffffff', '#1e88e5', '#212121'];
function annotate(baseCanvas, shapes, more) {
  return new Promise(resolve => {
    Object.assign(AN, { shapes: shapes || [], cur: null, base: baseCanvas, res: resolve, more: more === 'cam' ? 'cam' : !!more });
    const ov = $('#ov');
    const tb = (t, l, title) => `<button data-t="${t}" class="${AN.tool === t ? 'on' : ''}" onclick="anTool('${t}')" title="${title}">${l}</button>`;
    ov.innerHTML = `<div class="top"><button onclick="anCancel()">Zavrzi</button><span style="opacity:.8">Označi mesto</span><span style="min-width:60px"></span></div>
      <div class="cv"><canvas id="anc"></canvas></div>
      <div class="cols">${COLS.map(c => `<button style="background:${c}" class="${AN.col === c ? 'on' : ''}" onclick="anCol('${c}',this)"></button>`).join('')}</div>
      <div class="tools">${tb('arrow', ANI.arrow, 'Puščica')}${tb('circle', ANI.circle, 'Krog')}${tb('rect', ANI.rect, 'Okvir')}${tb('pen', ANI.pen, 'Prostoročno')}${tb('text', ANI.text, 'Besedilo')}
        <button onclick="AN.shapes.pop();anDraw()" title="Razveljavi">${ANI.undo}</button></div>
      <div class="bot">${AN.more === 'cam' ? `<button class="btn" onclick="AN.nextCam=false;anSave()">Končaj</button><button class="btn pri" onclick="AN.nextCam=true;anSave()">Slikaj naslednjo</button>` : AN.more ? `<label class="btn fileb">+ Naslednja<input type="file" accept="image/*" capture="environment" onchange="anSaveNext(this)"></label>` : `<button class="btn" onclick="anSave(true)">Brez oznak</button>`}${AN.more === 'cam' ? '' : `<button class="btn pri" onclick="anSave()">Shrani</button>`}</div>`;
    ov.style.display = 'flex';
    const c = AN.c = $('#anc');
    c.width = baseCanvas.width; c.height = baseCanvas.height;
    const box = ov.querySelector('.cv');
    const fit = () => { const s = Math.min(box.clientWidth / c.width, box.clientHeight / c.height); c.style.width = (c.width * s) + 'px'; c.style.height = (c.height * s) + 'px'; };
    fit(); setTimeout(fit, 50);
    anDraw();
    const pt = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
    c.onpointerdown = e => {
      e.preventDefault();
      const p = pt(e);
      if (AN.tool === 'text') {
        ask('Besedilo na fotografiji:', '').then(t => { if (t) { AN.shapes.push({ t: 'text', p, s: t, c: AN.col }); anDraw(); } });
        return;
      }
      c.setPointerCapture(e.pointerId);
      AN.cur = { t: AN.tool, p0: p, p1: p, pts: [p], c: AN.col };
    };
    c.onpointermove = e => { if (!AN.cur) return; const p = pt(e); AN.cur.p1 = p; if (AN.cur.t === 'pen') AN.cur.pts.push(p); anDraw(); };
    c.onpointerup = c.onpointercancel = () => {
      if (!AN.cur) return;
      const s = AN.cur; AN.cur = null;
      const d = Math.hypot(s.p1[0] - s.p0[0], s.p1[1] - s.p0[1]);
      if (s.t === 'pen' ? s.pts.length > 1 : d > 6) AN.shapes.push(s);
      anDraw();
    };
  });
}
function anTool(t) { AN.tool = t; $$('#ov .tools button[data-t]').forEach(x => x.classList.toggle('on', x.dataset.t === t)); }
function anCol(c, b) { AN.col = c; $$('#ov .cols button').forEach(x => x.classList.toggle('on', x === b)); }
function anDraw() {
  const c = AN.c, g = c.getContext('2d');
  g.drawImage(AN.base, 0, 0);
  const lw = Math.max(5, c.width / 180);
  g.lineCap = g.lineJoin = 'round';
  const all = AN.cur ? AN.shapes.concat([AN.cur]) : AN.shapes;
  all.forEach(s => {
    const col = s.c || '#e53935';
    const dark = col === '#ffffff' || col === '#fdd835';
    const halo = dark ? 'rgba(0,0,0,.55)' : 'rgba(255,255,255,.8)';
    const path = () => {
      g.beginPath();
      if (s.t === 'arrow') {
        const [x0, y0] = s.p0, [x1, y1] = s.p1, a = Math.atan2(y1 - y0, x1 - x0), L = Math.min(lw * 10.5, Math.hypot(x1 - x0, y1 - y0) * 0.6);
        const bx = x1 - L * 0.8 * Math.cos(a), by = y1 - L * 0.8 * Math.sin(a);
        g.moveTo(x0, y0); g.lineTo(bx, by);
        /* velika polna konica */
        g.moveTo(x1, y1); g.lineTo(x1 - L * Math.cos(a - 0.42), y1 - L * Math.sin(a - 0.42)); g.lineTo(x1 - L * Math.cos(a + 0.42), y1 - L * Math.sin(a + 0.42)); g.closePath();
      } else if (s.t === 'rect') {
        g.rect(s.p0[0], s.p0[1], s.p1[0] - s.p0[0], s.p1[1] - s.p0[1]);
      } else if (s.t === 'circle') {
        g.ellipse((s.p0[0] + s.p1[0]) / 2, (s.p0[1] + s.p1[1]) / 2, Math.abs(s.p1[0] - s.p0[0]) / 2 + 1, Math.abs(s.p1[1] - s.p0[1]) / 2 + 1, 0, 0, Math.PI * 2);
      } else if (s.t === 'pen') {
        s.pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]));
      }
    };
    if (s.t === 'text') {
      const fs = Math.max(26, c.width / 20);
      g.font = `bold ${fs}px -apple-system, Arial, sans-serif`; g.textBaseline = 'top';
      g.lineWidth = fs / 5; g.strokeStyle = halo; g.strokeText(s.s, s.p[0], s.p[1]);
      g.fillStyle = col; g.fillText(s.s, s.p[0], s.p[1]);
      return;
    }
    const w = s.t === 'arrow' ? lw * 1.28 : lw;   /* puščica z debelejšo črto */
    path(); g.strokeStyle = halo; g.lineWidth = w * 1.8; g.stroke();
    path(); g.strokeStyle = col; g.lineWidth = w; g.stroke();
    if (s.t === 'arrow') { g.fillStyle = col; g.fill(); }
  });
}
function anSave(plain) {
  const res = AN.res; AN.res = null;
  const out = (plain || !AN.shapes.length) ? null : { url: AN.c.toDataURL('image/jpeg', 0.85), shapes: AN.shapes };
  closeOv(); if (res) res(out);
}
function anSaveNext(input) { AN.nextFiles = [...(input.files || [])]; input.value = ''; anSave(); }
function anCancel() { const res = AN.res; AN.res = null; closeOv(); if (res) res(false); }
