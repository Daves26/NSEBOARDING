#!/usr/bin/env python3
"""Prueba manual NSE Boarding, con Chromium/Playwright. Solo datos ficticios, sin red externa."""
import argparse, csv as csvmod, io, json, os, re, sys, tempfile, threading, traceback
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright, expect

p=argparse.ArgumentParser()
p.add_argument('html',nargs='?',type=Path,default=Path(__file__).resolve().parent.parent/'lector-pdf417.html');p.add_argument('--browser',default=os.environ.get('CHROMIUM'))
p.add_argument('--out',type=Path,help='Carpeta de evidencias; por defecto se crea una carpeta temporal.')
p.add_argument('--cases',default='')
args=p.parse_args()
if args.out is None:args.out=Path(tempfile.mkdtemp(prefix='nse-qa-'))
args.out.mkdir(exist_ok=True,parents=True)
print('Evidencias:',args.out,flush=True)
data=args.html.read_bytes()
SAMPLE=(Path(__file__).resolve().parent/'muestra-passengers-checked.txt').read_text()
CAB=next(l for l in SAMPLE.splitlines() if 'ORD' in l and 'NAT' in l)
def cortes(cab):
 keys=['ORD','NAME','SEAT','BK','OFF','CODE','CS','GS','NR','BOARD','G','NAT'];out=[];desde=0
 for k in keys:
  i=cab.find(k,desde);out.append(i);desde=i+len(k)
 return out
C=cortes(CAB)
def fila(ord,nombre,silla,bk,off,code,nat='COL',g='',board=''):
 buf=[' ']*max(len(CAB),C[11]+len(nat))
 def put(i,s):
  for k,ch in enumerate(s):buf[i+k]=ch
 for i,s in zip(C,[ord,nombre,silla,bk,off,code,'','','',board,g,nat]):put(i,s)
 return ''.join(buf).rstrip()
def documento(filas,total=None,flt='8840',fecha='23DEC26',brd='LPZ',dia='WED'):
 n=len(filas) if total is None else total
 return f"""** PASSENGERS CHECKED **
FLT: {flt}    BRD: {brd}    {dia} {fecha}

STATUS    CHECK IN: OPEN
          BOARDING: OPEN         PAXS: {n}

{CAB}
"""+'\n'.join(filas)+('\n' if filas else '')
pax6=[
 fila('001.','PRUEBA EJEMPLO/CARLOS ALBERTO','1A','V','EOH','AAAAA1'),
 fila('002w','FICTICIO/ANA','1B','B','EOH','BBBBB2'),
 fila('003.','FICTICIO/ANA MARIA','1C','B','EOH','BBBBB2'),
 fila('004.','INVENTADA/ROSA','2A','B','EOH','BBBBB2'),
 fila('005.','DE LA MUESTRA/JUAN DAVID','2B','T','EOH','CCCCC3'),
 fila('006.','DE LA MUESTRA/JUAN CAMILO','2C','T','EOH','CCCCC3')]
fixture=documento(pax6)
hom=pax6.copy();hom[2]=fila('003.','FICTICIO/ANA','1C','B','EOH','DDDDD4');hom[3]=fila('004.','FICTICIO/ANA','2A','B','BOG','BBBBB2')
fixture2=documento(hom)
amb=pax6.copy();amb[2]=fila('003.','FICTICIO/ANA','1C','B','EOH','BBBBB2')
ambiguous=documento(amb)
mod=pax6.copy();mod[3]=fila('004.','INVENTADA/ROSA ALICIA','2A','B','EOH','BBBBB2')
modified=documento(mod)
mal=[*pax6[:3],fila('004.','-INVENTADA/ROSA','2A','B','EOH','BBBBB2'),*pax6[4:]]
malicious=documento(mal)
wrong=documento(pax6,flt='8841')
VIEJA="""** PASSENGERS CHECKED **
FLT: 8840 BRD: LPZ WED 23DEC26
STATUS CHECK IN: OPEN   BOARDING: OPEN   PAXS: 6
ORD  NAME                  SEAT BK OFF CODE   BOARD
001. PRUEBA EJEMPLO/CARLOS ALBERTO 1A V EOH AAAAA1
002w FICTICIO/ANA          1B   B  EOH BBBBB2"""
class H(BaseHTTPRequestHandler):
 def do_GET(self):
  if self.path=='/lector-pdf417.html':
   self.send_response(200); self.send_header('Content-Type','text/html; charset=utf-8');self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(data)
  else: self.send_error(404)
 def log_message(self,*unused): pass
server=ThreadingHTTPServer(('127.0.0.1',0),H);threading.Thread(target=server.serve_forever,daemon=True).start()
url='http://127.0.0.1:%d/lector-pdf417.html'%server.server_port
suite={}; current={}; ctx=None; pages=[]
sel=lambda page,id:page.locator('#'+id)
def register(fn): suite[fn.__name__]=fn;return fn
def newpg(c=None):
 page=(c or ctx).new_page(); pages.append(page);page.on('pageerror',lambda x:current['errors'].append(str(x))); page.set_default_timeout(2500)
 page.goto(url,wait_until='load');return page
def dialog(pg):return sel(pg,'confirmacion')
def confirm(pg,required=False):
 d=dialog(pg)
 if required:expect(d).to_be_visible(timeout=2000)
 if d.is_visible():sel(pg,'confirmarSi').click();expect(d).not_to_be_visible()
def paste(pg,txt=fixture,ok=True):
 sel(pg,'textoLista').fill(txt);sel(pg,'usarLista').click()
 if ok:confirm(pg);expect(sel(pg,'tablero')).to_be_visible()
def allrows(pg):sel(pg,'f-todos').click(); return pg.locator('li.pasajero')
def option(pg,id):sel(pg,'abrirOpciones').click();sel(pg,id).click()
def open_import(pg):option(pg,'otraLista');expect(sel(pg,'textoLista')).to_be_visible()
def rows(pg):return pg.locator('li.pasajero')
def mark(row):return row.locator('button.marca')
def boarded(pg):return pg.locator('li.pasajero button.marca[aria-pressed="true"]')
def focusable(pg):return pg.evaluate("document.activeElement && document.activeElement.tagName")
def viewport(pg):
 return pg.evaluate("({view:innerWidth,page:document.documentElement.scrollWidth,body:document.body.scrollWidth})")
def overflow(pg):
 v=viewport(pg);assert max(v['page'],v['body'])<=v['view']+1, v
def capture(pg,name):pg.screenshot(path=str(args.out/(name+'.png')),animations='disabled',full_page=True)
@register
def con_teclado_y_filtros():
 pg=newpg();paste(pg);r=allrows(pg);expect(r).to_have_count(6)
 b=mark(r.first);b.focus();pg.keyboard.press('Space');expect(b).to_have_attribute('aria-pressed','true');expect(boarded(pg)).to_have_count(1)
 b.focus();pg.keyboard.press('Enter');expect(b).to_have_attribute('aria-pressed','false');expect(boarded(pg)).to_have_count(0)
 expect(r.first).to_contain_text('asiento 1A')
 sel(pg,'deshacerBoton').click();expect(boarded(pg)).to_have_count(1)
 for f,n in [('f-faltan',5),('f-abordo',1),('f-todos',6)]:
  sel(pg,f).click();expect(rows(pg)).to_have_count(n)
 search=sel(pg,'buscarPasajero');search.fill('ANA');expect(rows(pg)).to_have_count(2)
 search.fill('1b');expect(rows(pg)).to_have_count(1);expect(rows(pg).first).to_contain_text('asiento 1B')
 expect(rows(pg).first.locator('.numero')).to_have_text('2w')
 search.fill('AAAAA1');expect(rows(pg)).to_have_count(1);expect(rows(pg).first).to_contain_text('CARLOS')
 sel(pg,'limpiarBusqueda').click();expect(rows(pg)).to_have_count(6)
 pg.reload();r=allrows(pg);expect(r).to_have_count(6);expect(boarded(pg)).to_have_count(1);expect(mark(r.first)).to_have_attribute('aria-pressed','true')
@register
def homonimos_ruta_y_reserva():
 pg=newpg();paste(pg,fixture2);r=allrows(pg);expect(r).to_have_count(6)
 pg.locator('#buscarPasajero').fill('FICTICIO');expect(r).to_have_count(3)
 expect(r.nth(2)).to_contain_text('LPZ–BOG')
 for k in range(3):
  mark(r.nth(k)).press('Enter');expect(boarded(pg)).to_have_count(1);expect(mark(r.nth(k))).to_have_attribute('aria-pressed','true');mark(r.nth(k)).press('Enter');expect(boarded(pg)).to_have_count(0)
@register
def archivo_txt():
 pg=newpg()
 sel(pg,'archivoLista').set_input_files({'name':'manifiesto-ficticio.txt','mimeType':'text/plain','buffer':fixture.encode()})
 expect(sel(pg,'tablero')).to_be_visible();expect(dialog(pg)).not_to_be_visible();expect(allrows(pg)).to_have_count(6)
@register
def corregir_y_reemplazar():
 pg=newpg();paste(pg);r=allrows(pg);mark(r.first).click()
 open_import(pg);paste(pg,modified,False);confirm(pg,True);expect(allrows(pg)).to_have_count(6);expect(boarded(pg)).to_have_count(1);expect(rows(pg).filter(has_text='ALICIA')).to_have_count(1)
 open_import(pg);paste(pg,wrong,False);expect(dialog(pg)).to_be_visible();pg.keyboard.press('Escape');expect(dialog(pg)).not_to_be_visible()
 if not sel(pg,'tablero').is_visible():sel(pg,'cancelarLista').click()
 expect(sel(pg,'vueloTitulo')).to_contain_text('8840');allrows(pg);expect(boarded(pg)).to_have_count(1)
 open_import(pg);paste(pg,wrong,False);confirm(pg,True);expect(sel(pg,'vueloTitulo')).to_contain_text('8841');allrows(pg);expect(boarded(pg)).to_have_count(0)
@register
def doble_pestana_y_borrado():
 a=newpg();paste(a);allrows(a);b=newpg();allrows(b)
 mark(rows(a).first).click()
 a.wait_for_timeout(150)
 if not boarded(b).count():
  # app may insist on explicit refresh instead of automatically updating view
  mark(rows(b).nth(1)).click()
  b.reload()
 allrows(b);expect(mark(rows(b).first)).to_have_attribute('aria-pressed','true')
 option(b,'cerrarVuelo');expect(dialog(b)).to_be_visible();sel(b,'confirmarNo').click();expect(dialog(b)).not_to_be_visible()
 b.reload();allrows(b);expect(mark(rows(b).first)).to_have_attribute('aria-pressed','true')
 option(b,'cerrarVuelo');confirm(b,True);expect(sel(b,'textoLista')).to_be_visible()
 a.wait_for_timeout(150)
 if sel(a,'tablero').is_visible():
  if rows(a).count():mark(rows(a).nth(1)).click()
 a.reload();expect(sel(a,'textoLista')).to_be_visible();expect(sel(a,'tablero')).not_to_be_visible()
@register
def csv():
 pg=newpg();paste(pg,malicious);allrows(pg);mark(rows(pg).first).click()
 with pg.expect_download() as d:option(pg,'csvVuelo')
 dl=d.value;out=args.out/'vuelo-ficticio.csv';dl.save_as(str(out))
 s=out.read_text(encoding='utf-8-sig');dialect=csvmod.Sniffer().sniff(s,delimiters=',;\t')
 cells=list(csvmod.reader(io.StringIO(s),dialect))
 assert cells[2][2:4]==['1B','Sí'] and "'-INVENTADA" in s
 assert len(cells)==7 and 'CARLOS' in s and 'CAMILO' in s, (len(cells),s[:500])
 assert all(not re.match(r'^[=+\-@\t\r]',v.lstrip(' ')) for row in cells for v in row),cells
 current['csv']={'rows':len(cells)-1,'columns':cells[0],'formula_field': "'-INVENTADA" in s}
@register
def tres_anchos():
 for w,h in [(320,680),(390,844),(1440,900)]:
  pg=newpg();pg.set_viewport_size({'width':w,'height':h});overflow(pg);paste(pg);allrows(pg);overflow(pg)
  boxes=pg.locator('button.marca').evaluate_all('(a)=>a.map(e=>({w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height}))')
  assert all(b['w']>=24 and b['h']>=24 for b in boxes),boxes
  mark(rows(pg).nth(1)).click();expect(boarded(pg)).to_have_count(1);capture(pg,'checklist-'+str(w));option(pg,'cerrarVuelo');expect(dialog(pg)).to_be_visible();overflow(pg);pg.keyboard.press('Escape');expect(dialog(pg)).not_to_be_visible();option(pg,'cerrarVuelo');confirm(pg,True);expect(sel(pg,'textoLista')).to_be_visible();pg.close();pages.remove(pg)
@register
def pegado_invalido_y_sin_camara():
 pg=newpg();paste(pg,'ESTO NO ES UN LISTADO',False);expect(sel(pg,'tablero')).not_to_be_visible();expect(sel(pg,'errorLista')).to_be_visible()
 paste(pg);allrows(pg);assert pg.locator('video,canvas,input[capture]').count()==0
 assert not re.search(r'(getUserMedia\s*\(|new\s+BarcodeDetector|TextDetector\s*\(|WebAssembly\.instantiate|tesseract\.min\.js|zxing\.wasm)',data.decode('utf-8','replace'),re.I),'Se encontró una API o dependencia de reconocimiento en el archivo entregado.'
@register
def uso_sin_red():
 # New browser context offline, direct file (rather than relying on localhost or a service worker).
 ctx.set_offline(True)
 pg=ctx.new_page();pages.append(pg);pg.on('pageerror',lambda x:current['errors'].append(str(x)));pg.set_default_timeout(2000)
 pg.goto(args.html.resolve().as_uri());paste(pg);expect(allrows(pg)).to_have_count(6);mark(rows(pg).nth(1)).click();expect(boarded(pg)).to_have_count(1)
 pg.reload();allrows(pg);expect(boarded(pg)).to_have_count(1)


@register
def correccion_ambigua():
 pg=newpg();paste(pg);r=allrows(pg);mark(r.nth(1)).press('Enter');expect(boarded(pg)).to_have_count(1)
 open_import(pg);paste(pg,ambiguous,False);expect(dialog(pg)).to_be_visible();expect(sel(pg,'confirmarTexto')).to_contain_text('0 de 1');confirm(pg,True)
 expect(allrows(pg)).to_have_count(6);expect(boarded(pg)).to_have_count(0)
@register
def doble_toque_misma_posicion():
 pg=newpg();paste(pg);b=mark(rows(pg).first);box=b.bounding_box();x=box['x']+box['width']/2;y=box['y']+box['height']/2
 pg.mouse.click(x,y);expect(rows(pg)).to_have_count(5);pg.mouse.click(x,y)
 expect(sel(pg,'vueloCuenta')).to_contain_text('1 de 6');expect(rows(pg)).to_have_count(5)
 # Al desaparecer la fila, el foco ha de pasar a la siguiente, no al cuerpo del documento.
 assert pg.evaluate("document.activeElement.matches('.marca')"),focusable(pg)
@register
def compatibilidad_guardado_anterior_y_caducidad():
 pg=newpg()
 pg.evaluate("""() => localStorage.setItem('lector-abordaje', JSON.stringify({cuando:Date.now(),vuelo:{aerolinea:'9R',vuelo:'8840',dia:357,fecha:'23DEC26',avisos:[],valida:true,pax:[{n:1,clase:'V',reserva:'AAAAA1',nombre:'PRUEBA EJEMPLO/CARLOS ALBERTO',nota:'',ruta:'LPZ-EOH',hora:Date.now(),silla:'10A',manual:false}]}}))""")
 pg.reload();allrows(pg);expect(boarded(pg)).to_have_count(1)
 open_import(pg);paste(pg,fixture.replace('FLT: 8840','FLT: 9R8840'));allrows(pg);expect(boarded(pg)).to_have_count(1)
 expect(rows(pg).first).to_contain_text('asiento 1A')
 pg.evaluate("""() => {const x=JSON.parse(localStorage.getItem('lector-abordaje'));x.cuando=Date.now()-49*3600000;localStorage.setItem('lector-abordaje',JSON.stringify(x))}""")
 pg.reload();expect(sel(pg,'textoLista')).to_be_visible();assert pg.evaluate("localStorage.getItem('lector-abordaje')") is None
@register
def fallo_guardado_no_confirma():
 pg=newpg();paste(pg);r=allrows(pg)
 pg.evaluate("""() => {Storage.prototype.setItem=()=>{throw new DOMException('Simulación de cuota','QuotaExceededError')}}""")
 mark(r.first).press('Enter');expect(sel(pg,'estado')).to_contain_text('No se pudo guardar')
 expect(boarded(pg)).to_have_count(0);pg.reload();allrows(pg);expect(boarded(pg)).to_have_count(0)

@register
def lista_con_avisos_pide_revision():
 pg=newpg();paste(pg,fixture.replace('PAXS: 6','PAXS: 7'),False)
 expect(dialog(pg)).to_be_visible();expect(sel(pg,'confirmarTexto')).to_contain_text('indica 7');expect(sel(pg,'tablero')).not_to_be_visible()
 sel(pg,'confirmarNo').click();expect(sel(pg,'textoLista')).to_have_value(re.compile('FLT:'))
@register
def fila_entera_marca_y_solo_el_circulo_quita():
 pg=newpg();paste(pg);r=allrows(pg)
 r.nth(1).locator('.informacion').click(force=True);expect(boarded(pg)).to_have_count(1)
 pg.wait_for_timeout(500);r.nth(1).locator('.informacion').click();expect(boarded(pg)).to_have_count(1)
 mark(r.nth(1)).click();expect(boarded(pg)).to_have_count(0)
@register
def familia_en_busqueda():
 pg=newpg();paste(pg);s=sel(pg,'buscarPasajero');s.fill('ccccc3');expect(rows(pg)).to_have_count(2)
 s.press('Enter');expect(boarded(pg)).to_have_count(0);assert pg.evaluate("document.activeElement.matches('.marca')")
 pg.keyboard.press('Enter');expect(rows(pg)).to_have_count(1);expect(s).to_have_value('ccccc3')
 pg.keyboard.press('Enter');expect(s).to_have_value('');expect(rows(pg)).to_have_count(4)
 s.fill('camilo');expect(rows(pg)).to_have_count(0);expect(pg.locator('.nadie')).to_contain_text('ya está a bordo')
 pg.locator('.nadie button').click();expect(rows(pg)).to_have_count(1);expect(boarded(pg)).to_have_count(1)
@register
def mensaje_no_mueve_la_lista_y_barra_fija():
 pg=newpg();larga=documento([fila('%03d.'%n,'FICTICIO%s/PERSONA %s'%(chr(65+n%26)*3,chr(65+n//26)),'%dA'%n,'V','EOH','Z%05d'%n) for n in range(1,51)],total=50)
 paste(pg,larga);allrows(pg);expect(rows(pg)).to_have_count(50);antes=rows(pg).nth(2).bounding_box()['y'];mark(rows(pg).first).click()
 expect(sel(pg,'deshacerBoton')).to_be_visible();assert rows(pg).nth(2).bounding_box()['y']==antes
 pg.evaluate('scrollTo(0,document.body.scrollHeight)');pg.wait_for_timeout(100)
 assert abs(sel(pg,'fija').bounding_box()['y'])<1
 # El último pasajero no queda tapado por el mensaje.
 fin=rows(pg).last.bounding_box();assert fin['y']+fin['height']<=sel(pg,'mensaje').bounding_box()['y'],fin
 sel(pg,'buscarPasajero').fill('Z00031');expect(rows(pg)).to_have_count(1)
 barra=sel(pg,'fija').bounding_box();assert rows(pg).first.bounding_box()['y']>=barra['y']+barra['height']-2


@register
def preferencia_tema():
 pg=newpg();pg.emulate_media(color_scheme='dark')
 expect(sel(pg,'temaPortada')).to_have_accessible_name('Modo claro')
 sel(pg,'temaPortada').click();pg.reload()
 expect(pg.locator('html')).to_have_attribute('data-tema','claro')
 paste(pg);r=allrows(pg);mark(r.first).click();expect(boarded(pg)).to_have_count(1)
 option(pg,'temaMenu');expect(pg.locator('html')).to_have_attribute('data-tema','oscuro')
 pg.emulate_media(color_scheme='light');pg.reload();allrows(pg)
 expect(pg.locator('html')).to_have_attribute('data-tema','oscuro')
 expect(boarded(pg)).to_have_count(1)
@register
def contraste_controles():
 pg=newpg();paste(pg);allrows(pg)
 def contraste(ctrl):
  c=ctrl.evaluate("""e=>{const s=getComputedStyle(e);return [s.color,s.backgroundColor]}""")
  def l(rgb):
   vals=[int(n)/255 for n in re.findall(r'\d+',rgb)[:3]]
   result=[v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in vals]
   return sum(a*b for a,b in zip([.2126,.7152,.0722],result))
  l1,l2=sorted(l(v) for v in c)
  return (l2+.05)/(l1+.05)
 ratios=[]
 for scheme in ['light','dark']:
  pg.emulate_media(color_scheme=scheme)
  expect(pg.locator('body')).to_have_css('background-color','rgb(25, 25, 22)' if scheme=='dark' else 'rgb(255, 255, 255)')
  for id in ['f-todos','f-faltan','otraLista']:
   if id=='otraLista':sel(pg,'abrirOpciones').click()
   btn=sel(pg,id);btn.hover();pg.wait_for_timeout(200);ratio=contraste(btn)
   ratios.append({'color':scheme,'control':id,'ratio':round(ratio,2)})
   assert ratio>=4.5,ratios[-1]
  pg.keyboard.press('Escape');expect(sel(pg,'otraLista')).not_to_be_visible()
 current['hover']=ratios

@register
def muestra_doce_y_rechazo_del_formato_anterior():
 pg=newpg();paste(pg,SAMPLE);r=allrows(pg);expect(r).to_have_count(12)
 cuerpo=pg.locator('body').inner_text().upper()
 assert '9R' in cuerpo and '8840' in cuerpo and '0 DE 12' in cuerpo
 def fila_texto(i): return r.nth(i).inner_text().upper()
 assert 'MORALES' in fila_texto(0) and 'IVAN+' in fila_texto(0) and '2A' in fila_texto(0) and '1W' in fila_texto(0)
 assert 'E+' in fila_texto(3) and '3B' in fila_texto(3)
 assert '11' in fila_texto(10) and 'ANG+' in fila_texto(10) and '1W' not in fila_texto(10).split()
 assert 'VARGAS' in fila_texto(11) and 'LUZ MA+' in fila_texto(11) and '7A' in fila_texto(11) and 'MQFIUY' in fila_texto(11)
 if sel(pg,'buscarPasajero').is_visible():
  s=sel(pg,'buscarPasajero');s.fill('IVAN');expect(rows(pg)).to_have_count(1)
  s.fill('LUZ MA');expect(rows(pg)).to_have_count(1);expect(rows(pg).first).to_contain_text('VARGAS')
  s.fill('DCBCLF');expect(rows(pg)).to_have_count(1)
 pg2=newpg();pg2.evaluate('localStorage.clear()');pg2.reload();paste(pg2,VIEJA,False)
 expect(sel(pg2,'errorLista')).to_contain_text('formato anterior')
 expect(sel(pg2,'tablero')).not_to_be_visible()

with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=args.browser,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
 report={'browser':browser.version,'cases':{},'html_bytes':len(data)}
 for k,fn in suite.items():
  if args.cases and k not in args.cases.split(','):continue
  current={'errors':[],'network':[]};pages=[]
  try:
   ctx=browser.new_context(locale='es-CO',viewport={'width':390,'height':844},accept_downloads=True)
   # Block and record all attempts beyond bootstrap document; never contact third parties.
   def route(r):
    u=r.request.url
    if u==url or u==args.html.resolve().as_uri() or u.startswith(('blob:','data:')):r.continue_()
    else:current['network'].append(u);r.abort()
   ctx.route('**/*',route)
   ctx.add_init_script("""window.__cameras=0;if(navigator.mediaDevices){navigator.mediaDevices.getUserMedia=()=>{window.__cameras++;throw Error('Cámara no permitida en esta prueba')}}""")
   fn()
   for page in pages:
    if not page.is_closed():assert not page.evaluate('window.__cameras'),"Se solicitó la cámara"
   assert not current['errors'] and not current['network'],current
   current['result']='ok'
  except Exception as ex:
   current['result']='FAIL';current['why']=str(ex);current['traceback']=traceback.format_exc()
   if pages:
    try: capture(pages[-1],k+'-fallo');current['body']=pages[-1].locator('body').inner_text()[:1800]
    except:pass
  finally:
   report['cases'][k]=current;print(k,current['result'],str(current.get('why',''))[:250],flush=True)
   if ctx:ctx.close()
 browser.close()
server.shutdown()
(args.out/'informe.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
sys.exit(any(result['result']!='ok' for result in report['cases'].values()))
