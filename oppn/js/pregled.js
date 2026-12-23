/* Strokovni pregled: kaj je potrjeno, kdo in kdaj. Zapis velja le za vsebino, ki jo je pregledovalec videl. */
export const STANJA = { potrjeno: 'Potrjeno', popravljeno: 'Popravljeno', napacno: 'Napačno' };

function odtis(o) {
  let h = 0x811c9dc5;
  for (const c of JSON.stringify(o)) h = Math.imul(h ^ c.codePointAt(0), 0x01000193) >>> 0;
  return h.toString(16);
}

/* vse, kar je treba pregledati: zahteve, gradbene parcele z risbe in opozorila */
export const postavke = d => [
  ...d.zahteve.map(z => ({ vrsta: 'zahteva', kljuc: `z/${z.c}/${z.o.join('+')}/${z.n}`, odtis: odtis([z.v, z.navedki, z.stevilo ?? null]), z })),
  ...d.parcele.map(p => ({ vrsta: 'parcela', kljuc: 'p/' + p.ime, odtis: odtis([p.namen, p.povrsina, p.geom, p.stavba ?? null, p.gradbenaMeja ?? null]), p })),
  ...d.opozorila.map(o => ({ vrsta: 'opozorilo', kljuc: 'o/' + odtis(o), odtis: odtis(o), o })),
];

export const zapisZa = (x, zapisi) => { const z = zapisi[x.kljuc]; return z && z.odtis === x.odtis && Object.hasOwn(STANJA, z.stanje) ? z : null; };

/* novejši zapis prevlada */
export function zdruzi(a, b) {
  const r = { ...a };
  for (const [k, z] of Object.entries(b)) if (!r[k] || String(z.cas) > String(r[k].cas)) r[k] = z;
  return r;
}

/* podatki z upoštevanim pregledom; izvirnika ne spreminja */
export function uporabi(d, zapisi) {
  const l = postavke(d), m = new Map(l.map(x => [x.z || x.p || x.o, zapisZa(x, zapisi)]));
  const zahteve = d.zahteve.map(z => { const r = m.get(z); return { ...z, v: r?.stanje === 'popravljeno' ? r.v : z.v, pregled: r }; });
  /* iz popravljenega ali napačnega pravila ne računamo s staro številko */
  const velja = p => zahteve.filter(z => z.prikaz === p).every(z => !z.pregled || z.pregled.stanje === 'potrjeno');
  const crte = ['odmik', 'gradbenaMeja'].filter(k => !velja(k));
  return {
    ...d, zahteve,
    parcele: d.parcele.map(p => { const o = { ...p, pregled: m.get(p) }; for (const k of crte) delete o[k]; return o; }),
    opozorila: d.opozorila.map(o => { const r = m.get(o); return r?.stanje === 'napacno' ? null : r?.stanje === 'popravljeno' ? r.v : o; }).filter(Boolean),
    neveljavna: ['fz', 'pozidanost', 'zelene'].filter(k => !velja(k)), pregledanih: l.filter(x => zapisZa(x, zapisi)).length, vseh: l.length,
  };
}

const hramba = id => 'oppn-pregled-' + id;
export function beriLokalno(id) {
  try { const z = JSON.parse(localStorage.getItem(hramba(id)) || '{}'); return z && typeof z === 'object' && !Array.isArray(z) ? z : {}; } catch { return {}; }
}
export const pisiLokalno = (id, zapisi) => localStorage.setItem(hramba(id), JSON.stringify(zapisi));

/* datoteka pride od zunaj: sprejmemo le znane oblike */
export function izDatoteke(besedilo, idAkta) {
  const j = JSON.parse(besedilo);
  if (j?.idAkta !== idAkta || typeof j.zapisi !== 'object' || !j.zapisi) throw new Error('To ni pregled tega OPPN.');
  return Object.fromEntries(Object.entries(j.zapisi).filter(([, z]) => z && (z.stanje === 'razveljavljeno' || Object.hasOwn(STANJA, z.stanje)) && typeof z.odtis === 'string' && typeof z.kdo === 'string' && !isNaN(Date.parse(z.cas)) && (z.stanje !== 'popravljeno' || (typeof z.v === 'string' && z.v.trim())))
    .map(([k, z]) => [k, { stanje: z.stanje, odtis: z.odtis, kdo: z.kdo, cas: z.cas, ...(z.v ? { v: String(z.v) } : {}), ...(z.opomba ? { opomba: String(z.opomba) } : {}) }]));
}
