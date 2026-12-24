// Servidor de pruebas aislado en localhost, con PostgreSQL en memoria y sin credenciales reales.
import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs';
import http from 'node:http';
const db=new PGlite();await db.waitReady;
const schema=fs.readFileSync(new URL('./baseline-fixture.sql',import.meta.url),'utf8');
const migration=fs.readFileSync(new URL('../../supabase/migrations/20261224144000_invitados_medianoche.sql',import.meta.url),'utf8');
await db.exec(schema);await db.exec(migration);
await db.exec(fs.readFileSync(new URL('../../supabase/migrations/20261224214320_actualizar_pasajeros.sql',import.meta.url),'utf8'));
const html=fs.readFileSync(new URL('../../public/index.html',import.meta.url),'utf8');
const server=http.createServer(async(req,res)=>{
 try{
 if(req.url==='/'){const body=html.replace(/const SERVIDOR = \{[^\n]+\};/, 'const SERVIDOR = '+JSON.stringify({url:'http://127.0.0.1:'+server.address().port,clave:'ficticia'})+';');res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(body);}
 if(req.url==='/rest/v1/rpc/nse_vuelo' && req.method==='POST'){
 let input='';for await (const c of req)input+=c;
 const {accion,datos}=JSON.parse(input);
 const r=await db.query('select public.nse_vuelo($1,$2::jsonb) as r',[accion,JSON.stringify(datos)]);
 res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify(r.rows[0].r));
 }
 res.writeHead(404);res.end();
 }catch(e){console.error('RPC error',e.message);res.writeHead(500);res.end('error');}
});
server.listen(0,'127.0.0.1',()=>console.log(server.address().port));
process.on('SIGTERM',async()=>{server.close();await db.close();process.exit(0)});
