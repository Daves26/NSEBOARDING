// Lista KIU en el formato actual de PASSENGERS CHECKED:
// ORD NAME SEAT BK OFF CODE CS GS NR BOARD G NAT.
// El + final pertenece al nombre recortado por la columna. No es otro campo:
// el prefijo visible sigue identificando a la persona (también frente a un pasabordo).
// BOARD nunca sustituye la marca manual de puerta.
const MESES_KIU = Object.freeze({JAN:1, ENE:1, FEB:2, MAR:3, APR:4, ABR:4, MAY:5, JUN:6,
  JUL:7, AUG:8, AGO:8, SEP:9, SET:9, OCT:10, NOV:11, DEC:12, DIC:12});
const CLAVES_CABECERA = Object.freeze(['ORD','NAME','SEAT','BK','OFF','CODE','CS','GS','NR','BOARD','G','NAT']);
const CABECERA_ACTUAL = /^ORD NAME SEAT BK OFF CODE CS GS NR BOARD G NAT\.?$/;
const NOMBRE_FILA = /^[\p{L}\p{M}.'’ -]+\/[\p{L}\p{M}.'’ -]*\+?$/u;
const MSG_FORMATO_ANTERIOR = 'Este listado usa el formato anterior. Pega PASSENGERS CHECKED con las columnas CS, GS, NR, BOARD, G y NAT.';
const MSG_CABECERA = 'Falta la cabecera actual de PASSENGERS CHECKED (ORD, NAME, SEAT, BK, OFF, CODE, CS, GS, NR, BOARD, G y NAT). El formato anterior ya no se acepta.';

function fechaLista(valor) {
  const m = /^(\d{1,2})([A-Z]{3})(\d{2})$/i.exec(valor || '');
  if (!m) return null;
  const mes = MESES_KIU[m[2].toUpperCase()], dia = +m[1], ano = 2000 + (+m[3]);
  if (!mes || !dia) return null;
  const fecha = new Date(Date.UTC(ano, mes - 1, dia));
  if (fecha.getUTCMonth() !== mes - 1) return null;
  return {iso: fecha.toISOString().slice(0, 10), dia: 1 + (fecha.getTime() - Date.UTC(ano, 0, 1)) / 86400000};
}

function prepararLinea(linea) {
  return String(linea).replace(/^\uFEFF/, '').normalize('NFC').replace(/\u00a0/g, ' ')
    .replace(/[ \t]+$/g, '').replace(/\\$/, '').toUpperCase()
    .replace(/^(\s*\d{1,3}W?)\\\./, '$1.');
}
const planoLista = l => l.trim().replace(/\s+/g, ' ');
const normalLista = s => typeof s === 'string' ? s.normalize('NFC').trim().replace(/\s+/gu, ' ').toUpperCase() : '';
function clavePasajero(p) {
  const reserva = normalLista(p?.reserva), nombre = normalLista(p?.nombre), ruta = normalLista(p?.ruta);
  if (!/^[A-Z0-9]{5,6}$/.test(reserva) || !/^[A-Z]{3}-[A-Z]{3}$/.test(ruta) ||
      !/^[^/]+\/[^/]*\p{L}[^/]*$/u.test(nombre)) return '';
  return JSON.stringify([reserva, nombre, ruta]);
}
function cortesCabecera(linea) {
  const cortes = [];
  let desde = 0;
  for (const clave of CLAVES_CABECERA) {
    const m = new RegExp('\\b' + clave + '\\b').exec(linea.slice(desde));
    if (!m) return null;
    cortes.push(desde + m.index);
    desde += m.index + clave.length;
  }
  return cortes;
}
function campoLista(linea, cortes, i) {
  const a = cortes[i], b = cortes[i + 1] ?? linea.length;
  return linea.slice(a, Math.max(a, b)).trim().replace(/\s+/g, ' ');
}
// 001w web; 011. punto; 012. o marca suelta; también un número solo.
function leerMarcaOrd(ord) {
  const m = /^(\d{1,3})(?:(W)|\.(?: ?([A-Z]))?)?$/.exec(ord);
  if (!m || !Number(m[1])) return null;
  return {n: Number(m[1]), web: m[2] === 'W' || m[3] === 'W'};
}
function leerFila(linea, cortes) {
  const ord = leerMarcaOrd(campoLista(linea, cortes, 0));
  const nombre = campoLista(linea, cortes, 1), silla = campoLista(linea, cortes, 2);
  const clase = campoLista(linea, cortes, 3), destino = campoLista(linea, cortes, 4);
  const reserva = campoLista(linea, cortes, 5), board = campoLista(linea, cortes, 9);
  const genero = campoLista(linea, cortes, 10), nat = campoLista(linea, cortes, 11);
  if (!ord || !NOMBRE_FILA.test(nombre) || !/\p{L}/u.test(nombre.split('/')[0])) return null;
  if (silla && !/^\d{1,3}[A-Z]$/.test(silla)) return null;
  if (!/^[A-Z]$/.test(clase) || !/^[A-Z]{3}$/.test(destino) || !/^[A-Z0-9]{5,6}$/.test(reserva)) return null;
  if (genero && !/^[A-Z]$/.test(genero)) return null;
  if (!/^[A-Z]{3}$/.test(nat)) return null;
  return {n: ord.n, web: ord.web, nombre, silla, clase, destino, reserva, board};
}

function leerLista(txt, actualizar = false) {
  const v = {aerolinea:'', vuelo:'', dia:0, fecha:'', fechaISO:'', pax:[], avisos:[], valida:false};
  const fatales = new Set(), ordenes = new Set(), claves = new Set(), repetidas = new Set();
  let origen = '', cortes = null, total = null, cabecerasSinFecha = 0;
  let ilegibles = 0, sinSilla = 0, sinNombreCompleto = 0, conBoard = 0;
  const lineas = typeof txt === 'string' ? txt.split(/\r\n?|\n/) : [];
  for (const linea of lineas) {
    const l = prepararLinea(linea);
    if (!l.trim()) continue;
    const plano = planoLista(l);
    if (/^\*+\s*PASSENGERS\b/.test(plano) && !/^\*+\s*PASSENGERS CHECKED\b/.test(plano))
      fatales.add('Solo se admite el listado PASSENGERS CHECKED.');
    if (CABECERA_ACTUAL.test(plano)) {
      const siguiente = cortesCabecera(l);
      if (!siguiente) fatales.add(MSG_CABECERA);
      else cortes = siguiente;
      continue;
    }
    if (/^ORD NAME\b/.test(plano)) {
      fatales.add(MSG_FORMATO_ANTERIOR);
      continue;
    }
    if (/\bFLT\s*:/.test(l)) {
      cortes = null;
      // Sin código de aerolínea, los cuatro dígitos pertenecen al vuelo.
      const m = /\bFLT *: *(?:([A-Z][A-Z0-9]|[0-9][A-Z]) *)?0*(\d{1,4}) +BRD *: *([A-Z]{3})\b/.exec(l);
      if (!m || !Number(m[2])) {
        fatales.add('Usa el listado PASSENGERS CHECKED con el número de vuelo (FLT) y el origen (BRD).');
        continue;
      }
      const aerolinea = m[1] || '', vuelo = String(Number(m[2]));
      if (v.vuelo && (vuelo !== v.vuelo || aerolinea !== v.aerolinea || origen !== m[3]))
        fatales.add('La lista mezcla vuelos u orígenes. Importa un solo vuelo y origen por vez.');
      v.vuelo = vuelo; v.aerolinea = aerolinea; origen = m[3];
      const fechas = l.match(/\b\d{1,2}[A-Z]{3}\d{2}\b/g) || [];
      if (!fechas.length) cabecerasSinFecha++;
      if (!fechas.length && /\d/.test(l.slice(m.index + m[0].length)))
        fatales.add('No pude validar la fecha de la cabecera FLT:. Revisa la lista original.');
      for (const raw of fechas) {
        const f = fechaLista(raw);
        if (!f) { fatales.add('La fecha de la cabecera FLT: no es válida.'); continue; }
        if (v.fechaISO && v.fechaISO !== f.iso) fatales.add('La lista mezcla fechas de vuelo. Importa una sola fecha.');
        v.fecha = raw; v.fechaISO = f.iso; v.dia = f.dia;
      }
      continue;
    }
    const cuenta = /\bPAXS *: *(\d+)\b/.exec(l);
    if (cuenta) {
      if (total !== null && total !== +cuenta[1]) fatales.add('Hay distintos totales PAXS. Comprueba la lista original.');
      total = +cuenta[1];
      continue;
    }
    if (!/^\d/.test(l.trim())) continue;
    if (!v.vuelo || !cortes) {
      fatales.add(MSG_CABECERA);
      continue;
    }
    const fila = leerFila(l, cortes);
    if (!fila) { ilegibles++; continue; }
    const p = {n: fila.n, web: fila.web, nombre: fila.nombre, silla: fila.silla, clase: fila.clase,
      ruta: origen + '-' + fila.destino, reserva: fila.reserva, nota:'', hora:0};
    if (ordenes.has(p.n)) fatales.add('Hay números de aceptación (ORD) repetidos. Comprueba que no hayas pegado la lista dos veces.');
    ordenes.add(p.n);
    const clave = clavePasajero(p);
    if (clave) { if (claves.has(clave)) repetidas.add(clave); claves.add(clave); }
    if (!p.silla) sinSilla++;
    if (!/\p{L}/u.test(p.nombre.split('/')[1] || '')) sinNombreCompleto++;
    if (fila.board) conBoard++;
    v.pax.push(p);
  }
  if (cabecerasSinFecha && v.fechaISO) fatales.add('Hay cabeceras con y sin fecha. Verifica que todas las páginas correspondan al mismo día.');
  const vacioConfirmado = actualizar && !!cortes && total === 0 && !ilegibles && !fatales.size;
  if (!v.vuelo || (!v.pax.length && !vacioConfirmado)) {
    if (![...fatales].some(a => /formato anterior|cabecera actual|Solo se admite/.test(a)))
      fatales.add('No encontré pasajeros con check-in. Pega el listado PASSENGERS CHECKED completo desde FLT.');
  }
  v.avisos.push(...fatales);
  if (fatales.size) return v;
  v.origen = origen; v.paxs = total; v.ilegibles = ilegibles;
  if (!v.fecha) v.avisos.push('Falta la fecha del vuelo. No se conservarán marcas al actualizar esta lista.');
  if (sinSilla) v.avisos.push('Hay pasajeros sin asiento (' + sinSilla + '). Verifica la asignación.');
  if (sinNombreCompleto) v.avisos.push('Hay filas sin nombre completo (' + sinNombreCompleto + '). Verifícalas manualmente.');
  if (conBoard) v.avisos.push('Hay datos en BOARD (' + conBoard + '). Verifica los abordajes manualmente.');
  if (ilegibles) v.avisos.push('Filas de pasajeros no reconocidas: ' + ilegibles + '. Compáralas con la lista original.');
  if (repetidas.size && !actualizar) v.avisos.push('Hay pasajeros con el mismo nombre, reserva y trayecto. Confirma su ORD. Sus marcas no se trasladarán.');
  if (total === null) v.avisos.push('Falta el total (PAXS). Comprueba el número de pasajeros antes de usar la lista.');
  else if (total !== v.pax.length) v.avisos.push('La lista indica ' + total + ' pasajeros y se leyeron ' + v.pax.length + '. Comprueba que esté completa.');
  v.valida = true;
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
  const mismoVuelo = nueva.vuelo && nueva.aerolinea === vieja.aerolinea && nueva.vuelo === vieja.vuelo;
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
    conservados++;
  }
  if (sinCorrespondencia) anadirAviso('Marcas previas sin coincidencia única: ' + sinCorrespondencia + '. Verifica esos ingresos manualmente.');
  return conservados;
}
