'use strict';
/* delavec: slikovne pike → manjši JPEG (MozJPEG, kakovost 78, enaka ločljivost) */
importScripts('../lib/mozjpeg_enc.js');
const NAST = { quality: 78, baseline: false, arithmetic: false, progressive: true, optimize_coding: true, smoothing: 0, color_space: 3, quant_table: 3,
  trellis_multipass: false, trellis_opt_zero: false, trellis_opt_table: false, trellis_loops: 1, auto_subsample: true, chroma_subsample: 2, separate_chroma_quality: false, chroma_quality: 75 };
const enk = Module({ noInitialRun: true, locateFile: f => '../lib/' + f });
onmessage = async e => {
  const { n, d, w, h } = e.data;
  try { const m = await enk, r = m.encode(new Uint8ClampedArray(d), w, h, NAST), b = new Uint8Array(r).buffer; postMessage({ n, b }, [b]); }
  catch (x) { postMessage({ n, err: String(x && x.message || x) }); }
};
