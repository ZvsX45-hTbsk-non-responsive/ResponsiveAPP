import { razcleni, jeStevilkaParcele } from './razcleni.js';
import { poStevilki, poOsnovi, naTocki, koPoImenu, imeKo, aktiNaParceli, Napaka } from './gurs.js';
import { ploscina, skica, poligoni, vzorec, delez } from './geo.js';
import { zahteveZa, zahteveHtml } from './zahteve.js';
import { EPSG3794, PODLAGE, MEJE, VIR_GURS } from './nastavitve.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const m2 = v => Math.round(v).toLocaleString('sl-SI') + ' m²';
const proj = proj4(EPSG3794), vMetre = ({ lat, lng }) => proj.forward([lng, lat]), vStopinje = t => { const [x, y] = proj.inverse([t[0], t[1]]); return [y, x]; };

const karta = L.map('karta').setView([46.12, 14.82], 8);
karta.attributionControl.addAttribution(esc(VIR_GURS));
const wms = (o, d) => L.tileLayer.wms(o.wms, { layers: o.sloji, styles: o.slogi || '', version: '1.3.0', maxZoom: 21, ...d });
const osnova = L.tileLayer(PODLAGE.karta.url, { attribution: PODLAGE.karta.vir, maxNativeZoom: 19, maxZoom: 21 }).addTo(karta);
const mejeParcel = wms(MEJE, { format: 'image/png', transparent: true, minZoom: MEJE.odPovecave }).addTo(karta);
L.control.layers({ Karta: osnova, Ortofoto: wms(PODLAGE.ortofoto, { format: 'image/jpeg' }) }, { 'Meje parcel': mejeParcel }).addTo(karta);
const sloj = L.layerGroup().addTo(karta);
new ResizeObserver(() => karta.invalidateSize()).observe($('karta'));

const pokazi = html => { $('podatki').innerHTML = html; $('podatki').scrollTop = 0; };
const zacetek = () => pokazi('<p>Vpiši katastrsko občino in številko parcele ali klikni parcelo na karti.</p><p class="pod">Katastrsko občino lahko vpišeš s šifro ali z imenom: 2636 100/2 ali Bežigrad 100/2.</p>');

/* nova poizvedba prekine prejšnjo, da star odgovor ne prekrije novega */
let tekoca = null;
async function izvedi(delo) {
  tekoca?.abort();
  const k = tekoca = new AbortController();
  sloj.clearLayers();
  pokazi('<p>Iščem …</p>');
  try { await delo(k.signal); } catch (e) {
    if (k.signal.aborted) return;
    if (!(e instanceof Napaka)) console.error(e);
    pokazi(`<p class="napaka">${esc(e instanceof Napaka ? e.message : 'Nekaj je šlo narobe. Poskusi znova.')}</p>`);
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
  history.replaceState(null, '', '#' + new URLSearchParams({ ko: p.ko, st: p.st }));
  $('vnos').value = `${p.ko} ${p.st}`;
  const izris = ploscina(p.geom);
  pokazi(`<h1>Parcela ${esc(p.st)}</h1><p class="pod">k. o. ${esc(p.ko)} ${esc(ime)}</p>
<dl>${p.povrsina !== null ? `<div><dt>Površina v katastru</dt><dd>${m2(p.povrsina)}</dd></div>` : ''}
<div><dt>Površina iz izrisa</dt><dd>${m2(izris)}</dd></div>
${p.eid ? `<div><dt>EID parcele</dt><dd>${esc(p.eid)}</dd></div>` : ''}</dl>
${skica(p.geom)}<p class="opomba">Dolžine stranic so v metrih in izračunane iz koordinat katastra. Niso uradna meritev meje.</p><div id="zahteve"></div><h2>Podrobni prostorski načrti</h2><div id="akti"><p>Iščem …</p></div>`);
  await prikaziAkte(p, signal);
}

const vrstica = a => {
  const d = a.delez >= .995 ? '' : a.delez < .01 ? 'manj kot 1 % parcele' : `približno ${Math.round(a.delez * 100)} % parcele`;
  const pod = [a.vrsta, a.velja && 'velja od ' + a.velja.toLocaleDateString('sl-SI', { timeZone: 'UTC' }), d, a.stanje].filter(Boolean).join(', ');
  return `<li>${a.url ? `<a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.naziv)}</a>` : esc(a.naziv)}<small>${esc(pod)}</small></li>`;
};

/* napaka pri aktih ne sme skriti že najdene parcele */
async function prikaziAkte(p, signal) {
  let l;
  try { l = await aktiNaParceli(p.geom, signal); } catch (e) {
    if (signal.aborted) throw e;
    if (!(e instanceof Napaka)) console.error(e);
    $('akti').innerHTML = `<p class="napaka">Aktov ni bilo mogoče naložiti. ${esc(e instanceof Napaka ? e.message : '')}</p>`;
    return;
  }
  if (signal.aborted) return;
  const podrobni = l.filter(a => a.podroben), drugi = l.filter(a => !a.podroben);
  for (const a of podrobni) L.polygon(vLeaflet(a.geom), { color: '#1d4ed8', weight: 2, dashArray: '6 5', fillOpacity: .05, interactive: false }).addTo(sloj).bringToBack();
  $('akti').innerHTML = (podrobni.length ? `<ul class="akti">${podrobni.map(vrstica).join('')}</ul>` : '<p>V državni zbirki za to parcelo ni podrobnega načrta.</p>')
    + '<p class="opomba">Državna zbirka ni popolna. Pred odločitvijo preveri pri občini.</p>'
    + (drugi.length ? `<details><summary>Drugi prostorski akti (${drugi.length})</summary><ul class="akti">${drugi.map(vrstica).join('')}</ul></details>` : '');
  try { await prikaziZahteve(p, podrobni, signal); } catch (e) {
    if (signal.aborted) throw e;
    console.error(e);
    $('zahteve').innerHTML = '<p class="napaka">Zahtev OPPN ni bilo mogoče naložiti. Poskusi znova.</p>';
  }
}

/* zahteve so vezane na gradbeno parcelo iz OPPN, ta pa se redko ujema s katastrsko */
async function prikaziZahteve(p, akti, signal) {
  for (const a of akti) {
    const d = await zahteveZa(a.postopek, signal);
    if (signal.aborted) return;
    if (!d) continue;
    const t = vzorec(p.geom), gp = d.parcele.map(g => ({ ...g, delez: delez(t, g.geom) })).filter(g => g.delez > 0).sort((x, y) => y.delez - x.delez);
    const el = document.createElement('div'), risba = L.layerGroup().addTo(sloj);
    $('zahteve').append(el);
    for (const g of gp) L.polygon(vLeaflet(g.geom), { color: '#7c3aed', weight: 1.5, fill: false, interactive: false }).bindTooltip(g.ime, { permanent: true, direction: 'center', className: 'oznaka' }).addTo(sloj);
    const izberi = g => {
      el.innerHTML = zahteveHtml(d, gp, g, a.delez);
      risba.clearLayers();
      if (!g) return;
      L.polygon(vLeaflet(g.geom), { color: '#7c3aed', weight: 3, fillOpacity: .06, interactive: false }).addTo(risba);
      if (g.odmik) L.polygon(vLeaflet(g.odmik.geom), { color: '#15803d', weight: 2, dashArray: '5 4', fillOpacity: .15, interactive: false }).addTo(risba);
    };
    el.onclick = e => { const b = e.target.closest('[data-gp]'); if (b) { izberi(gp[b.dataset.gp]); el.querySelector(`[data-gp="${b.dataset.gp}"]`).focus(); } };
    izberi(gp[0]);
  }
}

/* več zadetkov: uporabnik izbere, ničesar ne izberemo namesto njega */
function izbira(naslov, moznosti) {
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
const isciStevilko = (ko, st) => izvedi(async s => {
  const l = await poStevilki(ko, st, s);
  if (l.length) return pokaziNajdene(l, s, '', true);
  const p = await poOsnovi(ko, st, s);
  if (s.aborted) return;
  if (!p.length) throw new Napaka(`Parcele ${st} v katastrski občini ${ko} ni v katastru. Preveri številko.`);
  izbira(`Parcele ${st} v katastru ni. Morda je bila razdeljena ali preštevilčena. Parcele z isto osnovo:`, p.map(x => ({ napis: napis(x), izberi: () => izvedi(z => prikazi(x, z, true)) })));
});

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
karta.on('click', e => isciTocko(e.latlng, false));

$('lokacija').onclick = () => izvedi(async s => {
  if (!navigator.geolocation) throw new Napaka('Ta naprava ne podpira določanja lokacije.');
  const t = await new Promise((ok, ne) => navigator.geolocation.getCurrentPosition(ok, e =>
    ne(new Napaka(e.code === 1 ? 'Dostop do lokacije ni dovoljen. Vklopi ga v nastavitvah brskalnika ali klikni parcelo na karti.' : 'Lokacije ni bilo mogoče določiti. Klikni parcelo na karti.')), { enableHighAccuracy: true, timeout: 15000 }));
  if (!s.aborted) return isciTocko({ lat: t.coords.latitude, lng: t.coords.longitude }, true);
});

const h = new URLSearchParams(location.hash.slice(1)), ko = h.get('ko'), st = h.get('st');
if (/^\d{1,4}$/.test(ko || '') && jeStevilkaParcele(st || '')) isciStevilko(+ko, st); else zacetek();
