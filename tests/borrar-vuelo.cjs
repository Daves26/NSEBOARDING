// Prueba con Chromium y PostgreSQL (PGlite) aislado; no usa datos reales ni producción.
const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const CAB=fs.readFileSync(path.join(__dirname,'../fuente/muestra-passengers-checked.txt'),'utf8').split(/\r?\n/).find(l=>l.includes('ORD')&&l.includes('NAT'));
const CLAVES=['ORD','NAME','SEAT','BK','OFF','CODE','CS','GS','NR','BOARD','G','NAT'];
const C=(()=>{const out=[];let desde=0;for(const k of CLAVES){const i=CAB.indexOf(k,desde);out.push(i);desde=i+k.length;}return out;})();
function fila(ord,nombre,silla,bk,off,code){
 const buf=Array.from({length:Math.max(CAB.length,C[11]+3)},()=>' ');
 const put=(i,s)=>{for(let k=0;k<s.length;k++)buf[i+k]=s[k];};
 [ord,nombre,silla,bk,off,code,'','','','','','COL'].forEach((s,i)=>put(C[i],s));
 return buf.join('').trimEnd();
}
const server=spawn(process.execPath,[path.join(__dirname,'supabase','servidor-ensayo.mjs')],{stdio:['ignore','pipe','inherit']});
const portPromise=new Promise((resolve,reject)=>{
  server.once('error',reject);server.once('exit',code=>reject(new Error('Servidor '+code)));
  server.stdout.once('data',b=>resolve(String(b).trim()));
});
const fixture=(flight='8840')=>['** PASSENGERS CHECKED **','FLT: '+flight+' BRD: LPZ THU 24DEC26','STATUS CHECK IN: OPEN   BOARDING: OPEN   PAXS: 2',CAB,fila('001w','PRUEBA BORRADO/UNO','1A','V','EOH','QAQAQ1'),fila('002.','PRUEBA BORRADO/DOS','1B','V','EOH','QAQAQ2')].join('\n');
const expect=(test,msg)=>assert.ok(test,msg);
(async()=>{
 let b;
 try{
 const port=await portPromise;assert.match(port,/^\d+$/);
 const url='http://127.0.0.1:'+port+'/';
 const exe=process.argv[2];
 b=await chromium.launch({headless:true,...(exe?{executablePath:exe}:{}),args:['--no-sandbox','--disable-gpu']});
 const errors=[];
 async function ctx(timezone='Asia/Tokyo'){
   const c=await b.newContext({timezoneId:timezone,viewport:{width:390,height:844},serviceWorkers:'block'});
   await c.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
   c.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
   return c;
 }
 async function importList(p,flight){
   await p.goto(url);await p.locator('#textoLista').fill(fixture(flight));await p.locator('#usarLista').click();
   if(await p.locator('#confirmacion').isVisible())await p.locator('#confirmarSi').click();
   await p.locator('#tablero').waitFor({state:'visible'});
 }
 async function openDelete(p){
   if(!await p.locator('#opciones').evaluate(x=>x.open))await p.locator('#abrirOpciones').click();
   await p.locator('#cerrarVuelo').click();
   await p.locator('#confirmarFecha').waitFor({state:'visible'});
   return (await p.locator('#confirmarFechaEtiqueta').textContent()).match(/\d{8}/)[0];
 }
 async function enterDate(p,date){
   await p.locator('#confirmarFecha').fill(date);
   expect(await p.locator('#confirmarSi').isEnabled(),'fecha correcta debe habilitar');
 }
 async function share(p){
   if(!await p.locator('#opciones').evaluate(x=>x.open))await p.locator('#abrirOpciones').click();
   await p.locator('#compartir').click();
   const response=p.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/rpc/nse_vuelo')&&r.request().postDataJSON().accion==='invitar');
   await p.locator('#aceptarNube').click();
   const data=await (await response).json();assert.ok(data.codigo);
   await p.locator('#cancelarNube').click();
   return data.codigo;
 }
 const local=await ctx(),lp=await local.newPage();
 await importList(lp,'8840');
 const bogota=new Date(Date.now()-5*3600000);
 const midnight=Date.UTC(bogota.getUTCFullYear(),bogota.getUTCMonth(),bogota.getUTCDate()+1,5);
 const fecha=d=>new Intl.DateTimeFormat('en-GB',{timeZone:'America/Bogota',day:'2-digit',month:'2-digit',year:'numeric'}).format(d).replaceAll('/','');
 const anterior=fecha(midnight-1000),siguiente=fecha(midnight);
 await lp.clock.setFixedTime(new Date(midnight-1000));
 let date=await openDelete(lp);assert.equal(date,anterior);
 expect(await lp.locator('#confirmarSi').isDisabled(),'sin fecha bloqueado');
 await lp.locator('#confirmarFecha').fill('99999999');expect(await lp.locator('#confirmarSi').isDisabled(),'fecha errónea bloqueada');
 await lp.keyboard.press('Escape');expect(await lp.locator('#tablero').isVisible(),'Escape no borra');
 date=await openDelete(lp);assert.equal(await lp.locator('#confirmarFecha').inputValue(),'');
 await enterDate(lp,date);
 await lp.clock.setFixedTime(new Date(midnight));
 await lp.locator('#confirmarSi').click();expect(await lp.locator('#confirmarSi').isDisabled(),'medianoche invalida fecha anterior');
 assert.equal((await lp.locator('#confirmarFechaEtiqueta').textContent()).match(/\d{8}/)[0],siguiente);
 await enterDate(lp,siguiente);await lp.locator('#confirmarSi').click();await lp.locator('#tablero').waitFor({state:'hidden'});
 console.log('PASS local: fecha errónea, Escape, nuevo diálogo, medianoche Colombia, borrado');
 await local.close();
 const owner=await ctx('America/Bogota'),op=await owner.newPage();await importList(op,'8841');const qr=await share(op);
 const guest=await ctx(),gp=await guest.newPage();await gp.goto(url+'#nse='+qr);await gp.locator('#aceptarNube').click();await gp.locator('#tablero').waitFor({state:'visible'});
 await gp.locator('#abrirOpciones').click();expect(await gp.locator('#cerrarVuelo').isHidden(),'invitado no tiene Borrar vuelo');expect(await gp.locator('#terminarNube').isHidden(),'invitado no tiene Finalizar');
 // Incluso un click programático en la acción oculta no puede abrir el diálogo.
 await gp.locator('#cerrarVuelo').evaluate(e=>e.click());expect(await gp.locator('#confirmacion').isHidden(),'click programático del invitado bloqueado');
 await gp.locator('#abrirOpciones').click();
 const other=await ctx(),ot=await other.newPage();await importList(ot,'8842');await share(ot);
 date=await openDelete(op);expect(await op.locator('#confirmarSi').isDisabled(),'titular necesita fecha');
 expect((await op.locator('#confirmarTexto').textContent()).includes('QR'),'aviso de QR');
 await op.locator('#confirmarFecha').fill('00000000');expect(await op.locator('#confirmarSi').isDisabled(),'fecha incorrecta');
 await op.locator('#confirmarNo').click();expect(await op.locator('#tablero').isVisible(),'cancelación conserva vuelo');
 date=await openDelete(op);await enterDate(op,date);await op.locator('#confirmarSi').click();
 await op.locator('#tablero').waitFor({state:'hidden',timeout:10000});
 await gp.locator('#tablero').waitFor({state:'hidden',timeout:15000});
 expect(await ot.locator('#tablero').isVisible(),'otro vuelo independiente intacto');
 await ot.locator('#abrirOpciones').click();await ot.locator('#terminarNube').click();
 expect(await ot.locator('#confirmarFechaBloque').isHidden(),'finalizar normal no pide fecha');
 await ot.locator('#confirmarNo').click();
 assert.deepEqual(errors,[]);
 console.log('PASS compartido: titular, invitado, fecha, cancelación, revocación QR, aislamiento, finalizar normal');
 }finally{await b?.close();server.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;server.kill()});

