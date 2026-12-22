'use strict';
/* ================================================================ vodič po pravih gumbih
   Pokaže se samo prvič: na začetnem zaslonu (uvoz) in v prvem odprtem projektu (iskanje, tloris, komentar, izvoz).
   Obkroži dejanski gumb; ostalo je medtem zatemnjeno in ne reagira. CFG.vod = { uvoz: 1, projekt: 1 } → že pokazano.
   Znova: Nastavitve → Kratka navodila. */
const VOD_KORAKI = {
  uvoz: [
    { c: '.fileb', n: 'Uvozi projekt', t: 'Tapni tukaj in izberi zip datoteko. Ne razpakiraj je. Če projekt že imaš, izberi »Združi«.' }
  ],
  projekt: [
    { c: '.srch', n: 'Iskanje', t: 'Vpiši npr. številko stanovanja.' },
    { c: '.pgf', n: 'Filter', t: 'Pokaži samo izbrano cono, predlogo, stanje, datum ali avtorja.' },
    { c: '.pgtop .ic2 button:last-child', n: 'Tloris', t: 'Tapni ikono zemljevida za prikaz na tlorisu.', tap: 1 },
    { c: '.pgtop .ic2 button:first-child', n: 'Nazaj na seznam', t: 'Na tlorisu izbereš nadstropje in tapneš prostor. Nazaj greš z ikono treh črt. Tapni jo.', tap: 1 },
    { c: '.pgtop .seg:not(.ic2) button:last-child', n: 'Opravila', t: 'Tukaj so vse pomanjkljivosti. Tapni.', tap: 1, ce: 'opr' },
    { c: '.orow', n: 'Odpri opravilo', t: 'Tapni prvo opravilo.', tap: 1, ce: 'opr' },
    { c: '#komO', n: 'Dodaj komentar', t: 'Izberi vlogo, napiši komentar, po želji dodaj sliko in tapni »Oddaj«. Zdaj ti ni treba ničesar vpisati.', ce: 'opr' },
    { c: 'header .x', n: 'Zapri', t: 'Opravilo zapreš s križcem. Tapni ga.', tap: 1, ce: 'opr' },
    { c: 'header .gear', n: 'Nastavitve projekta', t: 'Izvoz zipa je pod zobnikom. Tapni ga.', tap: 1 },
    { c: '[onclick="renderProj(\'projekt\')"]:not([data-x])', zad: 1, n: 'Varnostna kopija', t: 'Tapni.', tap: 1 },
    { c: '[onclick="exportZip()"].nrow', n: 'Izvozi projekt', t: 'S tem gumbom narediš zip in ga pošlješ sodelavcu. Izbereš lahko zaklep z geslom. Podatki so samo na tej napravi, zato izvažaj redno.' }
  ]
};
let VOD = null;
const vodVidno = s => { const e = $(s); return !!e && getComputedStyle(e).display !== 'none'; };
function vodKonec(del) {
  if (!VOD) return; cancelAnimationFrame(VOD.raf); VOD.el.remove(); removeEventListener('keydown', VOD.esc);
  CFG.vod = Object.assign({}, CFG.vod, { [VOD.del]: 1 }); saveCfg(); VOD = null;
}
async function vodZacni(del) {
  if (VOD) return;
  const imaOpr = del === 'projekt' && S.proj && (await pregledi(S.proj.id)).some(r => r.opombe.length);
  if (VOD) return;
  const L = VOD_KORAKI[del].filter(k => k.ce !== 'opr' || imaOpr), el = document.createElement('div');
  el.id = 'vod'; el.innerHTML = '<i></i><i></i><i></i><i></i><b class="vr"></b><div class="vb" role="dialog" aria-live="polite"></div>'; el.hidden = true; document.body.appendChild(el);
  VOD = { del, L, i: -1, el, cilj: null, od: 0, esc: e => { if (e.key === 'Escape' && !vodVidno('#dlg')) vodKonec(); } };
  addEventListener('keydown', VOD.esc); vodKorak(0);
  const zanka = () => { if (!VOD) return; vodRisi(); if (VOD) VOD.raf = requestAnimationFrame(zanka); }; zanka();
}
function vodKorak(i) {
  const V = VOD; if (!V) return; if (i >= V.L.length) return vodKonec();
  V.i = i; V.cilj = null; V.od = performance.now(); V.el.hidden = true;
}
/* vsak posnetek zaslona: najdi pravi gumb (zaslon se lahko medtem na novo izriše) in ga obkroži */
function vodRisi() {
  const V = VOD, k = V.L[V.i];
  if (vodVidno('#dlg') || vodVidno('#load') || vodVidno('#ov')) { V.el.hidden = true; V.od = performance.now(); return; }
  const vsi = [...document.querySelectorAll('#app ' + k.c.split(', ').join(', #app '))].filter(e => e.offsetParent !== null || e.getClientRects().length), c = k.zad ? vsi[vsi.length - 1] : vsi[0];
  if (!c) { V.el.hidden = true; if (performance.now() - V.od > 5000) vodKorak(V.i + 1); return; }   /* gumba na tem zaslonu ni: naslednji korak */
  if (c !== V.cilj) {
    V.cilj = c; const zad = V.i === V.L.length - 1, i = V.i, b = V.el.querySelector('.vb');
    b.innerHTML = `<b>${k.n}</b><p>${k.t}</p><div>${V.L.length > 1 ? `<small>${i + 1} od ${V.L.length}</small>` : ''}${zad ? '' : '<button class="vp">Preskoči</button>'}<button class="btn pri vn">${zad ? 'Razumem' : 'Naprej'}</button></div>`;
    const p = b.querySelector('.vp'); if (p) p.onclick = () => vodKonec();
    b.querySelector('.vn').onclick = () => { if (k.tap && V.cilj && V.cilj.isConnected) V.cilj.click(); else vodKorak(i + 1); };
    c.addEventListener('click', () => { if (VOD === V && V.i === i && (k.tap || V.del === 'uvoz')) vodKorak(i + 1); }, { once: true });
    const r = c.getBoundingClientRect(), g = c.closest('header') || c.closest('.bar'); if (!g && (r.top < 70 || r.bottom > innerHeight - 190)) c.scrollIntoView({ block: 'center' });
    b.querySelector('.vn').focus({ preventScroll: true });
  }
  const r = c.getBoundingClientRect(), W = innerWidth, H = innerHeight, m = 5, x0 = Math.max(3, r.left - m), y0 = Math.max(3, r.top - m), x1 = Math.min(W - 3, r.right + m), y1 = Math.min(H - 3, r.bottom + m);
  const kl = [x0, y0, x1, y1, W, H].map(Math.round).join(); V.el.hidden = false; if (kl === V.kl && V.klC === c) return; V.kl = kl; V.klC = c;
  const T = V.el.querySelectorAll('i'), pos = (e, l, t, w, h) => { e.style.cssText = `left:${l}px;top:${t}px;width:${Math.max(0, w)}px;height:${Math.max(0, h)}px`; };
  pos(T[0], 0, 0, W, y0); pos(T[1], 0, y1, W, H - y1); pos(T[2], 0, y0, x0, y1 - y0); pos(T[3], x1, y0, W - x1, y1 - y0); pos(V.el.querySelector('.vr'), x0, y0, x1 - x0, y1 - y0);
  const b = V.el.querySelector('.vb'), bw = Math.min(330, W - 24); b.style.width = bw + 'px'; const bh = b.offsetHeight, pod = H - y1 >= bh + 20;
  b.style.left = Math.max(12, Math.min(W - bw - 12, (x0 + x1) / 2 - bw / 2)) + 'px'; b.style.top = (pod ? y1 + 14 : Math.max(12, y0 - bh - 14)) + 'px';
}
/* Nastavitve → Kratka navodila */
function vodZnova() { CFG.vod = {}; saveCfg(); if (S.proj) { S.pgKind = 'sez'; S.pgView = 'list'; renderProj('pregledi'); } else renderHome(); }
(() => {
  const poglej = () => { if (VOD || !osebaOk()) return; const v = CFG.vod || {};
    if (!S.proj && !v.uvoz && $('#app .fileb')) return vodZacni('uvoz');
    if (S.proj && !v.projekt && S.proj.cone.length && $('#app .srch') && $('#app .pgtop') && (S.pgKind || 'sez') === 'sez') return vodZacni('projekt'); };
  const rn = window.render; let t = null;
  window.render = html => { rn(html); if (!(CFG.vod && CFG.vod.uvoz && CFG.vod.projekt)) { clearTimeout(t); t = setTimeout(poglej, 350); } };
})();
