#!/usr/bin/env python3
"""Dos navegadores y PostgreSQL en memoria, sin conexiones externas."""
from playwright.sync_api import sync_playwright,expect
from pathlib import Path
import tempfile, time, argparse, subprocess, sys
parser=argparse.ArgumentParser()
parser.add_argument('--chromium',help='Ruta opcional del ejecutable Chromium')
chromium=parser.parse_args().chromium
server=Path(__file__).resolve().parent/'servidor-ensayo.mjs'
proc=subprocess.Popen(['node',str(server)],stdout=subprocess.PIPE,text=True)
port=proc.stdout.readline().strip()
if not port.isdigit():
 proc.terminate(); raise RuntimeError('No inició el servidor de ensayo')
URL='http://127.0.0.1:'+port+'/'
fixture="""LD8840
FLT:9R8840 ALL      THU 24DEC26   0D
 LPZ-EOH
    1   V  QAQAQ1 HK ET   PRUEBA MIGRACION/UNO....................
    2   V  QAQAQ2 HK ET   PRUEBA MIGRACION/DOS....................
                                    TTL LPZ-EOH  ABS =   2"""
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
  assert 'PRUEBA MIGRACION' not in a.evaluate('JSON.stringify(localStorage)')
  a.locator('button.marca').first.click();expect(a.locator('#conexion')).to_contain_text('En línea');expect(o.locator('button.marca').first).to_have_attribute('aria-pressed','true',timeout=15000)
  g.close(); print('PASS invitacion y marca usando frontend y PostgreSQL real aislado',flush=True)
  g=guest();a=g.new_page();a.goto(URL);a.get_by_role('button',name='Continuar abordaje · 9R8840').click();expect(a.locator('button.marca').first).to_have_attribute('aria-pressed','true')
  a.locator('button.marca').nth(1).click();expect(a.locator('#conexion')).to_contain_text('En línea');expect(o.locator('button.marca').nth(1)).to_have_attribute('aria-pressed','true',timeout=15000)
  print('PASS cierre del navegador y recuperacion con base SQL real aislada',flush=True)
  o.locator('#cancelarNube').click();o.locator('#abrirOpciones').click();o.locator('#terminarNube').click();o.locator('#confirmarSi').click();expect(o.locator('#estado')).to_contain_text('eliminado de la base de datos');expect(a.locator('#carga')).to_be_visible(timeout=15000)
  assert not a.evaluate("Object.keys(localStorage).filter(k=>k.includes(':invitado:'))")
  print('PASS titular finaliza y permiso persistente desaparece',flush=True)
  g.close();b.close()
finally:
 proc.terminate()
 try: proc.wait(timeout=5)
 except subprocess.TimeoutExpired: proc.kill();proc.wait()
