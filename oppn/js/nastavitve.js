/* Vse, kar je odvisno od zunanjih storitev, je tukaj. */
export const EPSG3794 = '+proj=tmerc +lat_0=0 +lon_0=15 +k=0.9999 +x_0=500000 +y_0=-5000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs';

export const KN = {
  wfs: 'https://ipi.eprostor.gov.si/wfs-si-gurs-kn/wfs',
  parcele: 'SI.GURS.KN:PARCELE',
  ko: 'SI.GURS.KN:KATASTRSKE_OBCINE',
  polja: { ko: 'KO_ID', st: 'ST_PARCELE', povrsina: 'POVRSINA', eid: 'EID', koIme: 'NAZIV' },
};

/* Zbirka prostorskih aktov (MNVP): območja aktov iz zaključenih postopkov */
export const PA = {
  wfs: 'https://ipi.eprostor.gov.si/wfs-si-mnvp-pa/wfs',
  sloj: 'SI.MNVP.PA:OBM_PA_ZAKLJUCENI',
  /* OPPN in njegovi predhodniki: UN obnove, LN, UN, ZN, OLN */
  podrobni: [8, 17, 19, 20, 21, 22],
  stanja: { VELJAVEN: '', NEVELJAVEN_SE_UPORABLJA: 'neveljaven, a se še uporablja' },
  povezava: 'https://pis.eprostor.gov.si/',
};

/* Zbirni kataster gospodarske infrastrukture. Strežnik zavrne velika območja, razvrščanje in več kot 200 zapisov naenkrat. */
export const KGI = { wfs: 'https://ipi.eprostor.gov.si/wfs-si-gurs-kgi/wfs', sloj: 'SI.GURS.KGI:LINIJE', okolica: 70, najvec: 500, naenkrat: 200, strani: 3 };

export const PODLAGE = {
  karta: { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', vir: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' },
  ortofoto: { wms: 'https://ipi.eprostor.gov.si/wms-si-gurs-dts/ows', sloji: 'SI.GURS.ZPDZ:DOF025_3857' },
};
/* meje in številke parcel; pri manjšem merilu bi bila slika prenatrpana */
export const MEJE = { wms: 'https://ipi.eprostor.gov.si/wms-si-gurs-kn/ows', sloji: 'SI.GURS.KN:PARCELE,SI.GURS.KN:PARCELE', slogi: 'nep_kn_parcele,nep_kn_parcele_lbl', odPovecave: 16 };

/* GURS zahteva navedbo vira, vrste podatka in datuma (CC BY 4.0) */
export const VIR_GURS = `Geodetska uprava Republike Slovenije, Kataster nepremičnin, Zbirni kataster gospodarske infrastrukture in ortofoto; Ministrstvo za naravne vire in prostor, Zbirka prostorskih aktov; ${new Date().toLocaleDateString('sl-SI')}`;

/* OPPN z obdelanimi zahtevami: številka postopka v PIS → datoteki */
export const ZAHTEVE = {
  264419: { podatki: 'podatki/selo.json', pregled: 'podatki/selo-pregled.json', vodi: 'podatki/selo-vodi.json' },
  260684: { podatki: 'podatki/rupnik.json', pregled: 'podatki/rupnik-pregled.json' },
};
export const PASOVI = 'podatki/pasovi.json';
