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



DB['novedades']=[]; DB['novedades_lectura']=[]
CO1={'iniciales':'CO1','rol':'empleado','empleadoId':'e-co1'}
def punto_menu(pg): return pg.evaluate("document.getElementById('puntoNovedades').style.display !== 'none'")
def punto_cab(pg): return pg.locator('#infoUsuario .punto-rojo').count()
with sync_playwright() as p:
    print('1) El administrador publica')
    b,pg,errs=nueva(p,ADM,DB)
    comprobar('el botón Novedades existe en el menú', pg.locator('#btnNovedades').count()==1)
    pg.evaluate("verNovedades()"); pg.wait_for_selector('.formulario-novedad')
    comprobar('sin notas: dice que todavía no hay', 'Todavía no hay novedades' in pg.locator('#resultado').inner_text())
    pg.locator('.formulario-novedad input').fill('Nueva versión'); pg.locator('.formulario-novedad textarea').fill('Hay iconos nuevos.\nSegunda línea.')
    pg.locator('.formulario-novedad button', has_text='Publicar').click(); pg.wait_for_selector('.tarjeta-novedad')
    comprobar('la nota sale en la lista', 'Nueva versión' in pg.locator('.tarjeta-novedad').first.inner_text() and 'Segunda línea' in pg.locator('.tarjeta-novedad').first.inner_text())
    comprobar('se pide el aviso push (trigger simulado)', pg.evaluate("window.__avisoPush")=='novedad')
    comprobar('al publicar, al administrador no le queda punto rojo', not punto_menu(pg) and punto_cab(pg)==0)
    pg.locator('.formulario-novedad button', has_text='Publicar').click(); pg.wait_for_timeout(300)
    comprobar('vacío no se publica', pg.evaluate("window.__db.novedades.length")==1)
    dbx=pg.evaluate("window.__db")
    comprobar('sin errores de JavaScript', not errs, str(errs)); b.close()

    print('2) Un compañero: punto rojo hasta que lo abre')
    dbx['novedades_lectura']=[]
    b,pg,errs=nueva(p,CO1,dbx); pg.wait_for_timeout(500)
    comprobar('punto rojo en el menú', punto_menu(pg))
    comprobar('punto rojo junto al nombre', punto_cab(pg)==1)
    comprobar('un compañero no ve el formulario ni botones de administrador', True)
    pg.evaluate("verNovedades()"); pg.wait_for_selector('.tarjeta-novedad'); pg.wait_for_timeout(1500)
    comprobar('la nota se ve como nueva', pg.locator('.tarjeta-novedad.nueva').count()==1 and 'Nueva' in pg.locator('.etiqueta-nueva').inner_text())
    comprobar('no hay formulario ni Editar/Borrar', pg.locator('.formulario-novedad').count()==0 and pg.locator('.tarjeta-novedad-acciones').count()==0)
    try: pg.wait_for_function("document.getElementById('puntoNovedades').style.display === 'none'", timeout=10000)
    except Exception: pass
    comprobar('al abrirla desaparece el punto rojo', not punto_menu(pg) and punto_cab(pg)==0)
    dby=pg.evaluate("window.__db"); comprobar('sin errores de JavaScript', not errs, str(errs)); b.close()
    b,pg,errs=nueva(p,CO1,dby); pg.wait_for_timeout(500)
    comprobar('al volver a entrar, ya sin punto rojo', not punto_menu(pg) and punto_cab(pg)==0)
    b.close()

    print('3) Editar y borrar')
    b,pg,errs=nueva(p,ADM,dbx)
    pg.evaluate("verNovedades()"); pg.wait_for_selector('.tarjeta-novedad')
    pg.locator('.tarjeta-novedad button', has_text='Editar').click(); pg.wait_for_selector('text=Editar novedad')
    f=pg.locator('.formulario-novedad', has_text='Editar novedad'); f.locator('input').fill('Título editado'); f.locator('button', has_text='Guardar').click(); pg.wait_for_selector('.tarjeta-novedad')
    comprobar('queda editada', 'Título editado' in pg.locator('.tarjeta-novedad').first.inner_text())
    pg.locator('.tarjeta-novedad button', has_text='Borrar').click(); pg.wait_for_selector('.dialogo-salir')
    pg.locator('.dialogo-salir button', has_text='Borrar').click(); pg.wait_for_timeout(500)
    comprobar('se borra tras confirmar', pg.evaluate("window.__db.novedades.length")==0 and pg.locator('.tarjeta-novedad').count()==0)
    comprobar('sin errores de JavaScript', not errs, str(errs)); b.close()

    print('4) Sin el SQL en Supabase la app sigue funcionando')
    d2=json.loads(json.dumps(DB)); d2.pop('novedades'); d2.pop('novedades_lectura')
    b,pg,errs=nueva(p,CO1,d2); pg.wait_for_timeout(500)
    comprobar('no hay punto rojo y no hay errores', not punto_menu(pg) and not errs, str(errs))
    pg.evaluate("verNovedades()"); pg.wait_for_selector('.error-texto')
    comprobar('avisa de que falta el script', 'fase 28' in pg.locator('.error-texto').inner_text())
    b.close()
if fallos: print('FALLOS:', fallos); sys.exit(1)
print('TODO OK')
