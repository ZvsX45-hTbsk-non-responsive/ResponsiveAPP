/* Komunalni vodi ob parceli in njihovi varovalni pasovi. Geometrija je v metrih (EPSG:3794). */
import { poligoni, odprt, vsebuje, meje, vzorec, ploscina } from './geo.js';

export const VRSTE = { vodovod: 'Vodovod', kanalizacija: 'Kanalizacija', elektrika: 'Elektrika', plin: 'Plin', komunikacije: 'Elektronske komunikacije' };
const TEMA = [[/vodovod/i, 'vodovod'], [/kanaliz|odpadn/i, 'kanalizacija'], [/električn/i, 'elektrika'], [/plin/i, 'plin'], [/komunikacij/i, 'komunikacije']];

const crte = g => !g ? [] : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];

/* zapis iz državne evidence → vod; opuščeni vodi in druge teme odpadejo */
export function izEvidence(f) {
  const a = f.properties, vrsta = TEMA.find(([r]) => r.test(a.GJI_TEMATIKE_NAZIV_SL || ''))?.[1];
  if (!vrsta || a.GJI_OPUSCENOSTI_SIFRA === 2 || /^opušč/i.test(a.GJI_OPUSCENOSTI_NAZIV_SL || '')) return null;
  const opis = a.GJI_VRSTE_OBJEKTOV_NAZIV_SL || '';
  if (/razsvetljav/i.test(opis)) return null;                 /* razsvetljava nima pasu, zmotila pa bi pri elektriki */
  const kv = vrsta === 'elektrika' && /([\d,.]+)\s*kV/i.exec(a.GJI_ATR2_NAZIV_SL || ''), t = /do\s+([\d,]+)\s*(cm|m)\b/.exec(a.NATANCNOSTI_DOLOCITVE_POLOZAJA_NAZIV_SL || '');
  return {
    vrsta, vir: 'evidenca', stanje: 'obstoječe', kv: kv ? parseFloat(kv[1].replace(',', '.')) : null,
    lega: /nadzemn/i.test(opis) ? 'nadzemni' : /podzemn/i.test(opis) ? 'podzemni' : null,
    podvrsta: vrsta !== 'plin' ? null : /prenos|magistral/i.test(a.GJI_ATR2_NAZIV_SL || '') ? 'prenos' : /omrežni|priključni|distribuc/i.test(a.GJI_ATR2_NAZIV_SL || '') ? 'distribucija' : null,
    natancnost: t ? parseFloat(t[1].replace(',', '.')) / (t[2] === 'cm' ? 100 : 1) : null, crte: crte(f.geometry),
  };
}
export const zRisbe = v => ({ vrsta: /kanalizacija/.test(v.vrsta) ? 'kanalizacija' : v.vrsta, ime: v.vrsta, vir: 'risba', stanje: v.stanje, kv: null, lega: null, natancnost: null, crte: crte(v.geom) });

/* Kjer je zakon določil pas, velja zakon, sicer občina; brez napetosti, lege ali vrste plinovoda pasu ne ugibamo.
   Ob natančno 1 kV ustrezata dve pravili, vzamemo širšega. */
export function pravilo(vod, pravila, obcina) {
  const l = pravila.filter(p => p.vod === vod.vrsta && (p.objekt ?? 'vod') === 'vod' && (p.vod !== 'plin' || vod.podvrsta && p.id.includes(vod.podvrsta)) && (p.velja === 'drzava' || p.velja === obcina)
    && (p.kvOd == null && p.kvDo == null || vod.kv != null && vod.kv >= (p.kvOd ?? 0) && vod.kv <= (p.kvDo ?? Infinity))
    && (p.lega == null || p.lega === vod.lega));
  return l.sort((a, b) => (b.velja === 'drzava') - (a.velja === 'drzava') || b.sirina - a.sirina)[0] || null;
}

const kv2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
export function doDaljice(t, a, b) {
  const d = kv2(a, b), k = d ? Math.max(0, Math.min(1, ((t[0] - a[0]) * (b[0] - a[0]) + (t[1] - a[1]) * (b[1] - a[1])) / d)) : 0;
  return Math.hypot(t[0] - a[0] - k * (b[0] - a[0]), t[1] - a[1] - k * (b[1] - a[1]));
}
const stran = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const sekata = (a, b, c, d) => stran(a, b, c) * stran(a, b, d) < 0 && stran(c, d, a) * stran(c, d, b) < 0;
const medDaljicama = (a, b, c, d) => sekata(a, b, c, d) ? 0 : Math.min(doDaljice(a, c, d), doDaljice(b, c, d), doDaljice(c, a, b), doDaljice(d, a, b));
const odseki = v => v.crte.flatMap(c => c.slice(1).map((b, i) => [c[i], b]));

/* najkrajša razdalja od roba parcele; 0, če vod parcelo seka ali leži v njej */
export function razdalja(g, vod) {
  let m = Infinity;
  for (const [a, b] of odseki(vod)) {
    if (vsebuje(g, a) || vsebuje(g, b)) return 0;
    for (const p of poligoni(g)) for (const r of p) { const o = odprt(r); for (let i = 0; i < o.length; i++) m = Math.min(m, medDaljicama(a, b, o[i], o[(i + 1) % o.length])); }
  }
  return m;
}

/* za vsako vrsto, vir in pravilo najbližji vod; bližnji šibki vod tako ne skrije daljšega pasu močnejšega */
export function najblizji(g, vodi, pravila = [], obcina = null) {
  const r = {};
  for (const v of vodi) {
    const d = razdalja(g, v), p = pravilo(v, pravila, obcina), k = [v.vrsta, v.vir, v.stanje, p?.id].join('/');
    if (d < Infinity && (!r[k] || d < r[k].d)) r[k] = { vod: v, d, pravilo: p };
  }
  return Object.values(r).sort((a, b) => a.d - b.d);
}

/* površina območja, ki ni v nobenem pasu; ocena z mrežo točk */
export function prosto(obmocje, pasovi, ploscina) {
  const t = vzorec(obmocje, 2500), [x1, y1, x2, y2] = meje(obmocje);
  const o = pasovi.flatMap(p => odseki(p.vod).filter(([a, b]) => Math.max(a[0], b[0]) > x1 - p.sirina && Math.min(a[0], b[0]) < x2 + p.sirina && Math.max(a[1], b[1]) > y1 - p.sirina && Math.min(a[1], b[1]) < y2 + p.sirina).map(([a, b]) => [a, b, p.sirina]));
  return t.length ? ploscina * t.filter(q => !o.some(([a, b, s]) => doDaljice(q, a, b) < s)).length / t.length : 0;
}

/* pas okoli odseka kot mnogokotnik z zaobljenima koncema, za prikaz na karti */
export function obris([a, b], s, n = 8) {
  const k = Math.atan2(b[1] - a[1], b[0] - a[0]), r = [];
  for (const [t, z] of [[b, k - Math.PI / 2], [a, k + Math.PI / 2]]) for (let i = 0; i <= n; i++) r.push([t[0] + s * Math.cos(z + Math.PI * i / n), t[1] + s * Math.sin(z + Math.PI * i / n)]);
  return r;
}
export const obrisi = p => odseki(p.vod).map(o => [obris(o, p.sirina)]);

const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const m = v => (v < 10 ? v.toFixed(1) : String(Math.round(v))).replace('.', ',') + ' m';

/* Obstoječi vodi, pri katerih pas poznamo. */
export const pasoviVodov = (vodi, pravila, obcina) => vodi.filter(v => v.stanje === 'obstoječe').map(v => ({ vod: v, pravilo: pravilo(v, pravila, obcina) })).filter(p => p.pravilo).map(p => ({ ...p, sirina: p.pravilo.sirina }));

/* cilj: { ime, geom, crta? }; evidenca: { vodi, popolno } | null (prevelika parcela) | 'napaka'; risba: podatki z risbe OPPN ali null */
export function vodiHtml({ cilj, evidenca, risba, pasovi, obcina, okolica }) {
  const zr = (risba?.vodi || []).map(zRisbe), ev = evidenca?.vodi || [], pr = pasovi.pravila;
  const vsi = najblizji(cilj.geom, [...ev, ...zr.filter(v => v.stanje === 'obstoječe')], pr, obcina);
  const povedano = new Set(), ucinek = p => povedano.has(p.ucinek) ? '' : (povedano.add(p.ucinek), ' ' + esc(p.ucinek)), prazne = [];
  const pas = ({ vod, d, pravilo: p }) => {
    if (!p) return vod.vir === 'risba' && vod.vrsta === 'elektrika' ? 'Napetost na risbi ni zapisana, zato širine pasu ne določimo.' : vod.vrsta === 'elektrika' ? 'Napetost ali lega voda ni znana, širino pasu preveri pri upravljavcu.' : vod.vrsta === 'plin' ? 'Vrsta plinovoda ni znana, širino pasu preveri pri upravljavcu.' : 'Širina pasu za to občino še ni obdelana.';
    const u = pasovi.viri[p.vir];
    return `Varovalni pas ${String(p.sirina).replace('.', ',')} m na vsako stran osi ${d < p.sirina ? `<b>sega na ${esc(cilj.ime)}</b>.${ucinek(p)}` : d < p.sirina + (vod.natancnost || 0) ? `<b>morda sega na ${esc(cilj.ime)}</b>, ker lega voda ni dovolj natančna.${ucinek(p)}` : `ne sega na ${esc(cilj.ime)}.`} <a href="${esc(u.url)}" target="_blank" rel="noopener" title="${esc(p.navedek)}">${esc(p.vir === 'opn' ? 'OPN ' + p.velja : (/\(([^)]+)\)/.exec(u.naziv) || [])[1] || u.naziv)}, ${esc(p.clen)}. člen</a>.`;
  };
  const vrsta = v => {
    const l = vsi.filter(x => x.vod.vrsta === v), r = [];
    for (const vir of ['risba', 'evidenca']) {
      const n = l.filter(x => x.vod.vir === vir), k = n.filter((x, i) => vir === 'risba' ? !i : !i || x.d < (x.pravilo?.sirina ?? 0) + (x.vod.natancnost || 0));
      for (const x of k) r.push(`<li>${vir === 'risba' ? `Risba ${risba.risba} v OPPN` : 'Državna evidenca'}: ${x.d ? `${m(x.d)} od ${esc(cilj.od)}` : `teče čez ${esc(cilj.ime)}`}${x.vod.kv !== null ? `, ${String(x.vod.kv).replace('.', ',')} kV${x.vod.lega ? ' ' + x.vod.lega : ''}` : ''}. ${pas(x)}${x.vod.natancnost >= 1 ? ` Lega voda je znana na ${m(x.vod.natancnost).replace(',0', '')} natančno.` : ''}</li>`);
      if (!k.length && vir === 'evidenca' && evidenca?.popolno) { if (r.length) r.push(`<li>Državna evidenca: v okolici ${okolica} m od iskane parcele ni vpisan.</li>`); else prazne.push(VRSTE[v].toLowerCase()); }
    }
    return r.length ? `<h4>${VRSTE[v]}</h4><ul class="vodi">${r.join('')}</ul>` : '';
  };
  const novi = [...new Set(zr.filter(v => v.stanje === 'predvideno' && razdalja(cilj.geom, v) === 0).map(v => v.ime))], naprave = [...new Set((risba?.naprave || []).filter(n => n.parcela === cilj.oznaka).map(n => n.vrsta))];
  const p = cilj.crta && pasoviVodov([...ev, ...zr], pr, obcina), vse = cilj.crta && ploscina(cilj.crta), se = cilj.crta && prosto(cilj.crta, p, vse);
  return `<h3>Vodi in varovalni pasovi</h3>
${evidenca === 'napaka' ? '<p class="napaka">Državne evidence vodov ni bilo mogoče naložiti.</p>' : evidenca === null ? '<p>Parcela je prevelika za prikaz vodov iz državne evidence.</p>' : ''}
${Object.keys(VRSTE).map(vrsta).join('')}
${prazne.length ? `<p>V državni evidenci v okolici ${okolica} m od iskane parcele ni: ${prazne.join(', ')}.</p>` : ''}
${cilj.crta && se < vse - 1 ? `<p class="opozorilo">Varovalni pasovi segajo tudi znotraj črte, kjer sme stati stavba. Zunaj pasov ostane približno ${Math.round(se)} m² od ${Math.round(vse)} m². V pasu je gradnja odvisna od pogojev in soglasja upravljavca.</p>` : ''}
${novi.length || naprave.length ? `<p>Na risbi ${risba.risba} so na ${esc(cilj.mestnik)} predvideni: ${esc([...novi, ...naprave].join(', '))}.${naprave.includes('MKČN') ? ' MKČN je mala komunalna čistilna naprava.' : ''}</p>` : ''}
<p class="opomba">Podatki o vodih niso popolni${evidenca && evidenca !== 'napaka' && !evidenca.popolno ? ', v tej okolici jih je preveč za celoten prikaz' : ''}. Vod, ki ga tu ni, lahko vseeno obstaja. ${risba ? 'Vodi z risbe so prebrani samodejno in še niso pregledani. ' : ''}Pred gradnjo zahtevaj podatke in označitev pri upravljavcih.</p>`;
}
