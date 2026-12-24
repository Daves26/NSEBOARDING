// PostgreSQL aislado en memoria. La estructura previa es una fixture sin registros reales.
import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();await db.waitReady; await db.exec("set timezone='UTC';");
const schema=fs.readFileSync(new URL('./baseline-fixture.sql',import.meta.url),'utf8');
await db.exec(schema);
function pax(n){return {n,clase:'V',reserva:'QAQAQ'+n,nombre:'PRUEBA MIGRACION/'+n,nota:'',ruta:'LPZ-EOH',hora:0}}
const lista={aerolinea:'9R',vuelo:'8848',fecha:'24DEC26',fechaISO:'2026-12-24',pax:[pax(1),pax(2)],avisos:[],valida:true}
async function rpc(action, session=null, data={}){
 const args={...session&&{id:session.id,pase:session.pase},...data};
 await db.exec('set role anon;');
 try{return (await db.query('select public.nse_vuelo($1,$2::jsonb) as r',[action,JSON.stringify(args)])).rows[0].r;}
 finally{await db.exec('reset role;')}
}
async function create(){const a=await rpc('crear',null,{lista});assert.ok(a.pase && a.id && a.titular);return a;}
async function invite(a){const inv=await rpc('invitar',a);assert.ok(inv.codigo);const b=await rpc('unir',null,{codigo:inv.codigo});assert.ok(b.pase && b.id===a.id && !b.titular);return {b,inv};}
function eqError(res, code){assert.equal(res.error,code)}
const oldA=await create(),{b:oldB}=await invite(oldA);
const migration=fs.readFileSync(new URL('../../supabase/migrations/20261224144000_invitados_medianoche.sql',import.meta.url),'utf8');
await db.exec(migration);
await db.exec(fs.readFileSync(new URL('../../supabase/migrations/20261224214320_actualizar_pasajeros.sql',import.meta.url),'utf8'));
const helper=(await db.query(`select nse.limite_invitado('2026-12-24 04:59:59+00','2026-12-26 05:00+00') as before, nse.limite_invitado('2026-12-24 05:00:00+00','2026-12-26 05:00+00') as after, nse.limite_invitado('2026-12-24 18:00+00','2026-12-24 20:00+00') as early`)).rows[0];
assert.equal(helper.before.toISOString(),'2026-12-24T05:00:00.000Z');
assert.equal(helper.after.toISOString(),'2026-12-25T05:00:00.000Z');
assert.equal(helper.early.toISOString(),'2026-12-24T20:00:00.000Z');
console.log('PASS UTC boundary + flight earlier expiry');
const oldRecovered=await rpc('abrir',oldB);assert.equal(oldRecovered.id,oldA.id);assert.ok(oldRecovered.acceso_hasta && oldRecovered.vence===oldRecovered.acceso_hasta);
const ownerRecovered=await rpc('abrir',oldA);assert.equal(ownerRecovered.vence,oldA.vence);assert.equal(ownerRecovered.acceso_hasta,null);
console.log('PASS existing guest migrated + owner unchanged');
const a=await create(),{b,inv}=await invite(a);assert.ok(b.acceso_hasta && b.vence===b.acceso_hasta);assert.ok(Date.parse(b.vence)<=Date.parse(a.vence));assert.equal(b.vence.slice(11,19),'05:00:00');
eqError(await rpc('unir',null,{codigo:inv.codigo}),'invitacion');
eqError(await rpc('invitar',b),'permiso');eqError(await rpc('cerrar',b,{revision:b.revision}),'permiso');
let reopened=await rpc('abrir',b);assert.equal(reopened.vence,b.vence);assert.deepEqual(reopened.horas,[0,0]);
let marked=await rpc('marcar',b,{indice:0,hora:100,version:reopened.versiones[0]});assert.deepEqual(marked.horas,[100,0]);
let owner=await rpc('leer',a,{revision:a.revision});assert.deepEqual(owner.horas,[100,0]);
console.log('PASS single-use QR, server recovery, guest permissions and sync');
eqError(await rpc('abrir',{id:oldA.id,pase:b.pase}),'terminado');
await db.query("update nse.pases_invitados set hasta=clock_timestamp()-interval '1 millisecond' where vuelo_id=$1",[a.id]);
for(const action of ['abrir','leer','marcar','invitar','cerrar'])eqError(await rpc(action,b,{revision:1,indice:0,hora:0,version:1}),'terminado');
assert.equal((await rpc('abrir',a)).id,a.id);
const newGuest=(await invite(a)).b;assert.ok(newGuest.pase!==b.pase);
const remaining=(await db.query('select count(*)::int n from nse.pases_invitados where vuelo_id=$1',[a.id])).rows[0].n;assert.equal(remaining,1);
console.log('PASS expired pass denied all access, freed slot, organizer unaffected');
let current=await rpc('abrir',a);assert.equal((await rpc('cerrar',a,{revision:current.revision})).cerrado,true);eqError(await rpc('abrir',newGuest),'terminado');
assert.equal((await db.query('select count(*)::int n from nse.pases_invitados where vuelo_id=$1',[a.id])).rows[0].n,0);
console.log('PASS end-flight cascade and access revocation');
await db.exec('set role anon');let denied=false;try{await db.query('select * from nse.pases_invitados')}catch{denied=true};await db.exec('reset role');assert.ok(denied);console.log('PASS anon cannot read invite hashes');

// Actualización compartida, ejecutada como anon mediante el mismo RPC público.
const plc = (...pax) => ({...lista,origen:'LPZ',paxs:pax.length,ilegibles:0,
  pax:pax.map(p => ({web:false,silla:'1A',...p}))});
const inicial = plc(pax(1),pax(2),pax(3));
const t=await rpc('crear',null,{lista:inicial}), g=(await invite(t)).b;
assert.deepEqual(t.ids,g.ids);assert.equal(new Set(t.ids).size,3);
const siguiente=plc({...pax(2),silla:'3C'},pax(4),pax(3));
const datos={lista:siguiente,edicion:0,confirmadas:[]};
eqError(await rpc('actualizar',g,datos),'permiso');
for (const cambio of [{vuelo:'9999'},{fechaISO:'2027-01-01'},{paxs:4},{ilegibles:1},
    plc({...pax(1),ruta:'BOG-EOH'}),plc(pax(1),pax(1)),plc({...pax(2),hora:123})]) {
  eqError(await rpc('actualizar',t,{...datos,lista:{...siguiente,...cambio}}),'lista');
}
const pendienteQR=await rpc('invitar',t);
const marcar=(aceptacion,hora,version=0,edicion=0)=>rpc('marcar',g,{indice:1,aceptacion,hora,version,edicion});
await marcar(t.ids[1],1234);
const nuevo=await rpc('actualizar',t,datos);
assert.equal(nuevo.edicion,1,JSON.stringify(nuevo));
assert.equal(nuevo.id,t.id);assert.equal(nuevo.vence,t.vence);
assert.deepEqual(nuevo.horas,[1234,0,0]);assert.deepEqual(nuevo.versiones,[1,0,0]);
assert.equal(nuevo.ids[0],t.ids[1]);assert.equal(nuevo.ids[2],t.ids[2]);
assert.ok(!t.ids.includes(nuevo.ids[1]));
assert.equal((await rpc('unir',null,{codigo:pendienteQR.codigo})).edicion,1);
eqError(await rpc('actualizar',t,datos),'cambio');
const lectura=await rpc('leer',g,{edicion:0,revision:nuevo.revision});
assert.deepEqual(lectura.lista,siguiente);assert.deepEqual(lectura.ids,nuevo.ids);
assert.equal(lectura.vence,g.vence);assert.equal(lectura.bajas,undefined);
const sondeo=await rpc('leer',g,{edicion:1,revision:nuevo.revision});
assert.equal(sondeo.lista,undefined);assert.equal(sondeo.horas,undefined);
console.log('PASS solo titular, validación, cambio de asiento, marcas concurrentes, mismo QR y vencimiento');

eqError(await rpc('marcar',g,{indice:1,hora:45,version:0}),'cliente');
const fuera=await marcar(t.ids[0],777);
assert.ok(fuera.conflicto && fuera.retirada);assert.deepEqual(fuera.horas,[1234,0,0]);
const offline=await marcar(t.ids[2],789);
assert.deepEqual(offline.horas,[1234,0,789]);assert.deepEqual(offline.ids,nuevo.ids);
const conNuevoORD=plc(pax(4),{...pax(2),n:7},pax(3));
const retiro={lista:conNuevoORD,edicion:1,confirmadas:[]};
eqError(await rpc('actualizar',t,retiro),'cambio');
const aceptado=await rpc('actualizar',t,{...retiro,confirmadas:[t.ids[1]]});
assert.deepEqual(aceptado.horas,[0,0,789]);assert.equal(aceptado.bajas[0].hora,1234);
assert.notEqual(aceptado.ids[1],t.ids[1]);
assert.equal((await rpc('abrir',t)).bajas[0].n,2);
assert.equal((await rpc('abrir',g)).bajas,undefined);
assert.ok((await marcar(t.ids[1],222,1,1)).retirada);
assert.deepEqual((await marcar(t.ids[2],0,1,1)).horas,[0,0,0]);
console.log('PASS protección de pendientes, revisión de bajas, archivo titular y nueva aceptación');
const vacio=await rpc('actualizar',t,{lista:plc(),edicion:2,confirmadas:[]});
assert.deepEqual(vacio.horas,[]);assert.deepEqual(vacio.ids,[]);
const regreso=await rpc('actualizar',t,{lista:inicial,edicion:3,confirmadas:[]});
assert.deepEqual(regreso.horas,[0,0,0]);assert.ok(regreso.ids.every(id=>!t.ids.includes(id)));
console.log('PASS último pasajero retirado y nuevas altas en el mismo vuelo');
await db.close();
