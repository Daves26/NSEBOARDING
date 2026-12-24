#!/usr/bin/env python3
"""Prueba el HTML real en Chromium. Toda la red se intercepta; ningún dato llega a Supabase."""
from pathlib import Path
from datetime import datetime, timezone, timedelta
import argparse, copy, json, tempfile, time
from playwright.sync_api import sync_playwright, expect

URL='https://ensayo.invalid/'
RPC='/rest/v1/rpc/nse_vuelo'
html=Path(__file__).resolve().parents[1].joinpath('public/index.html').read_bytes()
dia=datetime.now(timezone(timedelta(hours=-5)))
medianoche=(dia+timedelta(days=1)).replace(hour=0,minute=0,second=0,microsecond=0).astimezone(timezone.utc)
iso=lambda d: d.isoformat()
fixture={'aerolinea':'ZZ','vuelo':'9900','fecha':'01JAN27','fechaISO':'2027-01-01','dia':1,'avisos':[],'valida':True,'pax':[
    {'n':i,'nombre':'FICTICIO/'+n,'clase':'V','reserva':'TEST0'+str(i),'hora':0,'nota':'','ruta':'AAA-BBB'} for i,n in [(1,'UNO'),(2,'DOS')]]}
fid='e4b6d104-a12e-4f52-9a7a-23b23278d664'; guest='guest-token-ficticio'; owner='owner-token-ficticio'
class Backend:
    def __init__(self, flight_id=fid, number='9900',code='INVITACION-PRUEBA'):
        self.id=flight_id; self.number=number; self.code=code
        self.used=False; self.closed=False; self.off=False; self.sent=[]; self.versions=[0,0]; self.horas=[0,0]; self.until=medianoche
    def rpc(self,req):
        a=req['accion']; d=req['datos'];self.sent.append(a)
        if self.closed:return {'error':'terminado'}
        titular=d.get('pase')==owner
        r={'revision':sum(self.versions),'conflicto':False,'qr':False}
        if a=='unir':
            if self.used or d.get('codigo')!=self.code:return {'error':'invitacion'}
            self.used=True;r['pase']=guest
        elif d.get('id')!=self.id or d.get('pase') not in [guest,owner]:return {'error':'terminado'}
        if a in ('unir','abrir'):
            r.update(id=self.id,titular=titular,vence=iso(self.until if not titular else self.until+timedelta(days=1)),acceso_hasta=None if titular else iso(self.until),lista=copy.deepcopy(fixture))
        if 'lista' in r:r['lista']['vuelo']=self.number
        if a=='marcar':
            i=d['indice']; v=d['version']; h=d['hora']
            if bool(h)!=bool(self.horas[i]):
                if v==self.versions[i]:self.versions[i]+=1;self.horas[i]=h
                else:r['conflicto']=True
        if a!='leer' or d.get('revision')!=sum(self.versions):r.update(horas=self.horas[:],versiones=self.versions[:])
        r['revision']=sum(self.versions);return r
    def route(self,route):
        if route.request.url==URL: return route.fulfill(status=200,content_type='text/html; charset=utf-8',body=html)
        if route.request.url.endswith(RPC):
            if self.off:return route.abort('internetdisconnected')
            hdr={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST,OPTIONS','Access-Control-Allow-Headers':'*'}
            if route.request.method=='OPTIONS':return route.fulfill(status=204,headers=hdr)
            return route.fulfill(status=200,headers=hdr,content_type='application/json',body=json.dumps(self.rpc(route.request.post_data_json)))
        return route.abort()

def run(chromium):
 with tempfile.TemporaryDirectory(prefix='nse-perfil-ficticio-') as profile,sync_playwright() as p:
    backend=Backend(); otro=Backend('39f294ad-5695-4773-b7a2-635ae3df7b2d','9901','OTRO-QR'); errors=[]
    def routear(route):
        if route.request.url.endswith(RPC) and route.request.method=='POST':
            d=route.request.post_data_json['datos']
            if d.get('codigo')==otro.code or d.get('id')==otro.id:return otro.route(route)
        return backend.route(route)
    def context():
        ctx=p.chromium.launch_persistent_context(profile,**({'executable_path':chromium} if chromium else {}),
            args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'],headless=True,viewport={'width':390,'height':844},timezone_id='Asia/Tokyo',service_workers='block')
        ctx.route('**/*',routear)
        ctx.on('page',lambda page:page.on('pageerror',lambda err:errors.append(str(err))))
        return ctx
    def new(ctx,fragment=''):
        pg=ctx.new_page();pg.goto(URL+fragment);return pg
    def resume(pg):
        pg.get_by_role('button',name='Continuar abordaje · ZZ9900').click()
        expect(pg.locator('#tablero')).to_be_visible()
    def grants(pg):return pg.evaluate("Object.keys(localStorage).filter(k=>k.includes(':invitado:'))")
    def marks(pg):return pg.evaluate("Object.keys(localStorage).filter(k=>k.includes(':pendiente:'))")
    def join(pg):
        pg.locator('#aceptarNube').click();expect(pg.locator('#tablero')).to_be_visible();expect(pg.locator('#conexion')).to_contain_text('Invitado')
    ctx=context(); a=new(ctx,'#nse=INVITACION-PRUEBA'); join(a); assert len(grants(a))==1
    assert 'FICTICIO' not in a.evaluate('JSON.stringify(localStorage)')
    assert 'TEST01' not in a.evaluate('JSON.stringify(localStorage)')
    assert a.evaluate('JSON.stringify(sessionStorage)')=='{}'
    print('PASS invitación única; sin roster, reservas ni pase titular persistido',flush=True)
    backend.off=True; a.locator('.marca').first.click();expect(a.locator('#conexion')).to_contain_text('por sincronizar')
    assert len(marks(a))==1; ctx.close()
    ctx=context(); a=new(ctx);a.get_by_role('button',name='Continuar abordaje · ZZ9900').click()
    expect(a.locator('#errorNube')).to_be_visible();expect(a.locator('#tablero')).to_be_hidden();assert len(grants(a))==1
    a.locator('#cancelarNube').click();assert len(grants(a))==1 and len(marks(a))==1
    backend.off=False;resume(a)
    expect(a.locator('#conexion')).to_contain_text('En línea');expect(a.locator('.marca').first).to_have_attribute('aria-pressed','true')
    assert backend.horas[0]>0 and not marks(a) and backend.sent.count('unir')==1
    print('PASS cierre REAL del proceso y reapertura del perfil; recuperar y reenviar marca offline',flush=True)
    b=new(ctx);resume(b);backend.off=True
    a.locator('.marca').nth(1).click();expect(a.locator('#conexion')).to_contain_text('por sincronizar')
    assert len(marks(a))==1
    backend.off=False;b.reload();resume(b)
    expect(b.locator('.marca').nth(1)).to_have_attribute('aria-pressed','true');expect(b.locator('#conexion')).to_contain_text('En línea')
    assert backend.horas[1]>0 and not marks(b)
    print('PASS segunda pestaña recupera marcas pendientes sin borrar las de otra',flush=True)
    b.locator('#abrirOpciones').click();b.locator('#salirNube').click();b.locator('#confirmarSi').click()
    expect(a.locator('#tablero')).to_be_hidden();expect(b.locator('#tablero')).to_be_hidden();assert not grants(a)
    print('PASS salida explícita olvida el permiso en todas las pestañas',flush=True)
    backend.used=False; a.goto(URL+'#nse=INVITACION-PRUEBA');join(a);a.close()
    b.goto(URL);backend.closed=True;b.get_by_role('button',name='Continuar abordaje · ZZ9900').click()
    expect(b.locator('#estado')).to_contain_text('terminó');assert not grants(b);expect(b.locator('#tablero')).to_be_hidden()
    print('PASS vuelo finalizado por el titular no puede recuperarse',flush=True)
    backend.closed=False;backend.used=False
    a=new(ctx); a.clock.install(time=medianoche-timedelta(seconds=2))
    backend.until=medianoche
    a.goto(URL+'#nse=INVITACION-PRUEBA');join(a);a.clock.fast_forward(2100)
    expect(a.locator('#tablero')).to_be_hidden();assert not grants(a)
    print('PASS medianoche colombiana con dispositivo configurado en Tokio',flush=True)
    ctx.close();ctx=context()
    backend.used=False; b=ctx.new_page()
    b.add_init_script("""const guardar=Storage.prototype.setItem; Storage.prototype.setItem=function(k,v){if(this===localStorage) throw Error('bloqueado');return guardar.call(this,k,v)}""")
    b.goto(URL+'#nse=INVITACION-PRUEBA');b.locator('#aceptarNube').click();expect(b.locator('#errorNube')).to_contain_text('guardar');assert not backend.used
    print('PASS almacenamiento bloqueado antes de consumir QR',flush=True)
    b.close()
    backend.until=medianoche; backend.horas=[0,0]; backend.versions=[0,0]
    a=ctx.new_page(); a.goto(URL+'#nse=INVITACION-PRUEBA');join(a);a.close()
    b=ctx.new_page(); b.goto(URL+'#nse=OTRO-QR');join(b);b.reload()
    expect(b.get_by_role('button',name='Continuar abordaje · ZZ9900')).to_be_visible()
    expect(b.get_by_role('button',name='Continuar abordaje · ZZ9901')).to_be_visible()
    b.get_by_role('button',name='Olvidar acceso · ZZ9901').click();b.locator('#confirmarSi').click()
    expect(b.get_by_role('button',name='Continuar abordaje · ZZ9901')).to_have_count(0);resume(b)
    print('PASS recarga, dos permisos independientes y olvido selectivo',flush=True)
    backend.off=True;b.locator('.marca').first.click()
    if b.locator('#confirmacion').is_visible(): b.locator('#confirmarSi').click()
    expect(b.locator('#conexion')).to_contain_text('por sincronizar')
    b.close()
    c=ctx.new_page();c.clock.install(time=medianoche+timedelta(seconds=1));c.goto(URL)
    expect(c.locator('#estado')).to_contain_text('pendientes sin confirmar');assert not grants(c) and not marks(c)
    print('PASS apertura tras vencimiento: aviso de pendientes no confirmados, sin datos vencidos',flush=True)
    ctx.close();ctx=context();backend.off=False
    c=new(ctx);c.evaluate("([id,pase,vence])=>sessionStorage.setItem('nse-pase-https://whoudzghaakidohmhydd.supabase.co',JSON.stringify({id,pase,vence,cola:[]}))",[fid,owner,(medianoche.timestamp()+86400)*1000])
    c.reload();expect(c.locator('#conexion')).to_contain_text('Titular');assert not grants(c)
    print('PASS titular previo permanece en sessionStorage; sin permiso persistente',flush=True)
    assert not errors,errors
    ctx.close()
if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('--chromium');run(parser.parse_args().chromium)
