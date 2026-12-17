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
    print('1) Botón compacto en la barra del mes')
    b,pg,errs=nueva(p,IKA,DB,vp=(360,740))
    comprobar('un solo botón de icono en el mes', pg.locator('.barraMes [data-compartir=menu]').count()==1)
    pg.evaluate("fechaCalendario=new Date(2027,8,15); verMiCalendario()"); pg.wait_for_timeout(300)
    cab=pg.evaluate("(()=>{const b=document.querySelector('.barraMes').getBoundingClientRect(); const c=document.querySelector('#cardCalendario').getBoundingClientRect(); const h=document.querySelector('.barraMes').scrollWidth; const t=document.querySelector('#tituloMes'); return [b.right<=c.right+1, b.height, t.scrollWidth<=t.clientWidth+1]})()")
    comprobar('la barra cabe en 360px y no crece en alto', cab[0] and cab[2] and cab[1]<70, str(cab))
    pg.screenshot(path='/home/claude/t29_barra.png')
    print('2) Menú')
    pg.click('[data-compartir=menu]'); pg.wait_for_selector('.grupo-compartir')
    comprobar('6 acciones (Imagen y PDF x Guardar/Compartir/Imprimir)', pg.locator('.grupo-compartir [data-accion]').count()==6)
    pg.screenshot(path='/home/claude/t29_menu.png')
    pg.evaluate("window.__dl=[]; HTMLAnchorElement.prototype.click=function(){window.__dl.push(this.download)};0")
    pg.click('[data-accion=imagen-guardar]'); pg.wait_for_timeout(600)
    comprobar('guarda PNG', 'Calendario Septiembre 2027.png' in pg.evaluate('window.__dl'), str(pg.evaluate('window.__dl')))
    pg.click('[data-compartir=menu]'); pg.click('[data-accion=pdf-guardar]'); pg.wait_for_timeout(800)
    comprobar('guarda PDF', 'Calendario Septiembre 2027.pdf' in pg.evaluate('window.__dl'), str(pg.evaluate('window.__dl')))
    print('3) PDF generado válido')
    pdf=pg.evaluate("""async()=>{const f=await crearArchivo('mes','pdf'); const buf=new Uint8Array(await f.arrayBuffer()); let s=''; for(let i=0;i<buf.length;i++)s+=String.fromCharCode(buf[i]); return btoa(s)}""")
    import base64; open('/home/claude/t29_gen.pdf','wb').write(base64.b64decode(pdf))
    print('4) Compartir')
    pg.evaluate("window.__sh=null; navigator.canShare=()=>true; navigator.share=async(d)=>{window.__sh=d.files[0].type};0")
    pg.click('[data-compartir=menu]'); pg.click('[data-accion=pdf-compartir]'); pg.wait_for_timeout(800)
    comprobar('comparte PDF', pg.evaluate('window.__sh')=='application/pdf', str(pg.evaluate('window.__sh')))
    pg.click('[data-compartir=menu]'); pg.click('[data-accion=imagen-compartir]'); pg.wait_for_timeout(800)
    comprobar('comparte PNG', pg.evaluate('window.__sh')=='image/png')
    print('5) Imprimir')
    pg.evaluate("window.print=()=>{window.__imp=document.body.dataset.imprimir; window.__cab=document.getElementById('cabImpresion').innerText};0")
    pg.click('[data-compartir=menu]'); pg.click('[data-accion=pdf-imprimir]')
    comprobar('imprimir PDF marca mes', pg.evaluate('window.__imp')=='mes' and 'Septiembre 2027' in pg.evaluate('window.__cab'))
    pg.evaluate("delete document.body.dataset.imprimir")
    pg.click('[data-compartir=menu]'); pg.click('[data-accion=imagen-imprimir]'); pg.wait_for_timeout(1000)
    comprobar('imprimir imagen crea marco', pg.locator('iframe').count()==1)
    pg.evaluate("window.print=()=>{};0")
    pg.evaluate("document.body.dataset.imprimir='mes'"); pg.pdf(path='/home/claude/t29_mes.pdf', format='A4', print_background=True)
    print('6) Mi año')
    pg.evaluate("window.print=()=>{window.__imp=document.body.dataset.imprimir};0")
    pg.evaluate("verMiAnio(2027)"); pg.wait_for_selector('.anio-meses')
    comprobar('botón en Mi año', pg.locator('#resultado [data-compartir=menu]').count()==1)
    pg.click('#resultado [data-compartir=menu]'); pg.click('[data-accion=pdf-imprimir]')
    comprobar('marca año', pg.evaluate('window.__imp')=='anio')
    pg.evaluate("delete document.body.dataset.imprimir")
    pg.screenshot(path='/home/claude/t29_anio_pant.png')
    print('7) Aviso de versión')
    pg.evaluate("mostrarAvisoVersion(); mostrarAvisoVersion()")
    comprobar('un solo aviso', pg.locator('#avisoVersion').count()==1)
    pg.click('#avisoVersion .btn-secundario')
    comprobar('Luego lo quita', pg.locator('#avisoVersion').count()==0)
    comprobar('sin errores JS', not errs, str(errs))
    b.close()
print('FALLOS:', fallos); sys.exit(1 if fallos else 0)
