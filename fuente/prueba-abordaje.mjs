import {readFileSync} from 'fs';import assert from 'assert';import {bcbp} from './simulador.mjs';
const M=new Function(['bcbp.js','abordaje.js'].map(f=>readFileSync(f,'utf8')).join('\n')+';return{leerLista,cotejar,conservar,interpretar}')();
// Pasajeros inventados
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
const v=M.leerLista(LISTA);assert.deepEqual([v.aerolinea,v.vuelo,v.dia,v.pax.length,v.avisos],['9R','8840',357,6,[]]);assert.equal(v.pax[1].nota,'CHD');assert.equal(v.pax[1].nombre,'FICTICIO/ANA');
const p=o=>M.cotejar(v,M.interpretar(bcbp({de:'LPZ',a:'EOH',vuelo:'8840',dia:'357',...o})));const es=(o,t,n)=>{const r=p(o);assert.equal(r.tipo,t,JSON.stringify([o,r]));if(n)assert.equal(r.pax.n,n)};
es({nombre:'PRUEBA EJEMPLO/CARLOS ALBERTO',pnr:'AAAAA1'},'ok',1);es({nombre:'FICTICIO/ANA',pnr:'BBBBB2'},'ok',2);es({nombre:'FICTICIO/ANA MARIA',pnr:'BBBBB2'},'ok',3);es({nombre:'INVENTADA/ROSA MRS',pnr:'BBBBB2'},'ok',4);
es({nombre:'INVENTADA/ROSA ELENA',pnr:'BBBBB2'},'ok',4);es({nombre:'DE LA MUESTRA LARGA/JUAN CAMILO',pnr:'CCCCC3'},'duda');es({nombre:'INVENTADA/ROSA',pnr:'ZZZZZ9'},'duda');es({nombre:'OTRO/PEDRO',pnr:'BBBBB2'},'duda');
es({nombre:'OTRO/PEDRO',pnr:'ZZZZZ9'},'nolista');es({nombre:'INVENTADA/ROSA',pnr:'BBBBB2',vuelo:'8841'},'otrovuelo');es({nombre:'INVENTADA/ROSA',pnr:'BBBBB2',vuelo:'08840'},'ok',4);es({nombre:'INVENTADA/ROSA',pnr:'BBBBB2',dia:'356'},'otrafecha');es({nombre:'INVENTADA/ROSA',pnr:'BBBBB2',de:'EOH',a:'LPZ'},'otraruta');
v.pax[3].hora=1;es({nombre:'INVENTADA/ROSA',pnr:'BBBBB2'},'repetido',4);assert.equal(M.cotejar(v,null).tipo,'nopase');
const w=M.leerLista(LISTA);assert.equal(M.conservar(w,v),1);assert.equal(w.pax[3].hora,1);
assert.equal(M.leerLista(LISTA.replace(/^ +5 .*\n/m,'')).avisos.length,1);assert.equal(M.leerLista('hola').valida,false);
assert.equal(M.leerLista(LISTA.replace(/ {2,}/g,' ')).pax.length,6);console.log('Abordaje correcto');
