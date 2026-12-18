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




import copy
CO1={'iniciales':'CO1','rol':'empleado','empleadoId':'e-co1'}
FAM={'iniciales':'FAM','rol':'familiar','empleadoId':'e-co1'}
def base():
    d=copy.deepcopy(DB); d['ics_enlaces']=[]; d['ics_horarios']=[]
    for e in d['empleados']: e['ics_activo']=False
    return d
def texto(pg): return pg.locator('#resultado').inner_text()
with sync_playwright() as p:
    print('1) Sin permiso no sale la sección')
    b,pg,errs=nueva(p,CO1,base())
    pg.evaluate("verAjustes()"); pg.wait_for_selector('.opciones-tema')
    comprobar('sin permiso: no hay «Compartir mis turnos»', 'Compartir mis turnos' not in texto(pg))
    comprobar('sin permiso: no se puede crear por el servidor', pg.evaluate("supabaseClient.rpc('ics_generar').then(r=>r.data.motivo)")=='no_habilitado')
    b.close()

    print('2) El administrador se lo activa a una persona')
    db=base()
    b,pg,errs=nueva(p,ADM,db)
    comprobar('hay botón «Calendario ICS» en el menú del administrador', pg.locator('#btnAdminIcs').count()==1)
    pg.evaluate("verGestionAdmin()"); pg.wait_for_selector('summary')
    pg.evaluate("mostrarFormularioEmpleado(buscarEmpleadoPorId('e-hgl'))"); pg.wait_for_selector('form')
    caja=pg.locator('label', has_text='compartir sus turnos con un enlace').locator('input')
    comprobar('la casilla existe y está sin marcar', caja.count()==1 and not caja.is_checked())
    caja.check(); pg.locator('button[type=submit]', has_text='Guardar cambios').click(); pg.wait_for_timeout(700)
    comprobar('se guarda ics_activo = true', pg.evaluate("window.__db.empleados.find(e=>e.id==='e-hgl').ics_activo")==True, texto(pg)[:200])
    b.close()

    print('3) Pantalla de horas del administrador')
    [e.update(ics_activo=True) for e in db['empleados'] if e['id']=='e-hgl']   # (la página anterior ya se cerró: se repite aquí lo activado)
    b,pg,errs=nueva(p,ADM,db)
    pg.evaluate("verAdminIcs()"); pg.wait_for_selector('.ics-fila')
    comprobar('12 turnos para configurar', pg.locator('.ics-fila').count()==12)
    comprobar('cuenta a quién se lo has activado', 'activado 1 persona' in texto(pg), texto(pg)[:300])
    f=pg.locator('.ics-fila[data-codigo=M]'); f.locator('input[type=time]').nth(0).fill('06:00'); f.locator('input[type=time]').nth(1).fill('14:00')
    pg.locator('.ics-fila[data-codigo=N] input[type=text]').fill('Noche larga')
    pg.locator('.ics-fila[data-codigo=N] input[type=time]').nth(0).fill('22:00'); pg.locator('.ics-fila[data-codigo=N] input[type=time]').nth(1).fill('06:00')
    pg.locator('.ics-fila[data-codigo=F] input[type=checkbox]').uncheck()
    pg.locator('.ics-fila[data-codigo=T] input[type=time]').nth(0).fill('14:00')
    pg.locator('button', has_text='Guardar').last.click(); pg.wait_for_timeout(400)
    comprobar('hora de inicio sin fin: avisa y no guarda', 'pon la hora de inicio y la de fin' in pg.locator('.admin-aviso').last.inner_text() and pg.evaluate("window.__db.ics_horarios.length")==0)
    pg.locator('.ics-fila[data-codigo=T] input[type=time]').nth(0).fill('')
    pg.locator('button', has_text='Guardar').last.click(); pg.wait_for_timeout(500)
    h=pg.evaluate("window.__db.ics_horarios")
    comprobar('se guardan M, N y F', sorted(x['codigo'] for x in h)==['F','M','N'], str(h))
    comprobar('valores correctos', any(x['codigo']=='N' and x['nombre']=='Noche larga' and x['inicio']=='22:00:00' for x in h) and any(x['codigo']=='F' and x['incluir']==False for x in h))
    pg.evaluate("verAdminIcs()"); pg.wait_for_selector('.ics-fila')
    comprobar('al volver a abrir salen guardados', pg.locator('.ics-fila[data-codigo=N] input[type=text]').input_value()=='Noche larga' and not pg.locator('.ics-fila[data-codigo=F] input[type=checkbox]').is_checked())
    comprobar('sin errores de JavaScript (admin)', not errs, str(errs)); b.close()

    print('4) La persona crea, copia, regenera y desactiva su enlace')
    db['empleados'][1]['ics_activo']=True   # e-co1
    b,pg,errs=nueva(p,CO1,db)
    pg.context.grant_permissions(['clipboard-read','clipboard-write'], origin='http://127.0.0.1:8765')
    pg.evaluate("verAjustes()"); pg.wait_for_selector('.ajustes-ics .btn-ancho')
    comprobar('sale «Compartir mis turnos» con botón Crear', 'Compartir mis turnos' in pg.locator('.ajustes-ics').inner_text())
    pg.locator('.ajustes-ics .btn-ancho', has_text='Crear mi enlace').click(); pg.wait_for_selector('.ics-url')
    url=pg.locator('.ics-url').input_value()
    comprobar('el enlace es https://<dominio>/api/ics/<64 caracteres>.ics', __import__('re').fullmatch(r'http://127\.0\.0\.1:8765/api/ics/[0-9a-f]{64}\.ics', url) is not None, url)
    pg.locator('[data-ics=copiar]').click(); pg.wait_for_timeout(300)
    comprobar('se copia al portapapeles', pg.evaluate("navigator.clipboard.readText()")==url)
    comprobar('enlace para Apple (webcal)', pg.locator('.ics-apple').get_attribute('href')=='webcal://'+url.split('://')[1])
    comprobar('aviso de privacidad', 'Cualquiera que tenga este enlace' in pg.locator('.ajustes-ics').inner_text())
    pg.locator('[data-ics=regenerar]').click(); pg.wait_for_selector('.dialogo-salir'); comprobar('pide confirmación', 'dejará de funcionar' in pg.locator('.dialogo-salir').inner_text())
    pg.locator('.dialogo-salir .btn-peligro').click(); pg.wait_for_timeout(500)
    url2=pg.locator('.ics-url').input_value()
    comprobar('regenerar da una clave distinta y la guardada coincide', url2!=url and pg.evaluate("window.__db.ics_enlaces[0].token")==url2.split('/')[-1][:-4] and pg.evaluate("window.__db.ics_enlaces.length")==1)
    pg.locator('[data-ics=desactivar]').click(); pg.wait_for_selector('.dialogo-salir'); pg.locator('.dialogo-salir .btn-peligro').click(); pg.wait_for_timeout(500)
    comprobar('desactivar: queda sin enlace y la clave inactiva', pg.locator('.ics-url').count()==0 and pg.evaluate("window.__db.ics_enlaces[0].activo")==False and 'Crear mi enlace' in pg.locator('.ajustes-ics').inner_text())
    pg.locator('.ajustes-ics .btn-ancho', has_text='Crear mi enlace').click(); pg.wait_for_selector('.ics-url')
    comprobar('se puede volver a crear', pg.evaluate("window.__db.ics_enlaces[0].activo")==True)
    comprobar('sin errores de JavaScript (usuario)', not errs, str(errs))
    pg.screenshot(path='/home/claude/t30_ajustes.png', full_page=True); b.close()

    print('5) Cuenta de familiar: no ve la sección')
    b,pg,errs=nueva(p,FAM,db)
    pg.evaluate("verAjustes()"); pg.wait_for_selector('.opciones-tema')
    comprobar('familiar: no hay «Compartir mis turnos»', 'Compartir mis turnos' not in texto(pg)); b.close()

    print('6) Falta el SQL de la fase 30')
    d6=base(); d6['empleados'][1]['ics_activo']=True; del d6['ics_enlaces']
    b,pg,errs=nueva(p,CO1,d6)
    pg.evaluate("verAjustes()"); pg.wait_for_selector('.opciones-tema'); pg.wait_for_timeout(500)
    comprobar('avisa de que falta el script, sin romperse', 'fase 30' in pg.locator('.ajustes-ics').inner_text())
    b.close()
print('FALLOS:', fallos); sys.exit(1 if fallos else 0)
