// Estado local. Ningún cambio se aplica a la pantalla antes de comprobar su guardado.
const CLAVE_VUELO = 'lector-abordaje', DURACION_VUELO = 48 * 60 * 60 * 1000;
let vuelo = null, copiaLeida = null, vencimiento = 0, alarma;
let soloMemoria = false, guardadoDanado = false, operando = false;
let filtro = 'faltan', editando = false, ultimo = null, dialogo = null;
let serieCarga = 0, versionVista = 0, ultimoToque = null, indiceTexto = [];
const idsFiltro = {faltan:'Faltan', abordo:'A bordo', todos:'Todos'}, NOTAS = {CHD:'niño', INF:'infante'};
// Un único mensaje al pie, visible aunque la lista esté desplazada. Los fijos esperan a que el operador los cierre.
let relojMensaje;
function estadoVuelo(texto, {fijo = false, deshacer = null} = {}) {
  clearTimeout(relojMensaje);
  el('estado').textContent = texto;
  el('mensaje').className = 'mensaje' + (texto ? ' visible' : '') + (fijo ? ' fijo' : '');
  el('cerrarMensaje').hidden = !texto || !fijo;
  el('deshacerBoton').hidden = !deshacer; el('deshacerBoton').onclick = deshacer && (() => deshacerMarca(deshacer));
  if (texto && !fijo) relojMensaje = setTimeout(() => estadoVuelo(''), deshacer ? 10000 : 6000);
}
el('cerrarMensaje').onclick = () => estadoVuelo('');
const conTeclado = matchMedia('(hover:hover) and (pointer:fine)');
function errorCarga(texto = '') {
  el('errorLista').textContent = texto;
  el('errorLista').hidden = !texto;
}
function cerrarDialogo() {
  dialogo = null;
  if (el('confirmacion').open) el('confirmacion').close();
}
function confirmar(titulo, texto, accion, etiqueta, peligro = false) {
  cerrarDialogo();
  el('confirmarTitulo').textContent = titulo; el('confirmarTexto').textContent = texto;
  el('confirmarSi').textContent = etiqueta; el('confirmarSi').classList.toggle('peligro', peligro); dialogo = accion;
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
      (p.silla === undefined || cadena(p.silla)) && (p.web === undefined || typeof p.web === 'boolean') &&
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
      estadoVuelo('No se pudo leer el vuelo guardado. No se ha borrado. Para sustituirlo, carga y confirma otro listado.', {fijo:true}); return;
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
    programarCaducidad(0); activarLista(null); estadoVuelo(aviso, {fijo:true}); return;
  }
  programarCaducidad(g?.cuando); activarLista(g?.vuelo || null); estadoVuelo(mensaje || '', {fijo:!!mensaje});
}
function vigente() {
  if (!soloMemoria) {
    let raw;
    try { raw = localStorage.getItem(CLAVE_VUELO); }
    catch {
      if (vencimiento && vencimiento <= Date.now()) {
        programarCaducidad(0); copiaLeida = undefined; activarLista(null);
        estadoVuelo('El vuelo caducó. Se retiró de la pantalla, pero este navegador no permite comprobar o borrar su copia local.', {fijo:true});
      } else estadoVuelo('No se puede acceder al almacenamiento. No se ha modificado el vuelo.', {fijo:true});
      return false;
    }
    if (raw !== copiaLeida) {
      aplicarCopia(raw,'El vuelo cambió en otra pestaña. Se cargó la versión actual; revisa el listado antes de continuar.'); return false;
    }
  }
  if (vencimiento && vencimiento <= Date.now()) {
    if (soloMemoria) { programarCaducidad(0); activarLista(null); estadoVuelo('El vuelo caducó tras 48 horas.', {fijo:true}); }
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
      } catch { estadoVuelo('No se pudo guardar el cambio. El listado anterior sigue intacto. Revisa el espacio o los permisos del navegador.', {fijo:true}); return; }
    }
    guardadoDanado = false; programarCaducidad(siguiente ? cuando : 0); hecho();
  };
  operando = true;
  try {
    if (!soloMemoria && navigator.locks?.request) await navigator.locks.request(CLAVE_VUELO, trabajo);
    else trabajo();
  } catch { estadoVuelo('No se pudo completar la operación. Revisa el listado antes de intentarlo otra vez.', {fijo:true}); }
  finally { operando = false; }
}

function mostrarVuelo() {
  const visible = !!vuelo && !editando;
  el('carga').hidden = visible; el('tablero').hidden = !visible; el('cancelarLista').hidden = !editando;
  el('opciones').hidden = !visible; el('notaEdicion').hidden = !editando;
  el('tituloCarga').textContent = editando ? 'Cambia la lista del vuelo' : 'Carga la lista del vuelo';
  if (!visible) {
    el('pasajeros').replaceChildren();
    for (const id of ['vueloTitulo','vueloFecha','vueloCuenta','vueloAvisos']) el(id).textContent = '';
    return;
  }
  const t = vuelo.pax.length, n = totalABordo(vuelo);
  el('vueloTitulo').textContent = [vuelo.aerolinea, vuelo.vuelo, rutasVuelo(vuelo)].filter(Boolean).join(' ');
  el('vueloFecha').textContent = fechaVisible(vuelo);
  el('vueloCuenta').textContent = n === t ? 'Todos a bordo, ' + t : n + ' de ' + t + ' a bordo';
  el('barra').style.transform = 'scaleX(' + n/t + ')';
  const avisos = vuelo.avisos.map(a => /^No pude leer:/i.test(a) ? 'El listado original contenía filas no reconocidas. Verifica los totales.' : a);
  if (soloMemoria) avisos.push('Sin guardado local: si cierras o recargas esta pestaña se perderán los cambios.');
  el('vueloAvisos').textContent = avisos.join('\n'); el('vueloAvisos').hidden = !avisos.length;
  for (const [k,c] of [['faltan', t-n],['abordo',n],['todos',t]]) {
    const b = el('f-' + k); b.textContent = idsFiltro[k] + ' ' + c; b.setAttribute('aria-pressed', String(filtro === k));
  }
  dibujarFilas();
}
const palabrasBuscadas = () => normalizar(el('buscarPasajero').value).trim().split(/\s+/).filter(Boolean);
function coincide(i, q) {
  const p = vuelo.pax[i];
  return q.every(palabra => {
    if (/^\d+$/.test(palabra)) return p.n === Number(palabra) || p.reserva.includes(palabra);
    if (p.web && palabra.replace(/^0+/, '') === p.n + 'W') return true;
    return p.silla === palabra || indiceTexto[i].includes(palabra);
  });
}
// Al filtrar o buscar con la lista desplazada, los resultados empiezan justo bajo la barra fija.
function subirLista() {
  const salto = el('pasajeros').getBoundingClientRect().top - el('fija').getBoundingClientRect().bottom;
  if (salto < -1) scrollBy(0, salto);
}
function filaVacia(q) {
  const boton = (texto, accion) => { const b = nodo('button','',texto); b.type = 'button'; b.onclick = accion; return b; };
  const otros = q.length ? vuelo.pax.filter((p,i) => coincide(i,q)).length : 0, buscado = '«' + el('buscarPasajero').value.trim() + '»';
  if (otros) return nodo('li','nadie',
    nodo('p','',filtro === 'faltan' ? 'No falta nadie que coincida con ' + buscado + '. ' + plural(otros,'pasajero ya está','pasajeros ya están') + ' a bordo.' :
      'Nadie a bordo coincide con ' + buscado + '. ' + plural(otros,'pasajero falta','pasajeros faltan') + ' por subir.'),
    boton('Ver en todos', () => el('f-todos').click()));
  if (q.length) return nodo('li','nadie',nodo('p','','Nadie coincide con ' + buscado + '. Prueba solo con el apellido o con la reserva.'));
  if (filtro === 'faltan') return nodo('li','nadie',nodo('strong','','No falta nadie'),
    nodo('p','','Si necesitas el registro, descárgalo antes de borrar el vuelo.'),boton('Descargar CSV', () => el('csvVuelo').click()));
  return nodo('li','nadie',nodo('p','','Todavía no ha subido nadie.'));
}
function dibujarFilas() {
  const q = palabrasBuscadas(), variasRutas = trayectos(vuelo).length > 1;
  el('limpiarBusqueda').hidden = !el('buscarPasajero').value;
  const fragmento = document.createDocumentFragment(), token = versionVista;
  vuelo.pax.forEach((p,i) => {
    if (filtro !== 'todos' && !!p.hora !== (filtro === 'abordo')) return;
    if (!coincide(i,q)) return;
    const [apellido, ...nombres] = p.nombre.split('/');
    const boton = nodo('button','marca',nodo('i','',icono('M5 12.5 10 17.5 19 7')));
    boton.type = 'button'; boton.dataset.fila = i; boton.setAttribute('aria-pressed',String(!!p.hora));
    boton.setAttribute('aria-label','A bordo: ' + persona(p.nombre) + ', orden de aceptación ' + p.n +
      (p.web ? ', check-in web' : '') + (p.silla ? ', asiento ' + p.silla : '') + (p.ruta ? ', ' + p.ruta : ''));
    boton.onkeydown = e => { if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault(); };
    boton.onclick = e => {
      if (token !== versionVista || editando || operando || !vigente()) return;
      // Un segundo clic puede caer sobre la fila siguiente al desaparecer la primera.
      if (e.detail > 1 || (e.detail && ultimoToque && Date.now() - ultimoToque.t < 450 &&
        (ultimoToque.i === i || Math.hypot(ultimoToque.x - e.clientX, ultimoToque.y - e.clientY) < 20))) return;
      if (e.detail) ultimoToque = {t:Date.now(), i, x:e.clientX, y:e.clientY};
      cambiarMarca(i);
    };
    const datos = [p.silla && 'asiento ' + p.silla, p.reserva, variasRutas && (p.ruta.replace('-','–') || 'sin trayecto'), NOTAS[p.nota] || p.nota,
      p.hora && 'subió ' + hhmm(p.hora)].filter(Boolean).join(', ');
    fragmento.append(nodo('li','pasajero' + (p.hora ? ' abordado' : ''),nodo('span','numero',p.n + (p.web ? 'w' : '')),
      nodo('div','informacion',nodo('p','',nodo('b','',apellido),' ' + nombres.join(' ')),nodo('p','',datos)),boton));
  });
  if (!fragmento.childNodes.length) fragmento.append(filaVacia(q));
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
  else delete nuevo.manual;
  const siguiente = vueloConFila(i,nuevo);
  escribir(siguiente, () => {
    vuelo = siguiente; versionVista++;
    ultimo = {token:versionVista, i, antes};
    // La búsqueda se conserva mientras falte alguien que coincida (una familia) y se limpia al terminar.
    const q = palabrasBuscadas(), buscar = el('buscarPasajero');
    const terminada = nuevo.hora && filtro === 'faltan' && q.length && !vuelo.pax.some((p,j) => !p.hora && coincide(j,q));
    if (terminada) buscar.value = '';
    mostrarVuelo();
    if (terminada && conTeclado.matches) buscar.focus({preventScroll:true}); else enfocarFila(i);
    if (nuevo.hora) navigator.vibrate?.(40);
    estadoVuelo((nuevo.hora ? 'A bordo: ' : 'Vuelve a faltar: ') + persona(nuevo.nombre), {deshacer:ultimo});
  });
}
function deshacerMarca(u) {
  if (!u || u !== ultimo || u.token !== versionVista || !vigente()) return;
  const siguiente = vueloConFila(u.i,u.antes);
  escribir(siguiente, () => {
    vuelo = siguiente; versionVista++; ultimo = null;
    mostrarVuelo(); enfocarFila(u.i); estadoVuelo('Deshecho: ' + persona(u.antes.nombre));
  });
}
for (const k of Object.keys(idsFiltro)) el('f-' + k).onclick = () => {
  if (!vuelo || !vigente()) return; filtro = k; mostrarVuelo(); subirLista();
};
el('buscarPasajero').oninput = () => { if (vuelo && vigente()) { dibujarFilas(); subirLista(); } };
// Intro solo lleva al primer resultado: marcar exige un segundo gesto. En el celular, además, cierra el teclado.
el('buscarPasajero').onkeydown = e => {
  if (e.key !== 'Enter' || e.repeat || e.isComposing) return;
  e.preventDefault(); (el('pasajeros').querySelector('button') || e.target).focus({preventScroll:true});
};
// Menú de opciones: se cierra al elegir, al tocar fuera y con Escape; el foco vuelve a su botón.
const cerrarOpciones = () => { if (el('opciones').open) { el('opciones').open = false; el('abrirOpciones').focus(); } };
el('opciones').querySelector('div').addEventListener('click', e => { if (e.target.closest('button')) cerrarOpciones(); }, true);
el('opciones').addEventListener('keydown', e => { if (e.key === 'Escape') cerrarOpciones(); });
document.addEventListener('pointerdown', e => { if (!el('opciones').contains(e.target)) el('opciones').open = false; });
el('limpiarBusqueda').onclick = () => { if (!vuelo || !vigente()) return; el('buscarPasajero').value = ''; dibujarFilas(); el('buscarPasajero').focus(); };
el('copiarFaltan').onclick = async () => {
  if (!vuelo || !vigente()) return;
  const token = versionVista;
  try { await copiarPendientes(vuelo); if (token === versionVista) estadoVuelo('Copiada la lista de los que faltan.'); }
  catch { if (token === versionVista) estadoVuelo('El navegador no permitió copiar. Puedes descargar el CSV.'); }
};
el('csvVuelo').onclick = () => {
  if (!vuelo || !vigente()) return;
  try { exportarVuelo(vuelo); estadoVuelo('CSV descargado. Lleva datos personales: guárdalo en un lugar seguro.'); }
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
  const detalles = [nombreVuelo(nueva) + ': ' + plural(nueva.pax.length,'pasajero','pasajeros') + '.'];
  if (previa) detalles.push('Reemplaza a ' + nombreVuelo(previa) + ': ' + plural(previa.pax.length,'pasajero','pasajeros') + '.');
  if (marcas) detalles.push('Se conservan ' + conservadas + ' de ' + marcas + ' marcas de abordaje.' + (perdidas ? ' Las demás se pierden.' : ''));
  if (guardadoDanado) detalles.push('Se sustituirá el guardado que no se pudo leer. Sus marcas anteriores no se pueden recuperar desde esta página.');
  if (soloMemoria) detalles.push('Sin guardado local: este listado solo se mantendrá mientras esta pestaña permanezca abierta.');
  if (nueva.avisos.length) detalles.push('\n' + nueva.avisos.join('\n'));
  const sustituye = !!previa || guardadoDanado;
  const cargar = () => {
    if (token !== versionVista || previa !== vuelo) return;
    return escribir(nueva, () => {
      activarLista(nueva); scrollTo(0,0);
      estadoVuelo(plural(nueva.pax.length,'pasajero cargado','pasajeros cargados') + '. Toca a cada uno cuando suba.');
      el(conTeclado.matches ? 'buscarPasajero' : 'vueloTitulo').focus({preventScroll:true});
    });
  };
  // Una lista completa y sin nada que reemplazar entra directa; el diálogo queda para cuando hay algo que decidir.
  if (!sustituye && !soloMemoria && !nueva.avisos.length) return cargar();
  confirmar(sustituye ? '¿Reemplazar la lista?' : 'Revisa la lista', detalles.join('\n'), cargar,
    sustituye ? 'Reemplazar' : 'Usar esta lista', perdidas > 0);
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
  if (!vuelo || !vigente()) return; editando = true; limpiarEntrada(); estadoVuelo('');
  mostrarVuelo(); scrollTo(0,0); el('textoLista').focus();
};
el('cancelarLista').onclick = () => {
  if (!vuelo || !vigente()) return; editando = false; limpiarEntrada(); mostrarVuelo(); el('abrirOpciones').focus();
};
el('cerrarVuelo').onclick = () => {
  if (!vuelo || !vigente()) return;
  const token = versionVista;
  confirmar('¿Borrar el vuelo?', nombreVuelo(vuelo) + '.\nSe borran ' + plural(vuelo.pax.length,'pasajero','pasajeros') + ' y ' +
    plural(totalABordo(vuelo),'marca','marcas') + ' de abordaje. No se puede deshacer. Si necesitas el registro, descarga antes el CSV.', () => {
    if (token !== versionVista) return;
    return escribir(null, () => { activarLista(null); estadoVuelo('Vuelo borrado.'); el('textoLista').focus(); });
  }, 'Borrar vuelo', true);
};
try { aplicarCopia(localStorage.getItem(CLAVE_VUELO)); }
catch {
  soloMemoria = true; activarLista(null);
  estadoVuelo('El navegador no permite acceder al almacenamiento. Puedes trabajar sin guardar: si cierras o recargas la pestaña se perderán las marcas.', {fijo:true});
}
