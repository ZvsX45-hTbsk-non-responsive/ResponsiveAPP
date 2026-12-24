import { razdeli, deli, vprasanje, sestavi, uporabno, izOdgovora, izBralnika, PREPIS, DRUGO } from './jedro.js';
import { beriLastno, pisiLastno } from './hramba.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const q = new URLSearchParams(location.search), akt = /^\d{1,9}$/.test(q.get('akt') || '') ? q.get('akt') : '0', naziv = q.get('naziv') || '';
const nazaj = '../' + (/^\d+$/.test(q.get('ko') || '') && q.get('st') ? '#' + new URLSearchParams({ ko: q.get('ko'), st: q.get('st') }) : '');
let d = null, cleni, opombe, prepis = false, datoteka = '', kosi = [], odgovori = [];

const stanje = (t, napaka) => { $('stanje').innerHTML = t ? `<p${napaka ? ' class="napaka"' : ''}>${esc(t)}</p>` : ''; };
/* odložišče je lahko prepovedano, zato je besedilo vedno tudi v polju */
async function kopiraj(polje, gumb) {
  try { await navigator.clipboard.writeText($(polje).value); } catch { $(polje).closest('details').open = true; $(polje).select(); if (!document.execCommand('copy')) return stanje('Kopiranje ni dovoljeno. Označi besedilo in ga kopiraj sam.', true); }
  gumb.textContent = 'Kopirano';
}
const navodilo = (t, g) => `<button class="glavni" id="kopiraj" type="button">${g}</button><details><summary>Pokaži navodilo</summary><textarea id="navodilo" readonly>${esc(t)}</textarea></details>`;

function zacetek() {
  $('korak').innerHTML = `<p>Naloži PDF odloka. Aplikacija iz njega pripravi navodilo, ki ga prilepiš v svoj pogovor z AI, na primer Claude. Odgovor prilepiš nazaj, aplikacija pa preveri številke in doda navedke iz odloka. Datoteka ostane v tvojem brskalniku.</p>
<div class="vnos"><label class="gumb glavni">Naloži PDF odloka<input id="pdf" type="file" accept="application/pdf,.pdf"></label></div>
<details><summary>Imam besedilo odloka</summary><textarea id="besedilo" aria-label="Besedilo odloka"></textarea><button id="prilepi" type="button">Nadaljuj</button></details>`;
  $('pdf').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    datoteka = f.name; prepis = false;
    try { const b = await izPdf(f); if (uporabno(b)) return zBesedilom(b); stanje(''); prepisi(); } catch (x) { console.error(x); stanje('Datoteke ni mogoče odpreti. Izberi veljaven PDF brez gesla.', true); }
  };
  $('prilepi').onclick = () => { datoteka = 'prilepljeno besedilo'; prepis = false; zBesedilom($('besedilo').value); };
}

async function izPdf(f) {
  stanje('Odpiram PDF …');
  const pdfjs = await import('../../lib/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('../../lib/pdf.worker.min.mjs', import.meta.url).href;
  const doc = await pdfjs.getDocument({ data: await f.arrayBuffer() }).promise;
  let b = '';
  for (let i = 1; i <= doc.numPages; i++) {
    stanje(`Berem stran ${i} od ${doc.numPages} …`);
    let y = null;
    for (const x of (await (await doc.getPage(i)).getTextContent()).items) { if (y !== null && Math.abs(x.transform[5] - y) > 3 && !b.endsWith('\n')) b += '\n'; b += x.str + (x.hasEOL ? '\n' : ''); if (x.str.trim()) y = x.transform[5]; }
    b += '\n';
  }
  return b;
}

/* skeniran odlok ali pokvarjena besedilna plast */
function prepisi() {
  $('korak').innerHTML = `<h2>Ta PDF je slika</h2><p>Besedila iz njega ni mogoče prebrati neposredno, zato naj ga najprej prepiše tvoj AI.</p>
<ol><li>Kopiraj navodilo.<br>${navodilo(PREPIS, 'Kopiraj navodilo za prepis')}</li><li>Odpri svoj Claude, priloži isti PDF in prilepi navodilo.</li><li>Prepis kopiraj in ga prilepi sem.<textarea id="besedilo" aria-label="Prepis odloka"></textarea><button class="glavni" id="prilepi" type="button">Nadaljuj</button></li></ol>`;
  $('kopiraj').onclick = e => kopiraj('navodilo', e.target);
  $('prilepi').onclick = () => { prepis = true; zBesedilom($('besedilo').value); };
}

function zBesedilom(b) {
  try { ({ cleni, opombe } = razdeli(b)); } catch (e) { return stanje(e.message, true); }
  if (prepis) opombe.unshift('Besedilo je AI prepisal s slike. Pred uporabo primerjaj navedke z izvirnim PDF.');
  kosi = deli(cleni); odgovori = []; stanje(''); korak();
}

function korak() {
  const i = odgovori.length, n = kosi.length;
  $('korak').innerHTML = `<h2>${n > 1 ? `Del ${i + 1} od ${n}: ` : ''}členi ${kosi[i][0].c} do ${kosi[i].at(-1).c}</h2>
<ol><li>Kopiraj navodilo. V njem je že besedilo odloka.<br>${navodilo(vprasanje(kosi[i]), 'Kopiraj navodilo')}</li>
<li>Odpri <a href="https://claude.ai/new" target="_blank" rel="noopener">svoj Claude</a>, prilepi navodilo in ga pošlji.</li>
<li>Ko odgovori, kopiraj celoten odgovor in ga prilepi sem.<textarea id="odgovor" aria-label="Odgovor AI"></textarea><button class="glavni" id="naprej" type="button">Preveri odgovor</button></li></ol>`;
  $('kopiraj').onclick = e => kopiraj('navodilo', e.target);
  $('naprej').onclick = () => {
    let r; try { r = izOdgovora($('odgovor').value); } catch (e) { return stanje(e.message, true); }
    odgovori.push(r); stanje('');
    if (odgovori.length < n) return korak();
    const { zahteve, zavrnjeni } = sestavi(odgovori.flat(), cleni);
    if (!zahteve.some(z => z.v)) { odgovori = []; korak(); return stanje('V odgovoru ni nobene zahteve, ki bi jo odlok potrdil. Preveri, ali je odgovor za ta odlok.', true); }
    d = { vrsta: 'oppn-bralnik', datoteka, ustvarjeno: new Date().toISOString(), prepis, opombe, zahteve };
    const ok = shrani();
    zacetek(); izrisi(zavrnjeni); if (!ok) stanje('Brskalnik ne dovoli shranjevanja, zato zahtev v iskalniku ne bo.', true);
    $('izid').scrollIntoView();
  };
}
const shrani = () => pisiLastno(akt, { ...d, zahteve: d.zahteve.filter(z => !z.ne).map(({ ne, ...z }) => z) });

function izrisi(zavrnjeni = []) {
  const s = [...new Set(d.zahteve.map(z => z.p))];
  $('izid').innerHTML = `<h2>Prebrano: ${esc(d.datoteka)}</h2>
<p>Povzetih zahtev: ${d.zahteve.filter(z => z.v).length}. Povzel jih je AI in jih še ni pregledal človek. Klikni zahtevo za besedilo odloka, napačno izpusti.</p>
${d.opombe.map(o => `<p class="napaka">${esc(o)}</p>`).join('')}
<div class="orodja"><a class="gumb glavni" style="color:var(--bg)" href="${esc(nazaj)}">Pokaži v iskalniku parcel</a><button id="izbrisi" type="button">Izbriši</button></div>
${s.map(p => `<h3>${esc(p)}</h3>${d.zahteve.map((z, i) => z.p !== p ? '' : `<details class="z" data-i="${i}"><summary><b>${esc(z.n)}</b>${z.v ? `<span>${esc(z.v)}</span> ` : ''}<small>${z.c}. člen${z.o.length ? ', ' + z.o.join('., ') + '. odstavek' : ''}</small></summary>${z.navedki.map(q => `<blockquote>${esc(q)}</blockquote>`).join('')}${p === DRUGO ? '' : '<button type="button" data-ne>Izpusti zahtevo</button>'}</details>`).join('')}`).join('')}
${zavrnjeni.length ? `<h3>Zavrnjeni predlogi</h3><p>Odlok jih ne potrjuje: ${esc(zavrnjeni.map(z => `${z.n} (${z.e})`).join('; '))}.</p>` : ''}`;
  $('izbrisi').onclick = () => { pisiLastno(akt, null); d = null; $('izid').innerHTML = ''; };
}
$('izid').onclick = e => { const b = e.target.closest('[data-ne]'); if (!b) return; const k = b.closest('details'), z = d.zahteve[k.dataset.i]; z.ne = !z.ne; k.classList.toggle('ne', z.ne); b.textContent = z.ne ? 'Vrni zahtevo' : 'Izpusti zahtevo'; if (!shrani()) stanje('Brskalnik ne dovoli shranjevanja.', true); };

$('akt').textContent = naziv;
document.querySelector('header a').href = nazaj;
zacetek();
d = beriLastno(akt); if (d) izrisi();
