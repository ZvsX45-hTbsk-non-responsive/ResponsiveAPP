'use strict';
/* ================================================================ osnutek opravila, tipka/poteza Nazaj, tipkovnica in miška */

/* ---------------- osnutek: odprto, še neshranjeno opravilo (in neoddan komentar) se sproti zapisuje v meta »osnutek«.
   Če se aplikacija zapre ali osveži, ga ob naslednjem zagonu ponudi. */
const OSN = { tab: uid(), zad: '' };
if (navigator.locks) navigator.locks.request('qi_' + OSN.tab, () => new Promise(() => {})).catch(() => {});   /* dokler zavihek živi, njegov osnutek ni zapuščen */
const vidno = s => { const e = $(s); return !!e && getComputedStyle(e).display !== 'none'; };
const napOdprt = () => !!(S.nap && S.preg && S.proj && $('#napKom'));
function osnStanje() {
  if (!napOdprt()) return null;
  const D = S.komD && S.komD.of === S.nap && (S.komD.t.trim() || S.komD.foto.length) ? { t: S.komD.t, foto: S.komD.foto, ime: S.komD.ime, vloga: S.komD.vloga } : null;
  if (!D && !S.moveFrom && JSON.stringify(S.nap) === S.nap0) return null;
  return { pid: S.proj.id, rid: S.preg.id, cona: S.preg.cona, nap: S.nap, nap0: S.nap0, nov: S.napNew, kom: D, moveFrom: S.moveFrom || null, obhod: S.obhod || null, sl: [...(S.napSl || [])] };
}
/* vsak zavihek (zagon) ima svoj osnutek: »Pozneje« ga ohrani, tudi če medtem urejaš drugo opravilo */
const OSN_K = 'osnutek:' + OSN.tab;
const osnVsi = async () => { const V = IDBKeyRange.bound('osnutek', 'osnutek;'), k = await DB.tx('meta', 'readonly', s => s.getAllKeys(V)), v = await DB.tx('meta', 'readonly', s => s.getAll(V)); return v.map((o, i) => Object.assign(o, { k: k[i] })).sort((a, b) => b.ms - a.ms); };
async function osnZdaj() {
  if (S.napShr) return;   /* se ravno shranjuje */
  const o = osnStanje(); if (!o) return OSN.zad && napOdprt() ? osnBrisi() : undefined;
  const j = JSON.stringify(o); if (j === OSN.zad) return; OSN.zad = j;
  await DB.put('meta', OSN_K, Object.assign(JSON.parse(j), { tab: OSN.tab, ms: Date.now() })).catch(e => console.warn(e));
}
async function osnBrisi() { if (!OSN.zad) return; OSN.zad = ''; await DB.del('meta', OSN_K).catch(e => console.warn(e)); }
setInterval(() => { if (OSN.zad || napOdprt()) osnZdaj(); }, 1000);
addEventListener('pagehide', osnZdaj);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') osnZdaj(); });
async function osnPonudi() {
  const zivi = navigator.locks ? (await navigator.locks.query()).held.map(l => l.name) : [];
  for (const o of await osnVsi()) if (!zivi.includes('qi_' + o.tab) && await osnPonudi1(o)) return;   /* živi se urejajo v drugem zavihku */
}
async function osnPonudi1(o) {
  const P = S.projects.find(p => p.id === o.pid), r = await DB.get('preg', o.rid), brisi = () => DB.del('meta', o.k);
  if (!P || !r || (!o.nov && !r.opombe.some(n => n.id === o.nap.id))) { await brisi(); return false; }
  const a = await dialog(`Neshranjeno opravilo ${o.nap.oznaka} v coni ${o.cona} (${relCas(o.ms)}).\n\nAplikacija se je zaprla, preden je bilo shranjeno.`, { choices: ['Nadaljuj', 'Zavrzi'], cancel: 'Pozneje' });
  if (a === 1) {
    await brisi(); await imgPocisti([...o.sl, ...((o.kom || {}).foto || []).flatMap(f => [f.a, f.o])]);
    if (o.moveFrom && o.moveFrom.tNew && !r.opombe.length) await DB.del('preg', r.id);
  }
  if (a !== 0) return a !== 1;
  if (!S.proj || S.proj.id !== o.pid) await openProject(o.pid);
  await openPreg(o.rid);
  Object.assign(S, { nap: o.nap, napNew: o.nov, napBack: null, moveFrom: o.moveFrom, obhod: o.obhod, komD: null });
  if (o.nov && R().opombe.some(n => n.oznaka === o.nap.oznaka)) S.nap.oznaka = nextOznaka();
  renderNap(); S.nap0 = o.nap0; S.napSl = new Set(o.sl);
  if (o.kom) { S.komD = Object.assign({ of: S.nap, uredi: !o.kom.vloga, err: {} }, o.kom); komOsvezi(); }
  OSN.zad = ''; await osnZdaj(); if (OSN.zad) await brisi(); return true;   /* prevzet v osnutek tega zavihka */
}
/* odprt vnos: nova različica aplikacije počaka z osvežitvijo */
const zaseden = () => napOdprt() || !!STK.zapri || ['#dlg', '#ov', '#load'].some(vidno) || !!$('#sigFs') || ($('#zsvg') && Z.mode !== 'pan') || ($('#app [onclick="saveTpl()"]') && tplDirty())
  || !!STISK.vse || /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName);

/* ---------------- Nazaj (Android, poteza na robu, gumb brskalnika): zapre okno ali pelje na prejšnji zaslon, ne iz aplikacije */
function zapriOkno() {
  if (STK.zapri) { STK.zapri(null); return true; }
  if (vidno('#load')) return true;
  if (vidno('#dlg')) {
    if ($('#dlg.poln')) return true;
    const b = $('#dlgNo:not([hidden])') || $('#osNe') || $('#dlgOk') || $('#dlg .b .btn'); if (b) b.click(); return true;
  }
  if ($('#sigFs')) { if (S.sigInk) sure('Zavržem podpis?', 'Zavrzi', true).then(a => { if (a) sigClose(); }); else sigClose(); return true; }
  if (vidno('#ov')) {
    if ($('#anc') && (AN.more || AN.shapes.length)) sure(AN.more ? 'Zavržem fotografijo?' : 'Zavržem spremembe oznak?', 'Zavrzi', true).then(a => { if (a && $('#anc')) anCancel(); });
    else { const b = $('#camX') || $('#ov .top button'); if (b) b.click(); }
    return true;
  }
  if ($('#zsvg') && Z.mode !== 'pan') { if (Z.mode === 'move') zMoveDone(false); else { Z.redraw = null; zMode('pan'); } return true; }
  if (S.tlAdd && $('.tladd')) { S.tlAdd = false; renderStanje(); return true; }
  return false;
}
function nazaj() {
  if (VOD) { vodStran(VOD.k.str); vodSkrij(); return true; }
  if (zapriOkno()) return true;
  const b = $('#app header button:not(.r)'); if (!b) return false;
  b.click(); return true;
}
if (!(history.state && history.state.qi)) { history.replaceState({ qi: 0 }, ''); history.pushState({ qi: 1 }, ''); }
/* po izhodu, ki ga brskalnik ni izvedel, je varovalni vnos porabljen: na naslednjem zaslonu ga postavi znova */
{ const rn = window.render; window.render = html => { rn(html); if (history.state && history.state.qi === 0 && $('#app header button:not(.r)')) history.pushState({ qi: 1 }, ''); }; }
addEventListener('popstate', e => {
  if (e.state && e.state.qi) return;
  if (nazaj()) history.pushState({ qi: 1 }, ''); else history.back();   /* na seznamu projektov: iz aplikacije */
});

/* ---------------- tipkovnica: Esc zapre, Enter potrdi, Tab ostane v oknu; vrstice so dosegljive s Tab */
const FOKUS = 'button:not([disabled]):not([hidden]),input:not([type=file]):not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]';
addEventListener('keydown', e => {
  if (e.defaultPrevented) return;
  const t = e.target, okno = vidno('#dlg') ? $('#dlg') : $('#sigFs') || (vidno('#ov') ? $('#ov') : null);
  if (e.key === 'Escape') { if (!(VOD && !vidno('#dlg')) && zapriOkno()) e.preventDefault(); return; }
  if (e.key === 'Tab' && okno) {
    const L = [...okno.querySelectorAll(FOKUS)].filter(x => x.getClientRects().length); if (!L.length) return;
    const i = L.indexOf(document.activeElement);
    if (i < 0 || (e.shiftKey ? i === 0 : i === L.length - 1)) { e.preventDefault(); L[e.shiftKey ? L.length - 1 : 0].focus(); }
    return;
  }
  if (e.key === 'Enter' && t.tagName === 'INPUT' && t.type !== 'checkbox' && t.closest('#dlg') && !t.closest('form')) { const b = $('#dlgOk'); if (b && !b.disabled) { e.preventDefault(); b.click(); } return; }
  if ((e.key === 'Enter' || e.key === ' ') && t.matches && t.matches('[data-tip]')) { e.preventDefault(); t.click(); }
});
/* vrstice in oznake z onclick so div/span: dobijo fokus in vlogo gumba; na računalniku še viden gumb ⋯ za možnosti pod desnim klikom */
function dostop() {
  document.querySelectorAll('#app :is(div,span,i,img)[onclick]:not([data-tip]):not(.in):not(.zhit), #app label.fileb:not([data-tip]), #app label.btn:not([data-tip]), #app label.kbt:not([data-tip]), #ov img[onclick]:not([data-tip])').forEach(el => {
    if (el.tagName === 'LABEL' && !el.querySelector('input[type=file]')) return;
    el.dataset.tip = ''; el.tabIndex = 0; el.setAttribute('role', 'button');
  });
  if (!isPC()) return;
  document.querySelectorAll('#app .swr > :first-child:not([data-m3]), #app [data-lp]:not([data-m3])').forEach(el => {
    el.dataset.m3 = ''; if (el.querySelector('.tmore')) return;
    const b = document.createElement('button'); b.className = 'vec3'; b.textContent = '⋯'; b.title = 'Več možnosti'; b.setAttribute('aria-label', 'Več možnosti');
    b.onclick = e => { e.stopPropagation(); if (S.swOpen === el) return swClose(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); };
    el.appendChild(b);
  });
}
{ let c = false; new MutationObserver(() => { if (!c) { c = true; requestAnimationFrame(() => { c = false; dostop(); }); } }).observe(document.body, { childList: true, subtree: true }); }

/* ---------------- miška: tloris se premika z vlečenjem */
{
  let v = null, konec = 0;
  document.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const el = e.target.closest && e.target.closest('.zone:not(.draw)'); if (el) v = { el, x: e.clientX, y: e.clientY, sl: el.scrollLeft, st: el.scrollTop, sy: window.scrollY, vlece: false };
  });
  document.addEventListener('pointermove', e => {
    if (!v) return; const dx = e.clientX - v.x, dy = e.clientY - v.y;
    if (!v.vlece && Math.hypot(dx, dy) < 5) return;
    v.vlece = true; v.el.classList.add('vlece'); v.el.scrollLeft = v.sl - dx; v.el.scrollTop = v.st - dy;
  });
  document.addEventListener('pointerup', () => { if (v && v.vlece) { konec = Date.now(); v.el.classList.remove('vlece'); } v = null; });
  document.addEventListener('click', e => { if (Date.now() - konec < 80 && e.target.closest && e.target.closest('.zone')) { e.stopPropagation(); e.preventDefault(); } }, true);
}

/* ---------------- fotografije: spusti datoteko na opravilo ali prilepi z odložišča */
function fotoOd(L, kom) {
  const files = [...(L || [])].filter(f => /^image\//.test(f.type)); if (!files.length || !napOdprt() || vidno('#dlg') || vidno('#ov')) return false;
  if (kom || closed()) komGalerija({ files, value: '' });
  else if (zaklenjen()) return false;
  else onPhoto({ files, value: '' });
  return true;
}
const vKom = el => !!(el && el.closest && el.closest('#komO'));
document.addEventListener('dragover', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
document.addEventListener('drop', e => { if (!e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); if (!fotoOd(e.dataTransfer.files, vKom(e.target)) && napOdprt()) toast('Sem lahko spustiš samo fotografije.'); });
document.addEventListener('paste', e => { if (e.clipboardData && fotoOd(e.clipboardData.files, vKom(e.target))) e.preventDefault(); });

/* ---------------- odprto okno: stran zadaj miruje. Drsi le vsebina okna, na njenem robu se poteg ustavi (iPhone bi ga prenesel na stran). */
{
  let y0 = 0, x0 = 0;
  const lahko = (el, dy, okno) => { for (let x = el; x && okno.contains(x); x = x.parentElement) {
      const m = x.scrollHeight - x.clientHeight; if (m < 2 || !/auto|scroll/.test(getComputedStyle(x).overflowY)) continue;
      if (dy > 0 ? x.scrollTop > 0 : x.scrollTop < m - 1) return true; } return false; };
  const okno = e => { const d = $('#dlg'); return d && d.style.display === 'flex' && d.contains(e.target) ? d : null; };
  document.addEventListener('touchstart', e => { y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; }, { passive: true });
  document.addEventListener('touchmove', e => { const d = okno(e); if (!d || !e.cancelable) return;
    const y = e.touches[0].clientY, x = e.touches[0].clientX, dy = y - y0, dx = x - x0; if (e.touches.length > 1) return e.preventDefault();
    if (Math.abs(dy) < Math.abs(dx) && e.target.tagName === 'INPUT') return;   /* premik po besedilu v polju */
    y0 = y; x0 = x; if (!dy || !lahko(e.target, dy, d)) e.preventDefault(); }, { passive: false });
  document.addEventListener('wheel', e => { const d = okno(e); if (d && !e.ctrlKey && !lahko(e.target, -e.deltaY, d)) e.preventDefault(); }, { passive: false });
  /* ob odprti tipkovnici je okno v vidnem delu nad njo, zato strani ni treba premikati */
  const vv = window.visualViewport; if (vv) { const f = () => { const s = document.documentElement.style, t = vv.scale < 1.05 && innerHeight - vv.height > 80;
      if (t) { s.setProperty('--vt', vv.offsetTop + 'px'); s.setProperty('--vh', vv.height + 'px'); } else { s.removeProperty('--vt'); s.removeProperty('--vh'); } };
    vv.addEventListener('resize', f); vv.addEventListener('scroll', f); }
}

/* ---------------- dvojni tap: drugi dotik na istem mestu ne sme sprožiti tega, kar se je medtem pojavilo pod prstom
   (potrditev okna, naslednje opravilo na seznamu, gumb novega zaslona) */
{
  /* isti gumb, le na novo izrisan (odpri/zapri mapo), ostane hiter; ocena točke ne: dvojni tap bi jo izbrisal */
  const isti = el => { const g = el.closest('[onclick]'), o = g ? g.getAttribute('onclick') : ''; return !o || o.startsWith('setAns') ? '' : o + '|' + g.className.replace(/\b(on|open)\b/g, '').trim(); };
  let z = null; const plast = el => el.closest('.gl,#dlg,#ov,#sigFs,#load') || document.body;
  document.addEventListener('click', e => {
    if (!e.isTrusted || !e.detail) return; const t = e.target, zdaj = performance.now();
    if (z && zdaj - z.ms < 420 && Math.hypot(e.clientX - z.x, e.clientY - z.y) < 30 && t !== z.t && (!z.t.isConnected || plast(t) !== z.p) && !(z.k && z.k === isti(t) && plast(t) === z.p)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    z = { t, k: isti(t), p: plast(t), ms: zdaj, x: e.clientX, y: e.clientY };
  }, true);
}
