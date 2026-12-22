'use strict';
/* ================================================================ namigi na pravih gumbih
   Vsaka stran ima svoje kratke namige; pokažejo se, ko jo uporabnik prvič odpre. Vodič sam nikoli ne odpre ali klikne ničesar.
   Dotik označenega gumba = gumb naredi svoje, na novi strani se pokaže njen namig. Dotik drugam = namigov na tej strani ni več.
   CFG.vod = { <id namiga>: 1, vse: 1 } → že videno. Znova: Nastavitve → Kratka navodila. */
const vodSez = () => S.proj && $('#app .pgtop') && S.pgView !== 'map';
const NAMIGI = [
  { id: 'n_uvoz', str: 'domov', ko: () => !S.proj && !S.projects.length, c: '.fileb', n: 'Uvozi projekt', t: 'Odpre izbiro datoteke. Izberi zip.' },
  { id: 'n_filter', str: 'seznami', ko: () => vodSez() && (S.pgKind || 'sez') === 'sez', c: '.pgf', n: 'Filter', t: 'Prikaže samo izbrane cone, stanja ali datume.' },
  { id: 'n_tloris', str: 'seznami', ko: () => vodSez() && (S.pgKind || 'sez') === 'sez', c: '.pgtop .ic2 button:last-child', n: 'Prikaz na tlorisu', t: 'Pokaže cone na tlorisu.' },
  { id: 'n_opravila', str: 'seznami', ko: () => vodSez() && (S.pgKind || 'sez') === 'sez', c: '.pgtop .seg:not(.ic2) button:last-child', n: 'Opravila', t: 'Vsa opravila projekta na enem mestu.' },
  { id: 'n_zobnik', str: 'seznami', ko: () => vodSez() && (S.pgKind || 'sez') === 'sez', c: 'header .gear', n: 'Izvoz projekta', t: 'Izvoz zipa je pod zobnikom, Varnostna kopija.' },
  { id: 'n_prostor', str: 'tloris', ko: () => S.proj && $('#app .pgtop') && S.pgView === 'map' && (S.pgKind || 'sez') === 'sez', c: '.tlz polygon.st', n: 'Cona', t: 'Tapni cono in pokažejo se njeni seznami.' },
  { id: 'n_pika', str: 'tlorisopr', ko: () => S.proj && $('#app .pgtop') && S.pgView === 'map' && S.pgKind === 'opr', c: '.tld:not(.dim)', n: 'Opravilo', t: 'Tapni piko in pokažejo se opravila na tem mestu.' },
  { id: 'n_nov', str: 'seznami', ko: () => vodSez() && (S.pgKind || 'sez') === 'sez' && S.proj.cone.length && !zaklenjen(), c: '.bar .btn.pri', n: 'Nov seznam', t: 'Izbereš cono in začneš pregled.' },
  { id: 'n_ocena', str: 'pregled', ko: () => S.preg && !closed(), c: '.item .seg.yn', n: 'Ocena točke', t: 'Izberi ustrezno ali neustrezno. Pri neustrezno se odpre novo opravilo.' },
  { id: 'n_lega', str: 'opravilo', ko: () => napOdprt() && S.napNew, c: '#pzone', n: 'Lokacija', t: 'Tapni mesto na tlorisu. Brez fotografije in lokacije se novo opravilo ne shrani.' },
  { id: 'n_opravilo', str: 'opravila', ko: () => vodSez() && S.pgKind === 'opr', c: '.orow', n: 'Opravilo', t: 'Odpre opis, fotografije in komentarje.' },
  { id: 'n_komentar', str: 'opravilo', ko: () => S.proj && S.nap && !S.napNew, c: '#komO', n: 'Komentar', t: 'Napiši komentar, lahko dodaš sliko.' },
  { id: 'n_kopija', str: 'nastavitve', ko: () => S.proj, c: '[onclick="renderProj(\'projekt\')"]', zad: 1, n: 'Varnostna kopija', t: 'Tukaj je izvoz projekta.' },
  { id: 'n_izvoz', str: 'izvoz', ko: () => S.proj, c: '[onclick="exportZip()"].nrow', n: 'Izvozi projekt', t: 'Naredi zip za sodelavca ali varnostno kopijo.' }
];
let VOD = null;
const vodVidno = s => { const e = $(s); return !!e && getComputedStyle(e).display !== 'none'; };
const vodZaprto = () => vodVidno('#dlg') || vodVidno('#load') || vodVidno('#ov');
const vodVideno = L => { CFG.vod = Object.assign({}, CFG.vod); L.forEach(id => { CFG.vod[id] = 1; }); saveCfg(); };
function vodCilj(k) {
  if (!k.ko()) return null;
  const L = [...document.querySelectorAll('#app ' + k.c)].filter(e => e.getClientRects().length); return (k.zad ? L[L.length - 1] : L[0]) || null;
}
function vodSkrij() { if (!VOD) return; cancelAnimationFrame(VOD.raf); VOD.el.remove(); removeEventListener('keydown', VOD.esc); removeEventListener('click', VOD.klik, true); VOD = null; }
const vodStran = str => vodVideno(NAMIGI.filter(k => k.str === str).map(k => k.id));
/* prvi še nevideni namig, katerega gumb je na trenutni strani */
function vodPoglej() {
  if (VOD || !osebaOk() || (CFG.vod || {}).vse || vodZaprto()) return;
  const k = NAMIGI.find(k => !(CFG.vod || {})[k.id] && vodCilj(k)); if (k) vodPokazi(k);
}
function vodPokazi(k) {
  const el = document.createElement('div'), c = vodCilj(k), se = NAMIGI.some(q => q !== k && q.str === k.str && !(CFG.vod || {})[q.id] && vodCilj(q));
  el.id = 'vod'; el.innerHTML = `<i></i><i></i><i></i><i></i><b class="vr"></b><div class="vb" role="dialog" aria-live="polite"><b>${k.n}</b><p>${tp(k.t)}</p><div><button class="vp">Ne kaži več</button><button class="btn pri vn">${se ? 'Naprej' : 'V redu'}</button></div></div>`;
  const naprej = () => { vodVideno([k.id]); vodSkrij(); vodPoglej(); }, stran = () => { vodStran(k.str); vodSkrij(); };
  VOD = { k, el, cilj: c, esc: e => { if (e.key === 'Escape' && !vodVidno('#dlg')) stran(); },
    klik: e => { if (!VOD || el.contains(e.target)) return; vodVideno([k.id]); vodSkrij(); } };   /* tapnjen označeni gumb: naredi svoje, namig izgine */
  addEventListener('keydown', VOD.esc); addEventListener('click', VOD.klik, true);
  document.body.appendChild(el);
  el.querySelectorAll('i').forEach(i => { i.onclick = stran; });
  el.querySelector('.vp').onclick = () => { vodVideno(['vse']); vodSkrij(); }; el.querySelector('.vn').onclick = naprej;
  const r = c.getBoundingClientRect(); if (!c.closest('header') && !c.closest('.bar') && (r.top < 70 || r.bottom > innerHeight - 190)) c.scrollIntoView({ block: 'center' });
  const zanka = () => { if (!VOD || VOD.el !== el) return; vodRisi(); if (VOD) VOD.raf = requestAnimationFrame(zanka); }; zanka();
  if (VOD) el.querySelector('.vn').focus({ preventScroll: true });
}
/* zaslon se lahko medtem na novo izriše: gumb najdi vedno znova; če ga ni več, namig izgine in se pokaže drugič */
function vodRisi() {
  const V = VOD; if (vodZaprto()) { V.el.hidden = true; return; }
  const c = vodCilj(V.k); if (!c) return vodSkrij(); V.el.hidden = false;
  const r = c.getBoundingClientRect(), W = innerWidth, H = innerHeight, m = r.width < 20 ? 14 : 5, x0 = Math.max(3, r.left - m), y0 = Math.max(3, r.top - m), x1 = Math.min(W - 3, r.right + m), y1 = Math.min(H - 3, r.bottom + m);
  const kl = [x0, y0, x1, y1, W, H].map(Math.round).join(); if (kl === V.kl) return; V.kl = kl;
  const T = V.el.querySelectorAll('i'), pos = (e, l, t, w, h) => { e.style.cssText = `left:${l}px;top:${t}px;width:${Math.max(0, w)}px;height:${Math.max(0, h)}px`; };
  pos(T[0], 0, 0, W, y0); pos(T[1], 0, y1, W, H - y1); pos(T[2], 0, y0, x0, y1 - y0); pos(T[3], x1, y0, W - x1, y1 - y0); pos(V.el.querySelector('.vr'), x0, y0, x1 - x0, y1 - y0);
  const b = V.el.querySelector('.vb'), bw = Math.min(330, W - 24); b.style.width = bw + 'px'; const bh = b.offsetHeight, pod = H - y1 >= bh + 20;
  b.style.left = Math.max(12, Math.min(W - bw - 12, (x0 + x1) / 2 - bw / 2)) + 'px'; b.style.top = (pod ? y1 + 14 : Math.max(12, y0 - bh - 14)) + 'px';
}
/* Nastavitve → Kratka navodila */
function vodZnova() { CFG.vod = {}; saveCfg(); if (S.proj) { S.pgKind = 'sez'; S.pgView = 'list'; renderProj('pregledi'); } else renderHome(); }
/* po vsakem izrisu strani in po zaprtju okna */
(() => {
  const rn = window.render; let t = null; const kmalu = () => { if ((CFG.vod || {}).vse) return; clearTimeout(t); t = setTimeout(() => { if (vodZaprto()) kmalu(); else vodPoglej(); }, 350); };
  window.render = html => { rn(html); kmalu(); };
})();
