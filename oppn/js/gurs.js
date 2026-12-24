import { KN, PA, KGI } from './nastavitve.js';
import { vsebuje, meje, delez } from './geo.js';
import { izEvidence } from './vodi.js';

export class Napaka extends Error {}
const P = KN.polja, niz = s => `'${String(s).replace(/'/g, "''")}'`;

export function naslov(sloj, dodatno) {
  return (sloj === KGI.sloj ? KGI.wfs : sloj.startsWith('SI.MNVP.PA:') ? PA.wfs : KN.wfs) + '?' + new URLSearchParams({
    service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: sloj,
    outputFormat: 'application/json', srsName: 'EPSG:3794', count: '50', ...dodatno,
  });
}

/* rok 20 s in prekinitev uporabnika; brez AbortSignal.any, ki ga starejši brskalniki nimajo */
export async function zahtevaj(sloj, dodatno, signal, prenesi = fetch) {
  let r, t, potekel = false;
  const k = new AbortController(), prekini = () => k.abort(), ura = setTimeout(() => { potekel = true; k.abort(); }, 20000);
  if (signal?.aborted) k.abort(); else signal?.addEventListener('abort', prekini);
  try {
    r = await prenesi(naslov(sloj, dodatno), { signal: k.signal });
    t = await r.text();
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new Napaka(potekel ? 'Državni strežnik ne odgovarja. Poskusi čez nekaj minut.' : 'Državni strežnik ni dosegljiv. Preveri internetno povezavo.');
  } finally { clearTimeout(ura); signal?.removeEventListener('abort', prekini); }
  if (!r.ok) throw new Napaka(`Državni strežnik je zavrnil zahtevo (${r.status}).`);
  /* GeoServer napako vrne kot XML s stanjem 200 */
  try { const j = JSON.parse(t); if (Array.isArray(j.features)) return j.features; } catch { /* spodaj */ }
  console.error('Nepričakovan odgovor', t.slice(0, 1000));
  throw new Napaka('Državni strežnik je vrnil nepričakovan odgovor.');
}
/* vsi zapisi, katerih okvir seka okvir geometrije */
export async function vOkviru(sloj, geom, signal, prenesi) {
  const STRAN = 200, l = [];
  for (let od = 0; ; od += STRAN) {
    const s = await zahtevaj(sloj, { bbox: meje(geom).map(v => v.toFixed(2)).join(',') + ',EPSG:3794', count: STRAN, startIndex: od, sortBy: 'FEATUREID' }, signal, prenesi);
    l.push(...s);
    if (s.length < STRAN) return l;
  }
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
const brezStresic = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/* »Skofja Loka« najde ŠKOFJA LOKA: strežnik na mestih šumnikov sprejme katerokoli črko, zadetke preverimo tukaj */
export async function koPoImenu(ime, signal) {
  const cist = ime.replace(/[%_]/g, ''), vzor = cist.replace(/[cszčšžćđd]/gi, '_');
  const l = (await zahtevaj(KN.ko, { cql_filter: `${P.koIme} ILIKE ${niz('%' + vzor + '%')}`, propertyName: `${P.ko},${P.koIme}`, count: '500' }, signal)).map(vKo)
    .filter(k => brezStresic(k.ime).includes(brezStresic(cist)));
  const enaki = o => l.filter(k => k.ime.localeCompare(cist, 'sl', { sensitivity: o }) === 0), t = enaki('accent'), b = enaki('base');
  return (t.length ? t : b.length ? b : l).sort(poImenu);
}
export async function imeKo(ko, signal) {
  const [f] = await zahtevaj(KN.ko, { cql_filter: `${P.ko}=${Number(ko)}`, propertyName: `${P.ko},${P.koIme}` }, signal);
  return f ? vKo(f).ime : '';
}

/* Akti, ki dejansko ležijo na parceli. Strežnik izbira le po okvirih, zato presek preverimo tukaj. */
export async function aktiNaParceli(geom, signal) {
  const l = await vOkviru(PA.sloj, geom, signal);
  return l.filter(f => f.geometry && f.properties.STATUS in PA.stanja).map(f => {
    const a = f.properties;
    return {
      postopek: +a.PO_EPL_ID, naziv: String(a.NAZIV_AKTA ?? ''), vrsta: String(a.VRSTAPA_OP ?? '').trim(), podroben: PA.podrobni.includes(+a.VRSTAPA_ID), stanje: PA.stanja[a.STATUS],
      velja: a.DATUM_VEL ? new Date(a.DATUM_VEL) : null, url: String(a.URL ?? '').startsWith(PA.povezava) ? a.URL : null, geom: f.geometry, delez: delez(geom, f.geometry),
    };
  }).filter(a => a.delez > 0).sort((a, b) => (b.velja || 0) - (a.velja || 0));
}

/* vodi v okolici parcele; null, kadar je parcela za strežnik prevelika */
export async function vodiOb(geom, signal) {
  const [x1, y1, x2, y2] = meje(geom), r = KGI.okolica;
  if (Math.max(x2 - x1, y2 - y1) + 2 * r > KGI.najvec) return null;
  const bbox = [x1 - r, y1 - r, x2 + r, y2 + r].map(v => v.toFixed(2)).join(',') + ',EPSG:3794', l = new Map();
  let prejetih = 0, konec = false;
  for (let i = 0; i < KGI.strani && !konec; i++) {
    const s = await zahtevaj(KGI.sloj, { bbox, count: KGI.naenkrat, startIndex: i * KGI.naenkrat }, signal);
    for (const f of s) l.set(f.properties.EID_LINIJA ?? f.id, f);
    prejetih += s.length; konec = s.length < KGI.naenkrat;
  }
  /* brez razvrščanja se zapis lahko ponovi, drug pa izpade; takrat seznama ne štejemo za popolnega */
  return { vodi: [...l.values()].map(izEvidence).filter(Boolean), popolno: konec && l.size === prejetih };
}
