/* Namenska raba po občinskem prostorskem načrtu (OPN) na parceli. Geometrija je v metrih (EPSG:3794). */
import { vzorec, vsebuje } from './geo.js';
import { vOkviru } from './gurs.js';

/* prazno polje je v zbirki zapisano kot presledek */
const niz = v => String(v ?? '').trim();

/* podrobna oznaka je v zbirki pripona (SS + cv = SScv); če je že cela, je ne podvojimo */
function oznaka(a) {
  const o = niz(a.NRP_OZN), d = niz(a.NRP_DOZN);
  return d.startsWith(o) ? d || o : o + d;
}
function datum(v) { const d = v ? new Date(v) : null; return d && !isNaN(d) ? d : null; }
const predviden = v => ({ DA: true, NE: false })[niz(v).toUpperCase()] ?? null;

/* Na vsaki točki parcele šteje le najnovejši že veljavni akt: starejša različica ostane tam, kjer je novejša ne pokriva. */
export function izZapisov(zapisi, geom, danes = new Date()) {
  const kosi = zapisi.filter(f => f.geometry && f.properties).map(({ properties: a, geometry }) => ({
    oznaka: oznaka(a), opis: niz(a.NRP_OPIS), eup: niz(a.EUP_OZN), oppnPredviden: predviden(a.OPPN_P),
    akt: niz(a.NAZIV_PA), velja: datum(a.DATUM_VEL), postopek: +a.PO_EPL_ID || 0, geometry,
  })).filter(k => k.oznaka && !(k.velja > danes)).sort((a, b) => (b.velja || 0) - (a.velja || 0) || b.postopek - a.postopek);
  const tocke = vzorec(geom), r = new Map();
  for (const t of tocke) {
    const tu = kosi.filter(k => vsebuje(k.geometry, t)), steti = new Set();
    for (const k of tu) {
      if (k.postopek !== tu[0].postopek) break;
      const kljuc = k.oznaka + '\n' + k.eup;
      let z = r.get(kljuc);
      if (!z) r.set(kljuc, z = { n: 0, kosi: new Set() });
      z.kosi.add(k);
      if (!steti.has(kljuc)) { steti.add(kljuc); z.n++; }
    }
  }
  return [...r.values()].map(({ n, kosi: s }) => {
    /* opis in akt vzamemo iz najnovejšega zapisa */
    const l = [...s].sort((a, b) => kosi.indexOf(a) - kosi.indexOf(b)), { oznaka, opis, eup, akt, velja } = l[0];
    return { oznaka, opis, eup, oppnPredviden: l.some(k => k.oppnPredviden) ? true : l.some(k => k.oppnPredviden === null) ? null : false, akt, velja, delez: n / tocke.length };
  }).sort((a, b) => b.delez - a.delez);
}

/* Prazen seznam pomeni, da v zbirki za parcelo ni veljavnega OPN v digitalni obliki, ne da rabe ni. */
export const rabaNaParceli = async (geom, signal, prenesi) => izZapisov(await vOkviru('SI.MNVP.PA:NRP_OPN', geom, signal, prenesi), geom);

const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
/* K1, K2 in G… so kmetijska in gozdna zemljišča */
const nestavbna = o => /^(K[12]|G)/.test(o);
export function rabaHtml(l) {
  if (!l.length) return '<p>V državni zbirki za to parcelo ni namenske rabe. Preveri pri občini.</p>';
  const v = l.filter(r => r.delez >= .01), n = v.filter(r => nestavbna(r.oznaka)).reduce((a, r) => a + r.delez, 0);
  return `<dl>${v.map(r => `<div><dt>${esc(r.oznaka)}${r.opis ? `<small>${esc(r.opis)}</small>` : ''}</dt><dd>${Math.round(r.delez * 100)} %${r.eup ? `<small>enota ${esc(r.eup)}</small>` : ''}</dd></div>`).join('')}</dl>
${n ? `<p class="opozorilo">${n > .99 ? 'Parcela' : `Približno ${Math.round(n * 100)} % parcele`} je v načrtu občine kmetijsko ali gozdno zemljišče. Tam gradnja stavb praviloma ni dovoljena.</p>` : ''}`;
}
