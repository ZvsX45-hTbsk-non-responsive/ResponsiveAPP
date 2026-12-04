'use strict';
/* ================================================================ povezava z Drive (Apps Script API) */
async function api(a, params) {
  if (!CFG.api || !CFG.key) throw new Error('Povezava z Drive ni nastavljena (Nastavitve → Povezava z Google Drive).');
  if (!navigator.onLine) throw new Error('Ni internetne povezave. Podatki so varno shranjeni na telefonu – pošlji jih, ko boš imel signal.');
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 180000);
  let res;
  try {
    res = await fetch(CFG.api, { method: 'POST', body: JSON.stringify(Object.assign({ k: CFG.key, a }, params || {})), signal: ctrl.signal, redirect: 'follow' });
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'Drive se predolgo ne odziva. Poskusi znova.' : 'Drive ni dosegljiv (' + errMsg(e) + ').');
  } finally { clearTimeout(t); }
  let j;
  try { j = await res.json(); } catch (e) { throw new Error('Nepričakovan odgovor z Drive – preveri URL povezave.'); }
  if (!j.ok) throw new Error(j.error || 'Napaka na Drivu.');
  return j;
}
const projFolder = () => S.proj.driveName || S.proj.ime;
const planFile = e => ('Tloris ' + e.ime + ' ' + e.id.slice(-4) + '.jpg').replace(/[\\\/:*?"<>|]/g, '_');
const b64of = dataUrl => String(dataUrl).split(',')[1];
function needDrive() {
  if (CFG.api && CFG.key) return true;
  toast('Najprej vnesi povezavo z Google Drive.', 4000); renderSettings(); return false;
}

/* projekt: glej js/folder.js */
/* ---------------- pregledi */
async function sendPregCore(r) {
  const P = S.proj;
  if (P.dirty || !P.driveName) await saveProjectCore(P);
  r.sync = r.sync || {}; r.sync.files = r.sync.files || {};
  const kind = r.vrsta === 'KONČNI' ? 'koncni' : 'prvi';
  r.sync.folder = pregFolder(r);
  loading(true, `${r.cona}: preverjam Drive …`);
  const got = await pullPreg(r);
  if (got) r.merged = got;
  const path = [projFolder(), 'Pregledi', r.sync.folder];
  let n = 0; const total = r.opombe.reduce((s, x) => s + x.foto.length, 0);
  for (const o of r.opombe) {
    for (let j = 0; j < o.foto.length; j++) {
      const f = o.foto[j]; n++;
      if (r.sync.files[f.a]) continue;
      loading(true, `${r.cona}: fotografija ${n}/${total} …`);
      const src = await imgGet(f.a); if (!src) continue;
      const res = await api('put', { path: path.concat('Fotografije'), name: `${o.oznaka}_${o.st}_${j + 1}_${f.a.slice(-4)}.jpg`.replace(/[\\\/:*?"<>|]/g, '_'), mime: 'image/jpeg', b64: b64of(src) });
      r.sync.files[f.a] = res.id;
    }
  }
  loading(true, `${r.cona}: podatki …`);
  const data = Object.assign(clone(r), { projekt: P.ime, fotoDrive: r.sync.files }); delete data.merged;
  const res = await api('put', { path, name: 'pregled.json', mime: 'application/json', text: JSON.stringify(data, null, 1) });
  r.sync.folderUrl = res.folderUrl;
  if (r.stanje === 'Zaključeno') {
    loading(true, `${r.cona}: ustvarjam PDF zapisnik …`);
    const bytes = await buildPdf(r);
    let bin = ''; for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
    const p = await api('put', { path, name: pdfName(r), mime: 'application/pdf', b64: btoa(bin) });
    r.sync.pdf = p.url;
  }
  r.sync.sent = nowStr(); r.dirty = false;
  await DB.put('preg', r.id, r);
}
/* brez povezave: PDF + datoteka pregleda (s fotografijami) prek okna »Deli« */
async function pregShareItems(r) {
  const data = Object.assign(clone(r), { projekt: S.proj.ime, fotoData: {} }); delete data.merged;
  for (const n of r.opombe) for (const f of n.foto) { const s = await imgGet(f.a); if (s) data.fotoData[f.a] = b64of(s); }
  const L = [{ name: safeName(`${r.cona} ${r.vrsta === 'KONČNI' ? 'koncni' : 'prvi'} pregled`) + '.json', blob: new Blob([JSON.stringify(data)], { type: 'application/json' }) }];
  if (r.stanje === 'Zaključeno') L.push({ name: pdfName(r), blob: new Blob([await buildPdf(r)], { type: 'application/pdf' }) });
  return L;
}
async function sharePregs(list) {
  const files = await run(async () => { const L = []; for (const r of list) { loading(true, r.cona + ' …'); L.push(...await pregShareItems(r)); } return L; }, 'Pripravljam …');
  const ok = await shareFiles(files, list.length === 1 ? `Pregled ${list[0].cona} je pripravljen.` : `Pripravljenih ${list.length} pregledov.`);
  if (ok) for (const r of list) { r.dirty = false; r.sync = r.sync || {}; r.sync.sent = nowStr(); await DB.put('preg', r.id, r); }
  return ok;
}
async function sendPreg() {
  if (!CFG.api) { await savePreg(true); if (await sharePregs([R()])) toast('Shranjeno.', 3000); return renderPregKeep(); }
  await savePreg(true);
  await run(() => sendPregCore(R()), 'Pošiljam na Drive …');
  const mg = R().merged; delete R().merged; await DB.put('preg', R().id, R());
  toast((mg ? `Združeno s spremembami z drugega telefona (${mg}). ` : '') + (R().sync.pdf && R().stanje === 'Zaključeno' ? 'Poslano. PDF zapisnik je na Drivu.' : 'Poslano na Drive.'), 5000);
  renderPregKeep();
}
async function sendAll() {
  const list = (await pregledi(S.proj.id)).filter(r => r.dirty);
  if (!list.length) return toast('Vsi pregledi so že shranjeni.');
  if (!CFG.api) { await sharePregs(list); return renderProj('pregledi'); }
  let ok = 0;
  await run(async () => { for (const r of list) { await sendPregCore(r); ok++; } }, 'Pošiljam …').catch(() => {});
  toast(`Poslanih ${ok} od ${list.length} pregledov.`, 4000);
  renderProj('pregledi');
}

/* ================================================================ zapisnik */
function scaleImg(src, maxW, q) {
  return loadImage(src).then(img => {
    const sc = Math.min(1, maxW / img.naturalWidth);
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', q || 0.8);
  });
}
async function pinImage(r) {
  const c0 = coneOf(r); if (!c0.crop) return null;
  const src = await imgGet(c0.crop); if (!src) return null;
  if (!r.opombe.some(n => n.x !== '' && n.x != null)) return scaleImg(src, 2400, 0.9);
  const img = await loadImage(src);
  const c = document.createElement('canvas'); const sc = Math.min(1, 2400 / img.naturalWidth);
  c.width = img.naturalWidth * sc; c.height = img.naturalHeight * sc;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
  const rad = Math.max(12, c.width / 55);
  r.opombe.forEach(n => {
    if (n.x === '' || n.x == null) return;
    const x = n.x * c.width, y = n.y * c.height;
    g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fillStyle = '#222'; g.fill();
    g.lineWidth = rad / 5; g.strokeStyle = '#fff'; g.stroke();
    g.fillStyle = '#fff'; g.font = `bold ${rad * 0.9}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(n.oznaka, x, y + 1);
  });
  return c.toDataURL('image/jpeg', 0.9);
}

async function buildReport(r) {
  const P = S.proj, c = coneOf(r), koncni = r.vrsta === 'KONČNI', vrsta = koncni ? 'PRIM – PRIMOPREDAJA' : 'QAC – KVALITATIVNI PREGLED';
  const E = esc;
  const uvod = E(fillVars(r)).replace(/\n/g, '<br>');
  const css = 'body{font-family:Arial,Helvetica,sans-serif;font-size:9.5pt;color:#222;margin:0}' +
    'h1{font-size:13pt;margin:0 0 6px}h2{font-size:10.5pt;margin:14px 0 6px;border-bottom:1.5px solid #7CB342;padding-bottom:2px}' +
    'table{border-collapse:collapse;width:100%}td,th{border:1px solid #bbb;padding:3px 5px;vertical-align:top;text-align:left}' +
    'th{background:#eef5e6}.c{text-align:center}.ok{color:#2e7d32;font-weight:bold}.nok{color:#c62828;font-weight:bold}' +
    '.sk td{background:#f3f3f3;font-weight:bold}.muted{color:#666;font-size:8.5pt}.ph{display:inline-block;vertical-align:top;margin:4px;width:31%}.ph img{width:100%}' +
    'tr{page-break-inside:avoid}';
  const scoped = css.split('}').filter(x => x.trim()).map(rule => { const [sel, body] = rule.split('{'); return sel.split(',').map(x => '.rep ' + (x.trim() === 'body' ? '' : x.trim())).join(',') + '{' + body + '}'; }).join('');
  let h = `<style>${scoped}</style><div class="rep">`;
  h += `<h1>${E(r.predloga.naziv)} – ${vrsta}</h1>`;
  h += `<table><tr><th style="width:28%">Projekt</th><td>${E(P.nast.PROJEKT || P.ime)}</td></tr>
    <tr><th>Cona</th><td>${E(r.cona)}${c.naziv ? ' – ' + E(c.naziv) : ''}</td></tr>
    <tr><th>Datum pregleda</th><td>${E(fmtDate(r.datum))}</td></tr>
    ${r.rok ? `<tr><th>Rok odprave</th><td>${E(fmtDate(r.rok))}</td></tr>` : ''}</table>`;
  if (uvod) h += `<p>${uvod}</p>`;
  h += `<h2>Podpisniki – ${vrsta.toLowerCase()}</h2><table><tr><th style="width:32%">Podpisnik</th><th>Ime in priimek</th><th style="width:30%">Podpis</th></tr>`;
  P.podpisniki.forEach(p => { h += `<tr><td>${E(p)}</td><td>${E(r.prisotni[p] || '')}</td><td style="height:28px"></td></tr>`; });
  h += '</table>';
  h += `<h2>Točke pregleda</h2><table><tr><th style="width:50px">Točka</th><th>Postavka</th><th style="width:66px" class="c">Ustrezno</th><th style="width:72px" class="c">Neustrezno</th><th style="width:24%">Opombe</th></tr>`;
  let sk = null;
  r.predloga.postavke.forEach(it => {
    if (it.sklop !== sk) { sk = it.sklop; h += `<tr class="sk"><td colspan="5">${E(sk)}</td></tr>`; }
    const a = r.odg[it.st] || {}, ok = a.o && !isNok(a.o), nok = isNok(a.o);
    const op = r.opombe.filter(n => n.st === it.st).map(n => n.oznaka).join(', ');
    h += `<tr><td>${E(it.st)}</td><td>${E(it.besedilo)}</td><td class="c ok">${ok ? '☑' : '☐'}</td><td class="c nok">${nok ? '☑' : '☐'}</td><td>${E([op, a.k || ''].filter(Boolean).join(' – '))}</td></tr>`;
  });
  h += '</table>';
  const ops = r.opombe.slice().sort((a, b) => (parseInt(a.oznaka.slice(1)) || 0) - (parseInt(b.oznaka.slice(1)) || 0));
  h += `<h2>Opombe (${ops.length})</h2>`;
  if (!ops.length) h += '<p>Ni opomb.</p>';
  else {
    h += `<table><tr><th style="width:44px">Opomba</th><th style="width:48px">Točka</th><th>Opis</th><th style="width:22%">Odgovorna oseba / rok</th>${koncni ? '<th style="width:66px" class="c">Odpravljeno</th><th style="width:66px" class="c">Ni odpr.</th>' : ''}</tr>`;
    ops.forEach(n => {
      h += `<tr><td><b>${E(n.oznaka)}</b></td><td>${E(n.st)}</td><td>${E(n.opis).replace(/\n/g, '<br>')}</td><td>${E(n.oseba || '')}${n.rok ? '<br>' + E(fmtDate(n.rok)) : ''}</td>${koncni ? `<td class="c ok">${n.stanje === 'Odpravljeno' ? '☑' : '☐'}</td><td class="c nok">${n.stanje === 'Ni odpravljeno' ? '☑' : '☐'}</td>` : ''}</tr>`;
    });
    h += '</table>';
  }
  const pin = await pinImage(r);
  if (pin) h += `<h2>Tloris cone ${E(r.cona)} – lokacije opomb</h2><img src="${pin}" style="max-width:100%;max-height:220mm">`;
  let foto = '';
  for (const n of ops) for (let j = 0; j < n.foto.length; j++) {
    const s = await imgGet(n.foto[j].a); if (!s) continue;
    foto += `<div class="ph"><img src="${await scaleImg(s, 700, 0.72)}"><div class="muted">${E(n.oznaka)} (${E(n.st)}) – ${j + 1}</div></div>`;
  }
  if (foto) h += '<h2>Fotografije</h2>' + foto;
  h += `<p class="muted">Pregled izvedel: ${E(r.avtor || CFG.user || '')}${r.zakljucil ? ' · zaključil: ' + E(r.zakljucil) : ''} · izdelano z aplikacijo QI pregledi</p></div>`;
  return '<html><head><meta charset="utf-8"></head><body>' + h + '</body></html>';
}

async function printReport() {
  const html = await run(() => buildReport(R()), 'Pripravljam zapisnik …');
  const body = html.replace(/^[\s\S]*<body>/, '').replace(/<\/body>[\s\S]*$/, '');
  $('#print').innerHTML = body;
  await sleep(300);
  window.print();
}
window.addEventListener('afterprint', () => { $('#print').innerHTML = ''; });
