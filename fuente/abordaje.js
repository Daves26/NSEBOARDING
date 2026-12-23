// Lista KIU: datos locales. No se infieren entradas por nombre, asiento ni posición.
const MESES_KIU = Object.freeze({JAN:1, ENE:1, FEB:2, MAR:3, APR:4, ABR:4, MAY:5, JUN:6,
  JUL:7, AUG:8, AGO:8, SEP:9, SET:9, OCT:10, NOV:11, DEC:12, DIC:12});

function fechaLista(valor) {
  const m = /^(\d{1,2})([A-Z]{3})(\d{2})$/i.exec(valor || '');
  if (!m) return null;
  const mes = MESES_KIU[m[2].toUpperCase()], dia = +m[1], ano = 2000 + (+m[3]);
  if (!mes || !dia) return null;
  const fecha = new Date(Date.UTC(ano, mes - 1, dia));
  if (fecha.getUTCMonth() !== mes - 1) return null;
  return {iso: fecha.toISOString().slice(0, 10), dia: 1 + (fecha.getTime() - Date.UTC(ano, 0, 1)) / 86400000};
}

const filaLista = /^\s*(\d{1,3})\s+([A-Z])\s+([A-Z0-9]{5,6})\s+([A-Z]{2}\d*)\s+(?:([A-Z]{2})\s+)?(?:§\s*)?([\p{L}\p{M}'’ -]+\/[\p{L}\p{M}'’ -]*?)[\s.]*((?:\([^)]*\)[\s.]*)*)$/iu;
const normalLista = s => typeof s === 'string' ? s.normalize('NFC').trim().replace(/\s+/gu, ' ').toUpperCase() : '';
function clavePasajero(p) {
  const reserva = normalLista(p?.reserva), nombre = normalLista(p?.nombre), ruta = normalLista(p?.ruta);
  if (!/^[A-Z0-9]{5,6}$/.test(reserva) || !/^[A-Z]{3}-[A-Z]{3}$/.test(ruta) ||
      !/^[^/]+\/[^/]+$/u.test(nombre)) return '';
  return JSON.stringify([reserva, nombre, ruta]);
}

function leerLista(txt) {
  const v = {aerolinea:'', vuelo:'', dia:0, fecha:'', fechaISO:'', pax:[], avisos:[], valida:false};
  const fatales = new Set(), identificadores = new Set(), claves = new Set(), repetidas = new Set();
  const totalesRuta = new Map(), leidosRuta = new Map();
  let cabecerasSinFecha = 0;
  let ruta = '', ilegibles = 0, totales = 0, total = 0, sinRuta = 0, sinNombreCompleto = 0;
  const lineas = typeof txt === 'string' ? txt.normalize('NFC').replace(/[\u00a0\u202f]/g, ' ').split(/\r\n?|\n/) : [];
  for (const l of lineas) {
    let m;
    if (/\bFLT\s*:/i.test(l)) {
      m = /\bFLT\s*:\s*([A-Z0-9]{2})\s*0*(\d{1,4})\b/i.exec(l);
      if (!m || !Number(m[2])) { fatales.add('La cabecera FLT: no identifica un vuelo válido.'); continue; }
      const aerolinea = m[1].toUpperCase(), vuelo = String(Number(m[2]));
      if (v.vuelo && (vuelo !== v.vuelo || aerolinea !== v.aerolinea))
        fatales.add('La lista mezcla vuelos. Importa un solo vuelo por vez.');
      v.vuelo = vuelo; v.aerolinea = aerolinea; ruta = '';
      const fechas = l.match(/\b\d{1,2}[A-Z]{3}\d{2}\b/gi) || [];
      if (!fechas.length) cabecerasSinFecha++;
      if (!fechas.length && /\b(?:\d{1,2}[A-Z]{3}\d*|\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})\b/i.test(l))
        fatales.add('No pude validar la fecha de la cabecera FLT:. Revisa la lista original.');
      for (const raw of fechas) {
        const f = fechaLista(raw);
        if (!f) { fatales.add('La fecha de la cabecera FLT: no es válida.'); continue; }
        if (v.fechaISO && v.fechaISO !== f.iso) fatales.add('La lista mezcla fechas de vuelo. Importa una sola fecha.');
        v.fecha = raw.toUpperCase(); v.fechaISO = f.iso; v.dia = f.dia;
      }
      continue;
    }
    if ((m = /^\s*TTL\b.*?=\s*(\d+)\s*$/i.exec(l))) {
      total += +m[1]; totales++;
      const tramo = /\b([A-Z]{3})\s*-\s*([A-Z]{3})\b/i.exec(l);
      if (tramo) { const k = (tramo[1] + '-' + tramo[2]).toUpperCase(); totalesRuta.set(k,(totalesRuta.get(k) || 0) + (+m[1])); }
      continue;
    }
    if ((m = /^\s*([A-Z]{3})\s*-\s*([A-Z]{3})\s*$/i.exec(l))) {
      ruta = (m[1] + '-' + m[2]).toUpperCase(); continue;
    }
    // Un encabezado de tramo ilegible no debe heredar la ruta de la sección anterior.
    if (/^\s*[A-Z0-9]{2,4}\s*[-–—]\s*[A-Z0-9]{2,4}\s*$/i.test(l)) { ruta = ''; continue; }
    m = filaLista.exec(l);
    if (!m || +m[1] < 1 || !/[\p{L}]/u.test(m[6].split('/')[0])) {
      if (/^\s*\d{1,4}\s+\S/.test(l)) ilegibles++;
      continue;
    }
    if (!v.vuelo) fatales.add('Hay filas de pasajeros antes de la cabecera FLT:. Revisa el listado completo.');
    const p = { n:+m[1], clase:m[2].toUpperCase(), reserva:m[3].toUpperCase(),
      nombre:normalLista(m[6]), nota:normalLista(m[7].replace(/[().]/g,' ')), ruta, hora:0 };
    const idFila = JSON.stringify([ruta,p.n,p.nombre,p.reserva]);
    if (identificadores.has(idFila)) fatales.add('Hay filas idénticas repetidas. Comprueba que no hayas pegado el listado dos veces.');
    identificadores.add(idFila);
    const clave = clavePasajero(p);
    if (clave) { if (claves.has(clave)) repetidas.add(clave); claves.add(clave); }
    if (!p.ruta) sinRuta++;
    if (!p.nombre.split('/')[1].trim()) sinNombreCompleto++;
    leidosRuta.set(ruta, (leidosRuta.get(ruta) || 0) + 1);
    v.pax.push(p);
  }
  if (cabecerasSinFecha && v.fechaISO) fatales.add('Hay cabeceras con y sin fecha. Verifica que todas las páginas correspondan al mismo día.');
  if (!v.vuelo) fatales.add('No encontré la línea del vuelo (FLT:). Pega la lista completa.');
  if (!v.pax.length) fatales.add('No encontré pasajeros. Revisa que hayas pegado las filas del listado.');
  v.avisos.push(...fatales);
  if (!v.fecha) v.avisos.push('Falta la fecha del vuelo. No se conservarán marcas al actualizar esta lista.');
  if (sinRuta) v.avisos.push('Hay filas sin trayecto (' + sinRuta + '). Sus marcas no se trasladarán a otra lista.');
  if (sinNombreCompleto) v.avisos.push('Hay filas sin nombre completo (' + sinNombreCompleto + '). Verifícalas manualmente.');
  if (ilegibles) v.avisos.push('Filas de pasajeros no reconocidas: ' + ilegibles + '. Compáralas con la lista original.');
  if (repetidas.size) v.avisos.push('Hay pasajeros con el mismo nombre, reserva y trayecto. Confirma su número de fila; sus marcas no se trasladarán.');
  if (!totales) v.avisos.push('Falta el total (TTL). Comprueba el número de pasajeros antes de usar la lista.');
  else if (total !== v.pax.length) v.avisos.push('La lista indica ' + total + ' pasajeros y se leyeron ' + v.pax.length + '. Comprueba que esté completa.');
  else if ([...totalesRuta].some(([k,n]) => leidosRuta.get(k) !== n)) v.avisos.push('Los subtotales por trayecto no coinciden con las filas leídas.');
  v.valida = fatales.size === 0;
  return v;
}

function fechaConfirmada(v) {
  const f = fechaLista(v?.fecha);
  return f && (!v.fechaISO || v.fechaISO === f.iso) ? f.iso : '';
}
function indexarPasajeros(pax) {
  const indice = new Map();
  for (const p of pax) {
    const k = clavePasajero(p);
    if (k) indice.set(k, indice.has(k) ? null : p); // Una colisión inhabilita el traslado en ambas direcciones.
  }
  return indice;
}
function conservar(nueva, vieja) {
  if (!nueva?.valida || !Array.isArray(nueva.pax) || !Array.isArray(vieja?.pax) || vieja.valida === false) return 0;
  const marcados = vieja.pax.filter(p => Number.isSafeInteger(p?.hora) && p.hora > 0);
  if (!marcados.length) return 0;
  const anadirAviso = aviso => { if (!nueva.avisos.includes(aviso)) nueva.avisos.push(aviso); };
  const mismoVuelo = nueva.aerolinea && nueva.vuelo && nueva.aerolinea === vieja.aerolinea && nueva.vuelo === vieja.vuelo;
  const fecha = fechaConfirmada(nueva);
  if (!mismoVuelo || !fecha || fecha !== fechaConfirmada(vieja)) {
    anadirAviso('Las marcas anteriores no se trasladaron: el vuelo o la fecha completa no coinciden o no se pueden verificar.');
    return 0;
  }
  const previos = indexarPasajeros(vieja.pax), actuales = indexarPasajeros(nueva.pax);
  let conservados = 0, sinCorrespondencia = 0;
  for (const p of marcados) {
    const k = clavePasajero(p), q = actuales.get(k);
    if (previos.get(k) !== p || !q) { sinCorrespondencia++; continue; }
    if (q.hora) continue;
    q.hora = p.hora;
    if (typeof p.manual === 'boolean') q.manual = p.manual;
    if (typeof p.silla === 'string' && p.silla) q.silla = p.silla;
    conservados++;
  }
  if (sinCorrespondencia) anadirAviso('Marcas previas sin coincidencia única: ' + sinCorrespondencia + '. Verifica esos ingresos manualmente.');
  return conservados;
}
