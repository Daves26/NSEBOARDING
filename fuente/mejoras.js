// Mejora de imagen para PDF417 muy pequeños. Todo trabaja en escala de grises.
// Sin dependencias: se usa igual en el navegador (worker) y en las pruebas de Node.

// Localiza zonas donde casi todos los bordes van en la misma dirección (las barras).
function localizar(g, W, H) {
  const paso = Math.max(1, Math.round(Math.max(W, H) / 1600));
  const B = Math.max(8, Math.round(Math.max(W, H) / paso / 110)); // lado del bloque, en px reducidos
  const w = Math.floor(W / paso), h = Math.floor(H / paso), bw = Math.floor(w / B), bh = Math.floor(h / B);
  if (bw < 3 || bh < 3) return [];
  const xx = new Float32Array(bw * bh), yy = new Float32Array(bw * bh), xy = new Float32Array(bw * bh);
  // Se muestrea sin promediar: promediar borraría las barras finas.
  for (let y = 1; y < bh * B - 1; y++) for (let x = 1; x < bw * B - 1; x++) {
    const p = y * paso * W + x * paso;
    const a = g[p + 1] - g[p - 1], b = g[p + W] - g[p - W];
    const k = Math.floor(y / B) * bw + Math.floor(x / B);
    xx[k] += a * a; yy[k] += b * b; xy[k] += a * b;
  }
  const junta = (m, bx, by) => { let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = bx + i, Y = by + j; if (X >= 0 && Y >= 0 && X < bw && Y < bh) s += m[Y * bw + X]; } return s; };
  const nota = new Float32Array(bw * bh); let max = 0;
  for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) {
    const a = junta(xx, i, j), b = junta(yy, i, j), c = junta(xy, i, j), e = a + b + 1;
    const coh = Math.sqrt((a - b) * (a - b) + 4 * c * c) / e;
    const n = coh > .35 ? Math.sqrt(xx[j * bw + i] + yy[j * bw + i]) * coh : 0;
    nota[j * bw + i] = n; if (n > max) max = n;
  }
  const visto = new Uint8Array(bw * bh), zonas = [];
  for (let s = 0; s < nota.length; s++) {
    if (visto[s] || nota[s] < max * .3) continue;
    const pila = [s], celdas = []; visto[s] = 1; let suma = 0, a = 0, b = 0, c = 0;
    while (pila.length) {
      const k = pila.pop(), x = k % bw, y = (k - x) / bw; celdas.push([x, y]); suma += nota[k]; a += xx[k]; b += yy[k]; c += xy[k];
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const X = x + i, Y = y + j, q = Y * bw + X;
        if (X >= 0 && Y >= 0 && X < bw && Y < bh && !visto[q] && nota[q] >= max * .3) { visto[q] = 1; pila.push(q); }
      }
    }
    if (celdas.length < 4) continue;
    const ang = .5 * Math.atan2(2 * c, a - b); // dirección perpendicular a las barras
    const co = Math.cos(ang), si = Math.sin(ang); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const [x, y] of celdas) for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const X = (x + i) * B * paso, Y = (y + j) * B * paso, u = co * X + si * Y, v = -si * X + co * Y;
      if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
    }
    const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
    zonas.push({ suma, ang, cx: co * um - si * vm, cy: si * um + co * vm, w: u1 - u0, h: v1 - v0, borde: B * paso });
  }
  return zonas.sort((p, q) => q.suma - p.suma).slice(0, 3);
}

// Recorta la zona girándola para dejar las barras verticales, ampliada con interpolación cúbica.
function enderezar(g, W, H, z, escala) {
  const mx = z.w * .08 + z.borde * 2, my = z.borde * 1.5;
  const w = Math.round((z.w + 2 * mx) * escala), h = Math.round((z.h + 2 * my) * escala);
  const co = Math.cos(z.ang), si = Math.sin(z.ang), out = new Float32Array(w * h);
  const cub = t => { const a = -.5, t2 = t * t, t3 = t2 * t; return [a * t3 - 2 * a * t2 + a * t, (a + 2) * t3 - (a + 3) * t2 + 1, -(a + 2) * t3 + (2 * a + 3) * t2 - a * t, -a * t3 + a * t2]; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x - w / 2) / escala, v = (y - h / 2) / escala, X = z.cx + co * u - si * v, Y = z.cy + si * u + co * v;
    const xi = Math.floor(X), yi = Math.floor(Y);
    if (xi < 1 || yi < 1 || xi > W - 3 || yi > H - 3) { out[y * w + x] = 200; continue; }
    const cx = cub(X - xi), cy = cub(Y - yi); let s = 0;
    for (let j = 0; j < 4; j++) { const p = (yi + j - 1) * W + xi - 1; s += cy[j] * (cx[0] * g[p] + cx[1] * g[p + 1] + cx[2] * g[p + 2] + cx[3] * g[p + 3]); }
    out[y * w + x] = s;
  }
  return { g: out, w, h };
}

// Promedia a lo largo de las barras: quita ruido y puntos sin quemar sin emborronar los bordes.
function promediarVertical(m, r) {
  if (r < 1) return m;
  const { g, w, h } = m, out = new Float32Array(w * h);
  for (let x = 0; x < w; x++) {
    let s = 0, n = 0; for (let y = 0; y <= r && y < h; y++) { s += g[y * w + x]; n++; }
    for (let y = 0; y < h; y++) { out[y * w + x] = s / n; if (y + r + 1 < h) { s += g[(y + r + 1) * w + x]; n++; } if (y - r >= 0) { s -= g[(y - r) * w + x]; n--; } }
  }
  return { g: out, w, h };
}

// Deshace el desenfoque en sentido horizontal (filtro de Wiener para un desenfoque gaussiano).
function desenfocarInverso(m, sigma, k) {
  if (!sigma) return m;
  const R = Math.ceil(sigma * 6), N = 256, nuc = new Float32Array(2 * R + 1); let tot = 0;
  for (let i = -R; i <= R; i++) {
    let s = 0; for (let n = 0; n < N; n++) { const f = Math.PI * (n + .5) / N, q = Math.exp(-f * f * sigma * sigma / 2); s += q / (q * q + k) * Math.cos(f * i); }
    nuc[i + R] = s / N * (.5 + .5 * Math.cos(Math.PI * i / (R + 1))); tot += nuc[i + R];
  }
  for (let i = 0; i < nuc.length; i++) nuc[i] /= tot;
  const { g, w, h } = m, out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0; for (let i = -R; i <= R; i++) { const X = x + i; s += nuc[i + R] * g[y * w + (X < 0 ? 0 : X >= w ? w - 1 : X)]; }
    out[y * w + x] = s;
  }
  return { g: out, w, h };
}

// Iguala la luz: cada píxel se compara con el claro y el oscuro de su entorno.
function igualar(m, radio) {
  const { g, w, h } = m, c = Math.max(4, Math.round(radio)), cw = Math.ceil(w / c), ch = Math.ceil(h / c);
  const lo = new Float32Array(cw * ch).fill(1e9), hi = new Float32Array(cw * ch).fill(-1e9), out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = Math.floor(y / c) * cw + Math.floor(x / c), v = g[y * w + x]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  const L = new Float32Array(cw * ch), A = new Float32Array(cw * ch); let amp = 0;
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    let a = 0, b = 0, n = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < cw && Y < ch) { a += lo[Y * cw + X]; b += hi[Y * cw + X]; n++; } }
    L[y * cw + x] = a / n; A[y * cw + x] = (b - a) / n; if (A[y * cw + x] > amp) amp = A[y * cw + x];
  }
  const bil = (m, X, Y) => { X = Math.max(0, Math.min(cw - 1.001, X)); Y = Math.max(0, Math.min(ch - 1.001, Y)); const i = Math.floor(X), j = Math.floor(Y), a = X - i, b = Y - j, i1 = Math.min(cw - 1, i + 1), j1 = Math.min(ch - 1, j + 1); return (m[j * cw + i] * (1 - a) + m[j * cw + i1] * a) * (1 - b) + (m[j1 * cw + i] * (1 - a) + m[j1 * cw + i1] * a) * b; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = (x + .5) / c - .5, Y = (y + .5) / c - .5, a = Math.max(bil(A, X, Y), amp * .3), l = bil(L, X, Y), hi = l + bil(A, X, Y);
    out[y * w + x] = 255 + (g[y * w + x] - hi) / a * 255;
  }
  return { g: out, w, h };
}

// Recetas en orden de probabilidad. `s`: desenfoque supuesto en px de cámara; `v`: promedio vertical; `k`: freno al ruido.
const RECETAS = [
  { s: 0, v: 1, k: 0 }, { s: 1.2, v: 1.5, k: .02 }, { s: 1.8, v: 2, k: .01 }, { s: 2.4, v: 2.5, k: .006 },
  { s: .8, v: 3, k: .03 }, { s: 1.5, v: 4, k: .004 }, { s: 3, v: 4, k: .003 }, { s: 2, v: 4, k: .002 },
];
function preparar(g, W, H, z, r) {
  const escala = z.w > 2200 ? 1 : z.w > 1100 ? 2 : 3;
  let m = z['_' + escala] || (z['_' + escala] = enderezar(g, W, H, z, escala));
  m = promediarVertical(m, Math.round(r.v * escala));
  m = desenfocarInverso(m, r.s * escala, r.k);
  return igualar(m, 14 * escala);
}
