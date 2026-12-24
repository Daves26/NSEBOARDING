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
await db.close();
