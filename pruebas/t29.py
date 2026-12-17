from run import *
import json, csv, collections, sys
# Fase 28: tablón de novedades
fallos=[]
def comprobar(n, c, d=''):
    print(('  OK  ' if c else '  FALLO '), n, '' if c else d)
    if not c: fallos.append(n)
def nueva(p, user, db, hoy='2027-01-18T10:00:00', vp=(390,780), esperar='.dia-calendario'):
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':vp[0],'height':vp[1]}); pg=ctx.new_page(); errs=[]
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('dialog', lambda d: d.accept())
    pg.route('**/@supabase/supabase-js@2', lambda r: r.fulfill(body=FAKE, content_type='application/javascript')); pg.route('**/fonts.googleapis.com/**', lambda r: r.abort())
    pg.add_init_script('window.__USER='+json.dumps(user)+';window.__DB_INIT='+json.dumps(db)); pg.clock.install(time=hoy); pg.goto('http://127.0.0.1:8765/index.html'); pg.wait_for_selector(esperar, timeout=8000)
    return b,pg,errs
CIC=['M','M','T','T','N','N','F','F']; P=['P','P','P','P','I','F','F']
def emp(i,ini,nom,col): return {'id':i,'iniciales':ini,'nombre':nom,'colectivo':col,'inicio':'2026-01-05','orden':1,'activo':True,'marcas':[]}
DB={'colectivos':[
  {'codigo':'jefes','nombre':'Jefes de Turno','icono':'J','puesto':'Jefe de Turno','patron':CIC,'dias_solape':0,'orden':1,'tipo':'turnos','abreviatura':'JT','sirve':[]},
  {'codigo':'control','nombre':'Operadores de Control','icono':'C','puesto':'Operador de Control','patron':CIC,'dias_solape':0,'orden':2,'tipo':'turnos','abreviatura':'CT','sirve':[]},
  {'codigo':'campo','nombre':'Operadores de Campo','icono':'K','puesto':'Operador de Campo','patron':CIC,'dias_solape':0,'orden':3,'tipo':'turnos','abreviatura':'CP','sirve':[]},
  {'codigo':'multi','nombre':'Turno múltiple','icono':'🔀','puesto':'Turno múltiple','patron':['F'],'dias_solape':0,'orden':4,'tipo':'multiple','abreviatura':None,'sirve':['campo','control']},
  {'codigo':'jornada','nombre':'Sin subgrupo','icono':'H','puesto':'Jornada partida','patron':P,'dias_solape':0,'orden':6,'tipo':'otro','abreviatura':None,'sirve':[]}],
 'empleados':[emp('e-adm','ADM','Admin','jefes'), emp('e-co1','CO1','Control Uno','control'), emp('e-ika','IKA','Iker','multi'), emp('e-omt','OMT','Oscar','multi'),
              emp('e-hgl','HGL','Hector','multi'), emp('e-aeg','AEG','Asier','multi')],
 'excepciones':[{'empleado_id':'e-ika','fecha':'2027-01-05','codigo':'V'}],'semanas_especiales':[],'horas_turno':[],'config_horas':[],'horas_anuales':[]}
ADM={'iniciales':'ADM','rol':'administrador','empleadoId':'e-adm'}
IKA={'iniciales':'IKA','rol':'empleado','empleadoId':'e-ika'}




CO1={'iniciales':'CO1','rol':'empleado','empleadoId':'e-co1'}
import os
with sync_playwright() as p:
    print('1) Botones del mes')
    b,pg,errs=nueva(p,IKA,DB)
    comprobar('3 botones en el mes', pg.locator('#accionesMes [data-compartir]').count()==3)
    print('2) Imagen del mes')
    r=pg.evaluate("""async()=>{const l=imagenMes(2027,0); const b=await lienzoABlob(l); return {w:l.width,h:l.height,n:b.size}}""")
    comprobar('PNG del mes con tamaño', r['n']>5000 and r['w']==1080, str(r))
    pg.evaluate("""async()=>{const b=await lienzoABlob(imagenMes(2027,0)); window.__b=b}""")
    png=pg.evaluate("""async()=>{const b=window.__b; const buf=new Uint8Array(await b.arrayBuffer()); let s=''; for(let i=0;i<buf.length;i++)s+=String.fromCharCode(buf[i]); return btoa(s)}""")
    import base64; open('/home/claude/t29_mes.png','wb').write(base64.b64decode(png))
    png=pg.evaluate("""async()=>{const b=await lienzoABlob(imagenAnio(2027)); const buf=new Uint8Array(await b.arrayBuffer()); let s=''; for(let i=0;i<buf.length;i++)s+=String.fromCharCode(buf[i]); return btoa(s)}""")
    open('/home/claude/t29_anio.png','wb').write(base64.b64decode(png))
    print('3) Compartir con share')
    pg.evaluate("""window.__sh=null; navigator.canShare=()=>true; navigator.share=async(d)=>{window.__sh=d.files[0].name+'|'+d.files[0].type};0""")
    pg.click('[data-compartir=imagen]'); pg.wait_for_timeout(500)
    comprobar('share con PNG', (pg.evaluate('window.__sh') or '').endswith('image/png'), str(pg.evaluate('window.__sh')))
    print('4) WhatsApp')
    pg.evaluate("window.__op=null; window.open=(u)=>{window.__op=u}")
    pg.click('[data-compartir=whatsapp]')
    u=pg.evaluate('window.__op') or ''
    comprobar('abre wa.me con texto', u.startswith('https://wa.me/?text=') and 'Iker' in __import__('urllib.parse').parse.unquote(u), u[:80])
    print('5) Mi año')
    pg.evaluate("verMiAnio(2027)"); pg.wait_for_selector('.anio-meses')
    comprobar('3 botones en el año', pg.locator('#resultado [data-compartir]').count()==3)
    pg.evaluate("window.__op=null"); pg.click('#resultado [data-compartir=whatsapp]')
    comprobar('WhatsApp año', 'Enero' in __import__('urllib.parse').parse.unquote(pg.evaluate('window.__op') or ''))
    print('6) Impresión')
    pg.evaluate("window.print=()=>{window.__imp=document.body.dataset.imprimir; window.__cab=document.getElementById('cabImpresionAnio').innerText}")
    pg.click('#resultado [data-compartir=imprimir]')
    comprobar('marca año', pg.evaluate('window.__imp')=='anio' and 'Iker' in pg.evaluate('window.__cab'))
    pg.evaluate("delete document.body.dataset.imprimir")
    pg.click('#resultado .resultado-cabecera button')
    pg.evaluate("window.print=()=>{window.__imp=document.body.dataset.imprimir; window.__cab=document.getElementById('cabImpresion').innerText}")
    pg.click('[data-compartir=imprimir]')
    comprobar('marca mes', pg.evaluate('window.__imp')=='mes' and 'Enero 2027' in pg.evaluate('window.__cab'), str(pg.evaluate('window.__cab')))
    # PDF real
    pg.evaluate("window.print=()=>{}"); pg.evaluate("document.body.dataset.imprimir='mes'")
    pg.pdf(path='/home/claude/t29_mes.pdf', format='A4', print_background=True)
    pg.evaluate("document.body.dataset.imprimir='anio'; verMiAnio(2027)")
    pg.pdf(path='/home/claude/t29_anio.pdf', format='A4', print_background=True)
    print('7) Aviso de versión')
    pg.evaluate("mostrarAvisoVersion(); mostrarAvisoVersion()")
    comprobar('un solo aviso', pg.locator('#avisoVersion').count()==1)
    pg.click('#avisoVersion .btn-secundario')
    comprobar('Luego lo quita', pg.locator('#avisoVersion').count()==0)
    comprobar('sin errores JS', not errs, str(errs))
    b.close()
print('FALLOS:', fallos); sys.exit(1 if fallos else 0)
