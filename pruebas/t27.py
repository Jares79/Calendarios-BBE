from run import *
import json, csv, collections, sys
# Fase 27: cambios de turno con el turno múltiple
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


DB['colectivos'][3]['oculto']=False
DB['empleados'].append(emp('e-co2','CO2','Control Dos','control'))
DB['excepciones']=[
 {'empleado_id':'e-ika','fecha':'2027-02-01','codigo':'T','cubre':'control'},
 {'empleado_id':'e-ika','fecha':'2027-02-02','codigo':'T','cubre':'campo'},
 {'empleado_id':'e-omt','fecha':'2027-02-02','codigo':'N','cubre':'control'},
 {'empleado_id':'e-co1','fecha':'2027-02-01','codigo':'M'},
 {'empleado_id':'e-co1','fecha':'2027-02-02','codigo':'M'},
 {'empleado_id':'e-co2','fecha':'2027-02-02','codigo':'M'}]
for k in ['cambios_solicitudes','cambios_dias','cambios_mensajes','cambios_hechos']: DB[k]=[]
CO1={'iniciales':'CO1','rol':'empleado','empleadoId':'e-co1'}
OMT={'iniciales':'OMT','rol':'empleado','empleadoId':'e-omt'}
def opciones(pg, fechas):
    pg.evaluate(f"abrirSolicitudCambio({fechas!r})"); pg.wait_for_selector('.modal-hoja')
    return pg.locator('.fila-cambio select').first.locator('option').all_inner_texts()
with sync_playwright() as p:
    print('1) IKA (múltiple, puesto Control el 1/2 y Campo el 2/2)')
    b,pg,errs=nueva(p,IKA,DB,hoy='2027-01-18T10:00:00')
    o1=opciones(pg,['2027-02-01'])
    comprobar('el 1/2 (T en Control) puede pedirlo a CO1 (de Control)', any('Control Uno' in x for x in o1), str(o1))
    pg.keyboard.press('Escape'); pg.evaluate("document.querySelector('.modal-hoja') && document.querySelector('.modal-hoja').closest('.modal, .capa-modal, dialog, div[role=dialog]') && 0")
    b.close()
    b,pg,errs=nueva(p,IKA,DB,hoy='2027-01-18T10:00:00')
    o2=opciones(pg,['2027-02-02'])
    comprobar('el 2/2 (T en Campo) NO se puede ceder a CO1 ni CO2 de Control', not any('Control' in x for x in o2), str(o2))
    comprobar('el 2/2 puede cambiarlo con OMT (otro del turno múltiple)', any('Oscar' in x for x in o2), str(o2))
    pg.locator('.fila-cambio select').first.select_option(label=next(x for x in o2 if 'Oscar' in x))
    pg.click('text=Enviar solicitud'); pg.wait_for_timeout(500)
    sol=pg.evaluate("window.__db.cambios_solicitudes.map(s=>s.destinatario_id)")
    comprobar('la solicitud a OMT se envía', sol==['e-omt'], str(sol))
    dbx=pg.evaluate("window.__db"); comprobar('sin errores de JavaScript', not errs, str(errs)); b.close()

    print('2) OMT acepta el cambio con IKA: cada uno recibe el turno con su puesto')
    b,pg,errs=nueva(p,OMT,dbx,hoy='2027-01-18T10:00:00')
    pg.click('#infoUsuario'); pg.click('#btnCambios'); pg.wait_for_selector('.tarjeta-cambio'); pg.locator('.tarjeta-cambio').first.click(); pg.wait_for_selector('.tabla-cambio')
    pg.click('text=Aceptar el cambio'); pg.wait_for_timeout(600)
    ex=pg.evaluate("window.__db.excepciones.filter(e=>e.fecha==='2027-02-02' && ['e-ika','e-omt'].includes(e.empleado_id)).map(e=>e.empleado_id+':'+e.codigo+':'+e.cubre).sort().join(',')")
    comprobar('IKA pasa a N de Control y OMT a T de Campo', ex=='e-ika:N:control,e-omt:T:campo', ex)
    comprobar('sin errores de JavaScript', not errs, str(errs)); b.close()

    print('3) CO1 (Control) pide a IKA su T del 1/2 (puesto Control): sí; del 2/2 (Campo): no')
    b,pg,errs=nueva(p,CO1,DB,hoy='2027-01-18T10:00:00')
    o=opciones(pg,['2027-02-01'])
    comprobar('el 1/2 IKA aparece como posible', any('Iker' in x for x in o), str(o))
    pg.locator('.fila-cambio select').first.select_option(label=next(x for x in o if 'Iker' in x))
    pg.click('text=Enviar solicitud'); pg.wait_for_timeout(500)
    dbc=pg.evaluate("window.__db"); b.close()
    b,pg,errs=nueva(p,CO1,DB,hoy='2027-01-18T10:00:00')
    o=opciones(pg,['2027-02-02'])
    comprobar('el 2/2 IKA (puesto Campo) no aparece, OMT (puesto Control) sí', not any('Iker' in x for x in o) and any('Oscar' in x for x in o), str(o)); b.close()

    print('4) IKA acepta lo de CO1: IKA queda trabajando en Control')
    b,pg,errs=nueva(p,IKA,dbc,hoy='2027-01-18T10:00:00')
    pg.click('#infoUsuario'); pg.click('#btnCambios'); pg.wait_for_selector('.tarjeta-cambio'); pg.locator('.tarjeta-cambio').first.click(); pg.wait_for_selector('.tabla-cambio')
    pg.click('text=Aceptar el cambio'); pg.wait_for_timeout(600)
    ex=pg.evaluate("window.__db.excepciones.filter(e=>e.fecha==='2027-02-01').map(e=>e.empleado_id+':'+e.codigo+':'+e.cubre).sort().join(',')")
    comprobar('CO1 recibe T (sin puesto) e IKA recibe M con puesto Control', ex=='e-co1:T:undefined,e-ika:M:control' or ex=='e-co1:T:null,e-ika:M:control', ex)
    comprobar('sin errores de JavaScript', not errs, str(errs)); b.close()
if fallos: print('FALLOS:', fallos); sys.exit(1)
print('TODO OK')
