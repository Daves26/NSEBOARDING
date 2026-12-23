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
const nombreVuelo = v => [v.aerolinea + ' ' + v.vuelo, v.fecha || 'Sin fecha'].join(' · ');
const rutasVuelo = v => [...new Set(v.pax.map(p => p.ruta).filter(Boolean))].join(' / ');
const totalABordo = v => v?.pax.reduce((n,p) => n + Number(!!p.hora), 0) ?? 0;
// CSV/TSV para hojas de cálculo: no convertir un dato importado en una fórmula.
const datoPlano = v => {
  let t = String(v ?? '').replace(/[\t\r\n]/g, ' ');
  return /^\s*[=+@-]/.test(t) ? "'" + t : t;
};
function exportarVuelo(v) {
  const tabla = [['N', 'Pasajero', 'Reserva', 'Clase', 'Trayecto', 'Nota', 'Estado', 'Hora (Colombia)'],
    ...v.pax.map(p => [p.n, p.nombre, p.reserva, p.clase, p.ruta, p.nota, p.hora ? 'A bordo' : 'Pendiente', p.hora ? hhmm(p.hora) : ''])];
  const csv = tabla.map(f => f.map(x => '"' + datoPlano(x).replace(/"/g,'""') + '"').join(';')).join('\r\n');
  const a = nodo('a'), url = URL.createObjectURL(new Blob(['\uFEFF', csv], {type:'text/csv;charset=utf-8'}));
  a.href = url;
  a.download = ('embarque-' + v.aerolinea + v.vuelo + '-' + (v.fecha || 'sin-fecha')).replace(/[^a-z0-9_-]/gi,'_') + '.csv';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
async function copiarPendientes(v) {
  const texto = v.pax.filter(p => !p.hora).map(p => [p.n,p.nombre,p.reserva,p.ruta].map(datoPlano).join('\t')).join('\n') || 'No hay pasajeros pendientes.';
  if (navigator.clipboard?.writeText) {
    try { await navigator.clipboard.writeText(texto); return; } catch { /* archivo local o permiso denegado */ }
  }
  const campo = nodo('textarea'), previo = document.activeElement;
  campo.value = texto; campo.setAttribute('readonly',''); campo.style.cssText='position:fixed;left:-10000px;top:0';
  document.body.append(campo); campo.select();
  try { if (!document.execCommand('copy')) throw Error('clipboard'); }
  finally { campo.remove(); previo?.focus({preventScroll:true}); }
}
