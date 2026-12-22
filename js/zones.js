'use strict';
/* ================================================================ tlorisi (etaže) */
let PDFJS = null;
async function pdfjs() {
  if (PDFJS) return PDFJS;
  PDFJS = await import('../lib/pdf.min.mjs');
  PDFJS.GlobalWorkerOptions.workerSrc = new URL('lib/pdf.worker.min.mjs', location.href).href;
  return PDFJS;
}
function loadImage(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Slike ni mogoče prebrati.')); i.src = src; });
}
function canvasToJpeg(c, q) { return c.toDataURL('image/jpeg', q || 0.88); }
const MAX_PLAN = 4800;

async function onTlorisFile(input) {
  const f = input.files && input.files[0];
  input.value = '';
  if (!f) return;
  await importPlan(await f.arrayBuffer(), f.name, f.type);
  renderProj('tlorisi');
}
const planName = n => String(n || '').replace(/\.[^.]+$/, '').replace(/^\d+[\s_-]+/, '').trim() || n;

/* tloris iz PDF ali slike; vrne število dodanih etaž */
async function importPlan(buf, fileName, mime, quiet, replaceId) {
  const base = planName(fileName);
  let added = 0, pdfKey = null;
  try {
    if (/pdf$/i.test(mime || '') || /\.pdf$/i.test(fileName)) {
      const lib = await run(() => pdfjs(), 'Pripravljam PDF …');
      const doc = await run(async () => lib.getDocument({ data: new Uint8Array(buf).slice() }).promise, 'Berem PDF …');
      const names = {};
      try {
        const ol = await doc.getOutline();
        for (const it of ol || []) {
          let d = it.dest; if (typeof d === 'string') d = await doc.getDestination(d);
          if (Array.isArray(d) && d[0]) names[(await doc.getPageIndex(d[0])) + 1] = it.title;
        }
      } catch (e) {}
      /* izvirni PDF shranimo za ostro izrisovanje pri povečavi */
      try { let b = ''; const u8 = new Uint8Array(buf); for (let i = 0; i < u8.length; i += 0x8000) b += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
        pdfKey = await imgPut('data:application/pdf;base64,' + btoa(b), 'pdf_' + uid()); } catch (e) { console.warn(e); }
      let pages = [1];
      if (replaceId && doc.numPages > 1) {
        const n = parseInt(await ask(`PDF ima ${doc.numPages} strani. Katera stran je nov tloris (1–${doc.numPages})?`, '1'), 10);
        if (!(n >= 1 && n <= doc.numPages)) return 0; pages = [n];
      } else if (doc.numPages > 1 && quiet) pages = Array.from({ length: doc.numPages }, (_, i) => i + 1);
      else if (doc.numPages > 1) {
        const a = await choose(`${fileName}: PDF ima ${doc.numPages} strani. Kaj uvozim?`, ['Vse strani (vsaka je svoja etaža)', 'Samo izbrano stran']);
        if (a === null) return 0;
        if (a === 0) pages = Array.from({ length: doc.numPages }, (_, i) => i + 1);
        else { const n = parseInt(await ask('Številka strani (1–' + doc.numPages + '):', '1'), 10); if (!(n >= 1 && n <= doc.numPages)) return 0; pages = [n]; }
      }
      for (const n of pages) {
        const url = await run(async () => {
          const page = await doc.getPage(n);
          const v1 = page.getViewport({ scale: 1 });
          const sc = Math.min(MAX_PLAN / Math.max(v1.width, v1.height), 6);
          const v = page.getViewport({ scale: sc });
          const c = document.createElement('canvas'); c.width = Math.round(v.width); c.height = Math.round(v.height);
          const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
          await page.render({ canvasContext: g, viewport: v }).promise;
          return canvasToJpeg(c);
        }, `Pretvarjam ${base}${pages.length > 1 ? ', stran ' + n : ''} …`);
        if (replaceId) { await replacePlan(replaceId, url, pdfKey ? { k: pdfKey, p: n } : null); added++; continue; }
        const def = pages.length > 1 ? (names[n] || `${base} – stran ${n}`) : base;
        const ime = quiet ? def : await ask(`Ime etaže${pages.length > 1 ? ' za stran ' + n : ''} (npr. Pritličje, 1. nadstropje, Streha):`, def);
        if (ime === null) continue;
        await addEtaza(ime || def, url, pdfKey ? { k: pdfKey, p: n } : null); added++;
      }
    } else {
      const url = await run(async () => {
        const img = await loadImage(URL.createObjectURL(new Blob([buf], { type: mime || 'image/jpeg' })));
        const sc = Math.min(1, MAX_PLAN / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        return canvasToJpeg(c);
      }, 'Pripravljam sliko …');
      if (replaceId) { await replacePlan(replaceId, url, null); return 1; }
      const ime = quiet ? base : await ask('Ime etaže (npr. Pritličje):', base);
      if (ime === null) return 0;
      await addEtaza(ime || base, url); added++;
    }
  } catch (e) { console.error(e); toast('Tlorisa ni bilo mogoče uvoziti: ' + (!buf.byteLength ? 'datoteka je prazna.' : /password/i.test(e.name + errMsg(e)) ? 'PDF je zaščiten z geslom.' : /InvalidPDF|MissingPDF|FormatError/i.test(e.name) || /Invalid PDF/i.test(errMsg(e)) ? 'datoteka ni veljaven PDF ali je poškodovana.' : errMsg(e)), 6000); }
  finally { if (pdfKey) await imgPocisti([pdfKey]).catch(e => console.warn(e)); }   /* preklican uvoz: PDF ni v rabi */
  return added;
}

/* tlorisi iz mape <projekt>/Tlorisi na Drivu – izbira po imenih */

/* posodobi načrt etaže: nova slika, cone ostanejo na istih mestih (relativno), izrezi se naredijo znova */
async function replacePlan(id, dataUrl, pdf) {
  const P = S.proj, e = P.etaze.find(x => x.id === id); if (!e) return;
  const img = await loadImage(dataUrl);
  const stari = e.pdf && e.pdf.k, r0 = e.w / e.h, r1 = img.naturalWidth / img.naturalHeight;
  await imgPut(dataUrl, e.img || 'plan_' + id);
  if (!e.img) e.img = 'plan_' + id;
  Object.assign(e, { w: img.naturalWidth, h: img.naturalHeight, posodobljen: nowStr(), ver: Date.now() });
  if (pdf) e.pdf = pdf; else delete e.pdf;
  const cone = P.cone.filter(c => c.etaza === id);
  await run(async () => { for (const c of cone) { loading(true, 'Izrezujem ' + c.ime + ' …'); c.crop = await makeCrop(c); } }, 'Izrezujem cone …');
  await saveProj(); if (stari) { await imgPocisti([stari]); PDFDOC.delete(stari); }
  toast(Math.abs(r0 - r1) / r0 > 0.03 ? 'Tloris posodobljen. Razmerje strani je drugačno – preveri cone.' : 'Tloris posodobljen.', 5000);
}
async function onPlanReplace(input, id) {
  const f = input.files && input.files[0]; input.value = '';
  if (!f) return;
  const e = S.proj.etaze.find(x => x.id === id), n = S.proj.cone.filter(c => c.etaza === id).length;
  if (n && !await sure(`Zamenjam tloris »${e.ime}« z ${f.name}?\n\nCone (${n}) ostanejo na istih mestih.`, 'Posodobi')) return;
  if (await importPlan(await f.arrayBuffer(), f.name, f.type, true, id)) openEtaza(id);
}

async function addEtaza(ime, dataUrl, pdf) {
  const img = await loadImage(dataUrl);
  const id = 'e_' + uid();
  const imgId = await imgPut(dataUrl, 'plan_' + id);
  S.proj.etaze.push(Object.assign({ id, ime, img: imgId, w: img.naturalWidth, h: img.naturalHeight }, pdf ? { pdf } : {}));
  await saveProj();
}

/* ================================================================ urejevalnik con */
const Z = { e: null, mode: 'pan', cur: null, pts: [], img: null, sel: null };

async function openEtaza(id) {
  const e = S.proj.etaze.find(x => x.id === id);
  const src = await imgGet(e.img);
  if (!src) return toast('Slika tlorisa manjka na tej napravi.');
  Object.assign(Z, { e, mode: 'pan', cur: null, pts: [], src, sel: null, redraw: null, moveId: null, off: [0, 0], mv: null });
  /* stanje con kot na tlorisu: siva brez seznama, rumena odprt, zelena zaključen */
  Z.st = {}; { const by = {}; (await pregledi(S.proj.id)).forEach(r => (by[r.cona] = by[r.cona] || []).push(r));
    Object.keys(by).forEach(k => { Z.st[k] = by[k].every(r => r.stanje === 'Zaključeno') ? 'z' : 'y'; }); }
  S.zoom = 1;
  renderEtaza();
}

function renderEtaza() {
  const e = Z.e, z0 = $('#zsvg') && $('#zone'), lega = z0 && z0.dataset.e === e.id ? [z0.scrollLeft, z0.scrollTop, window.scrollY] : null;
  const modeBtn = (m, t) => `<button class="btn mini ${Z.mode === m ? 'on' : ''}" onclick="zMode('${m}')">${t}</button>`;
  render(head(`<button onclick="renderProj('tlorisi')">Nazaj</button>`, e.ime, `<button class="r" onclick="etazaMenu()">Uredi</button>`) + `
  <main>
    <div class="tool-row">
      ${modeBtn('pan', 'Premikaj')}${modeBtn('rect', 'Pravokotnik')}${modeBtn('poly', 'Večkotnik')}
      <span style="flex:1"></span>
      <button class="btn mini" aria-label="Pomanjšaj" onclick="zZoom(-1)">−</button><button class="btn mini" aria-label="Povečaj" onclick="zZoom(1)">+</button>
    </div>
    <div class="hint" id="zHint" style="padding:0 16px 6px">${zHint()}</div>
    <div class="pad"><div class="zone ${Z.mode === 'pan' ? '' : 'draw'}" id="zone" data-e="${esc(e.id)}" style="max-height:66vh"><div class="in" style="width:${S.zoom * 100}%">
      <img class="plan-t" data-et="${esc(e.id)}" src="${Z.src}" draggable="false">
      <svg id="zsvg" viewBox="0 0 ${e.w} ${e.h}" preserveAspectRatio="none"></svg>
    </div></div></div>
    <div class="sec">
      ${nrow({ ico: 'edit', title: 'Preimenuj tloris', sub: esc(e.ime), on: `renameEtaza(${jsq(e.id)})` })}
      <label class="nrow fileb">${ICO.plan}<div class="nb"><b>Posodobi tloris</b><small>PDF ali slika · cone ostanejo${e.posodobljen ? ' · posodobljen ' + esc(fmtDate(e.posodobljen)) : ''}</small></div><input type="file" accept="application/pdf,image/*" onchange="onPlanReplace(this,${jsq(e.id)})"></label>
      ${nrow({ ico: 'folder', title: 'Kopiraj cone na druge tlorise', on: 'renderCopyZones()' })}
    </div>
    <div class="sec">${S.proj.cone.filter(c => c.etaza === e.id).sort((a, b) => a.ime.localeCompare(b.ime, 'sl', { numeric: true })).map(c => `
      ${lp(nrow({ dot: zCol(c.tip), title: esc(c.ime), sub: esc([c.naziv, tipNaziv(c.tip)].filter(Boolean).join(' · ')), on: `zoneMenu(${jsq(c.id)})` }), `lpCona(${jsq(c.id)})`)}`).join('') || '<div class="empty">Še ni con.</div>'}</div>
  </main>
  ${Z.mode === 'move' ? `<div class="bar"><button class="btn" onclick="zMoveDone(false)">Prekliči</button><button class="btn pri" onclick="zMoveDone(true)">✓ Končaj premik</button></div>` : ''}
  ${Z.mode === 'poly' ? `<div class="bar"><button class="btn" onclick="Z.pts.pop();zDraw()">↶ Točka</button><button class="btn pri" onclick="zPolyDone()">✓ Zaključi lik</button></div>` : ''}`);
  zDraw();
  zBind();
  if (lega) { const z = $('#zone'); z.scrollLeft = lega[0]; z.scrollTop = lega[1]; window.scrollTo(0, lega[2]); }   /* pogled ostane, kjer je bil */
}
function zHint() {
  const c = Z.redraw && Z.mode !== 'pan' && S.proj.cone.find(x => x.id === Z.redraw);
  return tp((c ? `<b>Rišeš znova cono ${esc(c.ime)}.</b> ` : '') + zHint0());
}
function zHint0() {
  return Z.mode === 'pan' ? 'Tapni cono za urejanje ali izberi Pravokotnik / Večkotnik.'
    : Z.mode === 'move' ? 'Povleci s prstom kjerkoli po tlorisu, da premakneš cono ' + esc((S.proj.cone.find(c => c.id === Z.moveId) || {}).ime || '') + '.'
    : Z.mode === 'rect' ? 'Povleci od kota do kota.'
    : 'Tapaj oglišča, nato »Zaključi lik«.';
}
function zMode(m) { Z.mode = m; Z.pts = []; Z.cur = null; if (m === 'pan') Z.redraw = null; renderEtaza(); }
function zZoom(d) { const el = $('#zone'); if (el) zoomZone(el, (S.zoom || 1) * (d > 0 ? 1.5 : 1 / 1.5)); }

const ZCOL = { S: '#3b5b7a', CA: '#a0702a', R: '#6b5a8e', F: '#3d7a72', G: '#5f6b4e' };
const zCol = t => ZCOL[t] || '#5a5a5a';
function zDraw() {
  const e = Z.e, svg = $('#zsvg'); if (!svg) return;
  const W = e.w, H = e.h, lw = Math.max(2, W / 500), fs = Math.max(14, W / 70);
  const P = pts => pts.map(p => (p[0] * W).toFixed(1) + ',' + (p[1] * H).toFixed(1)).join(' ');
  let h = S.proj.cone.filter(c => c.etaza === e.id).map(c0 => {
    const c = (Z.mode === 'move' && c0.id === Z.moveId) ? Object.assign({}, c0, { pts: c0.pts.map(p => [p[0] + Z.off[0], p[1] + Z.off[1]]) }) : c0;
    const col = (Z.mode === 'move' && c0.id === Z.moveId) ? '#e1a514' : zCol(c.tip), cx = c.pts.reduce((s, p) => s + p[0], 0) / c.pts.length * W, cy = c.pts.reduce((s, p) => s + p[1], 0) / c.pts.length * H;
    return `<g data-z="${esc(c.id)}"><polygon points="${P(c.pts)}" class="zp st ${(Z.mode === 'move' && c0.id === Z.moveId) ? 'y sel' : ((Z.st || {})[c.ime] || 'g')}" style="stroke-width:${lw * 1.5}"/>
      <text x="${cx}" y="${cy}" font-size="${fs * 0.8}" font-weight="600" text-anchor="middle" dominant-baseline="middle" class="zlbl">${esc(c.ime)}</text></g>`;
  }).join('');
  if (Z.cur) {
    const [a, b] = [Z.cur.p0, Z.cur.p1];
    h += `<rect x="${Math.min(a[0], b[0]) * W}" y="${Math.min(a[1], b[1]) * H}" width="${Math.abs(b[0] - a[0]) * W}" height="${Math.abs(b[1] - a[1]) * H}" fill="#e1a514" fill-opacity="0.15" stroke="#e1a514" stroke-width="${lw}" stroke-dasharray="${lw * 4} ${lw * 3}"/>`;
  }
  if (Z.pts.length) {
    h += `<polyline points="${P(Z.pts)}" fill="#e1a514" fill-opacity="0.15" stroke="#e1a514" stroke-width="${lw}" stroke-dasharray="${lw * 4} ${lw * 3}"/>`;
    h += Z.pts.map(p => `<circle cx="${p[0] * W}" cy="${p[1] * H}" r="${lw * 3}" fill="#e1a514"/>`).join('');
  }
  svg.innerHTML = `<defs><filter id="zfe" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${W / 700}"/></filter></defs>` + h;
}
function zPt(ev) {
  const r = $('#zsvg').getBoundingClientRect();
  return [Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height))];
}
function zBind() {
  const svg = $('#zsvg');
  svg.onclick = ev => {
    if (Z.mode === 'pan') { const g = ev.target.closest('[data-z]'); if (g) zoneMenu(g.dataset.z); }
    else if (Z.mode === 'poly') { Z.pts.push(zPt(ev)); zDraw(); }
  };
  svg.onpointerdown = ev => {
    if (Z.mode === 'move') { ev.preventDefault(); svg.setPointerCapture(ev.pointerId); Z.mv = { p: zPt(ev), o: Z.off.slice() }; return; }
    if (Z.mode !== 'rect') return;
    ev.preventDefault(); svg.setPointerCapture(ev.pointerId);
    const p = zPt(ev); Z.cur = { p0: p, p1: p };
  };
  svg.onpointermove = ev => {
    if (Z.mode === 'move' && Z.mv) { const p = zPt(ev); Z.off = zVmejah([Z.mv.o[0] + p[0] - Z.mv.p[0], Z.mv.o[1] + p[1] - Z.mv.p[1]]); zDraw(); return; }
    if (Z.mode === 'rect' && Z.cur) { Z.cur.p1 = zPt(ev); zDraw(); }
  };
  svg.onpointerup = svg.onpointercancel = () => {
    if (Z.mode === 'move') { Z.mv = null; return; }
    if (Z.mode !== 'rect' || !Z.cur) return;
    const [a, b] = [Z.cur.p0, Z.cur.p1]; Z.cur = null;
    if (Math.abs(b[0] - a[0]) < 0.01 || Math.abs(b[1] - a[1]) < 0.01) { zDraw(); return; }
    const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
    newZone([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
  };
}
function zPolyDone() {
  if (Z.pts.length < 3) return toast('Označi vsaj 3 oglišča.');
  newZone(Z.pts.slice());
}

function suggestName() {
  const names = S.proj.cone.map(c => c.ime);
  const last = names.filter(n => /\d+$/.test(n)).sort((a, b) => a.localeCompare(b, 'sl', { numeric: true })).pop();
  if (!last) return '';
  const m = last.match(/^(.*?)(\d+)$/);
  let n = String(+m[2] + 1).padStart(m[2].length, '0');
  let s = m[1] + n;
  while (names.includes(s)) { n = String(+n + 1).padStart(m[2].length, '0'); s = m[1] + n; }
  return s;
}

async function zoneForm(c) {
  const f = await form(c.id ? 'Uredi cono' : 'Nova cona', [
    { key: 'ime', label: 'Oznaka cone (npr. A-0101)', value: c.ime || '', req: true, preveri: v => S.proj.cone.some(x => x.ime === v && x.id !== c.id) ? `Cona »${v}« že obstaja.` : '' },
    { key: 'tip', label: 'Predloga', value: c.tip || S.tip || (S.proj.predloge[0] || S.proj.tipi[0]).tip, choices: predlogaChoices(c.tip) },
    { key: 'naziv', label: 'Opis (neobvezno, npr. Stanovanje 3-sobno)', value: c.naziv || '' }
  ], 'Shrani');
  if (!f) return null;
  return f;
}

async function newZone(pts) {
  if (Z.redraw) {
    const c = S.proj.cone.find(x => x.id === Z.redraw); Z.redraw = null;
    if (c) { const st = c.pts; c.pts = pts; await run(async () => { c.crop = await makeCrop(c); await ohraniLego(S.proj, c.ime, st, pts); }, 'Izrezujem cono …'); await saveProj(); toast('Oblika cone ' + c.ime + ' posodobljena.'); }
    Z.pts = []; Z.mode = 'pan'; return renderEtaza();
  }
  const f = await zoneForm({ ime: suggestName() });
  if (!f) { if (Z.mode !== 'poly') Z.pts = []; zDraw(); return; }   /* narisana oglišča večkotnika ostanejo */
  const c = { id: 'c_' + uid(), ime: f.ime, tip: f.tip, naziv: f.naziv, etaza: Z.e.id, pts };
  await run(async () => { c.crop = await makeCrop(c); }, 'Izrezujem cono …');
  S.proj.cone.push(c);
  await saveProj();
  Z.pts = []; Z.mode = 'pan';
  toast('Cona ' + c.ime + ' dodana.');
  renderEtaza();
}

async function zoneMenu(id) {
  const c = S.proj.cone.find(x => x.id === id);
  const a = await choose(`Cona ${c.ime}`, ['Uredi oznako ali predlogo', 'Premakni ali popravi obliko', 'Prikaži izrez', 'Izbriši cono', 'Opravila cone']);
  if (a === 4) return renderOpravila(c.ime, 'cone');
  if (a === 1) return zoneEditShape(id);
  if (a === 0) {
    const f = await zoneForm(c); if (!f) return;
    if (f.tip !== c.tip) { const k = (await pregledi(S.proj.id)).filter(r => r.cona === c.ime).length;
      if (k && !await sure(`Cona ${c.ime} že ima sezname (${k}) po predlogi »${tipNaziv(c.tip)}«.\n\nTi ostanejo po stari predlogi. Novi bodo po »${tipNaziv(f.tip)}«.`, 'Zamenjaj predlogo')) return; }
    const old = c.ime;
    Object.assign(c, f);
    if (old !== c.ime) await preimenujCone(S.proj, { [old]: c.ime });
    await saveProj(); renderEtaza();
  } else if (a === 2) {
    const src = await imgGet(c.crop);
    const ov = $('#ov');
    ov.innerHTML = `<div class="top"><button onclick="closeOv()">✕ Zapri</button><span>${esc(c.ime)}</span><span></span></div><div class="cv"><img src="${src}" style="max-width:100%;max-height:100%;background:#fff"></div>`;
    ov.style.display = 'flex';
  } else if (a === 3) return delCona(id);
}

async function etazaMenu() {
  const a = await choose(Z.e.ime, ['Kopiraj cone na druge tlorise', 'Preimenuj tloris', 'Izbriši tloris …']);
  if (a === 0) return renderCopyZones();
  if (a === 1) return renameEtaza(Z.e.id);
  if (a === 2) return delEtaza(Z.e.id);
}

/* izrez cone iz tlorisa etaže; zunaj večkotnika posvetljeno */
/* okvir izreza cone (lega opravil je shranjena glede nanj) */
function okvirCone(pts) {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), pad = 0.03;
  return [Math.max(0, Math.min(...xs) - pad), Math.max(0, Math.min(...ys) - pad), Math.min(1, Math.max(...xs) + pad), Math.min(1, Math.max(...ys) + pad)];
}
/* nova oblika cone: opravila ostanejo na istem mestu tlorisa */
async function ohraniLego(P, ime, stare, nove, premik) {   /* premik: opravila gredo s cono (okvir ob robu tlorisa ima drugačno velikost) */
  if (!stare || stare.length < 3 || !nove || nove.length < 3) return 0;
  const a = okvirCone(stare).map((v, i) => v + (premik ? premik[i % 2] : 0)), b = okvirCone(nove); if (a.every((v, i) => Math.abs(v - b[i]) < 1e-9)) return 0;
  const f = (v, i) => +Math.max(0, Math.min(1, (a[i] + v * (a[i + 2] - a[i]) - b[i]) / (b[i + 2] - b[i]))).toFixed(4), now = Date.now(); let n = 0;
  for (const r of await pregledi(P.id)) {
    if (r.cona !== ime) continue; let ch = false;
    for (const o of (r.opombe || [])) {
      const L = [o, ...(o.tocke || [])].filter(q => q.x !== '' && q.x != null); if (!L.length) continue;
      r.ts = r.ts || {}; L.forEach(q => { q.x = f(+q.x, 0); q.y = f(+q.y, 1); }); zigDelov(r, o.id, ['lo'], now); ch = true; n++;
    }
    if (ch) { r.dirty = true; await DB.put('preg', r.id, r); }
  }
  return n;
}
async function makeCrop(c) {
  const e = S.proj.etaze.find(x => x.id === c.etaza);
  const img = await loadImage(await imgGet(e.img));
  const W = img.naturalWidth, H = img.naturalHeight;
  const xs = c.pts.map(p => p[0]), ys = c.pts.map(p => p[1]);
  const pad = 0.03;
  const x0 = Math.max(0, Math.min(...xs) - pad), y0 = Math.max(0, Math.min(...ys) - pad);
  const x1 = Math.min(1, Math.max(...xs) + pad), y1 = Math.min(1, Math.max(...ys) + pad);
  const sw = (x1 - x0) * W, sh = (y1 - y0) * H;
  const sc = Math.min(2.5, 2000 / Math.max(sw, sh));
  const cv = document.createElement('canvas'); cv.width = Math.round(sw * sc); cv.height = Math.round(sh * sc);
  const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
  g.drawImage(img, x0 * W, y0 * H, sw, sh, 0, 0, cv.width, cv.height);
  const tx = p => [(p[0] - x0) * W * sc, (p[1] - y0) * H * sc];
  g.save();
  g.beginPath(); g.rect(0, 0, cv.width, cv.height);
  c.pts.map(tx).forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath();
  g.fillStyle = 'rgba(255,255,255,0.65)'; g.fill('evenodd');
  g.restore();
  g.beginPath(); c.pts.map(tx).forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath();
  /* brez obrobe – ploskovno */
  c.box = [x0, y0, x1, y1];
  return imgPut(canvasToJpeg(cv, 0.9), 'crop_' + c.id);
}

/* ================================================================ premik / ponovno risanje cone */
async function zoneEditShape(id) {
  const c = S.proj.cone.find(x => x.id === id);
  const a = await choose(`Cona ${c.ime} – oblika`, ['Premakni cono (povleci)', 'Nariši znova – pravokotnik', 'Nariši znova – večkotnik']);
  if (a === null) return;
  if (a === 0) { Z.mode = 'move'; Z.moveId = id; Z.off = [0, 0]; renderEtaza(); return; }
  Z.redraw = id; zMode(a === 1 ? 'rect' : 'poly');
}
/* premik se ustavi ob robu tlorisa; oblika cone ostane enaka */
function zVmejah(o) {
  const c = S.proj.cone.find(x => x.id === Z.moveId); if (!c) return o;
  return o.map((v, i) => { const q = c.pts.map(p => p[i]); return Math.max(-Math.min(...q), Math.min(1 - Math.max(...q), v)); });
}
async function zMoveDone(ok) {
  const c = S.proj.cone.find(x => x.id === Z.moveId);
  if (ok && c && (Z.off[0] || Z.off[1])) {
    const st = c.pts, off = Z.off; c.pts = c.pts.map(p => p.map((v, i) => Math.max(0, Math.min(1, +(v + off[i]).toFixed(5)))));
    await run(async () => { c.crop = await makeCrop(c); await ohraniLego(S.proj, c.ime, st, c.pts, off); }, 'Izrezujem cono …');
    await saveProj(); toast('Cona ' + c.ime + ' premaknjena.');
  }
  Z.moveId = null; Z.off = [0, 0]; Z.mode = 'pan'; renderEtaza();
}

/* ================================================================ kopiranje con na druge etaže */
function floorNum(ime) {
  const n = String(ime || '').toLowerCase();
  let m = n.match(/(\d+)\s*\.?\s*(nad|n\b|etaž|etaz)/); if (m) return +m[1];
  if (/prit|^p$/.test(n)) return 0;
  if (/klet/.test(n)) { m = n.match(/(\d+)/); return -(m ? +m[1] : 1); }
  return null;
}
const pad2 = n => String(n).padStart(2, '0');
function defaultRepl(src, tgt) {
  const s = floorNum(src.ime), t = floorNum(tgt.ime);
  if (s === null || t === null || s < 0 || t < 0) return '';
  return `${pad2(s)}→${pad2(t)}, ${s}N→${t}N`;
}
function parseRepl(str) {
  return String(str || '').split(',').map(x => x.split(/→|->|=>|=/).map(y => y.trim())).filter(x => x.length === 2 && x[0]);
}
function applyRepl(name, pairs) {
  for (const [a, b] of pairs) if (name.includes(a)) name = name.replace(a, b);
  return name;
}

function renderCopyZones() {
  const src = Z.e, P = S.proj;
  const zs = P.cone.filter(c => c.etaza === src.id).sort((a, b) => a.ime.localeCompare(b.ime, 'sl', { numeric: true }));
  if (!zs.length) return toast('Še ni con.');
  const others = P.etaze.filter(e => e.id !== src.id);
  if (!others.length) return toast('Najprej naloži tlorise ostalih etaž.');
  render(head(XBTN('renderEtaza()'), 'Kopiraj cone') + `
  <main>
    <div class="hint">Cone z etaže »${esc(src.ime)}« (${zs.length}) se skopirajo z enako obliko na izbrane etaže. V oznakah se zamenja številka etaže – po potrebi popravi zamenjave (npr. 01→02, 1N→2N).</div>
    <div class="sec">${others.map((e, i) => `
      <div class="titem">
        <label class="r1" style="font-weight:600;justify-content:flex-start"><input type="checkbox" class="cz" data-e="${esc(e.id)}" style="width:22px;height:22px;flex:none" ${P.cone.some(c => c.etaza === e.id) ? '' : 'checked'}> ${esc(e.ime)}
          ${P.cone.some(c => c.etaza === e.id) ? '<span class="badge">že ima cone</span>' : ''}</label>
        <div class="r1" style="margin-top:6px"><span style="font-size:13px;color:var(--mut);flex:none">zamenjaj</span>
          <input type="text" id="rp${i}" value="${esc(defaultRepl(src, e))}" placeholder="npr. 01→02, 1N→2N" oninput="czPrev(${i})"></div>
        <div class="hint" id="pv${i}" style="padding:4px 0 0"></div>
      </div>`).join('')}</div>
  </main>
  <div class="bar"><button class="btn pri" onclick="copyZones()">Kopiraj cone</button></div>`);
  others.forEach((e, i) => czPrev(i));
}
function czPrev(i) {
  const zs = S.proj.cone.filter(c => c.etaza === Z.e.id).sort((a, b) => a.ime.localeCompare(b.ime, 'sl', { numeric: true }));
  const pairs = parseRepl($('#rp' + i).value);
  const ex = new Set(S.proj.cone.map(c => c.ime));
  $('#pv' + i).innerHTML = zs.map(c => { const n = applyRepl(c.ime, pairs); return `${esc(c.ime)} → <b style="color:${ex.has(n) ? 'var(--red)' : 'var(--gd)'}">${esc(n)}</b>`; }).join(' · ');
}
async function copyZones() {
  const P = S.proj, src = Z.e;
  const zs = P.cone.filter(c => c.etaza === src.id);
  const others = P.etaze.filter(e => e.id !== src.id);
  const jobs = [];
  $$('.cz').forEach(cb => { if (cb.checked) { const i = others.findIndex(e => e.id === cb.dataset.e); jobs.push({ e: others[i], pairs: parseRepl($('#rp' + i).value) }); } });
  if (!jobs.length) return toast('Izberi vsaj eno etažo.');
  const names = new Set(P.cone.map(c => c.ime));
  let made = 0; const skip = [];
  await run(async () => {
    for (const j of jobs) for (const c of zs) {
      const ime = applyRepl(c.ime, j.pairs);
      if (names.has(ime)) { skip.push(ime); continue; }
      loading(true, `${j.e.ime}: ${ime} …`);
      const z = { id: 'c_' + uid(), ime, tip: c.tip, naziv: c.naziv, etaza: j.e.id, pts: clone(c.pts) };
      z.crop = await makeCrop(z);
      P.cone.push(z); names.add(ime); made++;
    }
    await saveProj();
  }, 'Kopiram cone …');
  await dialog(`Kopiranih con: ${made}.` + (skip.length ? `\nPreskočene, ker oznaka že obstaja (${skip.length}): ${skip.slice(0, 15).join(', ')}${skip.length > 15 ? ' …' : ''}` : '') +
    '\n\nČe tloris kakšne etaže ni povsem poravnan, odpri etažo, tapni cono in izberi »Premakni / popravi obliko«.', { ok: 'V redu' });
  renderProj('tlorisi');
}

/* ================================================================ cone v Excelu */
const zonesXlsxName = () => ('Cone ' + S.proj.ime).replace(/[\\\/:*?"<>|]/g, '_') + '.xlsx';
function zonesToXlsx() {
  const P = S.proj, order = {}; P.etaze.forEach((e, i) => order[e.id] = i);
  const zs = P.cone.slice().sort((a, b) => (order[a.etaza] - order[b.etaza]) || a.ime.localeCompare(b.ime, 'sl', { numeric: true }));
  const rows = [
    [['Cone projekta ' + P.ime, 1]],
    [['Urejaš Cona, Tip in Opis. Stolpcev ID in Oblika ne spreminjaj. Če vrstico podvojiš in vpišeš drugo etažo (brez ID), se cona tja skopira z isto obliko.', 3]],
    [['Etaže: ' + P.etaze.map(e => e.ime).join(', ') + '   ·   Tipi: ' + P.tipi.map(t => t.naziv).join(', '), 3]],
    [],
    [['ID', 2], ['Etaža', 2], ['Cona', 2], ['Tip', 2], ['Opis', 2], ['Oblika', 2]]
  ].concat(zs.map(c => [[c.id, 3], [etazaIme(c.etaza)], [c.ime], [tipNaziv(c.tip)], [c.naziv || ''], [shapeToStr(c.pts), 3]]));
  return makeXlsx(rows, [16, 18, 16, 16, 40, 30], 5, 'Cone');
}
async function exportZones() {
  if (!S.proj.cone.length) return toast('Ni še con.');
  const b64 = await zonesToXlsx();
  await shareFile(b64ToBlob(b64, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'), zonesXlsxName());
}
async function importZonesFile(input) {
  const f = input.files && input.files[0]; input.value = '';
  if (!f) return;
  try { await applyZoneRows(await xlsxRows(await f.arrayBuffer())); } catch (e) { toast('Uvoz ni uspel: ' + errMsg(e), 6000); }
}
async function applyZoneRows(rows) {
  const P = S.proj, z = zoneOps(P, rows);
  if (z.fatal || (!z.ops.length && z.err.length)) return dialog('Uvoza ni mogoče izvesti:\n• ' + z.err.slice(0, 12).join('\n• '), { ok: 'V redu' });
  if (!z.ops.length) return toast('V Excelu ni sprememb.');
  const nu = z.ops.filter(o => o.k === 'upd').length, nc = z.ops.length - nu;
  if (!await sure(`Uvoz con:\n• ${nu} spremenjenih\n• ${nc} novih` + (z.err.length ? `\n\nPreskočeno (${z.err.length}):\n• ` + z.err.slice(0, 8).join('\n• ') : ''), 'Uvozi')) return;
  await run(async () => { await applyZoneOps(P, z.ops); await saveProj(); }, 'Uvažam cone …');
  toast(`Cone uvožene: ${nu} spremenjenih, ${nc} novih.`, 4000);
  renderProj('tlorisi');
}
