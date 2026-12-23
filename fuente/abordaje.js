// Lee la lista de pasajeros del sistema de reservas y coteja cada pase contra ella.
const MESES = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'], MES_ES = { ENE: 0, ABR: 3, AGO: 7, DIC: 11 };
const diaDelAno = (a, m, d) => Math.round((Date.UTC(a, m, d) - Date.UTC(a, 0, 1)) / 864e5) + 1;
function leerLista(txt) {
  const v = { aerolinea: '', vuelo: '', dia: 0, fecha: '', pax: [], avisos: [] }; let ruta = '', total = 0, hayTotal = false; const raras = [];
  for (const l of txt.replace(/\u00a0/g, ' ').split(/\r?\n/)) {
    let m = l.match(/FLT:\s*([A-Z0-9]{2})\s*0*(\d{1,4})\b/i);
    if (m) {
      v.aerolinea = m[1].toUpperCase(); v.vuelo = m[2]; const f = l.match(/\b(\d{1,2})([A-Z]{3})(\d{2})\b/i);
      if (f) { const k = f[2].toUpperCase(), i = MESES.indexOf(k) < 0 ? MES_ES[k] ?? -1 : MESES.indexOf(k); if (i >= 0) { v.dia = diaDelAno(2000 + +f[3], i, +f[1]); v.fecha = f[0].toUpperCase(); } }
      continue;
    }
    if ((m = l.match(/TTL\s.*=\s*(\d+)/i))) { total += +m[1]; hayTotal = true; continue; }
    if ((m = l.match(/^\s*([A-Z]{3})\s*-\s*([A-Z]{3})\s*$/i))) { ruta = (m[1] + '-' + m[2]).toUpperCase(); continue; }
    m = l.match(/^\s*(\d{1,3})\s+([A-Z])\s+([A-Z0-9]{5,6})\s+([A-Z]{2}\d*)\s+(?:([A-Z]{2})\s+)?(?:§\s*)?([A-ZÑÁÉÍÓÚÜ'’ -]+\/[A-ZÑÁÉÍÓÚÜ'’ -]*?)[\s.]*((?:\([^)]*\)[\s.]*)*)$/i);
    if (m) v.pax.push({ n: +m[1], clase: m[2].toUpperCase(), reserva: m[3].toUpperCase(), nombre: m[6].trim().toUpperCase(), nota: m[7].replace(/[().]/g, ' ').trim().toUpperCase(), ruta, hora: 0 });
    else if (/^\s*\d{1,3}\s+\S/.test(l) && l.includes('/')) raras.push(l.trim());
  }
  if (!v.vuelo) v.avisos.push('No encontré la línea del vuelo (FLT:). Pega la lista completa.');
  else if (!v.dia) v.avisos.push('No encontré la fecha del vuelo. No se comprobará el día de cada pase.');
  if (raras.length) v.avisos.push('No pude leer: ' + raras.join(' | '));
  if (hayTotal && total !== v.pax.length) v.avisos.push(`La lista dice ${total} pasajeros y leí ${v.pax.length}. Revisa que esté completa.`);
  v.valida = !!v.vuelo && v.pax.length > 0; return v;
}
const limpio = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z/]/g, '');
const sinTitulo = s => s.trim().replace(/\s+(MR|MRS|MS|MISS|MSTR|CHD|INF)$/i, '');
// 2 = mismo nombre; 1 = compatible (recortado o con nombres de más); 0 = otro.
function parecido(pase, lista) {
  const a = limpio(sinTitulo(pase)), b = limpio(sinTitulo(lista)); if (a === b) return 2; if (a.replace('/', '').length < 4) return 0;
  // El código del pase solo guarda 20 caracteres del nombre.
  if (pase.length >= 19 && b.startsWith(limpio(pase))) return 2;
  return a.includes('/') && a.split('/')[1] && (b.startsWith(a) || a.startsWith(b)) ? 1 : 0;
}
function cotejar(v, pase) {
  if (!pase) return { tipo: 'nopase' };
  const mismoVuelo = t => t.aerolinea.toUpperCase() === v.aerolinea && t.vuelo.replace(/\D/g, '') === v.vuelo;
  const rutas = new Set(v.pax.map(p => p.ruta).filter(Boolean)), t = pase.tramos.find(t => mismoVuelo(t) && (!v.dia || t.dia === v.dia)) || pase.tramos.find(mismoVuelo);
  if (!t) return { tipo: 'otrovuelo', tramo: pase.tramos[0] }; if (v.dia && t.dia !== v.dia) return { tipo: 'otrafecha', tramo: t };
  const r = (t.origen + '-' + t.destino).toUpperCase(); if (rutas.size && !rutas.has(r)) return { tipo: 'otraruta', tramo: t };
  const L = v.pax.filter(p => !p.ruta || p.ruta === r), punt = L.map(p => ({ p, s: parecido(pase.nombre, p.nombre), r: p.reserva === t.reserva.toUpperCase() })).filter(x => x.s);
  let c = punt.filter(x => x.r && x.s === 2); if (!c.length) c = punt.filter(x => x.r);
  if (c.length === 1) return { tipo: c[0].p.hora ? 'repetido' : 'ok', pax: c[0].p, tramo: t };
  if (c.length > 1) return { tipo: 'duda', motivo: 'Hay más de una persona con ese nombre en la reserva.', opciones: c.map(x => x.p), tramo: t };
  if (punt.length) return { tipo: 'duda', motivo: 'El nombre está en la lista con otra reserva.', opciones: punt.map(x => x.p), tramo: t };
  const g = L.filter(p => p.reserva === t.reserva.toUpperCase()); if (g.length) return { tipo: 'duda', motivo: 'La reserva está en la lista con otro nombre.', opciones: g, tramo: t };
  return { tipo: 'nolista', tramo: t };
}
// Al cargar una lista corregida del mismo vuelo se conservan los que ya abordaron.
function conservar(nueva, vieja) {
  if (!vieja || vieja.vuelo !== nueva.vuelo || vieja.aerolinea !== nueva.aerolinea || vieja.dia !== nueva.dia) return 0; let n = 0;
  for (const p of vieja.pax) if (p.hora) { const q = nueva.pax.find(q => !q.hora && q.reserva === p.reserva && q.nombre === p.nombre && q.ruta === p.ruta); if (q) { Object.assign(q, { hora: p.hora, silla: p.silla, manual: p.manual }); n++; } }
  return n;
}
