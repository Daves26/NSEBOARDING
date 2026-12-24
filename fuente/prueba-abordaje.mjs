import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
const {leerLista,conservar} = new Function(readFileSync(new URL('./abordaje.js', import.meta.url),'utf8') + '\nreturn {leerLista, conservar};')();
// Solo datos ficticios. Las dos versiones deben interpretar exactamente la misma lista.
const produccion = readFileSync(new URL('../public/index.html', import.meta.url),'utf8').replaceAll('\r\n','\n');
test('el lector de la versión con QR coincide con la copia sin conexión', () => {
  assert.ok(produccion.includes(readFileSync(new URL('./abordaje.js', import.meta.url),'utf8').replaceAll('\r\n','\n').trim()));
});
export const LISTA=`** PASSENGERS CHECKED **
FLT: 8840 BRD: LPZ WED 23DEC26
STATUS CHECK IN: OPEN   BOARDING: OPEN   PAXS: 6
ORD  NAME                  SEAT BK OFF CODE   BOARD
001. PRUEBA EJEMPLO/CARLOS ALBERTO 1A V EOH AAAAA1
002w FICTICIO/ANA          1B   B  EOH BBBBB2
003. FICTICIO/ANA MARIA    1C   B  EOH BBBBB2
004. INVENTADA/ROSA        2A   B  EOH BBBBB2
005. DE LA MUESTRA/JUAN DAVID 2B T EOH CCCCC3
006. DE LA MUESTRA/JUAN CAMILO 2C T EOH CCCCC3`;
const base = 'FLT: 0007 BRD: LPZ WED 23DEC26\nSTATUS CHECK IN: OPEN BOARDING: OPEN PAXS: ',
  columnas = '\nORD NAME SEAT BK OFF CODE BOARD\n',
  uno = '001. MUESTRA/ANA 1A V EOH AAAAA1\n', dos = '002. MUESTRA/MARÍA 1B B EOH AAAAA1\n';
const lista = (filas = uno, total = 1) => base + total + columnas + filas;
const aviso = (v,re) => v.avisos.some(x => re.test(x));
test('vuelo numérico, asientos, clase, ruta y código, todos pendientes', () => {
  const v = leerLista(LISTA);
  assert.equal(v.valida,true);
  assert.deepEqual([v.aerolinea,v.vuelo,v.fecha,v.fechaISO,v.dia,v.avisos], ['','8840','23DEC26','2026-12-23',357,[]]);
  assert.equal(leerLista(LISTA.replace('8840','9R08840')).vuelo,'8840');
  assert.equal(v.pax.length,6);
  assert.deepEqual(v.pax[1],{n:2,web:true,clase:'B',reserva:'BBBBB2',nombre:'FICTICIO/ANA',silla:'1B',nota:'',ruta:'LPZ-EOH',hora:0});
  assert.ok(v.pax.every(p => p.hora === 0));
  assert.equal(v.pax[5].nombre,'DE LA MUESTRA/JUAN CAMILO');
});
test('ORD con W, nombres truncados y acentos, texto copiado de la terminal', () => {
  for (const ord of ['002w','002W.','002.w','002. W','002W']) {
    const v = leerLista('\ufeff'+lista(uno.replace('ANA','ANA +')+dos.replace('002.',ord).replace('MARÍA','MARÍA+'),2)
      .toLowerCase().replace(/ /g,'\u00a0').replace(/\n/g,'\r\n'));
    assert.deepEqual(v.avisos,[]); assert.equal(v.vuelo,'7');
    assert.deepEqual(v.pax.map(p=>[p.n,p.web,p.nombre]),[[1,false,'MUESTRA/ANA +'],[2,true,'MUESTRA/MARÍA+']]);
  }
  const v=leerLista(lista(uno.replace('001.', '001\\.').replace('1A','12C').trim()+' YES'));
  assert.equal(v.pax[0].silla,'12C');assert.equal(v.pax[0].hora,0);assert.ok(aviso(v,/BOARD/));
});
test('fecha completa inglesa o española, válida incluso en año bisiesto; se rechaza fecha imposible', () => {
  for (const raw of ['23DEC26','23DIC26']) assert.equal(leerLista(lista().replace('23DEC26',raw)).fechaISO,'2026-12-23');
  assert.equal(leerLista(lista().replace('23DEC26','29FEB28')).dia,60);
  for (const raw of ['29FEB26','31APR26','32DEC26','00DEC26','01QQQ26','20DIC2026','2026-12-23'])
    assert.equal(leerLista(lista().replace('23DEC26',raw)).valida,false,raw);
});
test('rechaza listados generales, columnas ausentes, vuelos mezclados y ORD repetido', () => {
  const general='FLT:9R8840 ALL WED 23DEC26\nCL CODE ST TK § NAME\n LPZ-EOH\n 1 V AAAAA1 HK ET MUESTRA/ANA.....\n TTL LPZ-EOH ABS = 1';
  for (const txt of [null, {}, '', 'texto', uno, base, general, LISTA.replace('CHECKED','NOT CHECKED'), lista()+general, lista().replace(columnas,'\n'),
      lista()+ 'FLT: 0077 BRD: LPZ 23DEC26',lista()+'FLT: 0007 BRD: LPZ',lista()+'FLT: AA0007 BRD: LPZ 23DEC26',
      lista()+'FLT: 0007 BRD: BOG 23DEC26',lista()+'FLT: 0007 BRD: LPZ 24DEC26',uno + lista(),
      lista().replace('FLT: 0007','FLT: INVALID'),lista()+lista(),lista(uno+dos.replace('002.', '001W'),2)]) {
    const v = leerLista(txt); assert.equal(v.valida,false, String(txt)); assert.ok(v.avisos.length);
  }
});
test('avisa de faltantes y no expone nombres o reservas', () => {
  const v = leerLista(lista(uno+' 002. !!! GRUPO/PRUEBA\n',2));
  assert.equal(v.valida,true); assert.equal(v.pax.length,1); assert.ok(aviso(v,/no reconocidas: 1/)); assert.ok(aviso(v,/indica 2/));
  assert.doesNotMatch(v.avisos.join(' '),/GRUPO|PRUEBA|AAAAA1/);
  assert.ok(aviso(leerLista(lista().replace('PAXS: 1','')),/Falta el total/));
  assert.ok(aviso(leerLista(lista().replace('23DEC26','')),/Falta la fecha/));
  const sinSilla=leerLista(lista(uno.replace('1A ','')));
  assert.ok(aviso(sinSilla,/sin asiento/));assert.equal(sinSilla.pax[0].silla,'');
});
test('varios destinos y páginas del mismo vuelo conservan el ORD original', () => {
  const txt=lista(uno,2)+lista(dos.replace('002.', '018.').replace('EOH','BOG'),2);
  const v=leerLista(txt);
  assert.deepEqual(v.avisos,[]);assert.deepEqual(v.pax.map(p=>[p.n,p.ruta]),[[1,'LPZ-EOH'],[18,'LPZ-BOG']]);
});
test('actualización reordenada conserva únicamente identidad exacta y unívoca sin tocar original',() => {
  const a = leerLista(lista(uno+dos,2)), b = leerLista(lista(dos+uno.replace('1A','4C'),2));
  a.pax[0].hora = 123; a.pax[0].manual = true; a.pax[0].silla = '12A';
  const original = JSON.stringify(a);
  assert.equal(conservar(b,a),1); assert.deepEqual(b.pax.map(p=>p.hora),[0,123]); assert.equal(b.pax[1].manual,true);
  assert.equal(b.pax[1].silla,'4C'); assert.equal(JSON.stringify(a),original); assert.equal(conservar(b,a),0);
});
test('no heredar entre años con día ordinal igual, fechas inciertas, otros vuelos/trayectos/reservas o nombres parecidos', () => {
  const a = leerLista(lista()); a.pax[0].hora = 1234;
  for(const txt of [lista().replace('23DEC26','23DEC27'),lista().replace('23DEC26',''),
      lista().replace('LPZ','BOG'),lista().replace('EOH','BOG'),lista().replace('0007','AA0007'),
      lista().replace('0007','0008'),lista().replace('AAAAA1','AAAAA2'),lista().replace('MUESTRA/ANA','MUESTRA/ANA MARÍA')]){
    const b=leerLista(txt);assert.equal(conservar(b,a),0);assert.equal(b.pax[0].hora,0);assert.ok(b.avisos.length);
  }
  const viejoSinAno = {...a, fecha:''};
  assert.equal(conservar(leerLista(lista()),viejoSinAno),0);
  const incoherente = {...a, fechaISO:'2026-01-01'}; assert.equal(conservar(leerLista(lista()),incoherente),0);
  const legacy = {...a}; delete legacy.fechaISO; assert.equal(conservar(leerLista(lista()),legacy),1);
});
test('homónimos con misma reserva y trayecto son filas separadas pero no reciben marcas automáticamente', () => {
  const repetida = lista(uno+uno.replace('001.', '002.').replace('1A','1C'),2);
  for (const [origen,destino] of [[repetida,repetida],[lista(),repetida],[repetida,lista()]]) {
    const a=leerLista(origen),b=leerLista(destino);assert.equal(a.valida,true);assert.equal(b.valida,true);
    a.pax[0].hora=44;assert.equal(conservar(b,a),0);assert.ok(b.pax.every(p=>p.hora===0));
    assert.ok(aviso(b,/sin coincidencia única/));
  }
  const separadas=lista(uno+uno.replace('001.', '002.').replace('1A','1C').replace('AAAAA1','BBBBB2'),2);
  const a=leerLista(separadas),b=leerLista(separadas);a.pax[1].hora=88;
  assert.equal(conservar(b,a),1);assert.deepEqual(b.pax.map(p=>p.hora),[0,88]);
});
test('un nombre sin parte legible después de la barra no recibe marcas', () => {
  for (const nombre of ['/', '/+']) {
    const txt=lista(uno.replace('/ANA',nombre)), a=leerLista(txt), b=leerLista(txt);
    assert.ok(aviso(a,/sin nombre completo/));a.pax[0].hora=333;assert.equal(conservar(b,a),0);
  }
});
