'use strict';
/* ================================================================ osnovno */
const APP_VERSION = '6.15.0';
/* računalnik: širok zaslon in miška → razporeditev za PC (razred .pc na <html>) */
const PCQ = matchMedia('(min-width:1000px) and (pointer:fine)');
const isPC = () => PCQ.matches;
/* navodila za miško namesto za dotik */
const tp = s => isPC() ? String(s).replace(/Tapni/g, 'Klikni').replace(/tapni/g, 'klikni').replace(/Tapaj/g, 'Klikaj').replace(/Pridrži za/g, 'Desni klik za').replace(/ s prstom/g, '') : s;
document.documentElement.classList.toggle('pc', PCQ.matches);
PCQ.addEventListener && PCQ.addEventListener('change', e => { document.documentElement.classList.toggle('pc', e.matches); if (S && S.proj && S.tab === 'pregledi') renderPg(); });
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const app = () => document.getElementById('app');
const esc = s => String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
/* niz kot argument v onclick="f(…)": varen tudi za opuščaj in narekovaje v imenih */
const jsq = s => esc(JSON.stringify(String(s == null ? '' : s)));
const MES = ['januar','februar','marec','april','maj','junij','julij','avgust','september','oktober','november','december'];
const fmtDate = iso => { const m = String(iso||'').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${+m[3]}. ${MES[+m[2]-1]} ${m[1]}` : (iso||''); };
const today = () => { const d = new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); };
/* za imena datotek: 2026-12-20 21.13 (dvopičje v imenu datoteke ni dovoljeno) */
const stampName = () => { const d = new Date(); return today() + ' ' + String(d.getHours()).padStart(2,'0') + '.' + String(d.getMinutes()).padStart(2,'0'); };
const nowStr = () => { const d = new Date(); return today() + ' ' + String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0'); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clone = o => JSON.parse(JSON.stringify(o));
const isNok = o => /^(ni ustrezno|neustrezno)/i.test(String(o || ''));
/* faze: poljubno zaporedje (npr. QAC → Ponovni → PRIM). vrsta faze: PRVI = ocenjevanje točk, KONČNI = preverjanje opravil */
function fazeP(P) {
  P = P || S.proj;
  if (!P.faze || !P.faze.length) P.faze = [{ id: 'QAC', ime: 'Kvalitativni pregled', kr: 'QAC', vrsta: 'PRVI' }, { id: 'PRIM', ime: 'Primopredaja', kr: 'PRIM', vrsta: 'KONČNI' }];
  return P.faze;
}
const fazaId = r => r.faza || (r.vrsta === 'KONČNI' ? 'PRIM' : 'QAC');
function fazaOf(r) { return fazeP().find(f => f.id === fazaId(r)) || { id: fazaId(r), ime: fazaCisto(r), kr: fazaCisto(r), vrsta: r.vrsta }; }
const fazaCisto = r => String(fazaId(r)).replace(/[<>"'&`]/g, '');
const fazaKr = r => fazaOf(r).kr;
const fazaIx = (r, P) => { const i = fazeP(P).findIndex(f => f.id === fazaId(r)); return i < 0 ? 99 : i; };
/* faze se razlikujejo le po vrstnem redu: vsaka nova faza prevzame odprta opravila iz zadnje faze cone,
   prejšnja se zaključi in zaklene; vrsta določa samo, ali se v fazi ocenjujejo točke predloge */
const imaTocke = r => r.vrsta !== 'KONČNI';
/* ime mape / datoteke pregleda (QAC in PRIM ostaneta »prvi« / »koncni« zaradi starih izvozov) */
const fazaTok = r => { const k = fazaId(r); if (k === 'QAC') return 'prvi'; if (k === 'PRIM') return 'koncni'; try { return (fazeP().find(f => f.id === k) || {}).kr || k; } catch (e) { return k; } };
const VRSTA = v => v === 'KONČNI' ? 'PRIM – primopredaja' : 'QAC – kvalitativni pregled';
/* število s pravo obliko: 1 opravilo, 2 opravili, 3 opravila, 5 opravil */
const obl = (n, a, b, c, d) => { const x = Math.abs(n) % 100; return x === 1 ? a : x === 2 ? b : x === 3 || x === 4 ? c : d; };
const sklon = (n, a, b, c, d) => n + ' ' + obl(n, a, b, c, d);
const odprtih = n => sklon(n, 'odprto', 'odprti', 'odprta', 'odprtih');
const sleep = ms => new Promise(r => setTimeout(r, ms));

function errMsg(e) { return String(e && e.message || e); }
/* akc = { t: napis, f: dejanje } → gumb v sporočilu (npr. Razveljavi) */
function toast(t, ms, akc) { const el = $('#toast'); el.textContent = tp(t); el.classList.toggle('akc', !!akc);
  if (akc) { const b = document.createElement('button'); b.textContent = akc.t; b.onclick = () => { el.style.display = 'none'; akc.f(); }; el.appendChild(b); }
  el.style.display = 'block'; toast.ms = Date.now(); clearTimeout(toast.t); toast.t = setTimeout(() => el.style.display = 'none', ms || 2600); }
/* prvi naslednji dotik skrije sporočilo, da ne prekriva okna ali novega zaslona (razen, kadar ponuja dejanje) */
addEventListener('pointerdown', e => { const el = $('#toast'); if (el && el.style.display === 'block' && !el.classList.contains('akc') && Date.now() - toast.ms > 700) { clearTimeout(toast.t); el.style.display = 'none'; } }, true);
function loading(on, txt) { const el = $('#load'); el.textContent = txt || 'Nalagam …'; el.style.display = on ? 'flex' : 'none'; }
async function run(fn, txt) { loading(true, txt); try { return await fn(); } catch (e) { console.error(e); toast(errMsg(e), 6000); throw e; } finally { loading(false); } }

/* okno, daljše od zaslona: gumbi ostanejo pripeti na dnu */
function dlgDolg() { const b = $('#dlg .box'); if (b) { b.classList.remove('dolg'); b.classList.toggle('dolg', b.scrollHeight > b.clientHeight + 4); } }
addEventListener('resize', () => dlgDolg()); if (window.visualViewport) visualViewport.addEventListener('resize', () => setTimeout(dlgDolg, 0));
function dialog(q, opt) {
  opt = opt || {};
  if (dialog.zapri) dialog.zapri();   /* novo okno čez odprto: prejšnje je preklicano, sicer bi njegova koda čakala v nedogled */
  return new Promise(res => {
    const d = $('#dlg');
    let body = '';
    if (opt.choices) body = opt.choices.map((c, i) => `<button class="btn full" style="margin-top:6px" data-i="${i}">${esc(c)}</button>`).join('');
    else if (opt.fields) body = opt.fields.map((f, i) => `<div class="f"${f.showIf ? ` data-sh="${i}"` : ''}><label for="dlgF${i}">${esc(f.label)}${f.req ? ' *' : ''}</label>${
      f.choices ? `<select id="dlgF${i}" data-f="${i}">${f.choices.map((c, k, L) => `${c.g && (!k || L[k - 1].g !== c.g) ? `<optgroup label="${esc(c.g)}">` : ''}<option value="${esc(c.v)}" ${c.v === f.value ? 'selected' : ''}>${esc(c.t)}</option>${c.g && (L[k + 1] || {}).g !== c.g ? '</optgroup>' : ''}`).join('')}</select>`
      : f.vec ? `<button type="button" class="vecp" id="dlgF${i}" data-f="${i}" value="${esc(f.value && f.value.length ? JSON.stringify(f.value) : '')}"></button>`
      : f.multi ? `<textarea id="dlgF${i}" data-f="${i}">${esc(f.value || '')}</textarea>`
      : `<input type="${f.type || 'text'}" id="dlgF${i}" data-f="${i}" value="${esc(f.value || '')}" placeholder="${esc(f.ph || '')}" autocomplete="off">`}<small class="oerr" role="alert"></small></div>`).join('');
    else if (opt.checks) body = `<div class="chks"><label class="all"><input type="checkbox" id="dlgVse"><span>${esc(opt.vse || 'Vse')}</span></label>${opt.checks.map((c, i) => `<label><input type="checkbox" data-c="${i}"><span>${esc(c)}</span></label>`).join('')}</div>`;
    else if (opt.check) body = `<label class="dchk"><input type="checkbox" id="dlgChk"> ${esc(opt.check)}</label>`;
    else if (opt.input) body = opt.multi ? `<textarea id="dlgIn">${esc(opt.value || '')}</textarea>` : `<input type="text" id="dlgIn" value="${esc(opt.value || '')}" autocomplete="off">`;
    d.innerHTML = `<div class="box" role="dialog" aria-modal="true" tabindex="-1"><div class="q">${esc(q)}</div>${body}<div class="b">
      <button class="btn" id="dlgNo"${opt.samoOk ? ' hidden' : ''}>${esc(opt.cancel || 'Prekliči')}</button>
      ${opt.choices ? '' : `<button class="btn ${opt.danger ? 'dan' : 'pri'}" id="dlgOk">${esc(opt.ok || 'V redu')}</button>`}</div></div>`;
    d.style.display = 'flex'; dlgDolg();
    /* polje, vidno le pri izbrani vrednosti drugega polja: showIf { key, v } */
    if (opt.fields) { const sync = () => opt.fields.forEach((f, i) => { if (!f.showIf) return; const k = opt.fields.findIndex(x => x.key === f.showIf.key);
        const el = d.querySelector(`[data-sh="${i}"]`), src = d.querySelector(`[data-f="${k}"]`); if (el && src) el.style.display = src.value === f.showIf.v ? '' : 'none'; });
      d.querySelectorAll('select[data-f]').forEach(x => x.addEventListener('change', sync)); sync(); }
    if (opt.fields) vecPolja(d, opt.fields);
    if (opt.check) { const b = $('#dlgOk'), c = $('#dlgChk'); b.disabled = true; c.onchange = () => { b.disabled = !c.checked; }; }
    if (opt.checks) { const b = $('#dlgOk'), v = $('#dlgVse'), C = [...d.querySelectorAll('[data-c]')], sync = () => { const n = C.filter(c => c.checked).length; b.disabled = !n; v.checked = n === C.length; v.indeterminate = n > 0 && n < C.length; };
      v.onchange = () => { C.forEach(c => c.checked = v.checked); sync(); }; C.forEach(c => c.onchange = sync); sync(); }
    const prej = document.activeElement, done = v => { if (dialog.zapri === zapri) dialog.zapri = null; setTimeout(() => { if (prej && prej.isConnected && d.style.display === 'none') prej.focus({ preventScroll: true }); }, 0); d.style.display = 'none'; d.innerHTML = ''; res(v); };
    const zapri = () => done(null); dialog.zapri = zapri;
    $('#dlgNo').onclick = () => done(null);
    if (opt.choices) d.querySelectorAll('[data-i]').forEach(b => b.onclick = () => done(Number(b.dataset.i)));
    else $('#dlgOk').onclick = () => {
      if (opt.onOk) return done(opt.onOk());   // klic v istem dotiku (iOS deljenje)
      if (opt.fields) { const o = {}; opt.fields.forEach((f, i) => { o[f.key] = d.querySelector(`[data-f="${i}"]`).value.trim(); });
        /* napaka ob polju; okno ostane odprto z vsemi vnosi */
        let prvi = null; opt.fields.forEach((f, i) => { const el = d.querySelector(`[data-f="${i}"]`), nap = f.req && !o[f.key] ? 'Obvezno polje.' : f.preveri ? f.preveri(o[f.key], o) || '' : ''; const m = el.parentElement.querySelector('.oerr'); if (m) m.textContent = nap; if (nap && !prvi) prvi = el; });
        if (prvi) return prvi.focus(); done(o); }
      else if (opt.checks) done([...d.querySelectorAll('[data-c]')].filter(c => c.checked).map(c => Number(c.dataset.c)));
      else done(opt.input ? $('#dlgIn').value : true);
    };
    const inp = opt.checks ? null : d.querySelector('input,textarea'); const fo = inp && !opt.noFocus ? inp : d.querySelector(matchMedia('(pointer:coarse)').matches ? '.box' : 'select,.box'); if (fo) setTimeout(() => { if (fo.isConnected) fo.focus({ preventScroll: fo !== inp }); }, 60);
  });
}
const ask = (q, value, multi) => dialog(q, { input:true, value, multi });
const sure = (q, ok, danger) => dialog(q, { ok, danger });
const choose = (q, choices) => dialog(q, { choices });
const form = (q, fields, ok) => dialog(q, { fields, ok });

function head(left, title, right) {
  return `<header>${left || '<span style="min-width:70px"></span>'}<h1>${esc(title)}</h1>${right || '<span style="min-width:70px"></span>'}</header>`;
}
/* urejevalniki: ✕ levo zapre, Shrani desno. Ob neshranjenih spremembah ✕ vpraša;
   po shranjevanju (brez novih sprememb) ✕ zapre brez vprašanja. */
const XBTN = js => `<button class="x" onclick="${js}" aria-label="Zapri" title="Zapri">✕</button>`;
async function closeEdit(dirty, save, leave) {
  if (!dirty) return leave();
  const a = await choose('Spremembe niso shranjene.', ['Shrani', 'Zavrzi spremembe']);
  if (a === 0) await save(); else if (a === 1) leave();
}
function render(html) { clearTimeout(S.pqT); S.view = null; app().innerHTML = html; window.scrollTo(0, 0); }

/* ================================================================ IndexedDB */
const DB = {
  db: null,
  open() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      const r = indexedDB.open('qi-pregledi', 1);
      r.onupgradeneeded = () => { const db = r.result; ['proj', 'preg', 'img', 'meta'].forEach(s => { if (!db.objectStoreNames.contains(s)) db.createObjectStore(s); }); };
      r.onsuccess = () => { const db = this.db = r.result; db.onclose = () => { if (this.db === db) this.db = null; }; db.onversionchange = () => { db.close(); if (this.db === db) this.db = null; }; res(db); };
      r.onerror = () => rej(r.error || new Error('Shramba naprave ni dosegljiva.'));
    });
  },
  /* iPhone po daljšem ozadju izgubi povezavo s shrambo: zahteva pade, zato jo odpri znova in enkrat ponovi */
  async tx(store, mode, fn) {
    try { return await this.tx1(store, mode, fn); }
    catch (e) { if (!e || !/^(UnknownError|InvalidStateError|AbortError|TransactionInactiveError)$/.test(e.name)) throw e;
      const db = this.db; this.db = null; try { if (db) db.close(); } catch (x) {} return this.tx1(store, mode, fn); }
  },
  async tx1(store, mode, fn) {
    let db = await this.open(), t;
    try { t = db.transaction(store, mode); } catch (e) { this.db = null; db = await this.open(); t = db.transaction(store, mode); }   /* povezavo je brskalnik zaprl: odpri znova */
    return new Promise((res, rej) => {
      const s = t.objectStore(store);
      let out; const r = fn(s);
      if (r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => res(out);
      t.onerror = t.onabort = ev => rej(t.error || (ev.target && ev.target.error) || new Error('Napaka shrambe.'));
    });
  },
  get(store, key) { return this.tx(store, 'readonly', s => s.get(key)); },
  /* _v = različica zapisa: po njej shranjevanje opazi, da ga je medtem spremenil drug zavihek */
  put(store, key, val) { if (store === 'preg' || store === 'proj') val._v = uid(); return this.tx(store, 'readwrite', s => s.put(val, key)); },
  del(store, key) { return this.tx(store, 'readwrite', s => s.delete(key)); },
  /* prebere in zapiše v isti transakciji; zlij(shranjeno) vrne zapis, ki naj se shrani */
  spremeni(store, key, zlij) { return this.tx(store, 'readwrite', s => { const g = s.get(key); g.onsuccess = () => { try { const v = zlij(g.result); v._v = uid(); s.put(v, key); } catch (e) { console.error(e); s.transaction.abort(); } }; }); },
  all(store) { return this.tx(store, 'readonly', s => s.getAll()); }
};

/* slike: dataURL nizi, predpomnjeni v pomnilniku */
const IMG = {};
/* v pomnilniku je največ okoli 60 MB slik; najstarejše se izločijo (v shrambi ostanejo) */
let imgVel = 0;
function imgCak(id, v) {
  if (IMG[id]) { imgVel -= IMG[id].length; delete IMG[id]; }
  IMG[id] = v; imgVel += v.length;
  if (imgVel > 60e6) { imgVel = Object.values(IMG).reduce((a, x) => a + x.length, 0); for (const k in IMG) { if (imgVel <= 40e6 || k === id) break; imgVel -= IMG[k].length; delete IMG[k]; } }
}
async function imgGet(id) { if (!id) return null; if (IMG[id]) return IMG[id]; const v = await DB.get('img', id); if (v) imgCak(id, v); return v || null; }
async function imgPut(dataUrl, id) { id = id || 'i_' + uid(); await DB.put('img', id, dataUrl); imgCak(id, dataUrl); return id; }
async function imgDel(id) { delete IMG[id]; SLIC.delete(id); await DB.del('img', id); }
/* branje/pisanje brez predpomnjenja (za velike izvoze/uvoze, da pomnilnik ne raste) */
async function imgRaw(id) { if (!id) return null; return IMG[id] || (await DB.get('img', id)) || null; }
async function imgHas(id) { if (!id) return false; if (IMG[id]) return true; return (await DB.tx('img', 'readonly', s => s.getKey(id))) !== undefined; }
async function imgPutRaw(dataUrl, id) { await DB.put('img', id, dataUrl); delete IMG[id]; return id; }
function imgTrim() { for (const k in IMG) delete IMG[k]; imgVel = 0; }
/* izbriše slike, ki jih ne uporablja noben pregled ali projekt na napravi (brez = pregledi in projekt, ki se ne štejejo) */
async function imgPocisti(ids, brez) {
  ids = [...new Set(ids)].filter(Boolean); if (!ids.length) return;
  const v = new Set(); brez = brez || {};
  for (const r of await DB.all('preg')) if (r.id !== brez.preg && r.proj !== brez.proj) { r.opombe.forEach(n => napFoto(n).forEach(f => { v.add(f.a); v.add(f.o); })); Object.values(r.podpisi || {}).forEach(x => v.add(x)); }
  for (const os of await osnVsi()) { (os.sl || []).forEach(x => v.add(x)); napFoto(os.nap).concat((os.kom || {}).foto || []).forEach(f => { v.add(f.a); v.add(f.o); }); }   /* neshranjeno opravilo */
  for (const p of await DB.all('proj')) if (p.id !== brez.proj) { p.etaze.forEach(e => { v.add(e.img); if (e.pdf) v.add(e.pdf.k); }); p.cone.forEach(c => v.add(c.crop)); }
  for (const id of ids) if (!v.has(id)) await imgDel(id);
}

/* ================================================================ nastavitve naprave */
const CFG = Object.assign({ user: '', theme: 'auto' }, (() => { try { return JSON.parse(localStorage.getItem('qi_cfg') || '{}'); } catch (e) { return {}; } })());
function saveCfg() { localStorage.setItem('qi_cfg', JSON.stringify(CFG)); }

/* ================================================================ stanje */
const S = { projects: [], proj: null, preg: null, nap: null, tab: 'pregledi', tip: null, zoom: 1 };

async function loadProjects() { S.projects = (await DB.all('proj')).sort((a, b) => a.ime.localeCompare(b.ime, 'sl')); }
async function saveProj(p) {
  p = p || S.proj; if (zaklenjen(p)) return; p.updated = nowStr(); p.dirty = true; stampProj(p);
  const B = S.projBase && S.projBase.id === p.id ? S.projBase : null;
  try { await DB.spremeni('proj', p.id, d => { if (d && B && d._v !== p._v) { zlij3(B, p, d); snapProj(p); } return p; }); }
  catch (e) { napakaShrambe(e); throw e; }
  S.projBase = clone(p);
}
/* trosmerno zlivanje projekta iz dveh zavihkov: o = ob odprtju, m = moje (se spremeni), t = shranjeno iz drugega zavihka */
function zlij3(o, m, t) {
  const J = x => JSON.stringify(x), seznam = L => Array.isArray(L) && L.length && L.every(x => x && x.id), po = L => new Map((L || []).map(x => [x.id, x]));
  for (const k of new Set([...Object.keys(m), ...Object.keys(t)])) {
    if (k === '_v' || J(m[k]) === J(t[k]) || J(o[k]) === J(t[k])) continue;          /* drugi zavihek tega ni spremenil */
    if (J(m[k]) === J(o[k])) { m[k] = clone(t[k] === undefined ? null : t[k]); if (t[k] === undefined) delete m[k]; continue; }
    if (seznam(m[k]) && seznam(t[k])) {
      const O = po(o[k]), M = po(m[k]), T = po(t[k]), out = [];
      for (const [id, x] of T) { const a = M.get(id), b = O.get(id); if (!a) { if (!b || J(b) !== J(x)) out.push(clone(x)); } else out.push(b && J(a) === J(b) ? clone(x) : a); }
      for (const [id, a] of M) if (!T.has(id) && (!O.has(id) || J(O.get(id)) !== J(a))) out.push(a);
      m[k] = out;
    } else if (k === 'ts') { for (const q in t.ts) if (t.ts[q] > (m.ts[q] || 0)) m.ts[q] = t.ts[q]; }
    else if (m[k] && t[k] && typeof m[k] === 'object' && typeof t[k] === 'object' && !Array.isArray(m[k]) && !Array.isArray(t[k])) zlij3(o[k] || {}, m[k], t[k]);
  }
}
/* podatkov ni bilo mogoče zapisati: okno ostane, dokler ga uporabnik ne potrdi */
function napakaShrambe(e) {
  console.error(e); if (S.napOkno) return; S.napOkno = true;
  const polno = /quota|space|prostor/i.test((e && e.name || '') + ' ' + errMsg(e));
  dialog(`Ni shranjeno.\n\n${polno ? 'Na napravi je zmanjkalo prostora. Sprosti prostor in poskusi znova.' : 'Shramba naprave ni sprejela podatkov (' + errMsg(e) + '). Poskusi znova.'}\n\nTega zaslona ne zapiraj, dokler shranjevanje ne uspe.`, { ok: 'Razumem', samoOk: true }).then(() => { S.napOkno = false; });
}
/* samodejni zapis »Prestavljeno s točke …« (do 6.9) se ne prikazuje in ne izvaža več */
function brezPrest(r) { let ch = false; for (const n of r.opombe || []) if ((n.komentarji || []).some(k => /^pt_/.test(k.id))) { n.komentarji = n.komentarji.filter(k => !/^pt_/.test(k.id)); ch = true; } return ch; }
async function pregledi(projId) { const L = (await DB.all('preg')).filter(r => r.proj === projId); L.forEach(brezPrest); return L; }

let pregT = null;
function savePreg(now) {
  const r = S.preg; if (!r) return;
  if (zaklenjen()) return shraniKomentarje(r);
  r.updated = nowStr(); r.dirty = true;
  if (r.stanje !== 'Zaključeno') r.stanje = 'Odprto';
  stampPreg(r);
  clearTimeout(pregT);
  /* vrne true, ko je zapisano; ob napaki pokaže okno in vrne false */
  const doit = async () => {
    pregT = pregDo = null; let n = 0;
    try { await DB.spremeni('preg', r.id, d => { if (d && d._v !== r._v) { const m = mergePreg(r, d); n = m.n; Object.assign(r, m.r); snapPreg(r); } return r; }); }
    catch (e) { S.nezap = r.id; napakaShrambe(e); return false; }
    if (S.nezap === r.id) S.nezap = null;
    if (n && S.preg === r) { toast('Prevzete so spremembe iz drugega zavihka.', 3000); if ($('#skom') && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName)) renderPregKeep(); }
    return true;
  };
  if (now) return doit();
  pregDo = doit; pregT = setTimeout(doit, 250);
}
let pregDo = null;
/* aplikacija gre v ozadje ali se zapira: čakajoči zapis takoj */
const pregZdaj = () => { if (pregDo) { clearTimeout(pregT); pregDo(); } };
addEventListener('pagehide', pregZdaj);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') pregZdaj(); });
/* ali je v odprtem seznamu kaj, kar še ni v shrambi */
const pregSprem = () => !!pregDo || !!S.preg && S.nezap === S.preg.id || !!S.preg && (S.pregSnapId !== S.preg.id || JSON.stringify(pregKeys(S.preg)) !== JSON.stringify(S.pregSnap));

/* ================================================================ zagon */
async function boot() {
  try {
    await DB.open();
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    await loadProjects();
    if (!osebaOk()) await osebaVnos(true);
    const last = localStorage.getItem('qi_last');
    const p = last && S.projects.find(x => x.id === last);
    if (p) await openProject(p.id); else await renderHome();
    await osnPonudi();
  } catch (e) {
    render(head('', 'QI pregledi') + `<div class="empty">${esc(errMsg(e))}</div>`);
  }
}

async function renderHome() {
  localStorage.removeItem('qi_last'); clearTimeout(S.pqT);
  S.proj = null; S.preg = null;
  await loadProjects(); if (S.proj) return;   /* medtem je bil projekt že odprt */
  render(head(`<span style="min-width:44px"></span>`, 'Projekti', `<button class="r gear" onclick="renderSettings()" aria-label="Nastavitve">${GEAR}</button>`) + `
  <main>
    <div class="sec" style="margin-top:6px">${S.projects.length ? S.projects.map(p => lp(nrow({ ico: 'proj', title: esc(p.ime), sub: `${sklon(p.etaze.length, 'tloris', 'tlorisa', 'tlorisi', 'tlorisov')} · ${sklon(p.cone.length, 'cona', 'coni', 'cone', 'con')} · ${sklon(p.predloge.length, 'predloga', 'predlogi', 'predloge', 'predlog')}`, on: `openProject(${jsq(p.id)})` }), `lpProjekt(${jsq(p.id)})`)).join('')
      : '<div class="empty">Ni še projektov.</div>'}</div>
    <div class="sec">
      <label class="nrow fileb">${ICO.zip}<div class="nb"><b>Uvozi projekt</b></div><input type="file" multiple accept=".zip,application/zip,application/x-zip-compressed" onchange="openZipInput(this)"></label>
    </div>
    <div class="status">Podatki so samo na tej napravi · verzija ${APP_VERSION}</div>
  </main>
  <div class="bar"><button class="btn pri" onclick="newProject()">+ Nov projekt</button></div>`);
}

async function newProject() {
  const D = window.QI_DEFAULTS;
  const f = await form('Nov projekt', [
    { key:'ime', label:'Kratko ime projekta (npr. Objekt A)', value:'', req:true },
    { key:'PROJEKT', label:'Polni naziv projekta (za zapisnik)', value:'', multi:true },
    { key:'INVESTITOR', label:'Investitor', value:D.nast.INVESTITOR || '' },
    { key:'IZVAJALEC', label:'Izvajalec', value:'' },
    { key:'KRAJ', label:'Kraj', value:'' }
  ], 'Ustvari');
  if (!f || !f.ime) return;
  const p = {
    id: 'p_' + uid(), ime: f.ime, created: nowStr(),
    nast: { PROJEKT: f.PROJEKT || f.ime, INVESTITOR: f.INVESTITOR, IZVAJALEC: f.IZVAJALEC, KRAJ: f.KRAJ, ODGOVORNA_OSEBA: '' },
    podpisniki: D.podpisniki.slice(), tipi: clone(D.tipi), etaze: [], cone: [], predloge: clone(D.predloge), sync: {}
  };
  await saveProj(p); await loadProjects();
  openProject(p.id, 'tlorisi');
}

function filterPocisti() { Object.assign(S, { tlFaza: '', tlNear: null, tlSel: null, tlIzb: null, tlPred: null, tlSt: '', tlDat: null, tlAvt: '', tlAdd: false, stEtaza: null, pq: '', oq: '', cq: '', sq: '', oprShown: null, izv: null, zoom: 1 }); }
async function openProject(id, tab) {
  if (localStorage.getItem('qi_last') !== id || !S.proj || S.proj.id !== id) filterPocisti();   /* filter in iskanje veljata le za en projekt */
  S.proj = await DB.get('proj', id);
  if (!S.proj) return renderHome();
  localStorage.setItem('qi_last', id);
  await poveziProjekt(S.proj);   /* stari seznami: enkratna povezava točk s predlogo */
  snapProj(S.proj); S.projBase = clone(S.proj);
  S.tab = tab || 'pregledi';
  if (!S.tip || !S.proj.tipi.some(t => t.tip === S.tip)) S.tip = (S.proj.tipi[0] || {}).tip;
  await renderProj();
}

/* ================================================================ nastavitve */
/* ---------------- videz: samodejno (po napravi) / svetlo / temno */
const darkMq = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const d = CFG.theme === 'dark' || (CFG.theme !== 'light' && darkMq.matches);
  document.documentElement.classList.toggle('dark', d);
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = d ? '#131313' : '#ffffff';
}
darkMq.addEventListener ? darkMq.addEventListener('change', applyTheme) : darkMq.addListener(applyTheme);
applyTheme();
function setTheme(t) { CFG.theme = t; saveCfg(); applyTheme(); document.querySelectorAll('.seg [data-t]').forEach(b => b.classList.toggle('on', b.dataset.t === t)); }
const GEAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';

function renderSettings() {
  render(head(`<button onclick="${S.proj ? 'renderProjSet()' : 'renderHome()'}">Nazaj</button>`, 'Nastavitve') + `
  <main>
    <div class="sec">
      <div class="lbl">Tvoji podatki</div>
      ${nrow({ title: esc(CFG.user), sub: esc(CFG.ust || ''), on: 'osebaUredi()' })}
    </div>
    <div class="sec">${nrow({ title: 'Kratka navodila', sub: 'znova pokaže kratke namige pri gumbih', on: 'vodZnova()' })}</div>
    <div class="sec">
      <div class="lbl">Videz</div>
      <div class="seg">${[['auto', 'Samodejno'], ['light', 'Svetlo'], ['dark', 'Temno']].map(([t, n]) => `<button data-t="${t}" class="${(CFG.theme || 'auto') === t ? 'on' : ''}" onclick="setTheme('${t}')">${n}</button>`).join('')}</div>
    </div>
    <div class="sec">
      <div class="lbl">Prostor na napravi</div>
      <div class="pad hint" id="stInfo" style="padding-top:0">…</div>
      ${nrow({ title: 'Zmanjšaj fotografije', sub: `<span id="stiskTxt">${esc(STISK.txt || 'okoli tretjino manjše, ista ločljivost; nove se zmanjšajo same')}</span>`, on: 'stisniVse()' })}
    </div>
    <div class="pad hint" style="text-align:center">Spremembe se shranijo same.</div>
  </main>`);
  storageText().then(t => { const el = $('#stInfo'); if (el) el.textContent = t; });
}
async function storageText() {
  let t = 'Podatka o porabi ta brskalnik ne pove.';
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const e = await navigator.storage.estimate();
      t = `Uporabljeno ${(e.usage / 1048576).toFixed(1)} MB od ${(e.quota / 1048576).toFixed(0)} MB (fotografije, tlorisi, pregledi).`;
    }
    const persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : false;
    t += ' ' + (persisted ? 'Podatki so zaščiteni pred samodejnim brisanjem.' : 'Za varnost redno izvozi projekt (zip).');
  } catch (e) {}
  return t;
}

window.addEventListener('load', boot);
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  const hadCtrl = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    reg.update().catch(() => {});
    /* ob vrnitvi v aplikacijo preveri, ali je nova različica */
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', async () => {
    if (!hadCtrl || reloaded) return;          /* prva namestitev: brez osvežitve */
    reloaded = true;
    while (zaseden()) await sleep(1500);       /* osveži šele, ko ni odprtega vnosa */
    try { if (S.preg && pregSprem()) await savePreg(true); } catch (e) {}
    sessionStorage.setItem('qi_upd', '1');
    location.reload();
  });
  if (sessionStorage.getItem('qi_upd')) { sessionStorage.removeItem('qi_upd'); setTimeout(() => toast('Aplikacija posodobljena na različico ' + APP_VERSION, 4000), 800); }
}

/* ================================================================ povečava tlorisov (.zone)
   računalnik: Ctrl + kolešček (tudi razteg na sledilni ploščici), Ctrl + / Ctrl − / Ctrl 0
   telefon: razteg z dvema prstoma znotraj tlorisa */
const ZMAX = 8;
/* razmik prekrivajočih se oznak: P = [{ax, ay, w, h}] v pikslih, vrne P z x, y */
function spreadLayout(P, W, H) {
  P.forEach(p => { p.x = p.ax; p.y = p.ay; });
  for (let it = 0; it < 400; it++) {
    let moved = false;
    for (let a = 0; a < P.length; a++) for (let b = a + 1; b < P.length; b++) {
      const p = P[a], q = P[b], ox = (p.w + q.w) / 2 - Math.abs(p.x - q.x), oy = (p.h + q.h) / 2 - Math.abs(p.y - q.y);
      if (ox <= 0 || oy <= 0) continue;
      moved = true;
      let dx = q.x - p.x, dy = q.y - p.y;
      if (Math.hypot(dx, dy) < Math.min(p.w, p.h) * .6) { const ang = a * 2.39996 + b * 0.7; dx += Math.cos(ang) * p.w; dy += Math.sin(ang) * p.h; }
      const d = Math.hypot(dx, dy), push = Math.min(ox, oy) / 2 + .5;
      const kp = p.fixed ? 0 : q.fixed ? 2 : 1, kq = q.fixed ? 0 : p.fixed ? 2 : 1;   /* nepremične ovire (oznake con) */
      if (!kp && !kq) continue;
      p.x -= dx / d * push * kp; p.y -= dy / d * push * kp; q.x += dx / d * push * kq; q.y += dy / d * push * kq;
    }
    for (const p of P) { if (p.fixed) continue; if (it < 300) { p.x += (p.ax - p.x) * .01; p.y += (p.ay - p.y) * .01; }
      p.x = Math.max(p.w / 2, Math.min(W - p.w / 2, p.x)); p.y = Math.max(p.h / 2, Math.min(H - p.h / 2, p.y)); }
    if (!moved) break;
  }
  return P;
}
/* splošni komentarji po vrstnem redu točk v predlogi (splošni brez točke na začetku) */
function skomSorted(r, L) {
  const ix = st => { const i = r.predloga.postavke.findIndex(p => p.st === st); return i < 0 ? -1 : i; };
  return L.slice().sort((a, b) => ix(a.st) - ix(b.st));
}
/* splošni komentarji pregleda, oštevilčeni S1, S2 …  */
function skomNum(r) { return skomSorted(r, skomZa(r)).map((k, i) => Object.assign({ oz: 'S' + (i + 1) }, k)); }
/* izbira predloge za cono: vrednost je tip predloge (ena predloga = ena skupina con) */
function predlogaChoices(cur) {
  const P = S.proj, L = P.predloge.map(t => ({ v: t.tip, t: tipNaziv(t.tip) })).filter((x, i, a) => a.findIndex(y => y.v === x.v) === i);
  if (cur && !L.some(x => x.v === cur)) L.push({ v: cur, t: tipNaziv(cur) + ' (brez predloge)' });
  return L.length ? L : P.tipi.map(t => ({ v: t.tip, t: t.naziv }));
}
function zoomZone(el, z, cx, cy) {
  const inn = el.querySelector('.in'); if (!inn) return;
  z = Math.max(1, Math.min(ZMAX, z));
  const old = S.zoom || 1, r = el.getBoundingClientRect();
  if (cx == null) { cx = r.width / 2; cy = r.height / 2; }
  const px = el.scrollLeft + cx, py = el.scrollTop + cy;
  S.zoom = z; inn.style.width = (z * 100) + '%';
  el.scrollLeft = px * z / old - cx; el.scrollTop = py * z / old - cy;
  if (typeof spreadPins === 'function') spreadPins(inn);
}
function zoneOnScreen() { return $('#zone') || $('#pzone'); }
document.addEventListener('wheel', ev => {
  const el = ev.target.closest && ev.target.closest('.zone'); if (!el || !ev.ctrlKey) return;
  ev.preventDefault();
  const r = el.getBoundingClientRect();
  zoomZone(el, (S.zoom || 1) * Math.exp(-Math.max(-50, Math.min(50, ev.deltaY * (ev.deltaMode ? 33 : 1))) * 0.006), ev.clientX - r.left, ev.clientY - r.top);
}, { passive: false });
document.addEventListener('keydown', ev => {
  if (!(ev.ctrlKey || ev.metaKey)) return;
  const el = zoneOnScreen(); if (!el) return;
  const k = ev.key;
  if (k === '+' || k === '=' || k === 'Add') { ev.preventDefault(); zoomZone(el, (S.zoom || 1) * 1.25); }
  else if (k === '-' || k === 'Subtract') { ev.preventDefault(); zoomZone(el, (S.zoom || 1) / 1.25); }
  else if (k === '0') { ev.preventDefault(); zoomZone(el, 1); }
});
let PINCH = null;
const tDist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
document.addEventListener('touchstart', ev => {
  const el = ev.target.closest && ev.target.closest('.zone'); if (!el || ev.touches.length !== 2) return;
  ev.preventDefault();
  if (typeof Z !== 'undefined' && Z) { Z.cur = null; Z.mv = null; }
  PINCH = { el, d: tDist(ev.touches), z: S.zoom || 1 }; el.classList.add('pinching');
}, { passive: false });
document.addEventListener('touchmove', ev => {
  if (!PINCH || ev.touches.length !== 2) return;
  ev.preventDefault();
  const r = PINCH.el.getBoundingClientRect(), t = ev.touches;
  zoomZone(PINCH.el, PINCH.z * tDist(t) / PINCH.d, (t[0].clientX + t[1].clientX) / 2 - r.left, (t[0].clientY + t[1].clientY) / 2 - r.top);
}, { passive: false });
document.addEventListener('touchend', ev => { if (PINCH && ev.touches.length < 2) { PINCH.el.classList.remove('pinching'); PINCH = null; if (typeof zDraw === 'function' && $('#zsvg')) zDraw(); } });
/* povečava cele aplikacije je zaklenjena (sicer gumbi levo in desno uidejo z zaslona). Povečuje se samo tam, kjer je predvideno:
   tloris (.zone) in iskalo kamere imata svojo povečavo; fotografijo poveča ogled slike. iOS nastavitev v <meta viewport> ne upošteva vedno, zato še tukaj. */
['gesturestart', 'gesturechange', 'gestureend'].forEach(n => document.addEventListener(n, ev => ev.preventDefault(), { passive: false }));
document.addEventListener('touchmove', ev => { if (ev.touches.length > 1) ev.preventDefault(); }, { passive: false });
/* povečava slike v ogledu: razteg z dvema prstoma ali dvojni dotik, premik z enim prstom */
function slikaZoom(img) {
  let z = 1, x = 0, y = 0, g = null, last = 0;
  const box = img.parentElement, put = () => { const mx = Math.max(0, (img.clientWidth * z - box.clientWidth) / 2), my = Math.max(0, (img.clientHeight * z - box.clientHeight) / 2);
    x = Math.max(-mx, Math.min(mx, x)); y = Math.max(-my, Math.min(my, y)); img.style.transform = z > 1 ? `translate(${x}px,${y}px) scale(${z})` : ''; };
  const zac = t => { g = t.length > 1 ? { d: tDist(t), z } : t.length ? { x: t[0].clientX - x, y: t[0].clientY - y } : null; };
  box.style.overflow = 'hidden';
  box.addEventListener('touchstart', e => { zac(e.touches);
    if (e.touches.length === 1) { const t = Date.now(); if (t - last < 300) { z = z > 1 ? 1 : 2.5; x = y = 0; put(); zac(e.touches); } last = t; } }, { passive: true });
  box.addEventListener('touchmove', e => { e.preventDefault(); const t = e.touches; if (!g) return;
    if (t.length > 1 && g.d) z = Math.max(1, Math.min(6, g.z * tDist(t) / g.d)); else if (t.length === 1 && g.x != null) { x = t[0].clientX - g.x; y = t[0].clientY - g.y; } put(); }, { passive: false });
  box.addEventListener('touchend', e => zac(e.touches));
  box.addEventListener('wheel', e => { e.preventDefault(); z = Math.max(1, Math.min(6, z * Math.exp(-e.deltaY * .003))); put(); }, { passive: false });
}

/* zgodovina vnosov po poljih (predlogi samo za isto polje) */
function histGet() { try { return JSON.parse(localStorage.getItem('qi_hist') || '{}'); } catch (e) { return {}; } }
function histAdd(key, val) {
  val = String(val || '').trim(); if (!val) return;
  const h = histGet(), L = (h[key] || []).filter(x => x.toLowerCase() !== val.toLowerCase());
  L.unshift(val); h[key] = L.slice(0, 30);
  try { localStorage.setItem('qi_hist', JSON.stringify(h)); } catch (e) {}
}
const hk = (tpl, f, sub) => tpl + '|' + f + '|' + sub;
function histList(id, key) { return ''; }
function histChips() { return ''; }   /* predlogi iz zgodovine izklopljeni */

/* ================================================================ tloris brez belega papirja
   Sliko načrta pretvorimo v prozoren PNG: alfa = temnost piksla (bel papir → povsem prozoren, črte ostanejo).
   Izračuna se enkrat na sliko (predpomnjeno), slike z razredom .plan-t se zamenjajo samodejno. */
const PLAN_T = new Map();
/* je bila slika res narisana? (tloris je neprosojen; preveri vzorec pikslov) */
const platnoOk = (a, vse) => { const k = Math.max(1, Math.floor(a.length / 240)); let n = 0, m = 0; for (let i = 0; i < 60 && i * k * 4 + 3 < a.length; i++) { m++; if (a[i * k * 4 + 3]) n++; } return vse ? n === m : n > 3; };
function planTransparent(src) {
  if (PLAN_T.has(src)) return PLAN_T.get(src);
  const p = new Promise((res, rej) => {
    const im = new Image();
    im.onload = async () => {
      try { await im.decode(); } catch (e) {}
      /* iPhone ob pomanjkanju pomnilnika vrne prazno platno (prozorno = »črno«, tloris je bil enobarvno siv): poskusi znova z manjšim */
      let c, g, d, a;
      for (const mpx of [16e6, 8e6, 4e6, 2e6]) {   /* polna ločljivost, a pod mejo platna v iOS (16,7 Mpx) */
        const sc = Math.min(1, Math.sqrt(mpx / (im.naturalWidth * im.naturalHeight)));
        c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * sc); c.height = Math.round(im.naturalHeight * sc);
        g = c.getContext('2d'); d = null;
        try { g.drawImage(im, 0, 0, c.width, c.height); d = g.getImageData(0, 0, c.width, c.height); a = d.data; } catch (e) {}
        if (d && platnoOk(a)) break;
        c.width = c.height = 0; d = null; await new Promise(r => setTimeout(r, 120));
      }
      if (!d) return rej(new Error('platno'));
      for (let i = 0; i < a.length; i += 4) {
        const l = (a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11) / 255;
        let al = (1 - l) * 1.25; al = al < 0.06 ? 0 : al > 1 ? 1 : al;   /* skoraj bel papir → 0 */
        a[i] = a[i + 1] = a[i + 2] = 0; a[i + 3] = Math.round(al * 255);
      }
      g.putImageData(d, 0, 0);
      c.toBlob(b => { c.width = c.height = 0; b ? res(URL.createObjectURL(b)) : rej(new Error('png')); }, 'image/png');
    };
    im.onerror = rej; im.src = src;
  });
  PLAN_T.set(src, p); p.catch(() => PLAN_T.delete(src));
  return p;
}
function planFix(root) {
  (root || document).querySelectorAll('img.plan-t:not([data-pt])').forEach(img => {
    const src = img.getAttribute('src'); if (!src) return;
    img.dataset.pt = '1';
    planTransparent(src).then(u => { img.src = u; img.classList.add('pt-ok'); }).catch(() => img.classList.add('pt-ok'));
  });
}
new MutationObserver(() => planFix()).observe(document.documentElement, { childList: true, subtree: true });

/* ================================================================ oster tloris iz PDF (kot zemljevidi)
   Med premikanjem/zoomom je vidna hitra slika; ko se ustavi, iz shranjenega PDF izrišemo le vidni del
   v ločljivosti zaslona – neprosojno, v barvi ozadja, nad sliko in pod conami/pini. */
const PDFDOC = new Map();
async function planPdfDoc(k) {
  if (!PDFDOC.has(k)) PDFDOC.set(k, (async () => { const u = await imgGet(k); if (!u) return null; const L = await pdfjs(); return L.getDocument({ data: dataUrlBytes(u) }).promise; })());
  try { return await PDFDOC.get(k); } catch (e) { PDFDOC.delete(k); return null; }
}
const bgOf = el => { for (let x = el; x; x = x.parentElement) { const c = getComputedStyle(x).backgroundColor; if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c; } return 'rgb(255,255,255)'; };
function planSharpBind(img) {
  const sc = img.closest('.zone'); if (!sc || img.dataset.sh) return;
  const e = (S.proj && S.proj.etaze || []).find(x => x.id === img.dataset.et); if (!e || !e.pdf) return;
  img.dataset.sh = '1';
  let t = null, task = null, tok = 0;
  const go = () => { clearTimeout(t); t = setTimeout(draw, 260); };
  const draw = async () => {
    if (!img.isConnected) return;
    const my = ++tok;
    const ir = img.getBoundingClientRect(), cr = sc.getBoundingClientRect();
    const L = Math.max(ir.left, cr.left), T = Math.max(ir.top, cr.top), R = Math.min(ir.right, cr.right), B = Math.min(ir.bottom, cr.bottom);
    if (R - L < 4 || B - T < 4) return;
    const x0 = (L - ir.left) / ir.width, y0 = (T - ir.top) / ir.height, x1 = (R - ir.left) / ir.width, y1 = (B - ir.top) / ir.height;
    let dpr = Math.min(window.devicePixelRatio || 1, 3); const W0 = (R - L) * dpr, H0 = (B - T) * dpr, k = Math.min(1, Math.sqrt(12e6 / (W0 * H0)));
    const W = Math.round(W0 * k), H = Math.round(H0 * k);
    const doc = await planPdfDoc(e.pdf.k); if (!doc || my !== tok) return;
    const page = await doc.getPage(e.pdf.p || 1), v1 = page.getViewport({ scale: 1 });
    const s = W / ((x1 - x0) * v1.width);
    const vp = page.getViewport({ scale: s, offsetX: -x0 * v1.width * s, offsetY: -y0 * v1.height * s });
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    try { if (task) task.cancel(); task = page.render({ canvasContext: g, viewport: vp }); await task.promise; } catch (er) { return; }
    if (my !== tok || !img.isConnected) return;
    /* papir → barva ozadja, črte → barva črt (kot prozorna slika s prosojnostjo) */
    const dark = document.documentElement.classList.contains('dark');
    const bg = (bgOf(sc).match(/\d+/g) || [255, 255, 255]).map(Number), ln = dark ? [255, 255, 255] : [0, 0, 0], op = dark ? 0.5 : 0.6;
    const d = g.getImageData(0, 0, W, H), a = d.data; if (!platnoOk(a)) { c.width = c.height = 0; return; }   /* ni pomnilnika: ostane hitra slika */
    for (let i = 0; i < a.length; i += 4) {
      const l = (a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11) / 255; let al = (1 - l) * 1.25; al = (al < 0.06 ? 0 : al > 1 ? 1 : al) * op;
      a[i] = bg[0] + (ln[0] - bg[0]) * al; a[i + 1] = bg[1] + (ln[1] - bg[1]) * al; a[i + 2] = bg[2] + (ln[2] - bg[2]) * al; a[i + 3] = 255;
    }
    g.putImageData(d, 0, 0);
    const par = img.parentNode, pr = par.getBoundingClientRect();
    c.className = 'psharp';
    Object.assign(c.style, { left: (L - pr.left) / pr.width * 100 + '%', top: (T - pr.top) / pr.height * 100 + '%', width: (R - L) / pr.width * 100 + '%', height: (B - T) / pr.height * 100 + '%' });
    par.querySelectorAll('canvas.psharp').forEach(x => { x.remove(); x.width = x.height = 0; });
    img.after(c);
  };
  sc.addEventListener('scroll', go, { passive: true });
  new ResizeObserver(go).observe(img);
  if (img.complete) go(); else img.addEventListener('load', go, { once: true });
}
new MutationObserver(() => document.querySelectorAll('img.plan-t[data-et]:not([data-sh])').forEach(planSharpBind)).observe(document.documentElement, { childList: true, subtree: true });
