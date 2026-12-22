'use strict';
/* ================================================================ manjše fotografije
   Fotografija se po shranjevanju v ozadju še enkrat zapiše z MozJPEG (q 78): okoli tretjino manjša, enaka ločljivost.
   Že obdelana ima v JPEG oznako QI78 (potuje tudi v zip), zato se nikoli ne stisne dvakrat. */
const STISK = { d: null, n: 0, cak: {}, vrsta: [], dela: false, vse: null };
const jeStisnjena = u => atob(u.slice(u.indexOf(',') + 1, u.indexOf(',') + 401).replace(/=+$/, '').slice(0, 400)).includes('QI78');
function stiskDelavec(d, w, h) {
  if (!STISK.d) { STISK.d = new Worker('js/stisk-delavec.js');
    STISK.d.onmessage = e => { const c = STISK.cak[e.data.n]; delete STISK.cak[e.data.n]; if (c) e.data.err ? c[1](new Error(e.data.err)) : c[0](e.data.b); };
    STISK.d.onerror = () => { const L = Object.values(STISK.cak); STISK.cak = {}; STISK.d = null; L.forEach(c => c[1](new Error('Stiskanje na tej napravi ni mogoče.'))); }; }
  return new Promise((ok, ne) => { const n = ++STISK.n; STISK.cak[n] = [ok, ne]; STISK.d.postMessage({ n, d, w, h }, [d]); });
}
/* vrne novi dataURL; null = ni kaj prihraniti */
async function stisniUrl(u) {
  const im = await loadImage(u), c = document.createElement('canvas'), w = c.width = im.naturalWidth, h = c.height = im.naturalHeight;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, w, h).data.buffer; c.width = c.height = 0;
  const b = new Uint8Array(await stiskDelavec(d, w, h));
  if (b[0] !== 0xFF || b[1] !== 0xD8 || b.length < 500) throw new Error('Napaka pri stiskanju.');
  /* oznaka (COM) za segmentom APP0 */
  const i = b[2] === 0xFF && b[3] === 0xE0 ? 4 + (b[4] << 8 | b[5]) : 2, o = new Uint8Array(b.length + 8);
  o.set(b.subarray(0, i)); o.set([0xFF, 0xFE, 0, 6, 0x51, 0x49, 0x37, 0x38], i); o.set(b.subarray(i), i + 8);
  const nov = 'data:image/jpeg;base64,' + b64ofBuf(o.buffer);
  if (nov.length > u.length * 0.93) return null;
  const t = await loadImage(nov); if (t.naturalWidth !== w || t.naturalHeight !== h) throw new Error('Napaka pri stiskanju.');
  return nov;
}
/* zamenja sliko samo, če je medtem nihče ni spremenil ali izbrisal; vrne [prej, potem] */
async function stisniSliko(id) {
  const u = await DB.get('img', id); if (typeof u !== 'string' || !/^data:image\/jpeg/.test(u)) return null;
  if (jeStisnjena(u)) return [u.length, u.length, 1];
  const nov = await stisniUrl(u); if (!nov) return [u.length, u.length, 1];
  const db = await DB.open(), ok = await new Promise((res, rej) => { const t = db.transaction('img', 'readwrite'), s = t.objectStore('img'), r = s.get(id); let z = false;
    r.onsuccess = () => { if (r.result === u) { s.put(nov, id); z = true; } }; t.oncomplete = () => res(z); t.onerror = t.onabort = () => rej(t.error); });
  if (ok && IMG[id]) IMG[id] = nov;
  return ok ? [u.length, nov.length] : null;
}
const jeFoto = id => typeof id === 'string' && !/^(plan|crop|pdf)_/.test(id);
/* nove fotografije: v ozadju, ko je kamera mirna */
function stisniKmalu(id) {
  if (!jeFoto(id) || STISK.vrsta.includes(id)) return; STISK.vrsta.push(id);
  clearTimeout(STISK.t); STISK.t = setTimeout(stiskVrsta, 4000);
}
async function stiskVrsta() {
  if (STISK.dela) return; STISK.dela = true;
  try { while (STISK.vrsta.length) { const id = STISK.vrsta.shift(); try { await stisniSliko(id); } catch (e) { console.warn(e); } await sleep(150); } } finally { STISK.dela = false; }
}
/* Nastavitve → Zmanjšaj fotografije: vse na napravi; ponoven dotik ustavi, nadaljuje se lahko kadarkoli */
const mb = n => (n * 0.75 / 1048576).toFixed(0);
function stiskNapis(t) { STISK.txt = t; const e = $('#stiskTxt'); if (e) e.textContent = t; }
async function stisniVse() {
  if (STISK.vse) { STISK.vse.stoj = true; return; }
  const L = (await DB.tx('img', 'readonly', s => s.getAllKeys())).filter(jeFoto); if (!L.length) return toast('Na napravi ni fotografij.');
  const V = STISK.vse = { stoj: false }; let a = 0, b = 0, nov = 0, nap = 0, i = 0;
  try {
    for (; i < L.length && !V.stoj; i++) {
      stiskNapis(`${i + 1} od ${L.length} · prihranjeno ${mb(a - b)} MB · tapni za ustavitev`);
      try { const x = await stisniSliko(L[i]); if (x) { a += x[0]; b += x[1]; if (!x[2]) nov++; } } catch (e) { console.warn(e); if (++nap > 5 && !nov) throw e; }
    }
    stiskNapis(V.stoj ? `Ustavljeno pri ${i} od ${L.length} · prihranjeno ${mb(a - b)} MB · tapni za nadaljevanje` : nov ? `Končano: ${mb(a)} MB → ${mb(b)} MB${nap ? ` · nespremenjenih zaradi napake: ${nap}` : ''}` : 'Vse fotografije so že zmanjšane.');
  } catch (e) { stiskNapis('Na tej napravi ni uspelo. Fotografije so ostale nespremenjene.'); }
  finally { STISK.vse = null; storageText().then(t => { const e = $('#stInfo'); if (e) e.textContent = t; }); }
}
