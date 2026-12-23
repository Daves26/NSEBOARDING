// Decodificador PDF417 por comparación con modelo. En vez de medir bordes (que se pierden en
// códigos diminutos o borrosos), compara cada celda con los 929 patrones posibles ya desenfocados.
const TABLA = new Uint32Array(2787); for (let i = 0; i < 2787; i++) TABLA[i] = parseInt(PATRONES.substr(i * 4, 4), 36);
const bits = s => [...s].map(Number), INICIO = bits('11111111010101000'), FIN = bits('111111101000101001');

const _erf = x => { const t = 1 / (1 + .3275911 * Math.abs(x)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-x * x); return x < 0 ? -y : y; };
// Perfil (1 = papel, 0 = tinta) de una fila de módulos con desenfoque y ganancia de tinta, 2 muestras por módulo, media 0 y norma 1.
function perfil(mods, sigma, gan, out, o) {
  const n = mods.length * 2, q = 1 / (sigma * Math.SQRT2); for (let i = 0; i < n; i++) out[o + i] = 0;
  let a = 0; while (a < mods.length) {
    if (!mods[a]) { a++; continue; } let b = a; while (b < mods.length && mods[b]) b++;
    const l = a === 0 ? -9 : a - gan, r = b === mods.length ? b + 9 : b + gan;
    const i0 = Math.max(0, Math.floor((l - 4 * sigma) * 2)), i1 = Math.min(n, Math.ceil((r + 4 * sigma) * 2));
    for (let i = i0; i < i1; i++) { const u = (i + .5) / 2; out[o + i] -= .5 * (_erf((r - u) * q) - _erf((l - u) * q)); }
    a = b;
  }
  normar(out, o, n);
}
function normar(v, o, n) { let m = 0, s = 0; for (let i = 0; i < n; i++) m += v[o + i]; m /= n; for (let i = 0; i < n; i++) { v[o + i] -= m; s += v[o + i] * v[o + i]; } s = Math.sqrt(s) + 1e-6; for (let i = 0; i < n; i++) v[o + i] /= s; return s; }
const NC = 38, _cache = new Map();
function plantillas(sigma, gan) {
  const k = sigma + '/' + gan; if (_cache.has(k)) return _cache.get(k);
  const T = new Float32Array(2787 * NC), m = Array(19);
  for (let i = 0; i < 2787; i++) { m[0] = 0; m[18] = 1; for (let j = 0; j < 17; j++) m[j + 1] = TABLA[i] >> (16 - j) & 1; perfil(m, sigma, gan, T, i * NC); }
  if (_cache.size > 5) _cache.delete(_cache.keys().next().value);
  _cache.set(k, T); return T;
}

// --- Aritmética módulo 929 y Reed-Solomon con errores y borrados ---
const EXP = new Int32Array(1856), LOG = new Int32Array(929); { let x = 1; for (let i = 0; i < 928; i++) { EXP[i] = EXP[i + 928] = x; LOG[x] = i; x = x * 3 % 929; } }
const mul = (a, b) => a && b ? EXP[LOG[a] + LOG[b]] : 0, inv = a => EXP[928 - LOG[a]];
const pmul = (a, b) => { const r = Array(a.length + b.length - 1).fill(0); for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) r[i + j] = (r[i + j] + mul(a[i], b[j])) % 929; return r; };
const pval = (p, x) => { let r = 0; for (let i = p.length - 1; i >= 0; i--) r = (mul(r, x) + p[i]) % 929; return r; };
function corregir(rec, k, borr) {
  const n = rec.length, S = []; let hay = false;
  for (let i = 1; i <= k; i++) { let s = 0; for (const c of rec) s = (mul(s, EXP[i]) + c) % 929; S.push(s); if (s) hay = true; }
  if (!hay) return { cw: rec.slice(), cambios: 0 };
  let g = [1]; for (const p of borr) g = pmul(g, [1, (929 - EXP[n - 1 - p]) % 929]);
  const e = borr.length; let C = g.slice(), B = g.slice(), L = e, m = 1, bb = 1;
  for (let r = e; r < k; r++) {
    let d = 0; for (let i = 0; i < C.length && i <= r; i++) d = (d + mul(C[i], S[r - i])) % 929;
    if (!d) { m++; continue; }
    const q = mul(d, inv(bb)), T = C.slice(); while (C.length < B.length + m) C.push(0);
    for (let i = 0; i < B.length; i++) C[i + m] = (C[i + m] + 929 - mul(q, B[i])) % 929;
    if (2 * L <= r + e) { L = r + 1 + e - L; B = T; bb = d; m = 1; } else m++;
  }
  while (C.length > 1 && !C[C.length - 1]) C.pop();
  const gr = C.length - 1; if (gr !== L || 2 * (gr - e) + e > k) return null;
  const O = pmul(S, C).slice(0, k), D = C.slice(1).map((c, i) => c * (i + 1) % 929), cw = rec.slice(); let raices = 0, cambios = 0;
  for (let p = 0; p < n; p++) {
    const X = n - 1 - p, xi = EXP[(928 - X % 928) % 928]; if (pval(C, xi)) continue; raices++;
    const den = pval(D, xi); if (!den) return null;
    const mag = (929 - mul(pval(O, xi), inv(den))) % 929; // b=1: e = -Ω(X⁻¹)/Λ'(X⁻¹)
    if (mag) cambios++; cw[p] = (cw[p] + 929 - mag) % 929;
  }
  if (raices !== gr) return null;
  for (let i = 1; i <= k; i++) { let s = 0; for (const c of cw) s = (mul(s, EXP[i]) + c) % 929; if (s) return null; }
  return { cw, cambios };
}

// --- Geometría ---
const toma = (P, x) => { if (x < 0) x = 0; if (x > P.length - 1.001) x = P.length - 1.001; const i = x | 0, f = x - i; return P[i] * (1 - f) + P[i + 1] * f; };
const tpl = (m, s, g) => { const t = new Float32Array(m.length * 2); perfil(m, s, g, t, 0); return t; };
const mI = [0, 0, ...INICIO, 1], mF = [0, ...FIN, 0, 0];
function correl(P, x0, mu, T) { let s = 0, m = 0, q = 0; const n = T.length; for (let i = 0; i < n; i++) { const v = toma(P, x0 + (i + .5) / 2 * mu); s += v * T[i]; m += v; q += v * v; } const z = q - m * m / n; return z > n * 4 ? s / Math.sqrt(z) : 0; }
function franja(m, y0, y1) { const P = new Float32Array(m.w); y0 = Math.max(0, Math.round(y0)); y1 = Math.min(m.h, Math.max(y0 + 1, Math.round(y1))); for (let y = y0; y < y1; y++) for (let x = 0; x < m.w; x++) P[x] += m.g[y * m.w + x]; for (let x = 0; x < m.w; x++) P[x] /= (y1 - y0) || 1; return P; }

function buscarExtremos(m, anchoZona) {
  const TI = tpl(mI, .5, 0), TF = tpl(mF, .5, 0), nF = 9, mus = []; for (let mu = anchoZona / 560; mu < anchoZona / 85; mu *= 1.035) if (mu >= 1) mus.push(mu);
  const hallados = [];
  for (const f of [4, 3, 5, 2, 6, 1, 7, 0, 8]) {
    if (hallados.some(h => h.s > 1.8)) break; // ya hay un par inicio-fin inequívoco
    const P = franja(m, m.h * f / nF, m.h * (f + 1) / nF), tops = [[], []];
    [TI, TF].forEach((T, k) => { for (const mu of mus) { const paso = Math.max(1, mu * .4); let mej = []; for (let x = 0; x < m.w - mu * 18; x += paso) { const s = correl(P, x, mu, T); if (s > .62) mej.push([s, x, mu]); } mej.sort((a, b) => b[0] - a[0]); tops[k].push(...mej.slice(0, 4)); } tops[k].sort((a, b) => b[0] - a[0]); tops[k] = tops[k].slice(0, 24); });
    for (const [s1, x1, u1] of tops[0]) for (const [s2, x2, u2] of tops[1]) {
      if (Math.abs(Math.log(u1 / u2)) > .32) continue; const l = x1 + 2 * u1, r = x2 + 19 * u2, mu = (u1 + u2) / 2, c = ((r - l) / mu - 69) / 17;
      if (c < .6 || c > 30.4) continue; hallados.push({ s: s1 + s2 - Math.abs(Math.log(u1 / u2)) * .7, c: Math.round(c), l, r, u1, u2, f: (f + .5) / nF * m.h });
    }
  }
  const dist = []; for (const h of hallados.sort((a, b) => b.s - a.s)) if (!dist.some(d => d.c === h.c && Math.abs(d.l - h.l) < 6 * h.u1)) { dist.push(h); if (dist.length === 3) break; }
  return dist.filter(h => h.s > dist[0].s - .25);
}
function afinar(P, x, mu, T, dx, dmu) { let b = [-1, x, mu]; for (let a = -4; a <= 4; a++) for (let c = -2; c <= 2; c++) { const X = x + a / 4 * dx, M = mu * (1 + c / 2 * dmu), s = correl(P, X, M, T); if (s > b[0]) b = [s, X, M]; } return b; }

function seguir(m, h) {
  // Recorre el código hacia arriba y abajo siguiendo los patrones de inicio y fin.
  const TI = tpl(mI, .5, 0), TF = tpl(mF, .5, 0), mu = (h.u1 + h.u2) / 2, paso = Math.max(1, mu * .5), lados = [];
  for (const [T, x0, u0, ref] of [[TI, h.l - 2 * h.u1, h.u1, 2], [TF, h.r - 19 * h.u2, h.u2, 19]]) {
    const pts = []; let P = franja(m, h.f - mu * 1.5, h.f + mu * 1.5), ini = afinar(P, x0, u0, T, u0, .05); ini = afinar(P, ini[1], ini[2], T, u0 * .3, .02);
    for (const d of [-1, 1]) { let [, x, u] = ini, falla = 0; for (let y = h.f + (d > 0 ? paso : 0); y >= 0 && y < m.h && falla < 5; y += d * paso) { const a = afinar(franja(m, y - mu * .6, y + mu * .6), x, u, T, u * .5, .01); if (a[0] > .5) { x = a[1]; falla = 0; pts.push([y, a[1] + ref * a[2], a[2], a[0]]); } else falla++; } }
    if (pts.length < 4) return null; pts.sort((a, b) => a[0] - b[0]);
    const recta = q => { let n = 0, sy = 0, sx = 0, yy = 0, xy = 0; for (const p of q) { n++; sy += p[0]; sx += p[1]; yy += p[0] * p[0]; xy += p[0] * p[1]; } const b = (n * xy - sy * sx) / (n * yy - sy * sy + 1e-9); return [(sx - b * sy) / n, b]; };
    let L = recta(pts); const res = pts.map(p => Math.abs(p[1] - L[0] - L[1] * p[0])).sort((a, b) => a - b)[pts.length >> 1]; const q = pts.filter(p => Math.abs(p[1] - L[0] - L[1] * p[0]) <= res * 2.5 + .2); if (q.length > 3) L = recta(q);
    const us = pts.map(p => p[2]).sort((a, b) => a - b); lados.push({ a: L[0], b: L[1], y0: pts[0][0] - paso / 2, y1: pts[pts.length - 1][0] + paso / 2, mu: us[us.length >> 1] });
  }
  return lados;
}

function leerModelo(m, anchoZona) {
  let mejor = null; const hechos = new Set();
  for (const h of buscarExtremos(m, anchoZona)) {
    const L = seguir(m, h); if (!L) continue; const [I, F] = L, ym = (I.y0 + I.y1) / 2, mu = (I.mu + F.mu) / 2;
    const cf = ((F.a + F.b * ym - I.a - I.b * ym) / mu - 69) / 17, cs = [Math.round(cf)]; if (Math.abs(cf - cs[0]) > .2) cs.push(cf > cs[0] ? cs[0] + 1 : cs[0] - 1);
    for (const c of cs) {
      const k = c + '/' + Math.round((I.a + I.b * ym) / mu / 3); if (c < 1 || c > 30 || hechos.has(k)) continue; hechos.add(k);
      const r = leerRejilla(m, I, F, c); if (r && r.cw) return r; if (r && (!mejor || r.ind > mejor.ind)) mejor = r;
    }
  }
  return mejor;
}

function leerRejilla(m, I, F, c) {
  const T = 17 * c + 69, alto = Math.max(I.y1 - I.y0, F.y1 - F.y0), mu = (I.mu + F.mu) / 2, Nv = Math.max(12, Math.min(90, Math.round(alto / Math.max(1, mu * .45)))), col = c + 2;
  const q = Math.max(-.17, Math.min(.17, (I.mu - F.mu) / (I.mu + F.mu)));
  const punto = (u, v) => { const t = u / T, e = t * (1 + q * (1 - t)); let y = (I.y0 + (I.y1 - I.y0) * v) * (1 - e) + (F.y0 + (F.y1 - F.y0) * v) * e; const x = (I.a + I.b * y) * (1 - e) + (F.a + F.b * y) * e; const xi = Math.max(0, Math.min(m.w - 2, Math.floor(x))), yi = Math.max(0, Math.min(m.h - 2, Math.floor(y))), a = Math.max(0, Math.min(1, x - xi)), b = Math.max(0, Math.min(1, y - yi)), p = yi * m.w + xi, g = m.g; return (g[p] * (1 - a) + g[p + 1] * a) * (1 - b) + (g[p + m.w] * (1 - a) + g[p + m.w + 1] * a) * b; };
  // Muestras cada 1/4 de módulo para poder desplazar columnas; v se extiende un 8 % por arriba y abajo.
  const nu = T * 4, ex = .08, A = new Float32Array(Nv * nu); for (let j = 0; j < Nv; j++) for (let i = 0; i < nu; i++) A[j * nu + i] = punto((i + .5) / 4, -ex + (1 + 2 * ex) * (j + .5) / Nv);
  // Desenfoque y ganancia de tinta: se miden en los patrones de inicio y fin.
  const med = new Float32Array(nu); for (let j = Math.floor(Nv * .2); j < Nv * .8; j++) for (let i = 0; i < nu; i++) med[i] += A[j * nu + i];
  const obs = (B, o, u, n, out, k) => { for (let i = 0; i < n; i++) { const p = u * 4 + i * 2; let a = p < 0 ? 0 : p, b = p + 1 < 0 ? 0 : p + 1; if (a >= nu) a = nu - 1; if (b >= nu) b = nu - 1; out[k + i] = B[o + a] + B[o + b]; } return normar(out, k, n); };
  const oi = new Float32Array(34), of = new Float32Array(36); obs(med, 0, 0, 34, oi, 0); obs(med, 0, T - 18, 36, of, 0);
  let mb = [-9, .5, 0]; for (const s of [.25, .35, .45, .55, .65, .75, .85, .95, 1.05, 1.15]) for (const g of [-.15, 0, .12, .24, .34]) { const a = tpl([0, ...INICIO, 1], s, g).slice(2, 36), b = tpl([0, ...FIN, 0], s, g).slice(2, 38); normar(a, 0, 34); normar(b, 0, 36); let z = 0; for (let i = 0; i < 34; i++) z += a[i] * oi[i]; for (let i = 0; i < 36; i++) z += b[i] * of[i]; if (z > mb[0]) mb = [z, s, g]; }
  if (mb[0] < 1.55) return null; // los bordes no se parecen a un PDF417: no vale la pena seguir
  const [, sig, gan] = mb, P = plantillas(sig, gan), o = new Float32Array(NC);
  const mejorDe = (k, res) => { let b = -9, bi = 0, s2 = -9; for (let v = k * 929, e = v + 929; v < e; v++) { let s = 0; const t = v * NC; for (let i = 0; i < NC; i += 2) s += o[i] * P[t + i] + o[i + 1] * P[t + i + 1]; if (s > b) { s2 = b; b = s; bi = v; } else if (s > s2) s2 = s; } if (res) { res[0] = bi - k * 929; res[1] = b; res[2] = b - s2; } return b; };
  // Qué grupo (0, 1, 2) encaja mejor a cada altura; de ahí sale el número de filas.
  const S = new Float32Array(Nv * 3), suave = new Float32Array(nu), cols = []; const salto = Math.max(1, Math.ceil(col / 6)); for (let i = 0; i < col; i += salto) cols.push(i);
  for (let j = 0; j < Nv; j++) { suave.fill(0); for (let d = -1; d <= 1; d++) { const J = Math.max(0, Math.min(Nv - 1, j + d)); for (let i = 0; i < nu; i++) suave[i] += A[J * nu + i] * (d ? .6 : 1); } for (const i of cols) { obs(suave, 0, 17 + 17 * i - 1, NC, o, 0); const a = [0, 1, 2].map(k => mejorDe(k)), me = (a[0] + a[1] + a[2]) / 3; for (let k = 0; k < 3; k++) S[j * 3 + k] += a[k] - me; } }
  const hip = [], rmax = Math.min(90, Math.floor(alto / (mu * 1.4)));
  for (let r = 3; r <= rmax; r++) { if (r * c > 928) break; let b = [-9]; for (let a = -3; a <= 3; a++) for (let d = -3; d <= 3; d++) { const t = a * .02, f = 1 + d * .02; let s = 0; for (let j = 0; j < Nv; j++) { const v = (-ex + (1 + 2 * ex) * (j + .5) / Nv - t) / (f - t); if (v < 0 || v >= 1) continue; const z = v * r, w = Math.min(z % 1, 1 - z % 1); s += S[j * 3 + (Math.floor(z) % 3)] * (w > .15 ? 1 : .4); } if (s > b[0]) b = [s, r, t, f]; } hip.push(b); }
  hip.sort((a, b) => b[0] - a[0]); let mejor = null;
  for (const [, r, t, f] of hip.slice(0, 5)) {
    const R = new Float32Array(r * nu); for (let i = 0; i < r; i++) { let n = 0; for (let j = 0; j < Nv; j++) { const z = (-ex + (1 + 2 * ex) * (j + .5) / Nv - t) / (f - t) * r - i; if (z < .18 || z > .82) continue; n++; for (let x = 0; x < nu; x++) R[i * nu + x] += A[j * nu + x]; } if (!n) { const j = Math.max(0, Math.min(Nv - 1, Math.round(((t + (i + .5) / r * (f - t)) + ex) / (1 + 2 * ex) * Nv - .5))); for (let x = 0; x < nu; x++) R[i * nu + x] = A[j * nu + x]; } }
    // Cada columna puede desplazarse un poco: corrige papel curvado.
    const V = Array.from({ length: col }, () => []), des = []; const res = [0, 0, 0]; let prev = 0;
    for (let i = 0; i < col; i++) { let b = [-9]; for (let d = prev - 2; d <= prev + 2; d++) { let s = 0; const l = []; for (let j = 0; j < r; j++) { obs2(R, j * nu, (17 + 17 * i - 1) * 4 + d); mejorDe(j % 3, res); s += res[1]; l.push([res[0], res[1], res[2]]); } s -= Math.abs(d - prev) * .004 * r; if (s > b[0]) b = [s, d, l]; } prev = Math.max(-6, Math.min(6, b[1])); V[i] = b[2]; des.push(b[1]); }
    const celda = (i, j, v) => { obs2(R, j * nu, (17 + 17 * i - 1) * 4 + des[i]); let s = 0; const p = ((j % 3) * 929 + v) * NC; for (let x = 0; x < NC; x++) s += o[x] * P[p + x]; return s; };
    // Los indicadores laterales confirman filas, columnas y nivel de corrección.
    let bi = [-9]; for (let e = 0; e <= 8; e++) { let s = 0; for (let j = 0; j < r; j++) { const b = 30 * Math.floor(j / 3), x = [Math.floor((r - 1) / 3), e * 3 + (r - 1) % 3, c - 1], k = j % 3; s += celda(0, j, b + x[k]) + celda(col - 1, j, b + x[(k + 2) % 3]); } s /= 2 * r; if (s > bi[0]) bi = [s, e]; }
    const h = { filas: r, columnas: c, ecl: bi[1], ind: bi[0], sigma: sig, gan }; if (!mejor || h.ind > mejor.ind) mejor = h; if (bi[0] < .45) continue;
    const k = 2 << bi[1], n = r * c; if (n - k < 2) continue; const rec = [], conf = []; for (let j = 0; j < r; j++) for (let i = 1; i <= c; i++) { rec.push(V[i][j][0]); conf.push(V[i][j][2] * (V[i][j][1] > 0 ? V[i][j][1] : 0)); }
    const orden = conf.map((_, i) => i).sort((a, b) => conf[a] - conf[b]);
    for (let e = 0; e <= k - 2; e += k > 16 ? 2 : 1) {
      const x = corregir(rec, k, orden.slice(0, e)); if (!x || x.cw[0] !== n - k || x.cw.some(v => v > 928)) continue;
      // Verificación: lo corregido debe parecerse a lo que se ve en la imagen.
      let s = 0, cb = 0, peor = 0; for (let i = 0; i < n; i++) if (x.cw[i] !== rec[i]) { const z = V[i % c + 1][Math.floor(i / c)][1] - celda(i % c + 1, Math.floor(i / c), x.cw[i]); s += z; cb++; if (z > peor) peor = z; }
      const dif = cb ? s / cb : 0; if (dif > .3) continue;
      return { ...h, cw: x.cw, borrados: e, cambios: cb, dif, peor };
    }
  }
  return mejor;
  function obs2(B, of, p0) { for (let i = 0; i < NC; i++) { let a = p0 + i * 2, b = a + 1; if (a < 0) a = 0; if (b < 0) b = 0; if (a >= nu) a = nu - 1; if (b >= nu) b = nu - 1; o[i] = B[of + a] + B[of + b]; } normar(o, 0, NC); }
}

// Dibuja el código perfecto a partir de las palabras corregidas; un lector estándar extrae el texto.
function redibujar(r) {
  const { filas, columnas: c, ecl, cw } = r, E = 3, A = 9, mg = 12, T = 17 * c + 69, w = (T + 2 * mg) * E, h = filas * A + 2 * mg * E, g = new Uint8ClampedArray(w * h).fill(255);
  const b17 = v => { const m = []; for (let j = 16; j >= 0; j--) m.push(v >> j & 1); return m; };
  for (let j = 0; j < filas; j++) { const k = j % 3, b = 30 * Math.floor(j / 3), x = [Math.floor((filas - 1) / 3), ecl * 3 + (filas - 1) % 3, c - 1], q = v => b17(TABLA[k * 929 + v]); const m = [...INICIO, ...q(b + x[k])]; for (let i = 0; i < c; i++) m.push(...q(cw[j * c + i])); m.push(...q(b + x[(k + 2) % 3]), ...FIN);
    for (let y = 0; y < A; y++) for (let i = 0; i < T * E; i++) if (m[Math.floor(i / E)]) g[(mg * E + j * A + y) * w + mg * E + i] = 0; }
  return { g, w, h };
}
const voltear = m => ({ g: Float32Array.from(m.g).reverse(), w: m.w, h: m.h });
