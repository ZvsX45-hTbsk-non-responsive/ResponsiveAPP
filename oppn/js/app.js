import { razcleni, jeStevilkaParcele } from './razcleni.js';
import { poStevilki, poOsnovi, naTocki, koPoImenu, imeKo, aktiNaParceli, vodiOb, Napaka } from './gurs.js';
import { ploscina, skica, poligoni, delez } from './geo.js';
import { zahteveZa, zahteveHtml } from './zahteve.js';
import { rabaNaParceli, rabaHtml } from './raba.js';
import { VRSTE, vodiHtml, pasoviVodov, obrisi, zRisbe } from './vodi.js';
import { EPSG3794, PODLAGE, MEJE, VIR_GURS, KGI, PASOVI } from './nastavitve.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const m2 = v => Math.round(v).toLocaleString('sl-SI') + ' m²';
const proj = proj4(EPSG3794), vMetre = ({ lat, lng }) => proj.forward([lng, lat]), vStopinje = t => { const [x, y] = proj.inverse([t[0], t[1]]); return [y, x]; };

const karta = L.map('karta').setView([46.12, 14.82], 8);
karta.attributionControl.addAttribution(esc(VIR_GURS));
const wms = (o, d) => L.tileLayer.wms(o.wms, { layers: o.sloji, styles: o.slogi || '', version: '1.3.0', maxZoom: 21, ...d });
const osnova = L.tileLayer(PODLAGE.karta.url, { attribution: PODLAGE.karta.vir, maxNativeZoom: 19, maxZoom: 21 }).addTo(karta);
const mejeParcel = wms(MEJE, { format: 'image/png', transparent: true, minZoom: MEJE.odPovecave }).addTo(karta);
const sloj = L.layerGroup().addTo(karta), vodi = L.layerGroup().addTo(karta);
L.control.layers({ Karta: osnova, Ortofoto: wms(PODLAGE.ortofoto, { format: 'image/jpeg' }) }, { 'Meje parcel': mejeParcel, 'Vodi': vodi }).addTo(karta);
const BARVE = { vodovod: '#0891b2', kanalizacija: '#78350f', elektrika: '#ca8a04', plin: '#db2777', komunikacije: '#475569' };
const legenda = L.control({ position: 'bottomleft' });
legenda.onAdd = () => {
  const e = L.DomUtil.create('details', 'legenda-karte');
  e.open = innerWidth > 760;
  e.innerHTML = '<summary>Legenda</summary>' + [['#c2410c', 'iskana parcela'], ['#1d4ed8', 'območje OPPN', 1], ['#7c3aed', 'gradbena parcela po OPPN'], ['#15803d', 'odmik ali gradbena meja, ni dovoljenje za gradnjo', 1], ...Object.entries(VRSTE).map(([k, v]) => [BARVE[k], v])]
    .map(([b, t, c]) => `<div><i style="border-top:3px ${c ? 'dashed' : 'solid'} ${b}"></i>${t}</div>`).join('');
  L.DomEvent.disableClickPropagation(e);
  return e;
};
legenda.addTo(karta);
new ResizeObserver(() => karta.invalidateSize()).observe($('karta'));

const pokazi = html => { $('podatki').innerHTML = html; $('podatki').scrollTop = 0; };
const zacetek = () => pokazi('<p>Vpiši katastrsko občino in številko parcele ali klikni parcelo na karti.</p><p class="pod">Katastrsko občino lahko vpišeš s šifro ali z imenom: 2636 100/2 ali Bežigrad 100/2.</p>');

/* nova poizvedba prekine prejšnjo, da star odgovor ne prekrije novega */
let tekoca = null, izNaslova = false;
/* naslov strani vedno kaže prikazano parcelo; ob neuspehu iz povezave ostane, da se stran lahko osveži */
const izHash = () => { const h = new URLSearchParams(location.hash.slice(1)), ko = h.get('ko') || '', st = h.get('st') || ''; return /^\d{1,4}$/.test(ko) && jeStevilkaParcele(st) ? { ko: +ko, st } : null; };
const pocistiNaslov = () => { if (location.hash && !izNaslova) history.pushState(null, '', location.pathname + location.search); };
async function izvedi(delo, povezava = false) {
  izNaslova = povezava;
  vodi.clearLayers();
  tekoca?.abort();
  const k = tekoca = new AbortController();
  sloj.clearLayers();
  pokazi('<p>Iščem …</p>');
  try { await delo(k.signal); } catch (e) {
    if (k.signal.aborted) return;
    if (!(e instanceof Napaka)) console.error(e);
    pocistiNaslov();
    pokazi(`<p class="napaka" role="alert">${esc(e instanceof Napaka ? e.message : 'Nekaj je šlo narobe. Poskusi znova.')}</p>`);
  }
}

const vLeaflet = g => poligoni(g).map(d => d.map(r => r.map(vStopinje)));

function narisi(p, priblizaj) {
  const pl = L.polygon(vLeaflet(p.geom), { color: '#c2410c', weight: 3, fillOpacity: .15, interactive: false }).addTo(sloj);
  if (priblizaj || !karta.getBounds().contains(pl.getBounds())) karta.fitBounds(pl.getBounds(), { padding: [40, 40], maxZoom: 19 });
}

async function prikazi(p, signal, priblizaj) {
  const ime = await imeKo(p.ko, signal).catch(e => { if (signal.aborted) throw e; return ''; });
  if (signal.aborted) return;
  sloj.clearLayers();
  narisi(p, priblizaj);
  const h = izHash();
  if (h?.ko !== p.ko || h.st !== p.st) history.pushState(null, '', '#' + new URLSearchParams({ ko: p.ko, st: p.st }));
  $('vnos').value = `${p.ko} ${p.st}`;
  const izris = ploscina(p.geom);
  pokazi(`<h1 tabindex="-1">Parcela ${esc(p.st)}</h1><p class="pod">k. o. ${esc(p.ko)} ${esc(ime)}</p>
<dl><div><dt>Površina</dt><dd>${m2(p.povrsina ?? izris)}</dd></div></dl>
<h2>Namenska raba po občinskem načrtu</h2><div id="raba"><p>Iščem …</p></div>
<div id="zahteve"></div><div id="vodi"></div><h2>Podrobni prostorski načrti</h2><div id="akti"><p>Iščem …</p></div>
<details id="mere"><summary>Mere in skica parcele</summary><dl><div><dt>Površina iz izrisa</dt><dd>${m2(izris)}</dd></div>
${p.eid ? `<div><dt>EID parcele</dt><dd>${esc(p.eid)}</dd></div>` : ''}</dl>
${skica(p.geom)}<p class="opomba">Dolžine stranic so v metrih in izračunane iz koordinat katastra. Niso uradna meritev meje.</p></details>`);
  $('podatki').querySelector('h1').focus({ preventScroll: true });
  const o = okolje(p, signal);
  await Promise.all([prikaziRabo(p, signal, o), prikaziAkte(p, signal, o), o.nalozi()]);
}

async function prikaziRabo(p, signal, o) {
  let l;
  try { l = await rabaNaParceli(p.geom, signal); } catch (e) {
    if (signal.aborted) throw e;
    if (!(e instanceof Napaka)) console.error(e);
    $('raba').innerHTML = `<p class="napaka">Namenske rabe ni bilo mogoče naložiti. ${esc(e instanceof Napaka ? e.message : '')}</p>`;
    return;
  }
  if (signal.aborted) return;
  $('raba').innerHTML = rabaHtml(l);
  o.nastavi({ opn: l.map(r => r.akt).join(' ') });
}

/* Vodi so odvisni od treh odgovorov, ki pridejo v poljubnem vrstnem redu: evidence, OPPN in OPN. */
function okolje(p, signal) {
  const s = { evidenca: undefined, pasovi: null, akt: null, g: null, opn: '', mesto: null, koncano: false };
  const izrisi = () => {
    if (signal.aborted || !s.koncano || !s.pasovi || s.evidenca === undefined) return;
    const obcina = s.akt?.obcina || [...new Set(s.pasovi.pravila.map(x => x.velja))].find(o => o !== 'drzava' && s.opn.toLowerCase().includes(o.slice(0, -1).toLowerCase())) || null, g = s.g;
    const cilj = g ? { ime: `gradbeno parcelo ${g.ime}`, od: `gradbene parcele ${g.ime}`, mestnik: `gradbeni parceli ${g.ime}`, oznaka: g.ime, geom: g.geom, crta: (g.odmik || g.gradbenaMeja)?.geom } : { ime: 'parcelo', od: 'parcele', mestnik: 'parceli', geom: p.geom };
    const risba = s.akt?.risbaVodov || null;
    (s.mesto || $('vodi')).innerHTML = vodiHtml({ cilj, evidenca: s.evidenca, risba, pasovi: s.pasovi, obcina, okolica: KGI.okolica });
    vodi.clearLayers();
    const l = [...(s.evidenca?.vodi || []), ...(risba?.vodi || []).map(zRisbe).filter(v => v.stanje === 'obstoječe')];
    for (const x of pasoviVodov(l, s.pasovi.pravila, obcina)) L.polygon(obrisi(x).map(o => o.map(r => r.map(vStopinje))), { stroke: false, fillRule: 'nonzero', fillColor: BARVE[x.vod.vrsta], fillOpacity: .12, interactive: false }).addTo(vodi);
    for (const v of l) if (BARVE[v.vrsta]) L.polyline(v.crte.map(c => c.map(vStopinje)), { color: BARVE[v.vrsta], weight: 2, dashArray: v.vir === 'risba' ? '2 5' : null, interactive: false }).addTo(vodi);
  };
  return {
    nastavi(o) { Object.assign(s, o); izrisi(); },
    async nalozi() {
      const [e, z] = await Promise.all([
        vodiOb(p.geom, signal).catch(x => { if (signal.aborted) throw x; if (!(x instanceof Napaka)) console.error(x); return 'napaka'; }),
        fetch(PASOVI, { signal }).then(r => { if (!r.ok) throw new Error(PASOVI + ' ' + r.status); return r.json(); }).catch(x => { if (signal.aborted) throw x; console.error(x); return null; }),
      ]);
      this.nastavi({ evidenca: e, pasovi: z });
    },
  };
}

const vrstica = a => {
  const d = a.delez >= .995 ? '' : a.delez < .01 ? 'manj kot 1 % parcele' : `približno ${Math.round(a.delez * 100)} % parcele`;
  const pod = [a.vrsta, a.velja && 'velja od ' + a.velja.toLocaleDateString('sl-SI', { timeZone: 'UTC' }), d, a.stanje].filter(Boolean).join(', ');
  return `<li>${a.url ? `<a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.naziv)}</a>` : esc(a.naziv)}<small>${esc(pod)}</small></li>`;
};

/* napaka pri aktih ne sme skriti že najdene parcele */
async function prikaziAkte(p, signal, o) {
  let l;
  try { l = await aktiNaParceli(p.geom, signal); } catch (e) {
    if (signal.aborted) throw e;
    if (!(e instanceof Napaka)) console.error(e);
    $('akti').innerHTML = `<p class="napaka">Aktov ni bilo mogoče naložiti. ${esc(e instanceof Napaka ? e.message : '')}</p>`;
    o.nastavi({ koncano: true });
    return;
  }
  if (signal.aborted) return;
  const podrobni = l.filter(a => a.podroben), drugi = l.filter(a => !a.podroben);
  for (const a of podrobni) L.polygon(vLeaflet(a.geom), { color: '#1d4ed8', weight: 2, dashArray: '6 5', fillOpacity: .05, interactive: false }).addTo(sloj).bringToBack();
  $('akti').innerHTML = (podrobni.length ? `<ul class="akti">${podrobni.map(vrstica).join('')}</ul>` : '<p>V državni zbirki za to parcelo ni podrobnega načrta. To ne pomeni, da je gradnja dovoljena. Pogoje določa občinski prostorski načrt (OPN), ki ga ta stran še ne razčleni.</p>')
    + '<p class="opomba">Državna zbirka ni popolna. Pred odločitvijo preveri pri občini.</p>'
    + (drugi.length ? `<details${podrobni.length ? '' : ' open'}><summary>Drugi prostorski akti (${drugi.length})</summary><ul class="akti">${drugi.map(vrstica).join('')}</ul></details>` : '');
  try { await prikaziZahteve(p, podrobni, signal, o); } catch (e) {
    if (signal.aborted) throw e;
    console.error(e);
    $('zahteve').innerHTML = '<p class="napaka">Zahtev OPPN ni bilo mogoče naložiti. Poskusi znova.</p>';
  }
  if (signal.aborted) return;
  $('mere').open = !$('zahteve').children.length;
  o.nastavi({ koncano: true });
}

/* zahteve so vezane na gradbeno parcelo iz OPPN, ta pa se redko ujema s katastrsko */
async function prikaziZahteve(p, akti, signal, o) {
  const pov = ploscina(p.geom);
  for (const a of akti) {
    const d = await zahteveZa(a.postopek, signal, a.naziv);
    if (signal.aborted) return;
    if (!d || d.lastno) {
      if (a.delez < .01) continue;
      const u = 'bralnik/?' + new URLSearchParams({ akt: a.postopek, naziv: a.naziv, ko: p.ko, st: p.st });
      $('zahteve').insertAdjacentHTML('beforeend', d ? `<p><a href="${esc(u)}">Uredi zahteve, ki si jih prebral sam</a></p>` : `<h2>Zahteve: ${esc(a.naziv)}</h2><p>Zahteve iz tega načrta še niso pripravljene.${a.url ? ` Odlok najdeš <a href="${esc(a.url)}" target="_blank" rel="noopener">v državni zbirki</a>.` : ''}</p><p><a class="gumb" href="${esc(u)}">Preberi s svojim AI</a></p>`);
      if (!d) continue;
    }
    const gp = d.parcele.map(g => ({ ...g, delez: delez(p.geom, g.geom, 1) })).map(g => ({ ...g, pokritost: g.delez * pov / ploscina(g.geom) })).filter(g => g.delez > 0).sort((x, y) => y.delez - x.delez);
    const el = document.createElement('div'), risba = L.layerGroup().addTo(sloj);
    $('zahteve').append(el);
    for (const g of gp) L.polygon(vLeaflet(g.geom), { color: '#7c3aed', weight: 1.5, fill: false, interactive: false }).bindTooltip(g.ime, { permanent: true, direction: 'center', className: 'oznaka' }).addTo(sloj);
    const izberi = g => {
      el.innerHTML = zahteveHtml(d, gp, g, a.delez, p.st);
      o.nastavi({ akt: d, g: g || null, mesto: el.querySelector('[data-vodi]') });
      risba.clearLayers();
      if (!g) return;
      L.polygon(vLeaflet(g.geom), { color: '#7c3aed', weight: 3, fillOpacity: .06, interactive: false }).addTo(risba);
      for (const c of [g.odmik, g.gradbenaMeja]) if (c) L.polygon(vLeaflet(c.geom), { color: '#15803d', weight: 2, dashArray: '5 4', fill: false, interactive: false }).addTo(risba);
    };
    el.onclick = e => { const b = e.target.closest('[data-gp]'); if (b) { izberi(gp[b.dataset.gp]); el.querySelector(`[data-gp="${b.dataset.gp}"]`).focus(); } };
    izberi(gp[0]);
  }
}

/* več zadetkov: uporabnik izbere, ničesar ne izberemo namesto njega */
function izbira(naslov, moznosti) {
  pocistiNaslov();
  pokazi(`<p>${esc(naslov)}</p><div class="izbira">${moznosti.map((m, i) => `<button class="gumb" data-i="${i}">${esc(m.napis)}</button>`).join('')}</div>`);
  $('podatki').querySelector('.izbira').onclick = e => { const b = e.target.closest('button'); if (b) moznosti[b.dataset.i].izberi(); };
}

async function pokaziNajdene(l, signal, prazno, priblizaj) {
  if (signal.aborted) return;
  if (!l.length) throw new Napaka(prazno);
  if (l.length === 1) return prikazi(l[0], signal, priblizaj);
  izbira('Najdenih je več parcel. Izberi pravo.', l.map(p => ({ napis: napis(p), izberi: () => izvedi(s => prikazi(p, s, true)) })));
}

const napis = p => `${p.ko} ${p.st}${p.povrsina !== null ? ', ' + m2(p.povrsina) : ''}`;
const isciStevilko = (ko, st, povezava) => izvedi(async s => {
  const l = await poStevilki(ko, st, s);
  if (l.length) return pokaziNajdene(l, s, '', true);
  const p = await poOsnovi(ko, st, s);
  if (s.aborted) return;
  if (!p.length) throw new Napaka(`Parcele ${st} v katastrski občini ${ko} ni v katastru. Preveri številko.`);
  izbira(`Parcele ${st} v katastru ni. Morda je bila razdeljena ali preštevilčena. Parcele z isto osnovo:`, p.map(x => ({ napis: napis(x), izberi: () => izvedi(z => prikazi(x, z, true)) })));
}, povezava);

const isciTocko = (ll, priblizaj) => izvedi(async s =>
  pokaziNajdene(await naTocki(vMetre(ll), s), s, 'Na tem mestu ni parcele. Izberi točko v Sloveniji.', priblizaj));

$('iskanje').onsubmit = e => {
  e.preventDefault();
  const v = razcleni($('vnos').value);
  $('vnos').blur();
  izvedi(async s => {
    if (v.napaka) throw new Napaka(v.napaka);
    if (v.ko !== undefined) return isciStevilko(v.ko, v.st);
    const l = await koPoImenu(v.imeKo, s);
    if (s.aborted) return;
    if (!l.length) throw new Napaka(`Katastrske občine »${v.imeKo}« ni. Preveri ime ali vpiši šifro.`);
    if (l.length === 1) return isciStevilko(l[0].ko, v.st);
    izbira('Ime ustreza več katastrskim občinam. Izberi pravo.', l.map(k => ({ napis: `${k.ko} ${k.ime}`, izberi: () => isciStevilko(k.ko, v.st) })));
  });
};
/* od daleč meje niso vidne, zato klik najprej približa; dvojni klik ne išče */
let klik = 0;
karta.on('click', e => { clearTimeout(klik); klik = setTimeout(() => {
  if (karta.getZoom() >= MEJE.odPovecave) return isciTocko(e.latlng, false);
  karta.setView(e.latlng, MEJE.odPovecave + 1);
  L.popup({ closeButton: false }).setLatLng(e.latlng).setContent('Zdaj klikni parcelo.').openOn(karta);
}, 250); });
karta.on('dblclick', () => clearTimeout(klik));

$('lokacija').onclick = () => izvedi(async s => {
  if (!navigator.geolocation) throw new Napaka('Ta naprava ne podpira določanja lokacije.');
  const t = await new Promise((ok, ne) => navigator.geolocation.getCurrentPosition(ok, e =>
    ne(new Napaka(e.code === 1 ? 'Dostop do lokacije ni dovoljen. Vklopi ga v nastavitvah brskalnika ali klikni parcelo na karti.' : 'Lokacije ni bilo mogoče določiti. Klikni parcelo na karti.')), { enableHighAccuracy: true, timeout: 15000 }));
  if (!s.aborted) return isciTocko({ lat: t.coords.latitude, lng: t.coords.longitude }, true);
});

function odpriNaslov() {
  const h = izHash();
  if (h) return isciStevilko(h.ko, h.st, true);
  tekoca?.abort(); sloj.clearLayers(); zacetek();
}
addEventListener('hashchange', odpriNaslov);
odpriNaslov();
