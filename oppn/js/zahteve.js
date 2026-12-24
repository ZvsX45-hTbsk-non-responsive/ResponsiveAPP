import { ZAHTEVE } from './nastavitve.js';
import { uporabi, zdruzi, beriLokalno, izDatoteke } from './pregled.js';
import { beriLastno } from '../bralnik/hramba.js';
import { ploscina, skica } from './geo.js';

const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const st = v => Math.round(v).toLocaleString('sl-SI');

export async function zahteveZa(postopek, signal, naziv = '') {
  const v = ZAHTEVE[postopek];
  if (!v) {
    const l = beriLastno(postopek);
    return l && uporabi({ postopek, naziv, lastno: true, parcele: [], opozorila: [...l.opombe, 'Risbe niso prebrane. Odmik ali gradbena meja sta lahko določena samo na risbi.', 'Če je bil načrt pozneje spremenjen, so te zahteve lahko zastarele.'], zahteve: l.zahteve, objava: l.datoteka }, {});
  }
  const [a, b, c] = await Promise.all([v.podatki, v.pregled, v.vodi].map(async u => { if (!u) return null; const r = await fetch(u, { signal }); if (!r.ok) throw new Error(u + ' ' + r.status); return r.text(); }));
  const d = JSON.parse(a);
  return { ...uporabi(d, zdruzi(izDatoteke(b, d.idAkta), beriLokalno(d.idAkta))), risbaVodov: c && JSON.parse(c) };
}

const oznaka = z => !z.pregled ? '' : z.pregled.stanje === 'napacno' ? '<em class="napaka">Povzetek je napačen, velja navedek</em>'
  : `<em>✓ ${z.pregled.stanje === 'popravljeno' ? 'Popravljeno' : 'Pregledano'}: ${esc(z.pregled.kdo)}, ${new Date(z.pregled.cas).toLocaleDateString('sl-SI')}</em>`;
const clen = z => `${z.c}. člen${z.o.length ? ', ' + z.o.join('., ') + '. odstavek' : ''}`;

export const izracun = (d, g) => {
  const m = k => { const s = !d.neveljavna?.includes(k) && d.zahteve.find(z => z.prikaz === k)?.stevilo; return s ? { s, m2: g.povrsina * s } : null; };
  return { zazidano: m('fz')?.m2, fz: m('fz'), pozidanost: m('pozidanost'), zelene: m('zelene'), obmocje: g.odmik && ploscina(g.odmik.geom), meja: g.gradbenaMeja && ploscina(g.gradbenaMeja.geom) };
};

const dec = v => String(v).replace('.', ',');
function parcelaHtml(d, gp, g, iskana) {
  const i = izracun(d, g), pct = x => x.delez < .01 ? 'manj kot 1 %' : Math.round(x.delez * 100) + ' %';
  return `<p>Iskana parcela sega v ${gp.length === 1 ? 'to gradbeno parcelo' : 'te gradbene parcele'} OPPN:</p>
<div class="gp">${gp.map((x, n) => `<button class="gumb" data-gp="${n}" aria-pressed="${x === g}">${esc(x.ime)}<small>${pct(x)} iskane parcele</small></button>`).join('')}</div>
<h3>Gradbena parcela ${esc(g.ime)}, ${esc(g.namen)}</h3>${g.pregled?.stanje === 'napacno' ? `<p class="napaka">Pregledovalec je to parcelo označil kot napačno: ${esc(g.pregled.opomba || '')}</p>` : ''}
${g.pokritost < .99 ? `<p class="opozorilo">Parcela ${esc(iskana)} pokriva približno ${Math.max(1, Math.round(g.pokritost * 100))} % gradbene parcele ${esc(g.ime)}. Številke spodaj veljajo za celo ${esc(g.ime)}, ne le za tvojo parcelo. Za gradnjo potrebuješ pravico graditi tudi na preostalem delu.</p>` : ''}
<dl><div><dt>Površina</dt><dd>${st(g.povrsina)} m²</dd></div>
${/hiša|stavba/.test(g.namen) ? `${i.fz ? `<div><dt>Največ zazidano (FZ ${dec(i.fz.s)})</dt><dd>${st(i.fz.m2)} m²</dd></div>` : ''}
${i.pozidanost ? `<div><dt>Največ pozidano z vsemi objekti (${Math.round(i.pozidanost.s * 100)} %)</dt><dd>${st(i.pozidanost.m2)} m²</dd></div>` : ''}
${i.zelene ? `<div><dt>Najmanj zelenih površin (${Math.round(i.zelene.s * 100)} %)</dt><dd>${st(i.zelene.m2)} m²</dd></div>` : ''}` : ''}
${g.odmik ? `<div><dt>Površina znotraj črte odmika<small>ni dovoljena velikost stavbe</small></dt><dd>${st(i.obmocje)} m²</dd></div>` : ''}
${g.gradbenaMeja ? `<div><dt>Površina znotraj gradbene meje<small>ni dovoljena velikost stavbe</small></dt><dd>${st(i.meja)} m²</dd></div>` : ''}</dl>
${skica(g.geom, g)}
<p class="legenda"><span class="k-gp">gradbena parcela</span>${g.odmik ? '<span class="k-od">črta odmika</span>' : ''}${g.gradbenaMeja ? '<span class="k-od">gradbena meja</span>' : ''}${g.stavba ? '<span class="k-st">stavba z risbe OPPN</span>' : ''}</p>`;
}

const zahtevaHtml = z => `<details class="zahteva"><summary><b>${esc(z.n)}</b>${z.v && z.pregled?.stanje !== 'napacno' ? `<span>${esc(z.v)}</span>` : ''}<small>${esc(clen(z))}</small>${oznaka(z)}</summary>${z.navedki.map(q => `<blockquote>${esc(q)}</blockquote>`).join('')}</details>`;

/* opozorilo, ki imenuje le druge gradbene parcele, za izbrano ni pomembno */
export function opozorilaZa(d, g) {
  const v = o => d.parcele.map(p => p.ime).filter(i => /\d/.test(i) && new RegExp(`(?<![\\w.,])${i}(?!\\w)`).test(o));
  return d.opozorila.filter(o => { const i = v(o); return !g || !i.length || i.includes(g.ime); });
}
const POJMI = [[/\bFZ\b/, 'FZ je delež gradbene parcele, ki ga smejo pokriti stavbe.'], [/\+M\b/, 'K je klet, P pritličje, 1 nadstropje, M mansarda.']];

export function zahteveHtml(d, gp, g, delezAkta, iskana = '') {
  const kratko = d.zahteve.filter(z => z.kratko), pojmi = POJMI.filter(([r]) => kratko.some(z => r.test(z.v))).map(p => p[1]).join(' '), opozorila = opozorilaZa(d, g);
  const skupine = [...new Set(d.zahteve.map(z => z.p))];
  return `<h2>Zahteve: ${esc(d.naziv)}</h2>
<p class="opozorilo">${d.lastno ? 'Te zahteve si prebral s svojim AI in jih ni pregledal strokovnjak.' : d.pregledanih >= d.vseh ? 'Vse podatke je pregledal človek.' : `Podatke je iz odloka in risb povzel AI. Pregledanih je ${d.pregledanih || 0} od ${d.vseh}.`} Velja izvirno besedilo. ${d.lastno ? '' : `<a href="pregled.html?akt=${esc(d.postopek)}">Odpri pregled</a>`}</p>
${delezAkta < .995 ? `<p>Zahteve veljajo le za del parcele v območju OPPN, približno ${Math.round(delezAkta * 100)} %.</p>` : ''}
${g ? parcelaHtml(d, gp, g, iskana) : ''}
${kratko.length && (!g || /hiša|stavba/.test(g.namen)) ? `<h3>Na kratko</h3><div class="kratko">${kratko.map(zahtevaHtml).join('')}</div>${pojmi ? `<p class="opomba">${pojmi}</p>` : ''}` : ''}
<div data-vodi></div>
<h3>Na kaj paziti</h3><ul class="pazi">${opozorila.map(o => `<li>${esc(o)}</li>`).join('')}</ul>
<h3>Vse zahteve</h3>
${skupine.map((s, n) => { const l = d.zahteve.filter(z => z.p === s); return `<details class="skupina"${n ? '' : ' open'}><summary>${esc(s)} <small>${l.length}</small></summary>${l.map(zahtevaHtml).join('')}</details>`; }).join('')}
<h3>Kaj zdaj</h3><ol class="pazi"><li>Na občini${d.obcina ? ' ' + esc(d.obcina) : ''} zahtevaj lokacijsko informacijo${iskana ? ` za parcelo ${esc(iskana)}` : ''}.</li>${opozorila.length ? '<li>Vprašaj o neskladjih iz razdelka Na kaj paziti.</li>' : ''}<li>Z arhitektom preveri izvirni odlok in risbe.</li></ol>
<p class="opomba">Vir: ${esc(d.objava)}${d.idAkta ? `, ID akta ${esc(d.idAkta)}` : ''}. Prikaz je informativen in ne nadomešča lokacijske informacije.</p>`;
}
