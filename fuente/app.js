const $ = id => document.getElementById(id), video = $('video'), visor = $('visor');
const estado = t => { if ($('estado').textContent !== t) $('estado').textContent = t; };
const CIUDAD = { BOG: 'Bogotá', MDE: 'Medellín (Rionegro)', EOH: 'Medellín (Olaya Herrera)', CLO: 'Cali', CTG: 'Cartagena', BAQ: 'Barranquilla', SMR: 'Santa Marta', ADZ: 'San Andrés', PVA: 'Providencia', LET: 'Leticia', LPD: 'La Pedrera', PEI: 'Pereira', AXM: 'Armenia', MZL: 'Manizales', BGA: 'Bucaramanga', CUC: 'Cúcuta', PSO: 'Pasto', IPI: 'Ipiales', NVA: 'Neiva', VVC: 'Villavicencio', MVP: 'Mitú', PDA: 'Inírida', PCR: 'Puerto Carreño', SJE: 'San José del Guaviare', FLA: 'Florencia', PUU: 'Puerto Asís', UIB: 'Quibdó', APO: 'Apartadó', MTR: 'Montería', VUP: 'Valledupar', RCH: 'Riohacha', EYP: 'Yopal', AUC: 'Arauca', TCO: 'Tumaco', PPN: 'Popayán', GPI: 'Guapi', BSC: 'Bahía Solano', NQU: 'Nuquí', PTY: 'Panamá', MIA: 'Miami', MAD: 'Madrid', LIM: 'Lima', UIO: 'Quito', MEX: 'Ciudad de México', CUN: 'Cancún' };

// --- Motor en segundo plano ---
const b64 = atob($('wasm').textContent.trim()), wasm = new Uint8Array(b64.length); for (let i = 0; i < wasm.length; i++) wasm[i] = b64.charCodeAt(i);
const espera = new Map(); let num = 0, motorListo = false;
const obrero = new Worker(URL.createObjectURL(new Blob([$('trabajador').textContent.replace(/<\\\/script/gi, '</script')], { type: 'text/javascript' })));
obrero.onmessage = ({ data: m }) => { if (m.listo) { motorListo = true; if (!flujo) estado('Listo para leer.'); } else if (m.fallo) estado('El navegador no pudo cargar el lector. Actualízalo o prueba con Chrome.'); else { espera.get(m.id)?.(m); espera.delete(m.id); } };
obrero.onerror = () => estado('El navegador no pudo cargar el lector. Actualízalo o prueba con Chrome.');
let flujo = null, pista = null, zoomFisico = null, zoom = 1, turno = 0, ocupado = false;
obrero.postMessage({ wasm: wasm.buffer }, [wasm.buffer]);
const analizar = (img, op) => new Promise(r => { const id = ++num; espera.set(id, r); obrero.postMessage({ id, w: img.width, h: img.height, datos: img.data.buffer, op }, [img.data.buffer]); });
const lienzo = document.createElement('canvas'), ctx = lienzo.getContext('2d', { willReadFrequently: true });
const recorte = (f, x, y, w, h, max) => { const e = Math.min(1, max / Math.max(w, h)); lienzo.width = Math.round(w * e); lienzo.height = Math.round(h * e); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(f, x, y, w, h, 0, 0, lienzo.width, lienzo.height); return ctx.getImageData(0, 0, lienzo.width, lienzo.height); };

// Lector del propio sistema, si existe (Chrome en Android). Es una ayuda extra.
let nativo = null; if ('BarcodeDetector' in window) BarcodeDetector.getSupportedFormats().then(f => { if (f.includes('pdf417')) nativo = new BarcodeDetector({ formats: ['pdf417'] }); }).catch(() => {});
let ultimoNativo = ''; const leerNativo = async () => { if (!nativo) return null; try { const r = (await nativo.detect(lienzo))[0]?.rawValue; if (!r) return null; const ok = !!interpretar(r) || r === ultimoNativo; ultimoNativo = r; return ok ? { texto: r, fiable: true } : null; } catch { return null; } };

// Publicada en claude.ai, las descargas pasan por la propia plataforma.
const enClaude = !!window.claude?.use; let descargas = null;
if (enClaude) { $('csv').hidden = $('csvVuelo').hidden = true; window.claude.use('downloads').then(d => { descargas = d; $('csv').hidden = $('csvVuelo').hidden = !d; }).catch(() => {}); }

// --- Cámara ---
async function abrir(id) {
  if (!navigator.mediaDevices?.getUserMedia) return sinCamara('Este navegador solo permite la cámara en páginas https o abiertas desde el equipo. Usa “Tomar foto”.');
  cerrar(); estado('Abriendo la cámara…');
  try {
    const base = { width: { ideal: 3840 }, height: { ideal: 2160 }, frameRate: { ideal: 30 } };
    flujo = await navigator.mediaDevices.getUserMedia({ audio: false, video: id ? { ...base, deviceId: { exact: id } } : { ...base, facingMode: { ideal: 'environment' } } });
  } catch (e) { return sinCamara(e.name === 'NotAllowedError' ? enClaude ? 'La cámara no está disponible aquí. Si acabas de permitirla, pulsa “Abrir cámara” otra vez. Si estás en la app de Claude, abre este enlace en Chrome o Safari. También puedes usar “Tomar foto”.' : 'La cámara está bloqueada. Permítela en el candado de la barra de direcciones, o usa “Tomar foto”.' : e.name === 'NotFoundError' ? 'No se encontró ninguna cámara. Usa “Subir imágenes”.' : 'Otra aplicación puede estar usando la cámara. Ciérrala y vuelve a intentarlo.'); }
  pista = flujo.getVideoTracks()[0]; video.srcObject = flujo; await video.play().catch(() => {});
  pista.onended = () => { cerrar(); estado('La cámara se desconectó. Ábrela de nuevo.'); };
  $('inicio').hidden = true; video.hidden = $('guia').hidden = $('mandosCam').hidden = $('sobre').hidden = false; visor.classList.add('leyendo');
  const cap = pista.getCapabilities?.() || {}; if (cap.focusMode?.includes('continuous')) pista.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
  $('luz').hidden = !cap.torch; $('luz').setAttribute('aria-pressed', 'false');
  zoomFisico = cap.zoom && cap.zoom.max > cap.zoom.min ? cap.zoom : null;
  $('zoom').min = zoomFisico ? zoomFisico.min : 1; $('zoom').max = zoomFisico ? Math.min(zoomFisico.max, 8) : 4;
  ponerZoom(zoomFisico ? Math.min(2, zoomFisico.max) : 1);
  const ds = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'), act = pista.getSettings().deviceId;
  $('camaras').hidden = ds.length < 2; $('camaras').replaceChildren(...ds.map((d, i) => new Option(d.label || 'Cámara ' + (i + 1), d.deviceId, false, d.deviceId === act)));
  estado('Pon el código dentro del recuadro.'); bucle(++turno);
}
function sinCamara(t) { cerrar(); $('textoInicio').textContent = t; estado('Puedes leer el pase desde una foto.'); }
function cerrar() { turno++; flujo?.getTracks().forEach(t => { t.onended = null; t.stop(); }); flujo = pista = null; video.srcObject = null; video.hidden = $('guia').hidden = $('mandosCam').hidden = $('sobre').hidden = true; $('inicio').hidden = false; visor.classList.remove('leyendo', 'acierto'); }
function ponerZoom(z) { zoom = +z; $('zoom').value = z; $('zoomV').textContent = zoom.toFixed(1).replace('.', ',') + '×'; if (zoomFisico) { video.style.transform = ''; pista.applyConstraints({ advanced: [{ zoom }] }).catch(() => {}); } else video.style.transform = zoom > 1 ? `scale(${zoom})` : ''; }

// Parte del vídeo que cae en el recuadro, a resolución completa de la cámara.
function zonaGuia(margen) {
  const V = visor.getBoundingClientRect(), G = $('guia').getBoundingClientRect(), vw = video.videoWidth, vh = video.videoHeight, z = zoomFisico ? 1 : zoom, e = Math.max(V.width / vw, V.height / vh) * z;
  const w = Math.min(vw, G.width * margen / e), h = Math.min(vh, G.height * margen * 1.15 / e); return [(vw - w) / 2, (vh - h) / 2, w, h];
}
async function bucle(yo) {
  let desde = performance.now(), ultimo = '', cuando = 0;
  while (yo === turno && flujo) {
    if (document.hidden || ocupado || !motorListo || video.readyState < 2) { await new Promise(r => setTimeout(r, 200)); continue; }
    const img = recorte(video, ...zonaGuia(1.06), 2600), n = await leerNativo(), r = n || await analizar(img, { guia: true, limite: 900 });
    if (yo !== turno) return; const ya = performance.now();
    if (r.texto && r.fiable) {
      if (r.texto !== ultimo || ya - cuando > 4000) { registrar(r); visor.classList.add('acierto'); setTimeout(() => visor.classList.remove('acierto'), 700); }
      ultimo = r.texto; cuando = desde = ya; estado(!vuelo ? resumen(r.texto) + ' Pon el siguiente pase.' : $('veredicto').classList.contains('si') ? 'Pon el siguiente pase.' : 'Revisa el aviso antes de seguir.');
    } else if (ya - desde > 7000) estado('Aún no se lee. Aleja un poco el pase, sube el zoom o usa “Capturar y analizar”.');
    else if (ya - cuando > 2500) estado('Pon el código dentro del recuadro.');
    await new Promise(r => setTimeout(r, 30));
  }
}
async function capturaFina() {
  if (!flujo || ocupado) return; ocupado = true; $('fina').disabled = true; estado('Analizando la captura…');
  try {
    let f = null; if ('ImageCapture' in window) try { f = await createImageBitmap(await new ImageCapture(pista).takePhoto()); } catch {}
    let r = f ? await deImagen(f) : {}; if (!r.texto) r = await analizar(recorte(video, ...zonaGuia(1.2), 3200), { guia: true, aFondo: true, limite: 12000 });
    mostrarLectura(r, 'la captura');
  } finally { ocupado = false; $('fina').disabled = false; }
}

// --- Fotos ---
async function deImagen(f) { const img = recorte(f, 0, 0, f.width, f.height, 4600), n = await leerNativo(); return n || analizar(img, { aFondo: true, limite: 15000 }); }
function mostrarLectura(r, que) { if (r.texto) { registrar(r); estado(!vuelo ? resumen(r.texto) : $('veredicto').classList.contains('si') ? 'Listo para el siguiente pase.' : 'Revisa el aviso antes de seguir.'); if (innerWidth <= 900) $(vuelo ? 'visor' : 't-pases').scrollIntoView({ block: 'start' }); return true; } estado(`No se pudo leer el código en ${que}. Prueba con otra más nítida, de cerca y sin reflejos.`); return false; }
async function archivos(lista) {
  const fs = [...lista].filter(f => f.type.startsWith('image/')); if (!fs.length) return estado('Ese archivo no es una imagen. Usa JPG, PNG o WebP.');
  if (ocupado) return; ocupado = true; const mal = [];
  for (const [i, f] of fs.entries()) {
    estado(fs.length > 1 ? `Analizando imagen ${i + 1} de ${fs.length}…` : 'Analizando la imagen…');
    try { if (!mostrarLectura(await deImagen(await createImageBitmap(f, { imageOrientation: 'from-image' })), fs.length > 1 ? f.name : 'la imagen')) mal.push(f.name); } catch { mal.push(f.name); estado('No se pudo abrir ' + f.name + '. Usa JPG, PNG o WebP.'); }
  }
  if (fs.length > 1) estado(`Leídas ${fs.length - mal.length} de ${fs.length}.` + (mal.length ? ' Sin leer: ' + mal.join(', ') : '')); ocupado = false;
}

// --- Pestañas ---
const PESTANAS = ['abordaje', 'pases'];
function verPestana(k, enfocar) { for (const p of PESTANAS) { const t = $('t-' + p), si = p === k; t.setAttribute('aria-selected', si); t.tabIndex = si ? 0 : -1; $('p-' + p).hidden = !si; if (si && enfocar) t.focus(); } }
for (const p of PESTANAS) { $('t-' + p).onclick = () => verPestana(p); $('t-' + p).onkeydown = e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') verPestana(PESTANAS[1 - PESTANAS.indexOf(p)], true); }; }

// --- Resultado ---
const leidos = []; let audio;
const resumen = t => { const p = interpretar(t); if (!p) return 'Leído, pero no es un pase de abordar.'; const v = p.tramos[0]; return `Leído: ${p.nombre}, ${v.origen}–${v.destino}${v.silla ? ', silla ' + v.silla : ''}.`; };
const nodo = (e, c, ...h) => { const n = document.createElement(e); if (c) n.className = c; n.append(...h.filter(x => x != null)); return n; };
function sonar(bien = true) { try { audio ||= new AudioContext(); for (const i of bien ? [0] : [0, 1]) { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * .22; o.frequency.value = bien ? 1500 : 330; g.gain.value = bien ? .12 : .25; o.connect(g).connect(audio.destination); o.start(t); o.stop(t + (bien ? .09 : .16)); } } catch {} navigator.vibrate?.(bien ? 60 : [120, 80, 120]); }
function registrar(r) { let x = leidos.find(l => l.texto === r.texto); if (x) { x.hora = new Date(); x.fiable ||= r.fiable; } else { x = { texto: r.texto, fiable: r.fiable, hora: new Date(), pase: interpretar(r.texto) }; leidos.unshift(x); } pintar(x); if (vuelo) revisar(x, r.fiable); else { sonar(); verPestana('pases'); } }
const diaMes = d => { const f = fechaVuelo(d); return f ? f.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }) : 'Sin fecha'; };
function pintar(x) {
  const P = $('pase'), hijos = [], p = x.pase;
  if (!x.fiable) hijos.push(nodo('p', 'aviso', 'Lectura sin confirmar. Compara los datos con el papel o repite la foto.'));
  if (p) {
    hijos.push(nodo('div', 'pax', [p.nombres, p.apellido].filter(Boolean).join(' ') || 'Sin nombre'));
    for (const t of p.tramos) {
      const d = nodo('dl', 'datos'), pon = (k, v, a) => v && d.append(nodo('div', a, nodo('dt', '', k), nodo('dd', '', v)));
      pon('Vuelo', (t.aerolinea + ' ' + t.vuelo).trim()); pon('Fecha', diaMes(t.dia)); pon('Silla', t.silla || 'Sin asignar'); pon('Reserva', t.reserva); pon('Clase', t.clase); pon('Secuencia', t.secuencia); pon('Tiquete', t.tiquete, 'ancho'); pon('Viajero frecuente', t.frecuente, 'ancho'); pon('Equipaje', t.equipaje);
      hijos.push(nodo('div', 'tramo', nodo('div', 'ruta', nodo('div', '', nodo('b', '', t.origen), nodo('span', '', CIUDAD[t.origen] || '')), nodo('i'), nodo('div', '', nodo('b', '', t.destino), nodo('span', '', CIUDAD[t.destino] || ''))), d));
    }
  } else hijos.push(nodo('div', 'pax', 'Código leído, pero no es un pase de abordar'));
  const b = nodo('button', 'sutil', 'Copiar texto'); b.onclick = () => copiar(x.texto, b);
  hijos.push(nodo('div', 'crudo', x.texto), nodo('div', 'quietos', b)); P.replaceChildren(...hijos);
  $('historial').hidden = false; $('tituloLista').textContent = leidos.length === 1 ? '1 pase leído' : leidos.length + ' pases leídos';
  $('lista').replaceChildren(...leidos.map(l => { const t = l.pase?.tramos[0], k = nodo('button', '', nodo('span', '', l.hora.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: false })), nodo('span', '', l.pase ? l.pase.nombre : l.texto), nodo('span', '', t ? t.origen + '–' + t.destino + (t.silla ? ', ' + t.silla : '') : '')); if (l === x) k.setAttribute('aria-current', 'true'); k.onclick = () => pintar(l); return nodo('li', '', k); }));
}
async function copiar(t, b) { const a = b.textContent; try { await navigator.clipboard.writeText(t); b.textContent = 'Copiado'; } catch { b.textContent = 'No se pudo copiar'; } setTimeout(() => b.textContent = a, 1500); }
const COLS = ['Hora', 'Pasajero', 'Reserva', 'Aerolínea', 'Vuelo', 'Fecha', 'Origen', 'Destino', 'Silla', 'Clase', 'Secuencia', 'Tiquete', 'Confirmado', 'Texto'];
const filas = () => leidos.flatMap(l => (l.pase?.tramos || [{}]).map(t => [l.hora.toLocaleString('es-CO'), l.pase?.nombre, t.reserva, t.aerolinea, t.vuelo, t.dia ? diaMes(t.dia) : '', t.origen, t.destino, t.silla, t.clase, t.secuencia, t.tiquete, l.fiable ? 'Sí' : 'No', l.texto].map(v => { v = String(v ?? '').replace(/[\t\r\n]+/g, ' '); return /^[=+\-@]/.test(v) ? "'" + v : v; })));

$('abrir').onclick = () => abrir(); $('cerrar').onclick = () => { cerrar(); estado('Cámara cerrada.'); }; $('fina').onclick = capturaFina; $('zoom').oninput = e => ponerZoom(e.target.value); $('camaras').onchange = e => abrir(e.target.value);
$('luz').onclick = async () => { const on = $('luz').getAttribute('aria-pressed') !== 'true'; try { await pista.applyConstraints({ advanced: [{ torch: on }] }); $('luz').setAttribute('aria-pressed', on); } catch { estado('Esta cámara no permite encender la linterna.'); } };
for (const id of ['foto', 'archivos']) $(id).onchange = async e => { await archivos(e.target.files); e.target.value = ''; };
addEventListener('paste', e => { const f = [...(e.clipboardData?.files || [])]; if (f.length) archivos(f); });
addEventListener('dragover', e => { e.preventDefault(); $('izq').classList.add('suelta'); }); addEventListener('dragleave', e => { if (!e.relatedTarget) $('izq').classList.remove('suelta'); });
addEventListener('drop', e => { e.preventDefault(); $('izq').classList.remove('suelta'); if (e.dataTransfer.files.length) archivos(e.dataTransfer.files); });
$('copiarTodo').onclick = e => copiar([COLS, ...filas()].map(f => f.join('\t')).join('\n'), e.currentTarget);
async function bajarCsv(nombre, tabla) {
  const datos = new Blob(['\ufeff' + tabla.map(f => f.map(v => { v = String(v ?? ''); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }).join(';')).join('\r\n')], { type: 'text/csv' });
  if (descargas) { try { await descargas.save({ filename: nombre, data: datos }); } catch { estado('No se guardó el CSV. Puedes copiar la tabla.'); } return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(datos); a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
$('csv').onclick = () => bajarCsv('pases-leidos.csv', [COLS, ...filas()]);
$('borrar').onclick = () => { leidos.length = 0; $('historial').hidden = true; $('pase').replaceChildren(nodo('h2', '', 'Lista borrada'), nodo('p', 'nota', 'Pon otro pase frente a la cámara o sube una foto.')); };
