let listo;
const aGris = (d, n) => { const g = new Uint8ClampedArray(n); for (let i = 0, p = 0; i < n; i++, p += 4) g[i] = (d[p] * 77 + d[p + 1] * 150 + d[p + 2] * 29) >> 8; return g; };
const lee = async (g, w, h, x) => { const d = new Uint8ClampedArray(w * h * 4); for (let i = 0, p = 0; i < w * h; i++, p += 4) { d[p] = d[p + 1] = d[p + 2] = g[i]; d[p + 3] = 255; } return (await ZXingWASM.readBarcodes({ data: d, width: w, height: h }, { formats: ['PDF417'], tryHarder: true, ...x })).map(r => r.text); };
onmessage = async ({ data: m }) => {
  if (m.wasm) { ZXingWASM.prepareZXingModule({ overrides: { wasmBinary: m.wasm } }); listo = lee(new Uint8ClampedArray(6400).fill(255), 80, 80, {}).then(() => postMessage({ listo: true }), e => postMessage({ fallo: String(e) })); return; }
  const t0 = performance.now(); let r;
  try { await listo; r = await leerGris(aGris(new Uint8ClampedArray(m.datos), m.w * m.h), m.w, m.h, lee, m.op); } catch (e) { r = { error: String(e) }; }
  postMessage({ id: m.id, ms: Math.round(performance.now() - t0), ...r });
};
