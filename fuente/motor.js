// Une los lectores. `lee(gris, w, h, opciones)` es el lector estándar (ZXing) y devuelve textos.
// Regla: ZXing puede inventar texto a partir de ruido, así que lo suyo solo se da por bueno
// si tiene la estructura IATA de un pase de abordar o si dos lecturas distintas coinciden.
const esPase = t => /^[MS][1-9][A-Z0-9 \/.'-]{20}[E ][A-Z0-9 ]{7}[A-Z]{6}[A-Z0-9 ]{3}[0-9 ]{4}[A-Z ][0-9 ]{3}[A-Z ][0-9A-Z ]{4}[0-9A-Z ]{5}[0-9A-Z ][0-9A-F]{2}/i.test(t);
async function leerGris(g, W, H, lee, { guia = false, aFondo = false, limite = 1e9 } = {}) {
  const fin = performance.now() + limite;
  const vistos = new Map(), anota = (ts, via) => { for (const t of ts) { if (!t) continue; if (esPase(t) || vistos.has(t)) return { texto: t, fiable: true, via }; vistos.set(t, via); } };
  let r = anota(await lee(g, W, H, {}), 'directa'); if (r) return r;
  const Z = localizar(g, W, H).filter(z => z.w > 60);
  if (guia) Z.push({ ang: 0, cx: W / 2, cy: H / 2, w: W * .85, h: H * .5, borde: 4 });
  for (const z of Z) {
    const e = z.w < 1200 ? 2 : z.w < 2600 ? 1 : 2600 / z.w, m = enderezar(g, W, H, z, e);
    for (const mm of [m, voltear(m)]) {
      if (performance.now() > fin) break;
      const x = leerModelo(mm, z.w * e); if (!x || !x.cw) continue;
      const d = redibujar(x), t = (await lee(d.g, d.w, d.h, { tryRotate: false }))[0];
      if (t) return { texto: t, fiable: true, via: 'modelo', filas: x.filas, columnas: x.columnas, cambios: x.cambios };
    }
  }
  if (aFondo) for (const q of RECETAS) for (const z of Z.slice(0, 2)) { const m = preparar(g, W, H, z, q); r = anota(await lee(m.g, m.w, m.h, { tryRotate: false }), 'realzada'); if (r) return r; }
  for (const [t, via] of vistos) return { texto: t, fiable: false, via };
  return {};
}
