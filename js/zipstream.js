'use strict';
/* ================================================================ zip brez nalaganja v pomnilnik
   Zapis: ZipWriter doda datoteko za datoteko (brez stiskanja – JPEG ostane bajt za bajtom) in jo takoj
   zapiše v ponor: na disk (OPFS, prek delavca) ali, kjer tega ni, v koščke Blob. V pomnilniku je vedno
   le ena datoteka. Podpira ZIP64 (projekti nad 4 GB).
   Branje: ZipReader prebere samo kazalo na koncu zipa, nato vsako datoteko posebej z File.slice().
   Podpira tudi stisnjene zipe (deflate – npr. ponovno zapakirane na Windows/Mac) in preveri CRC. */

const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
/* hitri CRC (8 bajtov naenkrat, »slicing-by-8«); crcUpd nadaljuje izračun čez več kosov */
const CRC_T8 = (() => { const t = new Int32Array(2048); for (let n = 0; n < 256; n++) t[n] = CRC_T[n]; for (let n = 0; n < 256; n++) { let c = t[n]; for (let k = 1; k < 8; k++) { c = t[c & 255] ^ (c >>> 8); t[k * 256 + n] = c; } } return t; })();
function crcUpd(c, u8) {
  const T = CRC_T8, L = u8.length; let i = 0;
  for (const L8 = L - 7; i < L8; i += 8) {
    const a = c ^ (u8[i] | (u8[i + 1] << 8) | (u8[i + 2] << 16) | (u8[i + 3] << 24));
    c = T[1792 + (a & 255)] ^ T[1536 + ((a >>> 8) & 255)] ^ T[1280 + ((a >>> 16) & 255)] ^ T[1024 + (a >>> 24)]
      ^ T[768 + u8[i + 4]] ^ T[512 + u8[i + 5]] ^ T[256 + u8[i + 6]] ^ T[u8[i + 7]];
  }
  for (; i < L; i++) c = T[(c ^ u8[i]) & 255] ^ (c >>> 8);
  return c;
}
function crc32(u8) { return (crcUpd(-1, u8) ^ -1) >>> 0; }

async function zipBytes(d, o) {
  if (d == null) return new Uint8Array(0);
  if (o && o.base64 && typeof d === 'string') { const b = atob(d), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  if (typeof d === 'string') return new TextEncoder().encode(d);
  if (d instanceof Uint8Array) return d;
  if (d instanceof ArrayBuffer) return new Uint8Array(d);
  if (ArrayBuffer.isView(d)) return new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
  if (d instanceof Blob) return new Uint8Array(await d.arrayBuffer());
  throw new Error('Neznana vsebina datoteke za zip.');
}
const u64 = (v, at, n) => { v.setUint32(at, n % 4294967296, true); v.setUint32(at + 4, Math.floor(n / 4294967296), true); };
const rd64 = (v, at) => v.getUint32(at, true) + v.getUint32(at + 4, true) * 4294967296;

/* ---------------- ponori: disk (OPFS) ali pomnilnik */
/* delavec: zapis na disk prek FileSystemSyncAccessHandle; ISTI delavec zip tudi prebere in preveri (CRC),
   ker je branje velike datoteke iz glavne niti na iPhonu (Safari) lahko zelo počasno ali se zatakne */
function zipWorkerMain() {
  const T = new Int32Array(2048);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; T[n] = c; }
  for (let n = 0; n < 256; n++) { let c = T[n]; for (let k = 1; k < 8; k++) { c = T[c & 255] ^ (c >>> 8); T[k * 256 + n] = c; } }
  const crcUpd = (c, u8) => {
    const L = u8.length; let i = 0;
    for (const L8 = L - 7; i < L8; i += 8) {
      const a = c ^ (u8[i] | (u8[i + 1] << 8) | (u8[i + 2] << 16) | (u8[i + 3] << 24));
      c = T[1792 + (a & 255)] ^ T[1536 + ((a >>> 8) & 255)] ^ T[1280 + ((a >>> 16) & 255)] ^ T[1024 + (a >>> 24)] ^ T[768 + u8[i + 4]] ^ T[512 + u8[i + 5]] ^ T[256 + u8[i + 6]] ^ T[u8[i + 7]];
    }
    for (; i < L; i++) c = T[(c ^ u8[i]) & 255] ^ (c >>> 8);
    return c;
  };
  let fh = null, h = null, pos = 0;
  const rd = (at, n) => { const u = new Uint8Array(n); let r = 0; while (r < n) { const k = h.read(u.subarray(r), { at: at + r }); if (!k) break; r += k; } return r === n ? u : u.subarray(0, r); };
  onmessage = async e => {
    const m = e.data;
    try {
      let out;
      if (m.op === 'open') { const root = await navigator.storage.getDirectory(); fh = await root.getFileHandle(m.name, { create: true }); h = await fh.createSyncAccessHandle(); h.truncate(0); pos = 0; }
      else if (m.op === 'write') { const u = new Uint8Array(m.buf); let w = 0; while (w < u.length) { const n = h.write(u.subarray(w), { at: pos + w }); if (!n) throw new Error('Na napravi ni dovolj prostora.'); w += n; } pos += u.length; }
      else if (m.op === 'verify') {
        h.flush();
        const size = h.getSize(); if (size !== m.size) throw new Error(`Zip ni v celoti zapisan (${size} od ${m.size} bajtov). Je na napravi dovolj prostora?`);
        const tail = rd(size - 22, 22); if (new DataView(tail.buffer).getUint32(0, true) !== 0x06054b50) throw new Error('Zip je nepopoln (manjka kazalo na koncu).');
        const CH = 16777216; let bs = 0, buf = new Uint8Array(0), shown = -1;
        const load = p => { bs = p; buf = rd(p, Math.min(CH, size - p)); };
        const prog = p => { const k = Math.floor(p / size * 100); if (k !== shown) { shown = k; postMessage({ id: m.id, prog: p / size }); } };
        for (const en of m.ents) {
          if (en.off < bs || en.off + 30 > bs + buf.length) load(en.off);
          const hv = new DataView(buf.buffer, buf.byteOffset + (en.off - bs), 30);
          if (hv.getUint32(0, true) !== 0x04034b50) throw new Error('Pokvarjena datoteka v zipu: ' + en.name);
          const start = en.off + 30 + hv.getUint16(26, true) + hv.getUint16(28, true), end = start + en.size;
          if (end > size) throw new Error('Zip je nepopoln: ' + en.name);
          let c = -1, p = start;
          while (p < end) {
            if (p < bs || p >= bs + buf.length) load(p);
            const b = Math.min(buf.length, end - bs); if (b <= p - bs) throw new Error('Zip je nepopoln: ' + en.name);
            c = crcUpd(c, buf.subarray(p - bs, b)); p = bs + b; prog(p);
          }
          if (((c ^ -1) >>> 0) !== en.crc) throw new Error('Poškodovana datoteka v zipu: ' + en.name + '. Izvozi še enkrat.');
        }
      }
      else if (m.op === 'close') { if (h) { h.flush(); h.close(); h = null; } }
      else if (m.op === 'reopen') { h = await fh.createSyncAccessHandle(); out = h.getSize(); }
      else if (m.op === 'read') { const u = rd(m.at, m.len); out = u.buffer; postMessage({ id: m.id, ok: true, out }, [out]); return; }
      else if (m.op === 'abort') { if (h) { try { h.close(); } catch (x) {} h = null; } }
      postMessage({ id: m.id, ok: true, out });
    } catch (err) { postMessage({ id: m.id, ok: false, err: String(err && err.message || err) }); }
  };
}
const ZIP_WORKER_SRC = '(' + zipWorkerMain.toString() + ')();';
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

async function opfsSink(name) {
  if (!(navigator.storage && navigator.storage.getDirectory && window.Worker)) return null;
  let w, url;
  try { url = URL.createObjectURL(new Blob([ZIP_WORKER_SRC], { type: 'text/javascript' })); w = new Worker(url); } catch (e) { if (url) URL.revokeObjectURL(url); return null; }
  let seq = 0; const wait = {};
  w.onmessage = e => {
    const d = e.data, p = wait[d.id]; if (!p) return;
    if ('prog' in d) { if (p.prog) p.prog(d.prog); return; }
    delete wait[d.id]; d.ok ? p.res(d.out) : p.rej(new Error(d.err));
  };
  w.onerror = e => { for (const k in wait) { wait[k].rej(new Error('Zapis na disk ni uspel.')); delete wait[k]; } };
  const call = (op, extra, tr, prog) => new Promise((res, rej) => { const id = ++seq; wait[id] = { res, rej, prog }; w.postMessage(Object.assign({ op, id }, extra), tr || []); });
  const done = () => { try { w.terminate(); } catch (e) {} URL.revokeObjectURL(url); };
  try { await withTimeout(call('open', { name }), 5000); }
  catch (e) { done(); return null; }
  let size = 0;
  return {
    kind: 'disk',
    async write(u8) {
      const buf = (u8.byteOffset === 0 && u8.byteLength === u8.buffer.byteLength) ? u8.buffer : u8.slice().buffer;
      size += buf.byteLength;
      await call('write', { buf }, [buf]);
    },
    /* preverjanje v delavcu (brez branja iz glavne niti) */
    verify(entries, progress) {
      const ents = entries.map(e => ({ name: e.name, off: e.off, crc: e.crc, size: e.size })).sort((a, b) => a.off - b.off);
      return call('verify', { ents, size }, null, progress);
    },
    async file(type) {
      await call('close');
      const r = await navigator.storage.getDirectory(), f = await (await r.getFileHandle(name)).getFile();
      /* poskusno branje: če datoteke z diska glavna nit ne more prebrati (Safari), naredimo kopijo v pomnilniku */
      let ok = false;
      try { const t = await withTimeout(zipSliceBytes(f, f.size - 22, f.size), 15000); ok = f.size === size && new DataView(t.buffer).getUint32(0, true) === 0x06054b50; } catch (e) {}
      if (ok) { done(); return new File([f], name, { type }); }
      try {
        const n = await call('reopen'), parts = [], CH = 8388608;
        for (let at = 0; at < n; at += CH) {
          loading(true, `Pripravljam zip … ${Math.round(at / n * 100)} %`);
          parts.push(new Blob([await call('read', { at, len: Math.min(CH, n - at) })]));
        }
        await call('close');
        return new File(parts, name, { type });
      } finally { done(); }
    },
    async abort() { try { await call('abort'); } catch (e) {} done(); zipTmpClean(name); }
  };
}
function memSink(name) {
  const parts = []; let cur = [], curN = 0;
  return {
    kind: 'mem',
    async write(u8) { cur.push(u8); curN += u8.length; if (curN > 8388608) { parts.push(new Blob(cur)); cur = []; curN = 0; } },
    async file(type) { parts.push(new Blob(cur)); cur = []; return new File(parts, name, { type }); },
    async abort() { parts.length = 0; cur = []; }
  };
}
async function zipSink(name) { return (await opfsSink(name)) || memSink(name); }
async function zipTmpClean(keep) {
  try { const r = await navigator.storage.getDirectory(); for await (const [n] of r.entries()) if (/\.zip$/i.test(n) && n !== keep) await r.removeEntry(n).catch(() => {}); } catch (e) {}
}

/* ---------------- zapis */
class ZipWriter {
  constructor(sink) { this.sink = sink; this.pos = 0; this.entries = []; this.names = new Set(); }
  async add(path, data, opts) {
    const u = await zipBytes(data, opts);
    let name = path, k = 1; while (this.names.has(name)) name = path.replace(/(\.[^./]*)?$/, m => ` (${++k})` + m);
    this.names.add(name);
    const nb = new TextEncoder().encode(name), crc = crc32(u), d = new Date();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const h = new Uint8Array(30 + nb.length), v = new DataView(h.buffer);
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true); v.setUint16(8, 0, true);
    v.setUint16(10, time, true); v.setUint16(12, date, true); v.setUint32(14, crc, true);
    v.setUint32(18, u.length, true); v.setUint32(22, u.length, true); v.setUint16(26, nb.length, true); v.setUint16(28, 0, true);
    h.set(nb, 30);
    const off = this.pos, hl = h.length;   /* dolžino preberi pred zapisom: ponor na disk medpomnilnik preda delavcu (po tem je prazen) */
    await this.sink.write(h); this.pos += hl;
    const size = u.length;
    if (size) { await this.sink.write(u); this.pos += size; }
    this.entries.push({ nb, name, crc, size, off, time, date });
  }
  async finish() {
    const cdStart = this.pos, MAX32 = 0xFFFFFFFF;
    let chunk = [], chunkN = 0;
    const flush = async () => { if (!chunkN) return; const b = new Uint8Array(chunkN); let p = 0; for (const c of chunk) { b.set(c, p); p += c.length; } await this.sink.write(b); this.pos += chunkN; chunk = []; chunkN = 0; };
    for (const e of this.entries) {
      const z64 = e.off >= MAX32, ex = z64 ? 12 : 0;
      const c = new Uint8Array(46 + e.nb.length + ex), v = new DataView(c.buffer);
      v.setUint32(0, 0x02014b50, true); v.setUint16(4, 0x033F, true); v.setUint16(6, z64 ? 45 : 20, true); v.setUint16(8, 0x0800, true);
      v.setUint16(10, 0, true); v.setUint16(12, e.time, true); v.setUint16(14, e.date, true); v.setUint32(16, e.crc, true);
      v.setUint32(20, e.size, true); v.setUint32(24, e.size, true); v.setUint16(28, e.nb.length, true); v.setUint16(30, ex, true);
      v.setUint32(38, 0o100644 << 16, true); v.setUint32(42, z64 ? MAX32 : e.off, true);
      c.set(e.nb, 46);
      if (z64) { const p = 46 + e.nb.length; v.setUint16(p, 1, true); v.setUint16(p + 2, 8, true); u64(v, p + 4, e.off); }
      chunk.push(c); chunkN += c.length; if (chunkN > 1048576) await flush();
    }
    await flush();
    const cdSize = this.pos - cdStart, n = this.entries.length;
    const need64 = n >= 0xFFFF || cdStart >= MAX32 || cdSize >= MAX32;
    if (need64) {
      const z = new Uint8Array(56 + 20), v = new DataView(z.buffer), at = this.pos;
      v.setUint32(0, 0x06064b50, true); u64(v, 4, 44); v.setUint16(12, 45, true); v.setUint16(14, 45, true);
      u64(v, 24, n); u64(v, 32, n); u64(v, 40, cdSize); u64(v, 48, cdStart);
      v.setUint32(56, 0x07064b50, true); u64(v, 64, at); v.setUint32(72, 1, true);
      const zl = z.length; await this.sink.write(z); this.pos += zl;
    }
    const e = new Uint8Array(22), v = new DataView(e.buffer);
    v.setUint32(0, 0x06054b50, true);
    v.setUint16(8, need64 ? 0xFFFF : n, true); v.setUint16(10, need64 ? 0xFFFF : n, true);
    v.setUint32(12, need64 ? MAX32 : cdSize, true); v.setUint32(16, need64 ? MAX32 : cdStart, true);
    await this.sink.write(e); this.pos += 22;
  }
}

/* ---------------- branje */
async function zipSliceBytes(file, a, b) { return new Uint8Array(await file.slice(a, b).arrayBuffer()); }
async function zipInflate(blob) {
  if (typeof DecompressionStream !== 'function') throw new Error('Ta brskalnik ne zna razpakirati stisnjenega zipa.');
  return new Uint8Array(await new Response(blob.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
}
async function zipReadDir(file) {
  const L = file.size, tailN = Math.min(L, 65557), tail = await zipSliceBytes(file, L - tailN, L), tv = new DataView(tail.buffer);
  let e = -1; for (let i = tail.length - 22; i >= 0; i--) if (tv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('Datoteka ni zip ali je nepopolna (manjka kazalo na koncu).');
  let n = tv.getUint16(e + 10, true), cdSize = tv.getUint32(e + 12, true), cdOff = tv.getUint32(e + 16, true);
  if (n === 0xFFFF || cdSize === 0xFFFFFFFF || cdOff === 0xFFFFFFFF) {
    const lp = e - 20; if (lp < 0 || tv.getUint32(lp, true) !== 0x07064b50) throw new Error('Pokvarjen ZIP64.');
    const z = await zipSliceBytes(file, rd64(tv, lp + 8), rd64(tv, lp + 8) + 56), zv = new DataView(z.buffer);
    if (zv.getUint32(0, true) !== 0x06064b50) throw new Error('Pokvarjen ZIP64.');
    n = rd64(zv, 32); cdSize = rd64(zv, 40); cdOff = rd64(zv, 48);
  }
  if (cdOff + cdSize > L) throw new Error('Zip je nepopoln (prekinjen prenos?).');
  const cd = await zipSliceBytes(file, cdOff, cdOff + cdSize), v = new DataView(cd.buffer), out = [];
  const dec = new TextDecoder();
  for (let p = 0, i = 0; i < n; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('Pokvarjeno kazalo zipa.');
    const method = v.getUint16(p + 10, true), crc = v.getUint32(p + 16, true);
    let csize = v.getUint32(p + 20, true), usize = v.getUint32(p + 24, true);
    const nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true);
    let off = v.getUint32(p + 42, true);
    const name = dec.decode(cd.subarray(p + 46, p + 46 + nl));
    for (let q = p + 46 + nl, end = q + xl; q + 4 <= end;) {
      const id = v.getUint16(q, true), sz = v.getUint16(q + 2, true);
      if (id === 1) { let r = q + 4; if (usize === 0xFFFFFFFF) { usize = rd64(v, r); r += 8; } if (csize === 0xFFFFFFFF) { csize = rd64(v, r); r += 8; } if (off === 0xFFFFFFFF) { off = rd64(v, r); } }
      q += 4 + sz;
    }
    out.push({ name, method, crc, csize, usize, off, dir: /\/$/.test(name) });
    p += 46 + nl + xl + cl;
  }
  return out;
}
async function zipReadEntry(file, e, check = true) {
  const h = await zipSliceBytes(file, e.off, e.off + 30), hv = new DataView(h.buffer);
  if (hv.getUint32(0, true) !== 0x04034b50) throw new Error('Pokvarjena datoteka v zipu: ' + e.name);
  const start = e.off + 30 + hv.getUint16(26, true) + hv.getUint16(28, true), blob = file.slice(start, start + e.csize);
  let u;
  if (e.method === 0) u = new Uint8Array(await blob.arrayBuffer());
  else if (e.method === 8) u = await zipInflate(blob);
  else throw new Error('Nepodprto stiskanje v zipu: ' + e.name);
  if (u.length !== e.usize || (check && crc32(u) !== e.crc)) throw new Error('Poškodovana datoteka v zipu: ' + e.name);
  return u;
}
/* preveri cel zip (po izvozu): kazalo se ujema z zapisanim, vsaka datoteka ima pravilen CRC.
   Nestisnjen zip (naš izvoz) se prebere zaporedno v velikih kosih (16 MB) – na telefonu je to mnogo hitreje
   kot tisoče majhnih branj (ena fotografija = eno branje). */
async function zipVerify(file, written, progress) {
  const ents = await zipReadDir(file);
  if (ents.length !== written.length) throw new Error(`Zip ni popoln (${ents.length} od ${written.length} datotek).`);
  for (let i = 0; i < ents.length; i++) {
    const e = ents[i], w = written[i];
    if (e.name !== w.name || e.crc !== w.crc || e.usize !== w.size) throw new Error('Zip se ne ujema z zapisanim: ' + w.name);
  }
  const total = file.size || 1;
  let shown = -1;
  const prog = pos => { if (!progress) return; const p = Math.floor(pos / total * 100); if (p !== shown) { shown = p; progress(pos / total); } };
  prog(0);
  if (ents.some(e => e.method !== 0)) {   /* stisnjen zip (ni naš izvoz): datoteko za datoteko */
    for (const e of ents) { await zipReadEntry(file, e, true); prog(e.off + e.csize); }
    return;
  }
  const CH = 16777216;
  let bs = 0, buf = new Uint8Array(0);
  const load = async pos => { bs = pos; buf = await zipSliceBytes(file, pos, Math.min(file.size, pos + CH)); };
  const order = ents.slice().sort((a, b) => a.off - b.off);
  for (const e of order) {
    if (e.off < bs || e.off + 30 > bs + buf.length) await load(e.off);
    const hv = new DataView(buf.buffer, buf.byteOffset + (e.off - bs), 30);
    if (hv.getUint32(0, true) !== 0x04034b50) throw new Error('Pokvarjena datoteka v zipu: ' + e.name);
    const start = e.off + 30 + hv.getUint16(26, true) + hv.getUint16(28, true), end = start + e.csize;
    if (end > file.size) throw new Error('Zip je nepopoln: ' + e.name);
    let c = -1, p = start;
    while (p < end) {
      if (p < bs || p >= bs + buf.length) await load(p);
      const b = Math.min(buf.length, end - bs);
      if (b <= p - bs) throw new Error('Zip je nepopoln: ' + e.name);
      c = crcUpd(c, buf.subarray(p - bs, b)); p = bs + b;
      prog(p);
    }
    if (((c ^ -1) >>> 0) !== e.crc) throw new Error('Poškodovana datoteka v zipu: ' + e.name);
  }
  prog(total);
}
