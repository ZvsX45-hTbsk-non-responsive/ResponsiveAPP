import { KN, PA } from './nastavitve.js';
import { vsebuje, meje, vzorec, delez } from './geo.js';

export class Napaka extends Error {}
const P = KN.polja, niz = s => `'${String(s).replace(/'/g, "''")}'`;

export function naslov(sloj, dodatno) {
  return (sloj === PA.sloj ? PA.wfs : KN.wfs) + '?' + new URLSearchParams({
    service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: sloj,
    outputFormat: 'application/json', srsName: 'EPSG:3794', count: '50', ...dodatno,
  });
}

async function zahtevaj(sloj, dodatno, signal) {
  let r, t;
  const rok = AbortSignal.timeout(20000);
  try {
    r = await fetch(naslov(sloj, dodatno), { signal: signal ? AbortSignal.any([signal, rok]) : rok });
    t = await r.text();
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new Napaka(rok.aborted ? 'Državni strežnik ne odgovarja. Poskusi čez nekaj minut.' : 'Državni strežnik ni dosegljiv. Preveri internetno povezavo.');
  }
  if (!r.ok) throw new Napaka(`Državni strežnik je zavrnil zahtevo (${r.status}).`);
  /* GeoServer napako vrne kot XML s stanjem 200 */
  try { const j = JSON.parse(t); if (Array.isArray(j.features)) return j.features; } catch { /* spodaj */ }
  console.error('Nepričakovan odgovor', t.slice(0, 1000));
  throw new Napaka('Državni strežnik je vrnil nepričakovan odgovor.');
}

export function vParcelo(f) {
  const a = f.properties || {}, pov = parseFloat(a[P.povrsina]);
  return { ko: +a[P.ko], st: String(a[P.st] ?? ''), povrsina: Number.isFinite(pov) ? pov : null, eid: a[P.eid] ?? null, geom: f.geometry };
}
const uporabne = l => l.map(vParcelo).filter(p => p.geom);

export const poStevilki = async (ko, st, signal) =>
  uporabne(await zahtevaj(KN.parcele, { cql_filter: `${P.ko}=${Number(ko)} AND ${P.st}=${niz(st)}` }, signal));

/* po delitvi parcele stara številka izgine, osnova pred poševnico pa ostane */
export async function poOsnovi(ko, st, signal) {
  const o = st.split('/')[0];
  const l = uporabne(await zahtevaj(KN.parcele, { cql_filter: `${P.ko}=${Number(ko)} AND (${P.st}=${niz(o)} OR ${P.st} LIKE ${niz(o + '/%')})`, count: '200' }, signal));
  return l.sort((a, b) => a.st.localeCompare(b.st, 'sl', { numeric: true }));
}

/* majhen okvir okrog točke; natančno parcelo izbere preizkus v brskalniku */
export async function naTocki([e, n], signal) {
  const d = 0.5, l = await zahtevaj(KN.parcele, { bbox: [e - d, n - d, e + d, n + d].map(v => v.toFixed(2)).join(',') + ',EPSG:3794' }, signal);
  return uporabne(l).filter(p => vsebuje(p.geom, [e, n]));
}

const vKo = f => ({ ko: +f.properties[P.ko], ime: String(f.properties[P.koIme] ?? '') });
const poImenu = (a, b) => a.ime.localeCompare(b.ime, 'sl');
export async function koPoImenu(ime, signal) {
  const cist = ime.replace(/[%_]/g, '');
  const l = (await zahtevaj(KN.ko, { cql_filter: `${P.koIme} ILIKE ${niz('%' + cist + '%')}`, propertyName: `${P.ko},${P.koIme}` }, signal)).map(vKo);
  const tocni = l.filter(k => k.ime.localeCompare(ime, 'sl', { sensitivity: 'accent' }) === 0);
  return (tocni.length ? tocni : l).sort(poImenu);
}
export async function imeKo(ko, signal) {
  const [f] = await zahtevaj(KN.ko, { cql_filter: `${P.ko}=${Number(ko)}`, propertyName: `${P.ko},${P.koIme}` }, signal);
  return f ? vKo(f).ime : '';
}

/* Akti, ki dejansko ležijo na parceli. Strežnik izbira le po okvirih, zato presek preverimo tukaj. */
export async function aktiNaParceli(geom, signal) {
  const STRAN = 200, l = [];
  for (let od = 0; ; od += STRAN) {
    const s = await zahtevaj(PA.sloj, { bbox: meje(geom).map(v => v.toFixed(2)).join(',') + ',EPSG:3794', count: STRAN, startIndex: od, sortBy: 'FEATUREID' }, signal);
    l.push(...s);
    if (s.length < STRAN) break;
  }
  const t = vzorec(geom);
  return l.filter(f => f.geometry && f.properties.STATUS in PA.stanja).map(f => {
    const a = f.properties;
    return {
      postopek: +a.PO_EPL_ID, naziv: String(a.NAZIV_AKTA ?? ''), vrsta: String(a.VRSTAPA_OP ?? '').trim(), podroben: PA.podrobni.includes(+a.VRSTAPA_ID), stanje: PA.stanja[a.STATUS],
      velja: a.DATUM_VEL ? new Date(a.DATUM_VEL) : null, url: String(a.URL ?? '').startsWith(PA.povezava) ? a.URL : null, geom: f.geometry, delez: delez(t, f.geometry),
    };
  }).filter(a => a.delez > 0).sort((a, b) => (b.velja || 0) - (a.velja || 0));
}
