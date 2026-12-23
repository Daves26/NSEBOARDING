import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
const {leerLista,conservar} = new Function(readFileSync(new URL('./abordaje.js', import.meta.url),'utf8') + '\nreturn {leerLista, conservar};')();
// Solo datos ficticios: formato de la lista del sistema de reservas.
export const LISTA=`LD8840

FLT:9R8840 ALL      WED 23DEC26   0D

        CL CODE   ST TK § NAME
 LPZ-EOH
    1   V  AAAAA1 HK ET   PRUEBA EJEMPLO/CARLOS ALBERTO..............
    2   B  BBBBB2 HK EF   FICTICIO/ANA...........................(CHD)
    3   B  BBBBB2 HK ET   FICTICIO/ANA MARIA.........................
    4   B  BBBBB2 HK ET   INVENTADA/ROSA.............................
    5   T  CCCCC3 HK EF   DE LA MUESTRA LARGA/JUAN DAVID.............
    6   T  CCCCC3 HK EF   DE LA MUESTRA LARGA/JUAN CAMILO............
                                    TTL LPZ-EOH  ABS =   6
-------------------------------------------- LPZ009RJV 23DEC26/1506Z`;
const base = 'FLT:9R0007 ALL WED 23DEC26\n LPZ-EOH\n', uno = ' 1 V AAAAA1 HK ET   MUESTRA/ANA...........\n',
  dos = ' 2 B AAAAA1 HK EF   MUESTRA/MARÍA.........(CHD)\n';
const lista = (filas = uno, total = 1) => base + filas + '   TTL LPZ-EOH ABS = ' + total;
const aviso = (v,re) => v.avisos.some(x => re.test(x));
test('lista completa con familia, títulos, notas y nombre largo, seis entradas sin marcar', () => {
  const v = leerLista(LISTA);
  assert.equal(v.valida,true);
  assert.deepEqual([v.aerolinea,v.vuelo,v.fecha,v.fechaISO,v.dia,v.avisos], ['9R','8840','23DEC26','2026-12-23',357,[]]);
  assert.equal(leerLista(LISTA.replace('9R8840','9R08840')).vuelo,'8840');
  assert.equal(v.pax.length,6);
  assert.deepEqual(v.pax[1],{n:2,clase:'B',reserva:'BBBBB2',nombre:'FICTICIO/ANA',nota:'CHD',ruta:'LPZ-EOH',hora:0});
  assert.ok(v.pax.every(p => p.hora === 0));
  assert.equal(v.pax[5].nombre,'DE LA MUESTRA LARGA/JUAN CAMILO');
});
test('acepta CRLF, BOM, espacios colapsados, minúsculas, § y nombres con tildes', () => {
  const normal = leerLista('\ufeff'+lista(uno+dos,2).toLowerCase().replace(/ {2,}/g,'\u00a0').replace(/\n/g,'\r\n').replace('ef\u00a0','ef\u00a0§ '));
  assert.deepEqual(normal.avisos,[]); assert.equal(normal.vuelo,'7');
  assert.equal(normal.pax[1].nombre,'MUESTRA/MARÍA'); assert.equal(normal.pax[1].nota,'CHD');
});
test('fecha completa inglesa o española, válida incluso en año bisiesto; se rechaza fecha imposible', () => {
  for (const raw of ['23DEC26','23DIC26']) assert.equal(leerLista(lista().replace('23DEC26',raw)).fechaISO,'2026-12-23');
  assert.equal(leerLista(lista().replace('23DEC26','29FEB28')).dia,60);
  for (const raw of ['29FEB26','31APR26','32DEC26','00DEC26','01QQQ26','20DIC2026','2026-12-23'])
    assert.equal(leerLista(lista().replace('23DEC26',raw)).valida,false,raw);
});
test('falta cabecera, pasajero, o hay vuelo/fecha ambiguos o duplicación exacta: rechazar', () => {
  for (const txt of [null, {}, '', 'texto', uno, base, lista()+ '\nFLT:9R0077 ALL 23DEC26',
      lista()+'\nFLT:9R0007 ALL',lista()+'\nFLT:AA0007 ALL 23DEC26',lista()+'\nFLT:9R0007 ALL 24DEC26',uno + lista(),
      lista().replace('FLT:9R0007','FLT:INVALID'), lista()+'\n'+lista()]) {
    const v = leerLista(txt); assert.equal(v.valida,false); assert.ok(v.avisos.length);
  }
});
test('lista parcial: advertir sin exponer nombres/reservas ni añadir filas inventadas', () => {
  const v = leerLista(lista(uno+' 2 !!! GRUPO/PRUEBA\n',2));
  assert.equal(v.valida,true); assert.equal(v.pax.length,1); assert.ok(aviso(v,/no reconocidas: 1/)); assert.ok(aviso(v,/indica 2/));
  assert.doesNotMatch(v.avisos.join(' '),/GRUPO|PRUEBA|AAAAA1/);
  assert.ok(aviso(leerLista(base+uno),/Falta el total/));
  assert.ok(aviso(leerLista(lista().replace('23DEC26','')),/Falta la fecha/));
  const sinRuta = leerLista(lista().replace(' LPZ-EOH\n','\n'));
  assert.equal(sinRuta.valida,true); assert.ok(aviso(sinRuta,/sin trayecto/)); assert.equal(sinRuta.pax[0].ruta,'');
});
test('subtotales independientes; numeración puede reiniciar en un segundo trayecto', () => {
  const txt = lista()+'\n EOH-BOG\n'+uno+' TTL EOH-BOG ABS = 1';
  const a = leerLista(txt), b = leerLista(txt);
  assert.ok(a.valida);assert.deepEqual(a.avisos,[]);assert.deepEqual(a.pax.map(p=>p.ruta),['LPZ-EOH','EOH-BOG']);
  a.pax[1].hora = 3600; assert.equal(conservar(b,a),1);assert.deepEqual(b.pax.map(p=>p.hora),[0,3600]);
  const disparejos = leerLista(txt.replace('LPZ-EOH ABS = 1','LPZ-EOH ABS = 0').replace('EOH-BOG ABS = 1','EOH-BOG ABS = 2'));
  assert.ok(aviso(disparejos,/subtotales/));
});
test('actualización reordenada conserva únicamente identidad exacta y unívoca sin tocar original',() => {
  const a = leerLista(lista(uno+dos,2)), b = leerLista(lista(dos.replace(' 2 ',' 1 ')+uno.replace(' 1 ',' 2 '),2));
  a.pax[0].hora = 123; a.pax[0].manual = true; a.pax[0].silla = '12A';
  const original = JSON.stringify(a);
  assert.equal(conservar(b,a),1); assert.deepEqual(b.pax.map(p=>p.hora),[0,123]); assert.equal(b.pax[1].manual,true);
  assert.equal(b.pax[1].silla,'12A'); assert.equal(JSON.stringify(a),original); assert.equal(conservar(b,a),0);
});
test('no heredar entre años con día ordinal igual, fechas inciertas, otros vuelos/trayectos/reservas o nombres parecidos', () => {
  const a = leerLista(lista()); a.pax[0].hora = 1234;
  for(const txt of [lista().replace('23DEC26','23DEC27'),lista().replace('23DEC26',''),
      lista().replaceAll('LPZ-EOH','EOH-LPZ'),lista().replace(' LPZ-EOH\n','\n'),lista().replace('9R0007','AA0007'),
      lista().replace('9R0007','9R0008'),lista().replace('AAAAA1','AAAAA2'),lista().replace('MUESTRA/ANA','MUESTRA/ANA MARÍA')]){
    const b=leerLista(txt);assert.equal(conservar(b,a),0);assert.equal(b.pax[0].hora,0);assert.ok(b.avisos.length);
  }
  const viejoSinAno = {...a, fecha:''};
  assert.equal(conservar(leerLista(lista()),viejoSinAno),0);
  const incoherente = {...a, fechaISO:'2026-01-01'}; assert.equal(conservar(leerLista(lista()),incoherente),0);
  const legacy = {...a}; delete legacy.fechaISO; assert.equal(conservar(leerLista(lista()),legacy),1);
});
test('homónimos con misma reserva y trayecto son filas separadas pero no reciben marcas automáticamente', () => {
  const repetida = lista(uno+uno.replace(' 1 ',' 2 '),2);
  for (const [origen,destino] of [[repetida,repetida],[lista(),repetida],[repetida,lista()]]) {
    const a=leerLista(origen),b=leerLista(destino);assert.equal(a.valida,true);assert.equal(b.valida,true);
    a.pax[0].hora=44;assert.equal(conservar(b,a),0);assert.ok(b.pax.every(p=>p.hora===0));
    assert.ok(aviso(b,/sin coincidencia única/));
  }
  const separadas=lista(uno+uno.replace(' 1 ',' 2 ').replace('AAAAA1','BBBBB2'),2);
  const a=leerLista(separadas),b=leerLista(separadas);a.pax[1].hora=88;
  assert.equal(conservar(b,a),1);assert.deepEqual(b.pax.map(p=>p.hora),[0,88]);
});
test('cambios de ruta ilegibles y filas con nombre incompleto no reciben marcas', () => {
  const txt=base+uno+' LP-EOH\n'+dos+' TTL LPZ-EOH ABS = 2';
  const v=leerLista(txt);assert.equal(v.pax[1].ruta,'');assert.ok(aviso(v,/sin trayecto/));
  const sinNombre=lista(uno.replace('/ANA','/')); const a=leerLista(sinNombre), b=leerLista(sinNombre);
  assert.ok(aviso(a,/sin nombre completo/));a.pax[0].hora=333;assert.equal(conservar(b,a),0);
});
