from run import *
import json, csv, collections, sys
# Fase 26: anual solo con letras y casilla Borrador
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

DB['colectivos'][3]['oculto']=True
DB['semanas_especiales']=[{'empleado_id':'e-ika','fecha':'2027-01-04','codigo':'Xct'}]
DB['excepciones']=[{'empleado_id':'e-ika','fecha':'2027-01-05','codigo':'M','cubre':'control'},{'empleado_id':'e-ika','fecha':'2027-01-06','codigo':'P','cubre':None}]
DB['empleados'][2]['marcas']=['Xct']
with sync_playwright() as p:
    print('1) Anual solo con letras')
    b,pg,errs=nueva(p,ADM,DB)
    pg.evaluate("verCalendario(2027,'control')"); pg.wait_for_selector('.tabla-anual-unificada')
    comprobar('hay columna de Iker', pg.locator('th:has-text("Iker")').count()>=1)
    comprobar('ninguna celda partida ni con marca', pg.locator('.tm-arriba').count()==0 and pg.locator('.td-celda-turno.con-marca').count()==0)
    comprobar('el día P de Iker se ve como letra', pg.evaluate("[...document.querySelectorAll('.td-celda-turno[data-emp=\"e-ika\"]')].some(x=>x.textContent.trim()==='P')"))
    comprobar('sin errores de JavaScript', not errs, str(errs)); b.close()
    print('2) Casilla Borrador')
    b,pg,errs=nueva(p,ADM,DB)
    pg.evaluate("verGestionAdmin()"); pg.wait_for_selector('summary')
    pg.locator('summary', has_text='Personal a turnos').first.click(); pg.locator('.admin-subdesplegable > summary', has_text='Turno múltiple').first.click(); pg.wait_for_timeout(300)
    caja=pg.locator('.admin-subdesplegable', has_text='Turno múltiple').locator('input[type=checkbox]').first
    comprobar('la casilla Borrador sale marcada', caja.is_checked())
    caja.uncheck(); pg.wait_for_timeout(500)
    comprobar('al quitarla se guarda oculto=false', pg.evaluate("window.__db.colectivos.find(c=>c.codigo==='multi').oculto")==False, pg.locator('#adminAviso').inner_text())
    b.close()
if fallos: print('FALLOS:', fallos); sys.exit(1)
print('TODO OK')
