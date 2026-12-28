#!/usr/bin/env python3
"""Dos navegadores y PostgreSQL en memoria, sin conexiones externas."""
from playwright.sync_api import sync_playwright,expect
from pathlib import Path
import re, tempfile, time, argparse, subprocess, sys
parser=argparse.ArgumentParser()
parser.add_argument('--chromium',help='Ruta opcional del ejecutable Chromium')
chromium=parser.parse_args().chromium
server=Path(__file__).resolve().parent/'servidor-ensayo.mjs'
proc=subprocess.Popen(['node',str(server)],stdout=subprocess.PIPE,text=True)
port=proc.stdout.readline().strip()
if not port.isdigit():
 proc.terminate(); raise RuntimeError('No inició el servidor de ensayo')
URL='http://127.0.0.1:'+port+'/'
CAB=next(l for l in (Path(__file__).resolve().parents[2]/'fuente'/'muestra-passengers-checked.txt').read_text().splitlines() if 'ORD' in l and 'NAT' in l)
def cortes(cab):
 keys=['ORD','NAME','SEAT','BK','OFF','CODE','CS','GS','NR','BOARD','G','NAT'];out=[];desde=0
 for k in keys:
  i=cab.find(k,desde);out.append(i);desde=i+len(k)
 return out
C=cortes(CAB)
def fila(ord,nombre,silla,bk,off,code,nat='COL'):
 buf=[' ']*max(len(CAB),C[11]+len(nat))
 def put(i,s):
  for k,ch in enumerate(s):buf[i+k]=ch
 for i,s in zip(C,[ord,nombre,silla,bk,off,code,'','','','','',nat]):put(i,s)
 return ''.join(buf).rstrip()
def documento(filas,total=None,flt='8840',fecha='24DEC26',brd='LPZ'):
 n=len(filas) if total is None else total
 return f"** PASSENGERS CHECKED **\nFLT: {flt} BRD: {brd} THU {fecha}\nSTATUS CHECK IN: OPEN   BOARDING: OPEN   PAXS: {n}\n{CAB}\n"+'\n'.join(filas)+('\n' if filas else '')
uno,dos=fila('001w','PRUEBA MIGRACION/UNO','1A','V','EOH','QAQAQ1'),fila('002.','PRUEBA MIGRACION/DOS','1B','V','EOH','QAQAQ2')
tres,cuatro=fila('003.','PRUEBA MIGRACION/TRES','3C','B','EOH','QAQAQ3'),fila('004.','PRUEBA MIGRACION/CUATRO','4A','B','EOH','QAQAQ4')
fixture=documento([uno,dos],2)
args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']
try:
 with tempfile.TemporaryDirectory(prefix='nse-agent-local-') as profile,sync_playwright() as p:
  def guard(route):
   return route.continue_() if route.request.url.startswith(URL) else route.abort()
  b=p.chromium.launch(**({'executable_path':chromium} if chromium else {}),headless=True,args=args)
  c=b.new_context(viewport={'width':1280,'height':800});c.route('**/*',guard);o=c.new_page()
  o.goto(URL);o.locator('#textoLista').fill(fixture);o.locator('#usarLista').click()
  if o.locator('#confirmacion').is_visible():o.locator('#confirmarSi').click()
  expect(o.locator('#tablero')).to_be_visible()
  o.locator('#abrirOpciones').click();o.locator('#compartir').click()
  with o.expect_response(lambda r:r.request.method=='POST' and '/rpc/nse_vuelo' in r.url and r.request.post_data_json.get('accion')=='invitar') as ir:
   o.locator('#aceptarNube').click()
  inv=ir.value.json();assert inv['codigo'];expect(o.locator('#qr')).to_be_visible()
  def guest():
   g=p.chromium.launch_persistent_context(profile,**({'executable_path':chromium} if chromium else {}),headless=True,args=args,viewport={'width':390,'height':844},timezone_id='America/Los_Angeles');g.route('**/*',guard);return g
  g=guest();a=g.new_page();a.goto(URL+'#nse='+inv['codigo']);a.locator('#aceptarNube').click();expect(a.locator('#conexion')).to_contain_text('Invitado')
  expect(a.locator('.datos').first).to_have_text('1A · QAQAQ1')
  expect(a.locator('.marca i span').first).to_have_text('1w')
  assert 'PRUEBA MIGRACION' not in a.evaluate('JSON.stringify(localStorage)')
  a.locator('button.marca').first.click();expect(a.locator('#conexion')).to_contain_text('En línea');expect(o.locator('button.marca').first).to_have_attribute('aria-pressed','true',timeout=15000)
  g.close(); print('PASS invitacion y marca usando frontend y PostgreSQL real aislado',flush=True)
  g=guest();a=g.new_page();a.goto(URL);a.get_by_role('button',name='Continuar abordaje · 8840').click();expect(a.locator('button.marca').first).to_have_attribute('aria-pressed','true')
  a.locator('button.marca').first.press('Enter')
  a.locator('#confirmarSi').press('Enter')
  expect(o.locator('button.marca').first).to_have_attribute('aria-pressed','false',timeout=15000)
  expect(o.locator('button.marca').first).to_have_attribute('title', re.compile('asiento 1A'))
  a.locator('button.marca').nth(1).click();expect(a.locator('#conexion')).to_contain_text('En línea');expect(o.locator('button.marca').nth(1)).to_have_attribute('aria-pressed','true',timeout=15000)
  print('PASS cierre del navegador y recuperacion con base SQL real aislada',flush=True)
  o.locator('#cancelarNube').click()
  a.locator('#abrirOpciones').click()
  expect(a.locator('#otraLista')).to_be_hidden()
  a.keyboard.press('Escape')
  def editar():
   o.locator('#abrirOpciones').click()
   o.get_by_role('button',name='Actualizar pasajeros').click()
  def revisar(texto):
   o.locator('#textoLista').fill(texto)
   o.locator('#usarLista').click()
  def actualizar(texto):
   editar();revisar(texto)
   o.locator('#confirmarSi').click()
   expect(o.locator('#tablero')).to_be_visible()
  editar()
  for invalido in [fixture.replace('8840','8841'),fixture.replace('24DEC26','25DEC26'),fixture.replace('LPZ','BOG'),fixture.replace('PAXS: 2','PAXS: 3'),fixture.replace('PAXS: 2','')]:
   revisar(invalido);expect(o.locator('#errorLista')).to_be_visible()
   expect(o.locator('#confirmacion')).to_be_hidden()
  dos_asiento=fila('002.','PRUEBA MIGRACION/DOS','2B','V','EOH','QAQAQ2')
  cambio=documento([dos_asiento,tres],2)
  revisar(cambio)
  expect(o.locator('#confirmarTexto')).to_contain_text('1 nuevo · 1 retirado · 1 cambio de asiento')
  expect(o.locator('#confirmarTexto')).to_contain_text('1 de 1')
  o.keyboard.press('Escape');expect(o.locator('#textoLista')).to_have_value(cambio)
  o.locator('#usarLista').click();o.locator('#confirmarSi').click()
  expect(o.locator('#tablero')).to_be_visible()
  for pg in [o,a]:
   expect(pg.locator('.datos').first).to_have_text('2B · QAQAQ2',timeout=10000)
   expect(pg.locator('.marca').first).to_have_attribute('aria-pressed','true')
   expect(pg.locator('.marca').last).to_have_attribute('aria-pressed','false')
   expect(pg.locator('#estado')).to_contain_text('Listado actualizado')
  print('PASS cambios solo para titular, misma cantidad, otra posición y asiento, conserva abordaje',flush=True)
  g.set_offline(True)
  a.locator('.marca').last.click()
  expect(a.locator('#conexion')).to_contain_text('por sincronizar')
  actualizar(documento([tres,dos_asiento,cuatro],3))
  g.set_offline(False)
  for pg in [a,o]:
   expect(pg.locator('.marca')).to_have_count(3,timeout=15000)
   expect(pg.locator('.marca').first).to_have_attribute('aria-pressed','true',timeout=15000)
   expect(pg.locator('.marca').nth(1)).to_have_attribute('aria-pressed','true')
   expect(pg.locator('.marca').last).to_have_attribute('aria-pressed','false')
   expect(pg.locator('#conexion')).to_contain_text('En línea')
  print('PASS reconexión con marca pendiente tras reordenación y alta',flush=True)
  editar();revisar(documento([tres,cuatro],2))
  expect(o.locator('#confirmarSi')).to_have_text('Revisar retiros')
  o.locator('#confirmarSi').click()
  expect(o.locator('#confirmarTexto')).to_contain_text('ORD 2')
  o.locator('#confirmarSi').click()
  expect(a.locator('.marca')).to_have_count(2,timeout=10000)
  expect(a.locator('.marca').first).to_have_attribute('aria-pressed','true')
  expect(a.locator('.marca').last).to_have_attribute('aria-pressed','false')
  o.reload();expect(o.locator('#conexion')).to_contain_text('Titular')
  o.locator('#abrirOpciones').click()
  with o.expect_download() as descarga: o.locator('#csvVuelo').click()
  csv=descarga.value.path().read_text(encoding='utf-8-sig')
  assert 'Retirado con marca' in csv and 'QAQAQ2' in csv
  assert 'PRUEBA MIGRACION' not in a.evaluate('JSON.stringify(localStorage)')
  print('PASS baja con marca, doble revisión, CSV del titular y recarga',flush=True)
  # Una marca que entra entre la revisión y el envío obliga a revisar la baja.
  editar();revisar(documento([tres],1))
  expect(o.locator('#confirmarSi')).to_have_text('Actualizar para todos')
  a.locator('.marca').last.click()
  expect(a.locator('#conexion')).to_contain_text('En línea')
  o.locator('#confirmarSi').click()
  expect(o.locator('#errorLista')).to_contain_text('Revisa de nuevo')
  expect(a.locator('.marca')).to_have_count(2)
  o.locator('#cancelarLista').click()
  expect(o.locator('.marca').last).to_have_attribute('aria-pressed','true')
  print('PASS una baja marcada durante la revisión requiere una nueva confirmación',flush=True)
  editar();revisar(documento([],0))
  o.locator('#confirmarSi').click();o.locator('#confirmarSi').click()
  expect(a.locator('.nadie')).to_contain_text('no hay pasajeros',timeout=10000)
  actualizar(fixture)
  expect(a.locator('.marca')).to_have_count(2,timeout=10000)
  expect(a.locator('.marca[aria-pressed=true]')).to_have_count(0)
  print('PASS lista vacía explícita y reanudación sin otro QR',flush=True)
  g.set_offline(True)
  a.locator('.marca').first.click()
  expect(a.locator('#conexion')).to_contain_text('por sincronizar')
  actualizar(cambio)
  g.set_offline(False)
  expect(a.locator('#estado')).to_contain_text('No se aplicó la marca del ORD 1',timeout=15000)
  expect(a.locator('.datos').first).to_have_text('2B · QAQAQ2')
  expect(a.locator('.marca[aria-pressed=true]')).to_have_count(0)
  expect(o.locator('.marca[aria-pressed=true]')).to_have_count(0)
  print('PASS aviso por marca sin conexión de un ORD retirado, sin traslado a otra fila',flush=True)
  o.locator('#abrirOpciones').click();o.locator('#terminarNube').click();o.locator('#confirmarSi').click();expect(o.locator('#estado')).to_contain_text('eliminado de la base de datos');expect(a.locator('#carga')).to_be_visible(timeout=15000)
  assert not a.evaluate("Object.keys(localStorage).filter(k=>k.includes(':invitado:'))")
  print('PASS titular finaliza y permiso persistente desaparece',flush=True)
  g.close();b.close()
finally:
 proc.terminate()
 try: proc.wait(timeout=5)
 except subprocess.TimeoutExpired: proc.kill();proc.wait()
