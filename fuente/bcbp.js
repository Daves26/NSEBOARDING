// Interpreta el texto IATA de un pase de abordar (Resolución 792, BCBP).
function interpretar(t) {
  if (!/^[MS][1-9]/i.test(t) || t.length < 58) return null;
  const n = +t[1], lim = s => (s || '').trim(), sin0 = s => lim(s).replace(/^0+(?=.)/, ''), r = { nombre: lim(t.slice(2, 22)), tramos: [] };
  const [ap, no] = r.nombre.split('/'); r.apellido = lim(ap); r.nombres = lim(no);
  let p = 23;
  for (let i = 0; i < n; i++) {
    const x = t.slice(p, p + 37); if (x.length < 35) break; let q = 0; const c = k => x.slice(q, q += k);
    const v = { reserva: lim(c(7)), origen: c(3), destino: c(3), aerolinea: lim(c(3)), vuelo: sin0(c(5)), dia: +c(3) || 0, clase: lim(c(1)), silla: sin0(c(4)), secuencia: sin0(c(5)), estado: c(1) };
    const largo = parseInt(c(2), 16) || 0, d = t.slice(p + 37, p + 37 + largo); p += 37 + largo; let k = 0;
    if (i === 0 && d[0] === '>') { k = 4 + (parseInt(d.slice(2, 4), 16) || 0); }
    if (d.length > k + 2) { const L = parseInt(d.slice(k, k + 2), 16) || 0, e = d.slice(k + 2, k + 2 + L); const num = e.slice(3, 13); if (/^\d{10}$/.test(num) && +num) v.tiquete = e.slice(0, 3) + '-' + num; const vf = lim(e.slice(18, 21)), nf = lim(e.slice(21, 37)); if (nf && /[1-9A-Z]/i.test(nf)) v.frecuente = (vf + ' ' + nf).trim(); const eq = lim(e.slice(38, 41)); if (eq) v.equipaje = eq; }
    r.tramos.push(v);
  }
  return r.tramos.length ? r : null;
}
// El código solo trae el número de día del año: se toma el año más cercano a hoy.
function fechaVuelo(dia, hoy = new Date()) {
  if (!dia || dia > 366) return null; let m = null;
  for (const a of [-1, 0, 1]) { const f = new Date(hoy.getFullYear() + a, 0, dia); if (!m || Math.abs(f - hoy) < Math.abs(m - hoy)) m = f; }
  return m;
}
