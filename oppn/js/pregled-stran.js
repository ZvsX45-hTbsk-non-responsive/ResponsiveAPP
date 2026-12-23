import { ZAHTEVE } from './nastavitve.js';
import { skica } from './geo.js';
import { postavke, zapisZa, zdruzi, beriLokalno, pisiLokalno, izDatoteke, STANJA } from './pregled.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const akt = new URLSearchParams(location.search).get('akt') || Object.keys(ZAHTEVE)[0];
let d, l, zapisi, filter = 'odprto';
const osnutki = new Map();   /* odprti obrazci: i → { stanje, besedilo } */

const skupina = x => x.vrsta === 'zahteva' ? x.z.p : x.vrsta === 'parcela' ? `Gradbene parcele z risbe ${d.risbaParcelacije}` : 'Opozorila';
const povzetek = x => x.vrsta === 'zahteva' ? x.z.v : x.vrsta === 'opozorilo' ? x.o : `${x.p.namen}, ${x.p.povrsina} m²`;
const kdaj = z => new Date(z.cas).toLocaleDateString('sl-SI');

function vsebina(x) {
  if (x.vrsta === 'opozorilo') return `<p>${esc(x.o)}</p>`;
  if (x.vrsta === 'parcela') return `<h3>${esc(x.p.ime)}</h3><p>${esc(povzetek(x))}</p><div class="risba">${skica(x.p.geom, x.p)}</div><p class="opomba">Primerjaj obliko, površino in namen z risbo ${d.risbaParcelacije}.${x.p.odmik ? ' Odmik je izračunan.' : ''}${x.p.gradbenaMeja ? ` Gradbeno mejo primerjaj z risbo ${x.p.gradbenaMeja.risba}.` : ''}</p>`;
  const { z } = x;
  return `<h3>${esc(z.n)}</h3><p>${z.v ? esc(z.v) : '<span class="pod">AI tega dela ni povzel. Potrdi, če povzetek ni potreben, ali ga dopiši.</span>'}</p>
${z.navedki.map((q, i) => `<blockquote><small>${z.c}. člen${z.o.length ? `, ${z.o[i]}. odstavek` : ''}</small>${esc(q)}</blockquote>`).join('')}`;
}

function kartica(x, i) {
  const r = zapisZa(x, zapisi), star = !r && zapisi[x.kljuc] && zapisi[x.kljuc].stanje !== 'razveljavljeno';
  const o = osnutki.get(i), u = o?.stanje;
  return `<article id="k${i}" tabindex="-1" data-i="${i}">${vsebina(x)}
${star ? '<p class="napaka">Vsebina se je po zadnjem pregledu spremenila. Preglej jo znova.</p>' : ''}
${r ? `<p class="stanje ${r.stanje}"><b>${STANJA[r.stanje]}</b>, ${esc(r.kdo)}, ${kdaj(r)}${r.v ? `<br>Novo besedilo: ${esc(r.v)}` : ''}${r.opomba ? `<br>Kaj je narobe: ${esc(r.opomba)}` : ''}</p>` : ''}
${u ? `<form data-shrani><label>${u === 'popravljeno' ? 'Pravilno besedilo' : 'Kaj je narobe'}<textarea required rows="3">${esc(o.besedilo)}</textarea></label><div class="vrsta"><button class="gumb glavni">Shrani</button><button class="gumb" type="button" data-d="preklici">Prekliči</button></div></form>`
    : r ? '<div class="vrsta"><button class="gumb" data-d="razveljavi">Razveljavi</button></div>'
      : `<div class="vrsta"><button class="gumb glavni" data-d="potrjeno">Potrdi</button>${x.vrsta === 'parcela' ? '' : '<button class="gumb" data-d="popravljeno">Popravi</button>'}<button class="gumb" data-d="napacno">Napačno</button></div>`}</article>`;
}

function izrisi() {
  const n = l.filter(x => zapisZa(x, zapisi)).length;
  $('napredek').innerHTML = `<b>${n} od ${l.length}</b> pregledanih<progress max="${l.length}" value="${n}"></progress>`;
  for (const b of document.querySelectorAll('[data-f]')) b.setAttribute('aria-pressed', b.dataset.f === filter);
  const vidne = l.map((x, i) => [x, i]).filter(([x, i]) => filter === 'vse' || osnutki.has(i) || !zapisZa(x, zapisi));
  let zadnja = '';
  $('seznam').innerHTML = vidne.map(([x, i]) => { const s = skupina(x), g = s === zadnja ? '' : `<h2>${esc(zadnja = s)}</h2>`; return g + kartica(x, i); }).join('') || '<p>Vse je pregledano. Prenesi datoteko pregleda in jo dodaj v aplikacijo.</p>';
}

const sporoci = t => { $('sporocilo').firstChild.textContent = t; };
function shrani(i, novo) {
  const x = l[i], kdo = $('kdo').value.trim();
  if (novo && !kdo) { sporoci('Najprej vpiši svoje ime.'); $('kdo').focus(); return false; }
  /* v drugem zavihku je morda nastal nov pregled; razveljavitev je tudi zapis, sicer bi se vrnil priloženi pregled */
  const prej = zapisi;
  zapisi = { ...zdruzi(zapisi, beriLokalno(d.idAkta)), [x.kljuc]: { ...(novo || { stanje: 'razveljavljeno' }), odtis: x.odtis, kdo, cas: new Date().toISOString() } };
  try { pisiLokalno(d.idAkta, zapisi); } catch { zapisi = prej; sporoci('Brskalnik ne dovoli shranjevanja. Pregled ni shranjen.'); return false; }
  sporoci('');
  osnutki.delete(i);
  return true;
}
/* po potrditvi gre fokus na naslednjo kartico, da se da pregledovati s tipkovnico */
function naprej(i) {
  izrisi();
  const k = $('k' + i) || [...document.querySelectorAll('article')].find(a => +a.dataset.i > i);
  k?.focus({ preventScroll: true });
}

function zazeni() {
  $('stran').innerHTML = `<header class="glava"><p><a href="./">Iskalnik parcel</a></p><h1>Pregled: ${esc(d.naziv)}</h1>
<p>Primerjaj povzetek z navedkom iz odloka. Potrdi ga, popravi ali označi kot napačnega.</p>
<label>Pregledovalec<input id="kdo" autocomplete="name" placeholder="Ime in priimek"></label>
<div id="napredek"></div>
<div class="vrsta"><button class="gumb" data-f="odprto">Nepregledano</button><button class="gumb" data-f="vse">Vse</button><button class="gumb" id="prenesi">Prenesi pregled</button><label class="gumb">Naloži pregled<input id="nalozi" type="file" accept="application/json,.json"></label></div>
<p id="sporocilo" class="napaka" role="status"><span></span></p><p class="opomba">Pregled je shranjen samo v tem brskalniku. Prenesi ga, da ga ne izgubiš in da bo lahko veljal za vse.</p></header><div id="seznam"></div>`;
  try { $('kdo').value = localStorage.getItem('oppn-pregledovalec') || ''; } catch { /* brez hrambe */ }
  $('kdo').onchange = e => { try { localStorage.setItem('oppn-pregledovalec', e.target.value.trim()); } catch { /* brez hrambe */ } sporoci(''); };
  document.querySelectorAll('[data-f]').forEach(b => { b.onclick = () => { filter = b.dataset.f; izrisi(); }; });
  $('prenesi').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ idAkta: d.idAkta, zapisi }, null, 1)], { type: 'application/json' }));
    a.download = ZAHTEVE[akt].pregled.split('/').pop(); a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };
  $('nalozi').onchange = async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { const n = zdruzi(zdruzi(zapisi, beriLokalno(d.idAkta)), izDatoteke(await f.text(), d.idAkta)); pisiLokalno(d.idAkta, n); zapisi = n; sporoci(''); izrisi(); } catch { sporoci('Datoteke ni bilo mogoče naložiti. Izberi pregled tega OPPN.'); }
  };
  $('seznam').onclick = e => {
    const b = e.target.closest('[data-d]'); if (!b) return;
    const i = +b.closest('article').dataset.i, s = b.dataset.d;
    if (s === 'preklici') { osnutki.delete(i); naprej(i); }
    else if (s === 'razveljavi') { if (shrani(i, null)) naprej(i); }
    else if (s === 'potrjeno') { if (shrani(i, { stanje: s })) naprej(i); }
    else { osnutki.set(i, { stanje: s, besedilo: s === 'popravljeno' ? povzetek(l[i]) : '' }); izrisi(); $('k' + i).querySelector('textarea').focus(); }
  };
  $('seznam').oninput = e => { const o = osnutki.get(+e.target.closest('article').dataset.i); if (o) o.besedilo = e.target.value; };
  addEventListener('storage', () => { zapisi = zdruzi(zapisi, beriLokalno(d.idAkta)); izrisi(); });
  $('seznam').onsubmit = e => {
    e.preventDefault();
    const i = +e.target.closest('article').dataset.i, t = e.target.querySelector('textarea').value.trim();
    if (!t) return;
    if (shrani(i, osnutki.get(i).stanje === 'popravljeno' ? { stanje: 'popravljeno', v: t } : { stanje: 'napacno', opomba: t })) naprej(i);
  };
  izrisi();
}

try {
  if (!Object.hasOwn(ZAHTEVE, akt)) throw new Error('neznan akt ' + akt);
  const [a, b] = await Promise.all([ZAHTEVE[akt].podatki, ZAHTEVE[akt].pregled].map(async u => { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); return r.text(); }));
  d = JSON.parse(a); l = postavke(d); zapisi = zdruzi(izDatoteke(b, d.idAkta), beriLokalno(d.idAkta));
  zazeni();
} catch (e) { console.error(e); $('stran').innerHTML = '<p class="napaka">Podatkov za pregled ni bilo mogoče naložiti. Osveži stran.</p>'; }
