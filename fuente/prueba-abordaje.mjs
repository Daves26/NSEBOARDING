import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
const {leerLista,conservar} = new Function(readFileSync(new URL('./abordaje.js', import.meta.url),'utf8') + '\nreturn {leerLista, conservar};')();
// Solo datos ficticios. Las dos versiones deben interpretar exactamente la misma lista.
const produccion = readFileSync(new URL('../public/index.html', import.meta.url),'utf8').replaceAll('\r\n','\n');
test('el lector de la versión con QR coincide con la copia sin conexión', () => {
  assert.ok(produccion.includes(readFileSync(new URL('./abordaje.js', import.meta.url),'utf8').replaceAll('\r\n','\n').trim()));
});

const MUESTRA = readFileSync(new URL('./muestra-passengers-checked.txt', import.meta.url),'utf8');
const CAB = MUESTRA.split(/\r?\n/).find(l => /\bNAT\b/.test(l) && l.includes('ORD'));
const CLAVES = ['ORD','NAME','SEAT','BK','OFF','CODE','CS','GS','NR','BOARD','G','NAT'];
function cortes(cab = CAB) {
  const out = []; let desde = 0;
  for (const k of CLAVES) {
    const i = cab.indexOf(k, desde);
    assert.ok(i >= desde, k);
    out.push(i); desde = i + k.length;
  }
  return out;
}
const C = cortes();
function fila({ord, nombre, silla = '', bk = 'Y', off = 'EOH', code = 'AAAAA1', cs = '', gs = '', nr = '', board = '', g = '', nat = 'COL'}) {
  const buf = Array.from({length: Math.max(CAB.length, C[11] + nat.length)}, () => ' ');
  const put = (i, s) => { for (let k = 0; k < s.length; k++) buf[i + k] = s[k]; };
  put(C[0], ord); put(C[1], nombre); put(C[2], silla); put(C[3], bk); put(C[4], off); put(C[5], code);
  put(C[6], cs); put(C[7], gs); put(C[8], nr); put(C[9], board); put(C[10], g); put(C[11], nat);
  return buf.join('').trimEnd();
}
const base = (total, flt = 'FLT: 0007    BRD: LPZ    WED 23DEC26') =>
  `** PASSENGERS CHECKED **\n${flt}\n\nSTATUS    CHECK IN: OPEN\n          BOARDING: OPEN         PAXS:  ${total}\n\n${CAB}\n`;
const uno = () => fila({ord:'001.', nombre:'MUESTRA/ANA', silla:'1A', bk:'V'});
const dos = (ord = '002.') => fila({ord, nombre:'MUESTRA/MARÍA', silla:'1B', bk:'B'});
const lista = (filas = uno(), total = 1, flt) => base(total, flt) + (Array.isArray(filas) ? filas.join('\n') : filas) + '\n';
const aviso = (v, re) => v.avisos.some(x => re.test(x));
const pax = (n, web, nombre, silla, clase, reserva) =>
  ({n, web, clase, reserva, nombre, silla, nota:'', ruta:'LPZ-EOH', hora:0});

const VIEJA = `** PASSENGERS CHECKED **
FLT: 8840 BRD: LPZ WED 23DEC26
STATUS CHECK IN: OPEN   BOARDING: OPEN   PAXS: 6
ORD  NAME                  SEAT BK OFF CODE   BOARD
001. PRUEBA EJEMPLO/CARLOS ALBERTO 1A V EOH AAAAA1
002w FICTICIO/ANA          1B   B  EOH BBBBB2
003. FICTICIO/ANA MARIA    1C   B  EOH BBBBB2
004. INVENTADA/ROSA        2A   B  EOH BBBBB2
005. DE LA MUESTRA/JUAN DAVID 2B T EOH CCCCC3
006. DE LA MUESTRA/JUAN CAMILO 2C T EOH CCCCC3`;

test('la muestra PASSENGERS CHECKED lee los 12 pasajeros', () => {
  const v = leerLista(MUESTRA);
  assert.equal(v.valida, true);
  assert.deepEqual(v.avisos, []);
  assert.deepEqual([v.aerolinea, v.vuelo, v.fecha, v.fechaISO, v.dia, v.origen, v.paxs, v.ilegibles],
    ['9R','8840','28DEC26','2026-12-28',362,'LPZ',12,0]);
  assert.deepEqual(v.pax, [
    pax(1, true, 'LONDONO SALAZAR/LUIS+', '2A', 'V', 'CJTMGV'),
    pax(2, true, 'URIBE/CESAR', '3A', 'Y', 'NVZUTH'),
    pax(3, true, 'GERSTER/DANIEL', '1A', 'Q', 'XZFYPX'),
    pax(4, true, 'OREJUELA DE ARANGO/E+', '3B', 'Y', 'ZXLGGY'),
    pax(5, true, 'RATHAUSER/MICHAEL', '5A', 'B', 'TDXJNY'),
    pax(6, true, 'RATHAUSER/JULIANA', '4B', 'B', 'TDXJNY'),
    pax(7, true, 'RATHAUSER/SOFIA', '4C', 'B', 'TDXJNY'),
    pax(8, true, 'RATHAUSER/NICHOLAS', '5B', 'B', 'TDXJNY'),
    pax(9, true, 'REY CACERES/AMINTA', '5C', 'B', 'TDXJNY'),
    pax(10, true, 'BEKERING/SARA', '4A', 'B', 'TDXJNY'),
    pax(11, false, 'MONSALVE SANCHEZ/ANG+', '3C', 'Y', 'MSSJOW'),
    pax(12, false, 'PATINO GALVIS/ANA RO+', '7A', 'Y', 'GELKWR'),
  ]);
});
test('tolera mayúsculas, espacios duros, líneas en blanco y sangría pareja', () => {
  const sangria = MUESTRA.split(/\r?\n/).map(l => l ? '  ' + l : l).join('\r\n');
  const v = leerLista('\ufeff' + sangria.toLowerCase().replace(/ /g, '\u00a0'));
  assert.equal(v.valida, true, v.avisos.join(' | '));
  assert.equal(v.pax.length, 12);
  assert.equal(v.pax[0].nombre, 'LONDONO SALAZAR/LUIS+');
  assert.equal(v.pax[11].web, false);
  assert.equal(v.vuelo, '8840');
});
test('rechaza el formato anterior de columnas y no importa sus pasajeros', () => {
  for (const txt of [VIEJA, VIEJA.replace('CODE   BOARD', 'CODE'), VIEJA.split('\n').slice(4).join('\n'),
      '** PASSENGERS **\n' + VIEJA, lista(uno()).replace(CAB, 'ORD NAME SEAT BK OFF CODE BOARD')]) {
    const v = leerLista(txt);
    assert.equal(v.valida, false, txt.slice(0, 80));
    assert.equal(v.pax.length, 0);
    assert.ok(v.avisos.some(a => /formato anterior|cabecera actual|Solo se admite/.test(a)), v.avisos.join(' | '));
  }
});
test('marcas de ORD, columnas opcionales y nombres recortados', () => {
  for (const ord of ['002w', '002W', '002', '002.', '002.o', '002. o', '002. w']) {
    const v = leerLista(lista([
      fila({ord:'001.', nombre:'MUESTRA/ANA +', silla:'1A', bk:'V'}),
      fila({ord, nombre:'MUESTRA/MARÍA+', silla:'1B', bk:'B'}),
    ], 2));
    assert.deepEqual(v.avisos, [], ord + ' ' + v.avisos.join(' | '));
    assert.deepEqual(v.pax.map(p => [p.n, p.web, p.nombre]), [[1, false, 'MUESTRA/ANA +'], [2, ord.toUpperCase().includes('W'), 'MUESTRA/MARÍA+']]);
  }
  const alineada = fila({ord:'001.', nombre:'MUESTRA/ANA', silla:'12C', bk:'V', board:'Y'});
  const terminal = lista(alineada.replace('001.', '001\\.'));
  const v = leerLista(terminal);
  assert.equal(v.pax[0].silla, '12C');
  assert.equal(v.pax[0].hora, 0);
  assert.ok(aviso(v, /BOARD/));
  const extra = leerLista(lista(fila({
    ord:'004w', nombre:'OREJUELA DE ARANGO/E+', silla:'3B', bk:'Y', code:'ZXLGGY',
    cs:'AB', gs:'C', nr:'12', board:'', g:'F', nat:'COL',
  })));
  assert.deepEqual(extra.avisos, []);
  assert.equal(extra.pax[0].nombre, 'OREJUELA DE ARANGO/E+');
  const generoRoto = leerLista(lista([
    uno(),
    fila({ord:'002.', nombre:'OTRA/PERSONA', silla:'1B', bk:'B', code:'BBBBB2', g:'FX'}),
  ], 2));
  assert.equal(generoRoto.valida, true);
  assert.equal(generoRoto.pax.length, 1);
  assert.ok(aviso(generoRoto, /no reconocidas: 1/));
});
test('fecha completa inglesa o española, válida incluso en año bisiesto; se rechaza fecha imposible', () => {
  for (const raw of ['23DEC26', '23DIC26']) assert.equal(leerLista(lista(uno(), 1, `FLT: 0007 BRD: LPZ ${raw}`)).fechaISO, '2026-12-23');
  assert.equal(leerLista(lista(uno(), 1, 'FLT: 0007 BRD: LPZ 29FEB28')).dia, 60);
  for (const raw of ['29FEB26', '31APR26', '32DEC26', '00DEC26', '01QQQ26', '20DIC2026', '2026-12-23'])
    assert.equal(leerLista(lista(uno(), 1, `FLT: 0007 BRD: LPZ ${raw}`)).valida, false, raw);
});
test('rechaza listados generales, columnas ausentes, vuelos mezclados y ORD repetido', () => {
  const general = 'FLT:9R8840 ALL WED 23DEC26\nCL CODE ST TK § NAME\n LPZ-EOH\n 1 V AAAAA1 HK ET MUESTRA/ANA.....\n TTL LPZ-EOH ABS = 1';
  for (const txt of [null, {}, '', 'texto', uno(), base(1), general, MUESTRA.replace('CHECKED', 'NOT CHECKED'), lista() + general,
      lista() + 'FLT: 0077 BRD: LPZ 23DEC26', lista() + 'FLT: 0007 BRD: LPZ', lista() + 'FLT: AA0007 BRD: LPZ 23DEC26',
      lista() + 'FLT: 0007 BRD: BOG 23DEC26', lista() + 'FLT: 0007 BRD: LPZ 24DEC26', uno() + '\n' + lista(),
      lista(uno(), 1, 'FLT: INVALID BRD: LPZ 23DEC26'), lista() + lista(),
      lista(uno() + '\n' + dos('001w'), 2)]) {
    const v = leerLista(txt);
    assert.equal(v.valida, false, String(txt).slice(0, 120));
    assert.ok(v.avisos.length);
  }
});
test('avisa de faltantes y no expone nombres o reservas', () => {
  const v = leerLista(lista(uno() + '\n 002. !!! GRUPO/PRUEBA\n', 2));
  assert.equal(v.valida, true);
  assert.equal(v.pax.length, 1);
  assert.ok(aviso(v, /no reconocidas: 1/));
  assert.ok(aviso(v, /indica 2/));
  assert.doesNotMatch(v.avisos.join(' '), /GRUPO|PRUEBA|AAAAA1/);
  assert.ok(aviso(leerLista(lista().replace(/PAXS: +\d+/, 'PAXS:')), /Falta el total/));
  assert.ok(aviso(leerLista(lista(uno(), 1, 'FLT: 0007 BRD: LPZ WED')), /Falta la fecha/));
  const sinSilla = leerLista(lista(fila({ord:'001.', nombre:'MUESTRA/ANA', silla:'', bk:'V'})));
  assert.ok(aviso(sinSilla, /sin asiento/));
  assert.equal(sinSilla.pax[0].silla, '');
  const sinNat = leerLista(lista(fila({ord:'001.', nombre:'MUESTRA/ANA', silla:'1A', nat:'  '})));
  assert.equal(sinNat.pax.length, 0);
});
test('varios destinos y páginas del mismo vuelo conservan el ORD original', () => {
  const txt = lista(uno(), 2) + lista(fila({ord:'018.', nombre:'MUESTRA/MARÍA', silla:'1B', bk:'B', off:'BOG'}), 2);
  const v = leerLista(txt);
  assert.deepEqual(v.avisos, []);
  assert.deepEqual(v.pax.map(p => [p.n, p.ruta]), [[1, 'LPZ-EOH'], [18, 'LPZ-BOG']]);
});
test('actualización reordenada conserva el nombre recortado y no toca el original', () => {
  const a = leerLista(lista([uno(), dos()], 2)), b = leerLista(lista([dos(), fila({ord:'001.', nombre:'MUESTRA/ANA', silla:'4C', bk:'V'})], 2));
  a.pax[0].hora = 123; a.pax[0].manual = true; a.pax[0].silla = '12A';
  const original = JSON.stringify(a);
  assert.equal(conservar(b, a), 1);
  assert.deepEqual(b.pax.map(p => p.hora), [0, 123]);
  assert.equal(b.pax[1].manual, true);
  assert.equal(b.pax[1].silla, '4C');
  assert.equal(JSON.stringify(a), original);
  assert.equal(conservar(b, a), 0);
  const truncado = leerLista(MUESTRA);
  truncado.pax[0].hora = 50;
  const otra = leerLista(MUESTRA);
  assert.equal(conservar(otra, truncado), 1);
  assert.equal(otra.pax[0].hora, 50);
  const sinMas = leerLista(MUESTRA.replace('LONDONO SALAZAR/LUIS+', 'LONDONO SALAZAR/LUIS '));
  assert.equal(conservar(sinMas, truncado), 0);
});
test('no heredar entre años con día ordinal igual, fechas inciertas, otros vuelos/trayectos/reservas o nombres parecidos', () => {
  const a = leerLista(lista()); a.pax[0].hora = 1234;
  for (const txt of [lista(uno(), 1, 'FLT: 0007 BRD: LPZ 23DEC27'), lista(uno(), 1, 'FLT: 0007 BRD: LPZ WED'),
      lista(uno(), 1, 'FLT: 0007 BRD: BOG 23DEC26'), lista(fila({ord:'001.', nombre:'MUESTRA/ANA', silla:'1A', bk:'V', off:'BOG'})),
      lista(uno(), 1, 'FLT: AA0007 BRD: LPZ 23DEC26'), lista(uno(), 1, 'FLT: 0008 BRD: LPZ 23DEC26'),
      lista(fila({ord:'001.', nombre:'MUESTRA/ANA', silla:'1A', bk:'V', code:'AAAAA2'})),
      lista(fila({ord:'001.', nombre:'MUESTRA/ANA MARÍA', silla:'1A', bk:'V'}))]) {
    const b = leerLista(txt);
    assert.equal(b.valida, true, b.avisos.join(' | ') + '\n' + txt);
    assert.equal(conservar(b, a), 0);
    assert.equal(b.pax[0].hora, 0);
    assert.ok(b.avisos.length);
  }
  const viejoSinAno = {...a, fecha:''};
  assert.equal(conservar(leerLista(lista()), viejoSinAno), 0);
  const incoherente = {...a, fechaISO:'2026-01-01'};
  assert.equal(conservar(leerLista(lista()), incoherente), 0);
  const legacy = {...a}; delete legacy.fechaISO;
  assert.equal(conservar(leerLista(lista()), legacy), 1);
});
test('homónimos con misma reserva y trayecto son filas separadas pero no reciben marcas automáticamente', () => {
  const repetida = lista([uno(), fila({ord:'002.', nombre:'MUESTRA/ANA', silla:'1C', bk:'V'})], 2);
  for (const [origen, destino] of [[repetida, repetida], [lista(), repetida], [repetida, lista()]]) {
    const a = leerLista(origen), b = leerLista(destino);
    assert.equal(a.valida, true);
    assert.equal(b.valida, true);
    a.pax[0].hora = 44;
    assert.equal(conservar(b, a), 0);
    assert.ok(b.pax.every(p => p.hora === 0));
    assert.ok(aviso(b, /sin coincidencia única/));
  }
  const separadas = lista([uno(), fila({ord:'002.', nombre:'MUESTRA/ANA', silla:'1C', bk:'V', code:'BBBBB2'})], 2);
  const a = leerLista(separadas), b = leerLista(separadas);
  a.pax[1].hora = 88;
  assert.equal(conservar(b, a), 1);
  assert.deepEqual(b.pax.map(p => p.hora), [0, 88]);
});
test('un nombre sin parte legible después de la barra no recibe marcas', () => {
  for (const nombre of ['MUESTRA/', 'MUESTRA/+']) {
    const txt = lista(fila({ord:'001.', nombre, silla:'1A', bk:'V'}));
    const a = leerLista(txt), b = leerLista(txt);
    assert.equal(a.valida, true, a.avisos.join(' | '));
    assert.ok(aviso(a, /sin nombre completo/));
    a.pax[0].hora = 333;
    assert.equal(conservar(b, a), 0);
  }
});
test('una lista vacía explícita solo vale al actualizar', () => {
  const vacia = base(0) ;
  assert.equal(leerLista(vacia).valida, false);
  const v = leerLista(vacia, true);
  assert.equal(v.valida, true, v.avisos.join(' | '));
  assert.deepEqual(v.pax, []);
  assert.equal(v.paxs, 0);
});
