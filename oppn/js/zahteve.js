import { ZAHTEVE } from './nastavitve.js';
import { uporabi, zdruzi, beriLokalno, izDatoteke } from './pregled.js';
import { ploscina, skica } from './geo.js';

const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const st = v => Math.round(v).toLocaleString('sl-SI');

export async function zahteveZa(postopek, signal) {
  const v = ZAHTEVE[postopek];
  if (!v) return null;
  const [a, b] = await Promise.all([v.podatki, v.pregled].map(async u => { const r = await fetch(u, { signal }); if (!r.ok) throw new Error(u + ' ' + r.status); return r.text(); }));
  const d = JSON.parse(a);
  return uporabi(d, zdruzi(izDatoteke(b, d.idAkta), beriLokalno(d.idAkta)));
}

const oznaka = z => !z.pregled ? '' : z.pregled.stanje === 'napacno' ? '<em class="napaka">Povzetek je napačen, velja navedek</em>'
  : `<em>✓ ${z.pregled.stanje === 'popravljeno' ? 'Popravljeno' : 'Pregledano'}: ${esc(z.pregled.kdo)}, ${new Date(z.pregled.cas).toLocaleDateString('sl-SI')}</em>`;
const clen = z => `${z.c}. člen${z.o.length ? ', ' + z.o.join('., ') + '. odstavek' : ''}`;

export const izracun = (d, g) => {
  const fz = d.zahteve.find(z => z.prikaz === 'fz');
  return { zazidano: d.fzVelja !== false && fz && g.povrsina * fz.stevilo, obmocje: g.odmik && ploscina(g.odmik.geom) };
};

function parcelaHtml(d, gp, g) {
  const i = izracun(d, g), pct = x => x.delez < .01 ? 'manj kot 1 %' : Math.round(x.delez * 100) + ' %';
  return `<p>Iskana parcela sega v ${gp.length === 1 ? 'to gradbeno parcelo' : 'te gradbene parcele'} OPPN:</p>
<div class="gp">${gp.map((x, n) => `<button class="gumb" data-gp="${n}" aria-pressed="${x === g}">${esc(x.ime)}<small>${pct(x)} parcele</small></button>`).join('')}</div>
<h3>Gradbena parcela ${esc(g.ime)}, ${esc(g.namen)}</h3>${g.pregled?.stanje === 'napacno' ? `<p class="napaka">Pregledovalec je to parcelo označil kot napačno: ${esc(g.pregled.opomba || '')}</p>` : ''}
<dl><div><dt>Površina</dt><dd>${st(g.povrsina)} m²</dd></div>
${i.zazidano && g.namen.match(/hiša|stavba/) ? `<div><dt>Največ zazidano (FZ 0,3)</dt><dd>${st(i.zazidano)} m²</dd></div>` : ''}
${g.odmik ? `<div><dt>Območje znotraj odmika 4,0 m</dt><dd>${st(i.obmocje)} m²</dd></div>` : ''}</dl>
${skica(g.geom, g)}
<p class="legenda"><span class="k-gp">gradbena parcela</span>${g.odmik ? '<span class="k-od">odmik 4,0 m</span>' : ''}${g.stavba ? '<span class="k-st">stavba z risbe OPPN</span>' : ''}</p>`;
}

export function zahteveHtml(d, gp, g, delezAkta) {
  const skupine = [...new Set(d.zahteve.map(z => z.p))];
  return `<h2>Zahteve: ${esc(d.naziv)}</h2>
<p class="opozorilo">${d.pregledanih >= d.vseh ? 'Vse podatke je pregledal človek.' : `Podatke je iz odloka in risb povzel AI. Pregledanih je ${d.pregledanih || 0} od ${d.vseh}.`} Velja izvirno besedilo. <a href="pregled.html?akt=${esc(d.postopek)}">Odpri pregled</a></p>
${delezAkta < .995 ? `<p>Zahteve veljajo le za del parcele v območju OPPN, približno ${Math.round(delezAkta * 100)} %.</p>` : ''}
${g ? parcelaHtml(d, gp, g) : ''}
<h3>Na kaj paziti</h3><ul class="pazi">${d.opozorila.map(o => `<li>${esc(o)}</li>`).join('')}</ul>
<h3>Vse zahteve</h3>
${skupine.map((s, n) => { const l = d.zahteve.filter(z => z.p === s); return `<details class="skupina"${n ? '' : ' open'}><summary>${esc(s)} <small>${l.length}</small></summary>${l.map(z => `<details class="zahteva"><summary><b>${esc(z.n)}</b>${z.v && z.pregled?.stanje !== 'napacno' ? `<span>${esc(z.v)}</span>` : ''}<small>${esc(clen(z))}</small>${oznaka(z)}</summary>${z.navedki.map(q => `<blockquote>${esc(q)}</blockquote>`).join('')}</details>`).join('')}</details>`; }).join('')}
<p class="opomba">Vir: ${esc(d.objava)}, ID akta ${esc(d.idAkta)}. Prikaz je informativen in ne nadomešča lokacijske informacije.</p>`;
}
