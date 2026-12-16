from run import *
import json
# Fase 24: colectivo «Turno múltiple» (titulares de Control y Campo). Editor con puesto, etiqueta CT/CP, anual y administración.
fallos=[]
def comprobar(n, c, d=''):
    print(('  OK  ' if c else '  FALLO '), n, '' if c else d)
    if not c: fallos.append(n)
def nueva(p, user, db, hoy='2026-11-16T10:00:00', vp=(390,780)):
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':vp[0],'height':vp[1]}); pg=ctx.new_page(); errs=[]
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('dialog', lambda d: d.accept())
    pg.route('**/@supabase/supabase-js@2', lambda r: r.fulfill(body=FAKE, content_type='application/javascript')); pg.route('**/fonts.googleapis.com/**', lambda r: r.abort())
    pg.add_init_script('window.__USER='+json.dumps(user)+';window.__DB_INIT='+json.dumps(db)); pg.clock.install(time=hoy); pg.goto('http://127.0.0.1:8765/index.html'); pg.wait_for_selector('.dia-calendario', timeout=8000)
    return b,pg,errs
P=['P','P','P','P','I','F','F']; CIC=['M','M','T','T','N','N','F','F']
DB={'colectivos':[
  {'codigo':'jefes','nombre':'Jefes de Turno','icono':'J','puesto':'Jefe de Turno','patron':CIC,'dias_solape':0,'orden':1,'tipo':'turnos','abreviatura':'JT','sirve':[]},
  {'codigo':'control','nombre':'Operadores de Control','icono':'C','puesto':'Operador de Control','patron':CIC,'dias_solape':0,'orden':2,'tipo':'turnos','abreviatura':'CT','sirve':[]},
  {'codigo':'campo','nombre':'Operadores de Campo','icono':'K','puesto':'Operador de Campo','patron':CIC,'dias_solape':0,'orden':3,'tipo':'turnos','abreviatura':'CP','sirve':[]},
  {'codigo':'multi','nombre':'Turno múltiple','icono':'🔀','puesto':'Turno múltiple','patron':['F'],'dias_solape':0,'orden':4,'tipo':'multiple','abreviatura':None,'sirve':['campo','control']},
  {'codigo':'correturnos','nombre':'Correturnos','icono':'R','puesto':'Correturno','patron':P,'dias_solape':0,'orden':5,'tipo':'correturnos','abreviatura':None,'sirve':[]},
  {'codigo':'jornada','nombre':'Sin subgrupo','icono':'H','puesto':'Jornada partida','patron':P,'dias_solape':0,'orden':6,'tipo':'otro','abreviatura':None,'sirve':[]}],
 'empleados':[
  {'id':'e-adm','iniciales':'ADM','nombre':'Admin','colectivo':'jefes','inicio':'2026-03-02','orden':1,'activo':True,'marcas':[]},
  {'id':'e-co1','iniciales':'CO1','nombre':'Control Uno','colectivo':'control','inicio':'2026-03-02','orden':1,'activo':True,'marcas':[]},
  {'id':'e-ca1','iniciales':'CA1','nombre':'Campo Uno','colectivo':'campo','inicio':'2026-03-02','orden':1,'activo':True,'marcas':[]},
  {'id':'e-ika','iniciales':'IKA','nombre':'Iker','colectivo':'multi','inicio':'2026-01-05','orden':1,'activo':True,'marcas':[]},
  {'id':'e-omt','iniciales':'OMT','nombre':'Oscar','colectivo':'multi','inicio':'2026-01-05','orden':2,'activo':True,'marcas':[]}],
 'excepciones':[{'empleado_id':'e-omt','fecha':'2026-11-25','codigo':'N','cubre':'campo'},{'empleado_id':'e-omt','fecha':'2026-11-26','codigo':'M','cubre':'control'}],
 'semanas_especiales':[],'horas_turno':[{'anio':2026,'codigo':c,'horas':h} for c,h in [('M',8),('T',8),('N',8),('P',8),('I',7)]],
 'config_horas':[{'anio':2026,'horas_dia_exceso':8,'dias_vacaciones':23,'dias_ld':2}],'horas_anuales':[]}
IKA={'iniciales':'IKA','rol':'empleado','empleadoId':'e-ika'}
ADM={'iniciales':'ADM','rol':'administrador','empleadoId':'e-adm'}
CO1={'iniciales':'CO1','rol':'empleado','empleadoId':'e-co1'}
def celda(pg,f): return pg.locator(f'.dia-calendario[data-fecha="{f}"]')
with sync_playwright() as p:
    print('1) Editor de turnos de quien es de turno múltiple')
    b,pg,errs=nueva(p,IKA,DB)
    comprobar('sin ciclo: un día sin turno puesto sale F', celda(pg,'2026-11-18').inner_text().strip().endswith('F'), celda(pg,'2026-11-18').inner_text())
    pg.evaluate("abrirSelectorTurno('2026-11-20')"); pg.wait_for_selector('.selector-cubre')
    chips=pg.locator('.chip-cubre').all_inner_texts()
    comprobar('ofrece los dos puestos que sirve, con su abreviatura', chips==['CT · Operadores de Control','CP · Operadores de Campo'], str(chips))
    comprobar('pregunta «¿en qué puesto?»', '¿en qué puesto?' in pg.locator('.bloque-cubre').inner_text())
    pg.locator('.opcion-turno[data-codigo="M"]').click(); pg.wait_for_timeout(300)
    comprobar('M sin elegir puesto: avisa y no guarda', 'Elige el puesto' in pg.locator('.bloque-cubre').inner_text() and pg.evaluate("window.__db.excepciones.filter(e=>e.empleado_id=='e-ika').length")==0)
    pg.locator('.chip-cubre[data-cubre="control"]').click(); pg.locator('.opcion-turno[data-codigo="M"]').click(); pg.wait_for_timeout(600)
    ex=pg.evaluate("window.__db.excepciones.filter(e=>e.empleado_id=='e-ika')")
    comprobar('M con puesto Control se guarda con cubre=control', ex==[{'empleado_id':'e-ika','fecha':'2026-11-20','codigo':'M','cubre':'control'}], str(ex))
    comprobar('la celda enseña la etiqueta CT', celda(pg,'2026-11-20').locator('.cubre-tag-texto').inner_text()=='CT', celda(pg,'2026-11-20').inner_html())
    pg.evaluate("abrirSelectorTurno('2026-11-21')"); pg.wait_for_selector('.selector-cubre')
    comprobar('recuerda el último puesto elegido', 'elegido' in (pg.locator('.chip-cubre[data-cubre="control"]').get_attribute('class') or ''))
    pg.locator('.chip-cubre[data-cubre="campo"]').click(); pg.locator('.opcion-turno[data-codigo="T"]').click(); pg.wait_for_timeout(600)
    comprobar('T en Campo: etiqueta CP', celda(pg,'2026-11-21').locator('.cubre-tag-texto').inner_text()=='CP')
    pg.evaluate("abrirSelectorTurno('2026-11-22')"); pg.wait_for_selector('.selector-cubre'); pg.locator('.opcion-turno[data-codigo="P"]').click(); pg.wait_for_timeout(600)
    comprobar('P no pide puesto y no lleva etiqueta', celda(pg,'2026-11-22').locator('.cubre-tag').count()==0 and celda(pg,'2026-11-22').inner_text().strip().endswith('P'))
    pg.evaluate("abrirSelectorTurno('2026-11-23')"); pg.wait_for_selector('.selector-cubre')
    comprobar('puede poner todos los turnos (también S y vacaciones)', all(pg.locator(f'.opcion-turno[data-codigo="{c}"]').count()==1 for c in ['M','T','N','S','P','I','F','V','B','LD']))
    pg.evaluate("ocultarDetalleDia()")
    pg.screenshot(path='/tmp/t24_mes.png')
    comprobar('ve las horas anuales (como los de turnos)', pg.evaluate("veHoras(obtenerEmpleadoActual())") is True)
    # 2) Anual
    print('2) Calendario anual')
    opts=pg.evaluate("colectivosVisiblesAnual().map(c=>c.codigo)")
    comprobar('ve el anual de su colectivo y de los que sirve', set(opts)>={'multi','control','campo'} and 'jefes' not in opts, str(opts))
    pg.evaluate("verCalendario(2026,'control')"); pg.wait_for_selector('.tabla-anual-unificada')
    cab=pg.locator('.tabla-anual-unificada th.th-vertical').all_inner_texts()
    comprobar('en Control aparecen Iker y Oscar como columnas propias (no «cubre»)', 'Iker' in cab and 'Oscar' in cab and not any('cubre' in x for x in cab), str(cab))
    def an(emp,f): return pg.evaluate(f"(document.querySelector('.td-celda-turno[data-emp=\"{emp}\"][data-fecha=\"{f}\"]')||{{}}).textContent ?? null")
    comprobar('Iker en Control: M el 20/11 (con etiqueta CT)', (an('e-ika','2026-11-20') or '').replace(' ','').startswith('M') and 'CT' in (an('e-ika','2026-11-20') or ''), str(an('e-ika','2026-11-20')))
    comprobar('Iker en Control: el T del 21/11 es de Campo → celda vacía', an('e-ika','2026-11-21') is None)
    comprobar('Iker en Control: P el 22/11 se ve (vale para los dos puestos)', (an('e-ika','2026-11-22') or '').strip().startswith('P'), str(an('e-ika','2026-11-22')))
    comprobar('Oscar en Control: M el 26/11 sí, N del 25/11 (Campo) no', an('e-omt','2026-11-25') is None and (an('e-omt','2026-11-26') or '').strip().startswith('M'))
    pg.evaluate("verCalendario(2026,'campo')"); pg.wait_for_selector('.tabla-anual-unificada')
    comprobar('en Campo: Iker T el 21/11 sí y M del 20/11 no', (an('e-ika','2026-11-21') or '').strip().startswith('T') and an('e-ika','2026-11-20') is None)
    pg.evaluate("verCalendario(2026,'multi')"); pg.wait_for_selector('.tabla-anual-unificada')
    comprobar('en su propio colectivo ve todos sus turnos', (an('e-ika','2026-11-20') or '').startswith('M') and (an('e-ika','2026-11-21') or '').startswith('T'))
    pg.evaluate("verCalendario(2026,'control')"); pg.wait_for_selector('.tabla-anual-unificada'); pg.screenshot(path='/tmp/t24_anual.png')
    comprobar('sin errores de JavaScript', not errs, str(errs)); b.close()
    print('3) Quien no es de turno múltiple')
    b,pg,errs=nueva(p,CO1,DB)
    pg.evaluate("abrirSelectorTurno('2026-11-20')"); pg.wait_for_timeout(300)
    comprobar('un operador de Control normal no ve selector de puesto', pg.locator('.selector-cubre').count()==0)
    pg.evaluate("ocultarDetalleDia()")
    pg.evaluate("verCalendario(2026,'control')"); pg.wait_for_selector('.tabla-anual-unificada')
    comprobar('y en el anual de Control ve a los titulares múltiples', pg.locator('.tabla-anual-unificada th.th-multiple').count()==2)
    comprobar('sin errores de JavaScript', not errs, str(errs)); b.close()
    print('4) Buscar un día (administrador)')
    b,pg,errs=nueva(p,ADM,DB)
    pg.evaluate("(async()=>{ document.getElementById('fecha').value='2026-11-26'; await consultar(); })()"); pg.wait_for_selector('.resultado-grid')
    bloques=pg.evaluate("[...document.querySelectorAll('.grupo-titulo')].map(h=>[h.textContent, [...h.nextElementSibling.querySelectorAll('.resultado-celda, .resultado-item, *')].map(x=>x.textContent).join(' ')])")
    ctrl=[x for x in bloques if 'Control' in x[0]]
    comprobar('Buscar un día: en Control sale Oscar con la etiqueta del puesto (no «cubre»)', bool(ctrl) and 'Oscar · CT' in ctrl[0][1] and 'cubre' not in ctrl[0][1], str(ctrl))
    comprobar('sin errores de JavaScript', not errs, str(errs)); b.close()
    print('5) Administración')
    b,pg,errs=nueva(p,ADM,DB)
    pg.click('#infoUsuario'); pg.click('#btnAdminEmpleados'); pg.wait_for_selector('.admin-grupo')
    g=pg.locator('summary', has_text='Personal a turnos').first; g.click()
    comprobar('el turno múltiple está dentro de personal a turnos', pg.locator('.admin-subdesplegable > summary', has_text='Turno múltiple').count()==1)
    comprobar('hay formulario para crear otro turno múltiple', pg.locator('button', has_text='Crear turno múltiple').count()==1)
    pg.locator('.admin-subdesplegable > summary', has_text='Operadores de Control').first.click()
    comprobar('los colectivos de turnos tienen su abreviatura', pg.locator('input[aria-label="Abreviatura de Operadores de Control"]').input_value()=='CT')
    pg.locator('input[aria-label="Abreviatura de Operadores de Control"]').fill('opc'); pg.locator('.admin-fila-solapes:has(input[aria-label="Abreviatura de Operadores de Control"]) button').click(); pg.wait_for_timeout(400)
    comprobar('guardar abreviatura la pone en mayúsculas', pg.evaluate("window.__db.colectivos.find(c=>c.codigo=='control').abreviatura")=='OPC')
    pg.locator('.admin-subdesplegable > summary', has_text='Turno múltiple').first.click()
    cajas=pg.locator('.admin-subdesplegable[open] .admin-fila-sirve input[type=checkbox]')
    estados={pg.locator('.admin-subdesplegable[open] .admin-fila-sirve label').nth(i).inner_text().strip():cajas.nth(i).is_checked() for i in range(cajas.count())}
    comprobar('enseña a qué colectivos sirve (Control y Campo marcados, Jefes no)', estados.get('Operadores de Control') and estados.get('Operadores de Campo') and not estados.get('Jefes de Turno'), str(estados))
    pg.locator('.admin-subdesplegable[open] .admin-fila-sirve label', has_text='Jefes de Turno').locator('input').check()
    pg.locator('.admin-fila-solapes:has(.admin-fila-sirve) button', has_text='Guardar').click(); pg.wait_for_timeout(500)
    comprobar('cambiar a qué sirve se guarda', pg.evaluate("window.__db.colectivos.find(c=>c.codigo=='multi').sirve")==['campo','control','jefes'] if False else set(pg.evaluate("window.__db.colectivos.find(c=>c.codigo=='multi').sirve"))=={'campo','control','jefes'})
    # crear uno nuevo
    pg.fill('input[aria-label="Nombre del turno múltiple nuevo"]','Refuerzo'); pg.locator('button', has_text='Crear turno múltiple').click(); pg.wait_for_timeout(400)
    comprobar('sin elegir colectivos no lo crea', pg.evaluate("window.__db.colectivos.some(c=>c.nombre=='Refuerzo')") is False)
    pg.locator('.admin-form-multiple .admin-fila-sirve label', has_text='Jefes de Turno').locator('input').check()
    pg.locator('button', has_text='Crear turno múltiple').click(); pg.wait_for_timeout(700)
    nuevo=pg.evaluate("window.__db.colectivos.find(c=>c.nombre=='Refuerzo')")
    comprobar('crear con un colectivo funciona', nuevo and nuevo['tipo']=='multiple' and nuevo['sirve']==['jefes'], str(nuevo))
    comprobar('el nuevo sale en personal a turnos', pg.locator('.admin-subdesplegable > summary', has_text='Refuerzo').count()==1)
    if not pg.locator('.admin-subdesplegable > summary', has_text='Refuerzo').first.evaluate("e=>e.parentElement.open"): pg.locator('.admin-subdesplegable > summary', has_text='Refuerzo').first.click()
    pg.locator('.admin-subdesplegable:has(> summary:has-text("Refuerzo")) button', has_text='Borrar subgrupo').click(); pg.wait_for_timeout(600)
    comprobar('se puede borrar si no tiene empleados', pg.evaluate("window.__db.colectivos.some(c=>c.nombre=='Refuerzo')") is False)
    # la ficha de un empleado del múltiple: sin casilla de horas
    if not pg.locator('.admin-subdesplegable > summary', has_text='Turno múltiple').first.evaluate("e=>e.parentElement.open"): pg.locator('.admin-subdesplegable > summary', has_text='Turno múltiple').first.click()
    pg.locator('.admin-fila', has_text='Iker').locator('text=Editar').first.click(); pg.wait_for_selector('.admin-formulario')
    comprobar('en su ficha no sale la casilla de resumen de horas (ya lo ven)', not pg.locator('.admin-formulario .admin-check', has_text='resumen de horas').is_visible())
    comprobar('y el desplegable de colectivo lo incluye entre los de turnos', 'Turno múltiple' in pg.evaluate("[...document.querySelectorAll('.admin-formulario select optgroup')].find(o=>o.label.includes('turnos')).innerText"))
    comprobar('sin errores de JavaScript', not errs, str(errs)); b.close()
print('\nFALLOS:' if fallos else '\nTodo OK', fallos)
