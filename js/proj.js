'use strict';
/* ================================================================ projekt */
const TABS = [['projekt', 'Projekt'], ['tlorisi', 'Tlorisi in cone'], ['predloge', 'Predloge'], ['pregledi', 'Seznami pregledov']];
const tipNaziv = t => ((S.proj.tipi.find(x => x.tip === t) || {}).naziv || t);

async function renderProj(tab) {
  if (tab) S.tab = tab;
  const P = S.proj;
  const tabs = `<div class="tabs">${TABS.map(([k, t]) => `<button class="${S.tab === k ? 'on' : ''}" onclick="renderProj('${k}')">${t}</button>`).join('')}</div>`;
  let body = '', bar = '';
  if (S.tab === 'pregledi') {
    const all = await pregledi(P.id);
    const coneTip = {}; P.cone.forEach(c => coneTip[c.ime] = c.tip);
    S.faza = S.faza || 'PRVI';
    const fazaAll = all.filter(r => r.vrsta === S.faza);
    const list = fazaAll.filter(r => (r.tip || coneTip[r.cona]) === S.tip).sort((a, b) => a.cona.localeCompare(b.cona, 'sl', { numeric: true }) || (a.vrsta > b.vrsta ? 1 : -1));
    const neposlani = all.filter(r => r.dirty).length;
    body = `<div class="faze">${['PRVI', 'KONČNI'].map(v => `<button class="${S.faza === v ? 'on' : ''}" onclick="S.faza='${v}';renderProj()">${v === 'PRVI' ? 'QAC – kvalitativni' : 'PRIM – primopredaja'}${(n => n ? ` <span>${n}</span>` : '')(all.filter(r => r.vrsta === v).length)}</button>`).join('')}</div>
      <div class="tabs" style="border-top:0">${P.tipi.map(t => { const n = fazaAll.filter(r => (r.tip || coneTip[r.cona]) === t.tip).length; return `<button class="${t.tip === S.tip ? 'on' : ''}${n ? '' : ' zero'}" onclick="S.tip='${esc(t.tip)}';renderProj()">${esc(t.naziv)}${n ? ` <span class="tc">${n}</span>` : ''}</button>`; }).join('')}</div>
      <div class="sec">${list.length ? list.map(r => `
        <div class="li${r.stanje === 'Ni začeto' ? ' dim' : ''}" onclick="openPreg('${esc(r.id)}')"><div class="m"><b><span class="dot ${esc(r.stanje)}"></span>${esc(r.cona)}</b>
        <small>${r.stanje === 'Ni začeto' ? '' : esc(r.stanje) + (r.vrsta !== 'KONČNI' && r.stanje !== 'Zaključeno' ? ' · ' + r.predloga.postavke.filter(it => (r.odg[it.st] || {}).o).length + '/' + r.predloga.postavke.length : '') + (r.datum ? ' · ' + esc(fmtDate(r.datum)) : '')}${r.opombe.length ? ' · <span style="color:var(--red)">' + r.opombe.length + (r.vrsta === 'KONČNI' ? ' opravil · ' + r.opombe.filter(n => n.stanje !== 'Odpravljeno').length + ' odprtih' : (r.opombe.length === 1 ? ' opravilo' : ' opravil')) + '</span>' : ''}
</small></div><span class="chev">›</span></div>`).join('')
        : `<div class="empty">Za ${esc(tipNaziv(S.tip).toLowerCase())} še ni ${S.faza === 'KONČNI' ? 'primopredaj (PRIM)' : 'kvalitativnih pregledov (QAC)'}.${P.cone.length ? '' : '<br>Najprej naloži tloris in določi cone.'}</div>`}</div>`;
    bar = `<button class="btn" onclick="renderStanje()">Stanje</button><button class="btn" onclick="renderOpravilaVse()">Opravila</button><button class="btn" onclick="pdfZbirni()" style="flex:0 0 auto;padding-left:16px;padding-right:16px">PDF</button><button class="btn pri" onclick="S.novVrsta=S.faza;renderNovi()">+ Novi ${S.faza === 'KONČNI' ? 'PRIM' : 'QAC'}</button>`;
  } else if (S.tab === 'tlorisi') {
    body = `<div class="hint">Naloži tloris vsake etaže (PDF ali sliko), nato na njem obkroži cone – stanovanja, skupne dele … Vsaka cona dobi svoj izrez tlorisa.</div>
      <div class="sec">${P.etaze.length ? P.etaze.map(e => {
        const n = P.cone.filter(c => c.etaza === e.id);
        return `<div class="li" onclick="openEtaza('${esc(e.id)}')"><div class="m"><b>${esc(e.ime)}</b>
          <small>${n.length ? n.map(c => esc(c.ime)).join(', ') : 'še brez con – tapni in jih označi'}</small></div><span class="chev">›</span></div>`;
      }).join('') : '<div class="empty">Ni še tlorisov.</div>'}</div>
      ${P.etaze.length ? `<div class="hint">Cone narišeš na eni etaži, nato jih z »Uredi → Kopiraj cone na druge etaže« preneseš na ostale. Oznake lahko urejaš tudi v Excelu.</div>
      <div class="pad" style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn" style="flex:1" onclick="exportZones()">Cone → Excel</button>
        <label class="btn fileb" style="flex:1">Uvozi Excel<input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onchange="importZonesFile(this)"></label>
      </div>` : ''}`;
    bar = `<label class="btn pri fileb">+ Tloris s telefona<input type="file" accept="application/pdf,image/*" onchange="onTlorisFile(this)"></label>`;
  } else if (S.tab === 'predloge') {
    body = `<div class="hint">Predloge kvalitativnih seznamov. Spremembe veljajo za nove preglede, obstoječi ohranijo svojo verzijo.</div>
      <div class="sec">${P.predloge.map(t => `
        <div class="li" onclick="openTpl('${esc(t.id)}')"><div class="m"><b>${esc(t.naziv)}</b>
        <small>${esc(tipNaziv(t.tip))} · ${t.postavke.length} točk · v${t.verzija}</small></div><span class="chev">›</span></div>`).join('')}</div>
      <div class="pad" style="display:flex;gap:8px">
        <label class="btn fileb" style="flex:1">Uvozi predlogo (Excel)<input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onchange="importTplFile(this)"></label>
      </div>
`;
    bar = `<button class="btn pri" onclick="newTpl()">+ Nova predloga</button>`;
  } else {
    const n = P.nast;
    body = `<div class="sec">
        <div class="lbl">Kratko ime projekta</div><div class="pad"><input type="text" value="${esc(P.ime)}" onchange="S.proj.ime=this.value.trim()||S.proj.ime;saveProj()"></div>
        ${[['PROJEKT', 'Polni naziv projekta', true], ['INVESTITOR', 'Investitor', true], ['IZVAJALEC', 'Izvajalec', true], ['KRAJ', 'Kraj'], ['ODGOVORNA_OSEBA', 'Privzeta odgovorna oseba pri opombah']].map(([k, t, m]) => `
        <div class="lbl">${t}</div><div class="pad">${m ? `<textarea style="min-height:60px" onchange="S.proj.nast.${k}=this.value;saveProj()">${esc(n[k] || '')}</textarea>`
          : `<input type="text" value="${esc(n[k] || '')}" onchange="S.proj.nast.${k}=this.value;saveProj()">`}</div>`).join('')}
        <div class="lbl">Podpisniki na zapisniku (vsak v svoji vrstici)</div>
        <div class="pad"><textarea style="min-height:80px" onchange="S.proj.podpisniki=this.value.split('\\n').map(s=>s.trim()).filter(Boolean);saveProj()">${esc(P.podpisniki.join('\n'))}</textarea></div>
        <div class="lbl">Tipi con (koda = naziv, vsak v svoji vrstici)</div>
        <div class="pad"><textarea style="min-height:90px" onchange="setTipi(this.value)">${esc(P.tipi.map(t => t.tip + ' = ' + t.naziv).join('\n'))}</textarea></div>
      </div>
      <div class="sec">
        <!--prostor-->
        <div class="li" onclick="exportZip()"><div class="m"><b>Izvozi projekt (zip)</b><small>zadnji izvoz: ${esc(agoTxt(P.lastExport ? Date.now() - P.lastExport : Infinity))} · vse: tlorisi, cone, predloge, pregledi, fotografije in PDF zapisniki</small></div><span class="chev">›</span></div>
        <label class="li fileb"><input type="file" accept=".zip,application/zip,application/x-zip-compressed" onchange="openZipInput(this, S.proj.id)"><div class="m"><b>Združi z zipom</b><small>zip kolega ali starejši izvoz – obvelja zadnja sprememba</small></div><span class="chev">›</span></label>
        <label class="li fileb"><input type="file" webkitdirectory multiple onchange="openFolderInput(this, S.proj.id)"><div class="m"><b>Združi z mapo</b><small>mapa projekta (Tlorisi, Predloge, Cone, Pregledi)</small></div><span class="chev">›</span></label>
        <div class="li" onclick="renderSettings()"><div class="m"><b>Nastavitve naprave</b><small>tvoje ime, prostor</small></div><span class="chev">›</span></div>
        <div class="li" onclick="deleteProject()"><div class="m"><b style="color:var(--red)">Izbriši projekt s telefona</b><small>najprej ga izvozi, če ga želiš obdržati</small></div></div>
      </div>`;
  }
  if (S.tab === 'pregledi' || S.tab === 'projekt') body = (await backupBanner(P)) + body;
  if (S.tab === 'projekt') body = body.replace('<!--prostor-->', await storageLine());
  render(head(`<button onclick="renderHome()">Projekti</button>`, P.ime, `<button class="r gear" onclick="renderSettings()" aria-label="Nastavitve">${GEAR}</button>`) + tabs + `<main>${body}</main>` + (bar ? `<div class="bar">${bar}</div>` : ''));
  S.view = 'proj';
}

function setTipi(v) {
  const t = v.split('\n').map(s => s.trim()).filter(Boolean).map(s => { const m = s.split('='); return { tip: m[0].trim(), naziv: (m[1] || m[0]).trim() }; });
  if (!t.length) return toast('Potreben je vsaj en tip.');
  S.proj.tipi = t; saveProj();
}

async function deleteProject() {
  if (!await sure(`Izbrišem projekt »${S.proj.ime}« z vsemi pregledi in fotografijami s tega telefona? `, 'Izbriši', true)) return;
  const list = await pregledi(S.proj.id);
  for (const r of list) { for (const n of r.opombe) for (const f of n.foto) { await imgDel(f.a); await imgDel(f.o); } await DB.del('preg', r.id); }
  for (const e of S.proj.etaze) await imgDel(e.img);
  for (const c of S.proj.cone) await imgDel(c.crop);
  await DB.del('proj', S.proj.id);
  await loadProjects(); renderHome();
}

/* ================================================================ novi pregledi */
async function renderNovi() {
  const P = S.proj;
  const pred = P.predloge.filter(t => t.tip === S.tip);
  const cone = P.cone.filter(c => c.tip === S.tip).sort((a, b) => a.ime.localeCompare(b.ime, 'sl', { numeric: true }));
  if (!pred.length) return toast('Za tip »' + tipNaziv(S.tip) + '« ni predloge. Dodaj jo v zavihku Predloge.', 4500);
  if (!cone.length) return toast('Ni con tipa »' + tipNaziv(S.tip) + '«. Določi jih na tlorisu.', 4500);
  S.novPred = pred.some(t => t.id === S.novPred) ? S.novPred : pred[0].id;
  S.novVrsta = S.novVrsta || 'PRVI';
  const all = await pregledi(P.id);
  const ima = (cona, v) => all.some(r => r.cona === cona && r.vrsta === v);
  render(head(`<button onclick="renderProj()">Prekliči</button>`, 'Novi pregledi – ' + tipNaziv(S.tip)) + `
  <main>
    <div class="lbl">Predloga</div>
    <div class="pad"><select onchange="S.novPred=this.value">${pred.map(t => `<option value="${esc(t.id)}" ${t.id === S.novPred ? 'selected' : ''}>${esc(t.naziv)} (v${t.verzija}, ${t.postavke.length} točk)</option>`).join('')}</select></div>
    <div class="lbl">Vrsta pregleda</div>
    <div class="pad"><div class="seg" style="margin:0">${['PRVI', 'KONČNI'].map(v => `<button class="${S.novVrsta === v ? 'on' : ''}" onclick="S.novVrsta='${v}';renderNovi()">${VRSTA(v)}</button>`).join('')}</div>
    ${S.novVrsta === 'KONČNI' ? '<div class="hint" style="padding:6px 0 0">PRIM (primopredaja) prevzame vsa opravila QAC iste cone in prikaže samo njih.</div>' : ''}</div>
    <div class="lbl">Cone <span style="font-weight:400;font-size:13px">– <a href="#" onclick="$$('.ce').forEach(c=>{if(!c.dataset.ex)c.checked=true});return false">izberi vse brez pregleda</a></span></div>
    <div class="sec">${cone.map(c => `
      <label class="li"><input type="checkbox" class="ce" value="${esc(c.ime)}" ${ima(c.ime, S.novVrsta) ? 'data-ex="1"' : ''} style="width:22px;height:22px">
      <div class="m"><b>${esc(c.ime)}</b><small>${esc([c.naziv, etazaIme(c.etaza)].filter(Boolean).join(' · '))}${ima(c.ime, S.novVrsta) ? ' · <span style="color:var(--or)">že ima ' + VRSTA(S.novVrsta).toLowerCase() + '</span>' : ''}${S.novVrsta === 'KONČNI' && !ima(c.ime, 'PRVI') ? ' · <span style="color:var(--red)">ni QAC pregleda</span>' : ''}</small></div></label>`).join('')}</div>
  </main>
  <div class="bar"><button class="btn pri" onclick="ustvari()">Ustvari preglede</button></div>`);
}
const etazaIme = id => ((S.proj.etaze.find(e => e.id === id) || {}).ime || '');

async function ustvari() {
  const P = S.proj, sel = $$('.ce:checked').map(c => c.value);
  if (!sel.length) return toast('Izberi vsaj eno cono.');
  const tpl = P.predloge.find(t => t.id === S.novPred);
  const all = await pregledi(P.id);
  for (const cona of sel) {
    const c = P.cone.find(x => x.ime === cona);
    const r = {
      id: 'r_' + uid(), proj: P.id, cona, tip: c.tip, vrsta: S.novVrsta, stanje: 'Ni začeto',
      predloga: { id: tpl.id, naziv: tpl.naziv, verzija: tpl.verzija, uvod: tpl.uvod, postavke: clone(tpl.postavke) },
      datum: today(), rok: '', prisotni: {}, odg: {}, opombe: [], izvor: '', created: nowStr(), avtor: CFG.user, dirty: true, sync: {}, ts: {}
    };
    if (S.novVrsta === 'KONČNI') {
      const prvi = all.filter(x => x.cona === cona && x.vrsta === 'PRVI').sort((a, b) => a.created < b.created ? 1 : -1)[0];
      if (prvi) {
        r.izvor = prvi.id;
        carryFromPrvi(r, prvi);
        if (prvi.prisotni) r.prisotni = clone(prvi.prisotni);
      }
    }
    await DB.put('preg', r.id, r);
  }
  toast('Ustvarjenih pregledov: ' + sel.length);
  S.faza = S.novVrsta; renderProj('pregledi');
}
