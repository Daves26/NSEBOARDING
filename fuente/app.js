// Utilidades de la checklist. Sin servicios externos ni dependencias en tiempo de ejecución.
const el = id => document.getElementById(id);
const nodo = (tag, clase, ...hijos) => {
  const n = document.createElement(tag);
  if (clase) n.className = clase;
  n.append(...hijos.filter(x => x != null));
  return n;
};
const normalizar = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
const persona = nombre => {
  const [apellido, ...nombres] = nombre.split('/');
  return [...nombres, apellido].filter(Boolean).join(' ').trim();
};
const hhmm = hora => new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota', hour:'2-digit', minute:'2-digit', hourCycle:'h23',
}).format(hora);
const icono = d => {
  const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.append(p);
  return s;
};
const plural = (n, uno, varios) => n + ' ' + (n === 1 ? uno : varios);
const trayectos = v => [...new Set(v.pax.map(p => p.ruta).filter(Boolean))].map(r => r.replace('-', '–'));
const rutasVuelo = v => trayectos(v).join(', ');
function fechaVisible(v) {
  if (!v.fechaISO) return v.fecha || 'Sin fecha';
  const dia = opciones => new Intl.DateTimeFormat('es-CO', {timeZone:'UTC', day:'numeric', month:'short', ...opciones}).format(new Date(v.fechaISO + 'T00:00Z'));
  const hoy = new Intl.DateTimeFormat('en-CA', {timeZone:'America/Bogota', year:'numeric', month:'2-digit', day:'2-digit'}).format(Date.now());
  return v.fechaISO === hoy ? 'Hoy, ' + dia({}) : dia({weekday:'short'});
}
const nombreVuelo = v => [[v.aerolinea, v.vuelo].filter(Boolean).join(' '), rutasVuelo(v), fechaVisible(v).replace('Hoy, ', 'hoy ')].filter(Boolean).join(', ');
const totalABordo = v => v?.pax.reduce((n,p) => n + Number(!!p.hora), 0) ?? 0;
// CSV/TSV para hojas de cálculo: no convertir un dato importado en una fórmula.
const datoPlano = v => {
  let t = String(v ?? '').replace(/[\t\r\n]/g, ' ');
  return /^\s*[=+@-]/.test(t) ? "'" + t : t;
};
function exportarVuelo(v) {
  const tabla = [['ORD', 'Pasajero', 'Asiento', 'Check-in web', 'Reserva', 'Clase', 'Trayecto', 'Nota', 'Estado', 'Hora (Colombia)'],
    ...v.pax.map(p => [p.n, p.nombre, p.silla, p.web ? 'Sí' : '', p.reserva, p.clase, p.ruta, p.nota, p.hora ? 'A bordo' : 'Pendiente', p.hora ? hhmm(p.hora) : ''])];
  const csv = tabla.map(f => f.map(x => '"' + datoPlano(x).replace(/"/g,'""') + '"').join(';')).join('\r\n');
  const a = nodo('a'), url = URL.createObjectURL(new Blob(['\uFEFF', csv], {type:'text/csv;charset=utf-8'}));
  a.href = url;
  a.download = ('embarque-' + v.aerolinea + v.vuelo + '-' + (v.fecha || 'sin-fecha')).replace(/[^a-z0-9_-]/gi,'_') + '.csv';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
async function copiarPendientes(v) {
  const texto = v.pax.filter(p => !p.hora).map(p => [p.n + (p.web ? 'W' : ''),p.nombre,p.silla,p.reserva,p.ruta].map(datoPlano).join('\t')).join('\n') || 'No hay pasajeros pendientes.';
  if (navigator.clipboard?.writeText) {
    try { await navigator.clipboard.writeText(texto); return; } catch { /* archivo local o permiso denegado */ }
  }
  const campo = nodo('textarea'), previo = document.activeElement;
  campo.value = texto; campo.setAttribute('readonly',''); campo.style.cssText='position:fixed;left:-10000px;top:0';
  document.body.append(campo); campo.select();
  try { if (!document.execCommand('copy')) throw Error('clipboard'); }
  finally { campo.remove(); previo?.focus({preventScroll:true}); }
}
