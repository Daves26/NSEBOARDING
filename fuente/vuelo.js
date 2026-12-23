// Estado local. Ningún cambio se aplica a la pantalla antes de comprobar su guardado.
const CLAVE_VUELO = 'lector-abordaje', DURACION_VUELO = 48 * 60 * 60 * 1000;
let vuelo = null, copiaLeida = null, vencimiento = 0, alarma;
let soloMemoria = false, guardadoDanado = false, operando = false;
let filtro = 'faltan', editando = false, ultimo = null, dialogo = null;
let serieCarga = 0, versionVista = 0, ultimoToque = null, indiceTexto = [];
const estadoVuelo = texto => { el('estado').textContent = texto; };
const idsFiltro = {faltan:'Pendientes', abordo:'A bordo', todos:'Todos'};
function errorCarga(texto = '') {
  el('errorLista').textContent = texto;
  el('errorLista').hidden = !texto;
}
function cerrarDialogo() {
  dialogo = null;
  if (el('confirmacion').open) el('confirmacion').close();
}
function confirmar(titulo, texto, accion, etiqueta) {
  cerrarDialogo();
  el('confirmarTitulo').textContent = titulo; el('confirmarTexto').textContent = texto;
  el('confirmarSi').textContent = etiqueta; dialogo = accion;
  el('confirmacion').showModal(); el('confirmarNo').focus();
}
let confirmando = false;
el('confirmarNo').onclick = () => { if (!confirmando) cerrarDialogo(); };
el('confirmacion').addEventListener('cancel', e => { if (confirmando) e.preventDefault(); else dialogo = null; });
el('confirmarSi').onclick = async () => {
  if (!dialogo || confirmando) return;
  const accion = dialogo; confirmando = true; el('confirmarSi').disabled = true; el('confirmarNo').disabled = true;
  try { await accion(); }
  finally {
    confirmando = false; el('confirmarSi').disabled = false; el('confirmarNo').disabled = false;
    if (dialogo === accion) cerrarDialogo();
  }
};
function limpiarEntrada() {
  serieCarga++; el('textoLista').value = ''; el('archivoLista').value = ''; errorCarga();
}
function activarLista(v) {
  versionVista++; vuelo = v; ultimoToque = null; editando = false; ultimo = null; filtro = 'faltan';
  cerrarDialogo(); el('confirmarTexto').textContent = ''; limpiarEntrada(); el('buscarPasajero').value = '';
  indiceTexto = v ? v.pax.map(p => normalizar([p.nombre, persona(p.nombre), p.reserva].join(' '))) : [];
  mostrarVuelo();
}
function esRegistroValido(g) {
  const v = g?.vuelo, cadena = x => typeof x === 'string';
  return Number.isSafeInteger(g?.cuando) && g.cuando > 0 && g.cuando <= Date.now() + 60000 && !!v &&
    cadena(v.aerolinea) && cadena(v.vuelo) && cadena(v.fecha) &&
    Array.isArray(v.avisos) && v.avisos.every(cadena) && Array.isArray(v.pax) && v.pax.length > 0 &&
    v.pax.every(p => p && Number.isSafeInteger(p.n) && p.n > 0 &&
      ['nombre','clase','reserva','nota','ruta'].every(k => cadena(p[k])) &&
      p.nombre.trim() && Number.isSafeInteger(p.hora) && p.hora >= 0 && p.hora <= 8640000000000000);
}
function programarCaducidad(cuando) {
  clearTimeout(alarma); vencimiento = cuando ? cuando + DURACION_VUELO : 0;
  if (vencimiento) alarma = setTimeout(comprobarVigencia, Math.min(2147483647, Math.max(1, vencimiento - Date.now())));
}
function aplicarCopia(raw, mensaje) {
  copiaLeida = raw; guardadoDanado = false;
  let g;
  if (raw !== null) {
    try { g = JSON.parse(raw); if (!esRegistroValido(g)) throw Error(); }
    catch {
      guardadoDanado = true; programarCaducidad(0); activarLista(null);
      estadoVuelo('No se pudo leer el vuelo guardado. No se ha borrado. Para sustituirlo, carga y confirma otro listado.'); return;
    }
  }
  if (g && g.cuando + DURACION_VUELO <= Date.now()) {
    // Volver a leer antes de borrar: otra pestaña podría haber renovado el vuelo.
    let aviso = 'El vuelo guardado caducó tras 48 horas. Carga un listado actualizado.';
    try {
      const actual = localStorage.getItem(CLAVE_VUELO);
      if (actual !== raw) return aplicarCopia(actual, mensaje);
      localStorage.removeItem(CLAVE_VUELO); copiaLeida = null;
    } catch { aviso += ' No se pudo borrar la copia vencida de este navegador.'; }
    programarCaducidad(0); activarLista(null); estadoVuelo(aviso); return;
  }
  programarCaducidad(g?.cuando); activarLista(g?.vuelo || null); estadoVuelo(mensaje || '');
}
function vigente() {
  if (!soloMemoria) {
    let raw;
    try { raw = localStorage.getItem(CLAVE_VUELO); }
    catch {
      if (vencimiento && vencimiento <= Date.now()) {
        programarCaducidad(0); copiaLeida = undefined; activarLista(null);
        estadoVuelo('El vuelo caducó. Se retiró de la pantalla, pero este navegador no permite comprobar o borrar su copia local.');
      } else estadoVuelo('No se puede acceder al almacenamiento. No se ha modificado el vuelo.');
      return false;
    }
    if (raw !== copiaLeida) {
      aplicarCopia(raw,'El vuelo cambió en otra pestaña. Se cargó la versión actual; revisa el listado antes de continuar.'); return false;
    }
  }
  if (vencimiento && vencimiento <= Date.now()) {
    if (soloMemoria) { programarCaducidad(0); activarLista(null); estadoVuelo('El vuelo caducó tras 48 horas.'); }
    else aplicarCopia(copiaLeida);
    return false;
  }
  return true;
}
function comprobarVigencia() { if (vigente() && vencimiento) programarCaducidad(vencimiento - DURACION_VUELO); }
window.addEventListener('storage', e => {
  if (!soloMemoria && (e.key === CLAVE_VUELO || e.key === null)) vigente();
});
window.addEventListener('pageshow', comprobarVigencia);
document.addEventListener('visibilitychange', () => { if (!document.hidden) comprobarVigencia(); });
// Compare la copia vista dentro de un bloqueo de origen cuando está disponible;
// localStorage sigue ofreciendo comprobación defensiva en páginas file: sin Web Locks.
async function escribir(siguiente, hecho) {
  if (operando) return;
  const referencia = versionVista, anterior = copiaLeida;
  const trabajo = () => {
    if (!vigente() || referencia !== versionVista || anterior !== copiaLeida) return;
    const cuando = Date.now();
    if (!soloMemoria) {
      const raw = siguiente ? JSON.stringify({cuando,vuelo:siguiente}) : null;
      try {
        if (raw === null) localStorage.removeItem(CLAVE_VUELO);
        else localStorage.setItem(CLAVE_VUELO, raw);
        copiaLeida = raw;
      } catch { estadoVuelo('No se pudo guardar el cambio. El listado anterior sigue intacto. Revisa el espacio o los permisos del navegador.'); return; }
    }
    guardadoDanado = false; programarCaducidad(siguiente ? cuando : 0); hecho();
  };
  operando = true;
  try {
    if (!soloMemoria && navigator.locks?.request) await navigator.locks.request(CLAVE_VUELO, trabajo);
    else trabajo();
  } catch { estadoVuelo('No se pudo completar la operación. Revisa el listado antes de intentarlo otra vez.'); }
  finally { operando = false; }
}

function mostrarVuelo() {
  const visible = !!vuelo && !editando;
  el('carga').hidden = visible; el('tablero').hidden = !visible; el('cancelarLista').hidden = !editando;
  el('deshacer').hidden = !ultimo || !visible; el('deshacerTexto').textContent = ultimo?.mensaje || '';
  el('deshacerBoton').onclick = ultimo && visible ? (() => { const u = ultimo; return () => deshacerMarca(u); })() : null;
  if (!visible) {
    el('pasajeros').replaceChildren();
    for (const id of ['vueloTitulo','vueloFecha','vueloCuenta','vueloAvisos']) el(id).textContent = '';
    return;
  }
  const t = vuelo.pax.length, n = totalABordo(vuelo);
  el('vueloTitulo').textContent = [vuelo.aerolinea + ' ' + vuelo.vuelo, rutasVuelo(vuelo)].filter(Boolean).join(' · ');
  el('vueloFecha').textContent = vuelo.fechaISO || vuelo.fecha || 'Sin fecha';
  const resumen = n + ' de ' + t + ' a bordo · ' + (t-n) + ' pendientes';
  if (el('vueloCuenta').textContent !== resumen) el('vueloCuenta').textContent = resumen;
  el('barra').style.transform = 'scaleX(' + n/t + ')';
  const avisos = vuelo.avisos.map(a => /^No pude leer:/i.test(a) ? 'El listado original contenía filas no reconocidas. Verifica los totales.' : a);
  if (soloMemoria) avisos.push('Sin guardado local: si cierras o recargas esta pestaña se perderán los cambios.');
  el('vueloAvisos').textContent = avisos.join('\n'); el('vueloAvisos').hidden = !avisos.length;
  for (const [k,c] of [['faltan', t-n],['abordo',n],['todos',t]]) {
    const b = el('f-' + k); b.textContent = idsFiltro[k] + ' (' + c + ')'; b.setAttribute('aria-pressed', String(filtro === k));
  }
  dibujarFilas();
}
function dibujarFilas() {
  const q = normalizar(el('buscarPasajero').value).trim().split(/\s+/).filter(Boolean);
  el('limpiarBusqueda').disabled = !q.length;
  const fragmento = document.createDocumentFragment(), token = versionVista;
  vuelo.pax.forEach((p,i) => {
    if (filtro !== 'todos' && !!p.hora !== (filtro === 'abordo')) return;
    if (!q.every(palabra => /^\d+$/.test(palabra) ? String(p.n) === palabra || p.reserva.includes(palabra) : indiceTexto[i].includes(palabra))) return;
    const nombre = persona(p.nombre), accion = p.hora ? 'Quitar marca' : 'Marcar a bordo';
    const boton = nodo('button','marca',accion);
    boton.type = 'button'; boton.dataset.fila = i; boton.setAttribute('aria-pressed',String(!!p.hora));
    boton.setAttribute('aria-label',accion + ': ' + nombre + ', fila ' + p.n + (p.ruta ? ', ' + p.ruta : ''));
    boton.onkeydown = e => { if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault(); };
    boton.onclick = e => {
      if (token !== versionVista || editando || operando || !vigente()) return;
      // Un segundo clic puede caer sobre la fila siguiente al desaparecer la primera.
      if (e.detail > 1 || (e.detail && ultimoToque && Date.now() - ultimoToque.t < 450 &&
        (ultimoToque.i === i || Math.hypot(ultimoToque.x - e.clientX, ultimoToque.y - e.clientY) < 20))) return;
      if (e.detail) ultimoToque = {t:Date.now(), i, x:e.clientX, y:e.clientY};
      cambiarMarca(i);
    };
    const datos = ['Reserva ' + p.reserva, p.ruta, p.clase && 'Clase ' + p.clase, p.nota, p.silla && 'Silla ' + p.silla,
      p.hora && 'A bordo · ' + hhmm(p.hora)].filter(Boolean).join(' · ');
    fragmento.append(nodo('li','pasajero' + (p.hora ? ' abordado' : ''),nodo('span','numero',String(p.n)),
      nodo('div','informacion',nodo('b','',nombre),nodo('span','',datos)),boton));
  });
  if (!fragmento.childNodes.length) fragmento.append(nodo('li','nadie',q.length ? 'No hay coincidencias en este filtro.' :
    filtro === 'faltan' ? 'Todos los pasajeros están a bordo.' : 'Todavía no hay pasajeros a bordo.'));
  el('pasajeros').replaceChildren(fragmento);
}
function enfocarFila(i) {
  const botones = [...el('pasajeros').querySelectorAll('button.marca')];
  (botones.find(b => Number(b.dataset.fila) >= i) || botones.at(-1) || el('f-' + filtro)).focus({preventScroll:true});
}
function vueloConFila(i, p) {
  const pax = vuelo.pax.slice(); pax[i] = p; return {...vuelo,pax};
}
function cambiarMarca(i) {
  const antes = vuelo.pax[i], nuevo = {...antes, hora: antes.hora ? 0 : Date.now()};
  if (nuevo.hora) nuevo.manual = true;
  else { delete nuevo.silla; delete nuevo.manual; }
  const siguiente = vueloConFila(i,nuevo);
  escribir(siguiente, () => {
    vuelo = siguiente; versionVista++;
    const mensaje = (nuevo.hora ? 'A bordo: ' : 'Pendiente: ') + persona(nuevo.nombre) + '.';
    ultimo = {token:versionVista, i, antes, mensaje}; estadoVuelo(''); mostrarVuelo(); enfocarFila(i);
  });
}
function deshacerMarca(u) {
  if (!u || u !== ultimo || u.token !== versionVista || !vigente()) return;
  const siguiente = vueloConFila(u.i,u.antes);
  escribir(siguiente, () => {
    vuelo = siguiente; versionVista++; ultimo = null;
    mostrarVuelo(); enfocarFila(u.i); estadoVuelo('Última marca deshecha: ' + persona(u.antes.nombre) + '.');
  });
}
for (const k of Object.keys(idsFiltro)) el('f-' + k).onclick = () => {
  if (!vuelo || !vigente()) return; filtro = k; mostrarVuelo();
};
el('buscarPasajero').oninput = () => { if (vuelo && vigente()) dibujarFilas(); };
el('limpiarBusqueda').onclick = () => { if (!vuelo || !vigente()) return; el('buscarPasajero').value = ''; dibujarFilas(); el('buscarPasajero').focus(); };
el('copiarFaltan').onclick = async () => {
  if (!vuelo || !vigente()) return;
  const token = versionVista;
  try { await copiarPendientes(vuelo); if (token === versionVista) estadoVuelo('Pendientes copiados al portapapeles.'); }
  catch { if (token === versionVista) estadoVuelo('El navegador no permitió copiar. Puedes descargar el CSV.'); }
};
el('csvVuelo').onclick = () => {
  if (!vuelo || !vigente()) return;
  try { exportarVuelo(vuelo); estadoVuelo('CSV preparado para descargar. Contiene datos de pasajeros: guárdalo en un lugar seguro.'); }
  catch { estadoVuelo('No se pudo preparar el CSV. El listado no ha cambiado.'); }
};

function proponerLista(texto) {
  if (!vigente()) return;
  if (texto.length > 2 * 1024 * 1024) return errorCarga('El listado supera 2 MB. Abre únicamente el texto del vuelo.');
  const nueva = leerLista(texto);
  if (!nueva.valida) return errorCarga(nueva.avisos.join('\n') || 'No encontré pasajeros. Pega el listado completo desde FLT:.');
  errorCarga();
  const token = versionVista, previa = vuelo, marcas = totalABordo(previa);
  const conservadas = conservar(nueva, previa), perdidas = marcas - conservadas;
  const detalles = [nombreVuelo(nueva), rutasVuelo(nueva) || 'Trayecto sin identificar',
    'Pasajeros en el nuevo listado: ' + nueva.pax.length + '.'];
  if (previa) detalles.push('Listado activo: ' + nombreVuelo(previa) + ' (' + previa.pax.length + ' pasajeros).',
    'Marcas que se conservan: ' + conservadas + ' de ' + marcas + '. Marcas que no se trasladan: ' + perdidas + '.');
  if (guardadoDanado) detalles.push('Se sustituirá el guardado que no se pudo leer. Sus marcas anteriores no se pueden recuperar desde esta página.');
  if (soloMemoria) detalles.push('Sin guardado local: este listado solo se mantendrá mientras esta pestaña permanezca abierta.');
  if (nueva.avisos.length) detalles.push('Revisa antes de continuar:\n' + nueva.avisos.join('\n'));
  const sustituye = !!previa || guardadoDanado;
  confirmar(sustituye ? '¿Reemplazar el listado guardado?' : 'Revisar el listado', detalles.join('\n'), () => {
    if (token !== versionVista || previa !== vuelo) return;
    return escribir(nueva, () => {
      activarLista(nueva); estadoVuelo('Listado cargado. Selecciona «Marcar a bordo» cuando ingrese cada pasajero.');
      el('vueloTitulo').focus();
    });
  }, sustituye ? 'Reemplazar listado' : 'Usar este listado');
}
el('usarLista').onclick = () => { serieCarga++; proponerLista(el('textoLista').value); };
el('textoLista').oninput = () => { serieCarga++; errorCarga(); };
el('archivoLista').onchange = async e => {
  const archivo = e.target.files[0], ticket = ++serieCarga, token = versionVista;
  if (!archivo) return;
  try {
    if (archivo.size > 2*1024*1024) return errorCarga('El archivo supera 2 MB. Selecciona solo el listado del vuelo.');
    const texto = await archivo.text();
    if (ticket === serieCarga && token === versionVista) proponerLista(texto);
  } catch { if (ticket === serieCarga) errorCarga('No se pudo abrir el archivo. Vuelve a elegirlo o pega el texto.'); }
  finally { if (ticket === serieCarga) e.target.value = ''; }
};
el('otraLista').onclick = () => {
  if (!vuelo || !vigente()) return; editando = true; limpiarEntrada(); estadoVuelo('El vuelo actual no cambiará hasta que confirmes otro listado.');
  mostrarVuelo(); el('textoLista').focus();
};
el('cancelarLista').onclick = () => {
  if (!vuelo || !vigente()) return; editando = false; limpiarEntrada(); mostrarVuelo();
  estadoVuelo('Se conserva el vuelo actual.'); el('otraLista').focus();
};
el('cerrarVuelo').onclick = () => {
  if (!vuelo || !vigente()) return;
  const token = versionVista;
  confirmar('¿Borrar el vuelo de este navegador?', nombreVuelo(vuelo) + '\nSe borrarán el listado de ' + vuelo.pax.length +
    ' pasajeros y sus ' + totalABordo(vuelo) + ' marcas de abordaje. Esto no se puede deshacer.', () => {
    if (token !== versionVista) return;
    return escribir(null, () => { activarLista(null); estadoVuelo('Vuelo borrado. Puedes cargar otro listado.'); el('textoLista').focus(); });
  },'Borrar vuelo');
};
try { aplicarCopia(localStorage.getItem(CLAVE_VUELO)); }
catch {
  soloMemoria = true; activarLista(null);
  estadoVuelo('El navegador no permite acceder al almacenamiento. Puedes trabajar sin guardar: si cierras o recargas la pestaña se perderán las marcas.');
}
