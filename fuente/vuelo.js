// --- Control de abordaje ---
// La lista vive solo en este navegador. Se guarda para no perder el abordaje si la página se recarga, y caduca a las 48 horas.
const CLAVE = 'lector-abordaje'; let vuelo = null, filtro = 'faltan', avisoGuardar = false;
try { const g = JSON.parse(localStorage.getItem(CLAVE)); if (g && Date.now() - g.cuando < 1728e5 && g.vuelo?.pax?.length) vuelo = g.vuelo; else localStorage.removeItem(CLAVE); } catch {}
function guardarVuelo() { try { if (vuelo) localStorage.setItem(CLAVE, JSON.stringify({ cuando: Date.now(), vuelo })); else localStorage.removeItem(CLAVE); avisoGuardar = false; } catch { avisoGuardar = true; } }
const hhmm = t => new Date(t).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: false });
const persona = n => { const [a, b] = n.split('/'); return ((b || '') + ' ' + a).trim(); };
const aBordo = () => vuelo.pax.filter(p => p.hora).length;
const icono = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.append(p); return s; };
const ICONO = { si: 'M5 12.5 10 17.5 19 7', no: 'M6 6l12 12M18 6 6 18', duda: 'M12 4v10M12 19v.01' };
function veredicto(clase, titulo, detalle, botones = []) {
  const V = $('veredicto'); V.className = 'veredicto ' + clase; V.hidden = false;
  V.replaceChildren(icono(ICONO[clase]), nodo('strong', '', titulo), nodo('span', '', detalle), ...(botones.length ? [nodo('div', 'mandos', ...botones)] : []));
}
function abordar(p, silla, manual) { $('deshacer').hidden = true; p.hora = Date.now(); if (silla) p.silla = silla; p.manual = !!manual; guardarVuelo(); pintarVuelo(); }
const cuenta = () => { const n = aBordo(), t = vuelo.pax.length; return n === t ? `Ya están los ${t}.` : `Van ${n} de ${t}.`; };
function revisar(x, fiable) {
  const quien = x.pase ? persona(x.pase.nombre) : '';
  if (!fiable) { sonar(false); return veredicto('duda', 'Lectura sin confirmar', 'No se marcó a nadie. Vuelve a leer el pase o márcalo en la lista.'); }
  const r = cotejar(vuelo, x.pase), t = r.tramo, donde = t ? `${t.aerolinea} ${t.vuelo}, ${t.origen}–${t.destino}, ${diaMes(t.dia)}` : ''; sonar(r.tipo === 'ok');
  if (r.tipo === 'ok') { abordar(r.pax, t.silla); return veredicto('si', 'Puede abordar', `${persona(r.pax.nombre)}${t.silla ? ', silla ' + t.silla : ''}${r.pax.nota === 'CHD' ? ', niño' : ''}. ${cuenta()}`); }
  if (r.tipo === 'repetido') return veredicto('duda', 'Este pase ya se usó', `${persona(r.pax.nombre)} figura a bordo desde las ${hhmm(r.pax.hora)}${r.pax.manual ? ', marcado a mano' : ''}.`);
  if (r.tipo === 'duda') return veredicto('duda', 'Confirma quién es', `El pase dice ${quien}, reserva ${t.reserva}. ${r.motivo}`, r.opciones.map(p => { const b = nodo('button', '', p.hora ? persona(p.nombre) + ' (ya a bordo)' : persona(p.nombre)); b.disabled = !!p.hora; b.onclick = () => { abordar(p, t.silla, true); veredicto('si', 'Puede abordar', `${persona(p.nombre)}, confirmado a mano. ${cuenta()}`); estado('Listo para el siguiente pase.'); }; return b; }));
  const T = { otrovuelo: 'Es de otro vuelo', otrafecha: 'Es de otra fecha', otraruta: 'Es de otro trayecto', nolista: 'No está en la lista', nopase: 'No es un pase de abordar' };
  veredicto('no', T[r.tipo], r.tipo === 'nopase' ? 'El código leído no trae datos de vuelo.' : r.tipo === 'nolista' ? `${quien}, reserva ${t.reserva}.` : `${quien}: ${donde}.`);
}
// Marcar a mano es un solo toque, así que siempre se puede deshacer.
let relojDeshacer = 0;
function alternar(p) {
  const antes = { hora: p.hora, silla: p.silla, manual: p.manual };
  if (p.hora) { p.hora = 0; delete p.silla; delete p.manual; guardarVuelo(); pintarVuelo(); } else abordar(p, '', true);
  if (!$('veredicto').hidden) estado('Listo para el siguiente pase.'); $('veredicto').hidden = true; $('deshacerTexto').textContent = (p.hora ? 'A bordo: ' : 'Ya no figura a bordo: ') + persona(p.nombre); $('deshacer').hidden = false; clearTimeout(relojDeshacer); relojDeshacer = setTimeout(() => $('deshacer').hidden = true, 10000);
  $('deshacerBoton').onclick = () => { Object.assign(p, antes); $('deshacer').hidden = true; guardarVuelo(); pintarVuelo(); };
}
function pintarVuelo() {
  $('carga').hidden = !!vuelo; $('tablero').hidden = !vuelo; if (!vuelo) { $('veredicto').hidden = true; return; }
  const n = aBordo(), t = vuelo.pax.length, rutas = [...new Set(vuelo.pax.map(p => p.ruta).filter(Boolean))].map(r => r.replace('-', '–')).join(', ');
  $('vueloTitulo').textContent = `${vuelo.aerolinea} ${vuelo.vuelo}  ${rutas}`; $('vueloFecha').textContent = vuelo.dia ? diaMes(vuelo.dia) : 'Sin fecha';
  $('vueloCuenta').textContent = n === t ? `Todos a bordo: ${t}` : `${n} de ${t} a bordo`; $('barra').style.transform = `scaleX(${n / t})`;
  const av = [...vuelo.avisos]; if (avisoGuardar) av.push('Este navegador no permite guardar la lista. Si recargas la página se pierde.'); $('vueloAvisos').hidden = !av.length; $('vueloAvisos').textContent = av.join(' ');
  for (const [k, c] of [['faltan', t - n], ['abordo', n], ['todos', t]]) { const b = $('f-' + k); b.setAttribute('aria-pressed', filtro === k); b.textContent = { faltan: 'Faltan', abordo: 'A bordo', todos: 'Todos' }[k] + ' ' + c; }
  const L = vuelo.pax.filter(p => filtro === 'todos' || (filtro === 'abordo') === !!p.hora);
  $('pasajeros').replaceChildren(...(L.length ? L.map(p => {
    const b = nodo('button', 'marca', nodo('i', '', icono(ICONO.si))); b.setAttribute('aria-pressed', !!p.hora); b.setAttribute('aria-label', 'A bordo: ' + persona(p.nombre));
    b.onclick = () => alternar(p);
    const det = [p.reserva, p.nota === 'CHD' ? 'niño' : p.nota, p.silla && 'silla ' + p.silla, p.hora && (p.manual ? 'a mano ' : '') + hhmm(p.hora)].filter(Boolean).join(', ');
    return nodo('li', '', nodo('span', '', String(p.n)), nodo('div', '', nodo('b', '', p.nombre), nodo('span', '', det)), b);
  }) : [nodo('li', 'nadie', filtro === 'faltan' ? 'No falta nadie.' : 'Todavía no ha abordado nadie.')]));
}
function cargarLista(txt) {
  const v = leerLista(txt); if (!v.valida) { $('errorLista').hidden = false; $('errorLista').textContent = v.avisos[0] || 'No encontré pasajeros en ese texto. Pega la lista completa, desde la línea FLT:.'; return; }
  $('errorLista').hidden = true; conservar(v, vuelo || anterior); vuelo = v; anterior = null; filtro = 'faltan'; $('deshacer').hidden = true; $('textoLista').value = ''; $('cancelarLista').hidden = true; guardarVuelo(); pintarVuelo();
}
let anterior = null, seguroCerrar = 0;
$('usarLista').onclick = () => cargarLista($('textoLista').value);
$('archivoLista').onchange = async e => { const f = e.target.files[0]; if (f) cargarLista(await f.text()); e.target.value = ''; };
$('otraLista').onclick = () => { anterior = vuelo; $('carga').hidden = false; $('tablero').hidden = true; $('cancelarLista').hidden = false; $('textoLista').focus(); };
$('cancelarLista').onclick = () => { anterior = null; $('errorLista').hidden = true; $('cancelarLista').hidden = true; pintarVuelo(); };
$('cerrarVuelo').onclick = e => { const b = e.currentTarget; if (Date.now() - seguroCerrar > 4000) { seguroCerrar = Date.now(); b.textContent = '¿Borrar?'; setTimeout(() => b.textContent = 'Borrar vuelo', 4000); return; } seguroCerrar = 0; b.textContent = 'Borrar vuelo'; vuelo = null; guardarVuelo(); pintarVuelo(); };
for (const k of ['faltan', 'abordo', 'todos']) $('f-' + k).onclick = () => { filtro = k; pintarVuelo(); };
$('copiarFaltan').onclick = e => copiar(vuelo.pax.filter(p => !p.hora).map(p => `${p.n}\t${p.reserva}\t${p.nombre}${p.nota ? ' (' + p.nota + ')' : ''}`).join('\n') || 'No falta nadie.', e.currentTarget);
$('csvVuelo').onclick = () => bajarCsv(`abordaje-${vuelo.aerolinea}${vuelo.vuelo}-${vuelo.fecha || 'sin-fecha'}.csv`, [['N', 'Pasajero', 'Nota', 'Reserva', 'Clase', 'Trayecto', 'A bordo', 'Hora', 'Silla', 'Forma'], ...vuelo.pax.map(p => [p.n, p.nombre, p.nota, p.reserva, p.clase, p.ruta, p.hora ? 'Sí' : 'No', p.hora ? hhmm(p.hora) : '', p.silla || '', p.hora ? p.manual ? 'A mano' : 'Pase' : ''])]);
pintarVuelo();
