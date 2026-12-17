from run import *
import json, csv, collections
# Fase 25: marcas X/Y, etiqueta de puesto arriba a la derecha y carga del cuadrante desde el CSV de la plantilla.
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
CSV='ejemplo_carga_2027.csv'
filas=list(csv.DictReader(open(CSV,encoding='utf-8-sig'),delimiter=';'))
esp_marcas=collections.Counter(); sem=set()
import datetime as dt
for r in filas:
    if r['marca']:
        d=dt.date.fromisoformat(r['fecha']); sem.add((r['iniciales'], d-dt.timedelta(days=d.weekday()), r['marca']))
for _,_,m in sem: esp_marcas[m]+=1
esp_puesto=collections.Counter(r['puesto'] for r in filas if r['puesto'])
with sync_playwright() as p:
    print('1) Pantalla «Importar cuadrante»')
    b,pg,errs=nueva(p,ADM,DB)
    comprobar('hay botón «Importar cuadrante» en el menú del administrador', pg.locator('#btnAdminImportar').count()==1)
    pg.evaluate("verImportarCuadrante()"); pg.wait_for_selector('input[type=file]')
    comprobar('el botón Importar empieza desactivado', pg.locator('.importar-acciones button').is_disabled())
    pg.set_input_files('input[type=file]', CSV); pg.wait_for_selector('.importar-zona .admin-aviso', timeout=8000)
    txt=pg.locator('.importar-zona').inner_text()
    comprobar('resumen: 1.496 filas del 2027-01-01 al 2028-01-09', '1496' in txt and '2027-01-01' in txt and '2028-01-09' in txt, txt[:300])
    comprobar('resumen: 4 personas con 374 días cada una', all(x in txt for x in ['Iker (IKA): 374','Oscar (OMT): 374','Hector (HGL): 374','Asier (AEG): 374']), txt[:500])
    comprobar('resumen: M, T y N por puesto (CP 164, CT 158)', f"CP: {esp_puesto['CP']}" in txt and f"CT: {esp_puesto['CT']}" in txt, txt[:600])
    comprobar('resumen: 30 semanas con marca', 'Semanas con marca: 30' in txt.replace('\n',' '), txt[:700])
    comprobar('el botón Importar se activa', pg.locator('.importar-acciones button').is_enabled())
    pg.locator('.importar-acciones button').click(); pg.wait_for_selector('.importar-zona .admin-ok strong:has-text("Cuadrante importado")', timeout=8000)
    envio=pg.evaluate("window.__ultimaImportacion")
    comprobar('se envían las 1.496 filas con puesto y marca', len(envio)==1496 and envio[0]=={'fecha':'2027-01-01','iniciales':filas[0]['iniciales'],'turno':filas[0]['turno'],'puesto':filas[0]['puesto'],'marca':filas[0]['marca']}, str(envio[:1]))
    db=pg.evaluate("window.__db")
    comprobar('quedan 1.496 días y 30 semanas con marca', len([e for e in db['excepciones'] if e['fecha']>='2027-01-01'])==1496 and len(db['semanas_especiales'])==30, f"{len(db['excepciones'])} {len(db['semanas_especiales'])}")
    comprobar('lo que tenía puesto IKA el 05/01 se ha sustituido', next(e for e in db['excepciones'] if e['empleado_id']=='e-ika' and e['fecha']=='2027-01-05')['codigo']!='V')
    comprobar('a cada persona se le activan las marcas que usa', all(set(e['marcas'])=={'Xct','Yct','Xcp','Ycp'} for e in db['empleados'] if e['colectivo']=='multi'), str([e['marcas'] for e in db['empleados'] if e['colectivo']=='multi']))
    comprobar('sin errores de JavaScript', not errs, str(errs)); b.close()

    print('2) Ficheros con errores')
    def malo(nombre, cambio):
        txt=open(CSV,encoding='utf-8-sig').read().split('\n'); cambio(txt); open('/tmp/'+nombre,'w',encoding='utf-8').write('\n'.join(txt)); return '/tmp/'+nombre
    b,pg,errs=nueva(p,ADM,DB); pg.evaluate("verImportarCuadrante()"); pg.wait_for_selector('input[type=file]')
    def probar(nombre, cambio, esperado):
        f=malo(nombre,cambio); pg.set_input_files('input[type=file]', f); pg.wait_for_selector('.importar-zona .admin-aviso', timeout=8000); pg.wait_for_timeout(300)
        t=pg.locator('.importar-zona').inner_text()
        comprobar(f'{nombre}: avisa y no deja importar', esperado in t and pg.locator('.importar-acciones button').is_disabled(), t[:250])
    probar('m1.csv', lambda l: l.__setitem__(4, l[4].replace(';'+filas[3]['iniciales']+';',';ZZZ;')), 'ZZZ')
    def sin_puesto(l):
        i=next(k for k,x in enumerate(l[1:],1) if ';M;' in x); parts=l[i].split(';'); parts[3]=''; l[i]=';'.join(parts)
    probar('m2.csv', sin_puesto, 'sin un puesto válido')
    probar('m3.csv', lambda l: l.__setitem__(2, l[2].replace('2027-01-01','2027-1-1')), 'no es válida')
    def marca_mala(l):
        i=next(k for k,x in enumerate(l[1:],1) if x.rstrip().endswith('ct') or x.rstrip().endswith('cp')); l[i]=l[i].rstrip()[:-3]+'Qqq'
    probar('m4.csv', marca_mala, 'no es válida')
    probar('m5.csv', lambda l: l.__setitem__(slice(0,1), ['fecha;nombre;turno;puesto;marca']), 'Faltan columnas')
    comprobar('sin errores de JavaScript', not errs, str(errs)); b.close()

    print('3) CSV con coma, comillas y sin BOM también se lee')
    b,pg,errs=nueva(p,ADM,DB); pg.evaluate("verImportarCuadrante()"); pg.wait_for_selector('input[type=file]')
    pequeno='fecha,iniciales,turno,puesto,marca\n2027-02-01,IKA,M,CT,\n"2027-02-01","OMT","N","cp",\n2027-02-02,IKA,F,,\n\n\n'
    open('/tmp/peq.csv','w').write(pequeno); pg.set_input_files('input[type=file]','/tmp/peq.csv'); pg.wait_for_selector('.importar-zona .admin-ok', timeout=8000)
    comprobar('lee 3 filas (las vacías del final se ignoran)', '3</strong> filas' in pg.locator('.importar-zona').inner_html(), pg.locator('.importar-zona').inner_text()[:200])
    comprobar('sin errores de JavaScript', not errs, str(errs)); b.close()

    print('4) Cómo se ve para quien tiene el cuadrante cargado')
    db2=pg_db=None
    b,pg,errs=nueva(p,ADM,DB); pg.evaluate("verImportarCuadrante()"); pg.wait_for_selector('input[type=file]'); pg.set_input_files('input[type=file]', CSV); pg.wait_for_selector('.importar-zona .admin-ok'); pg.locator('.importar-acciones button').click(); pg.wait_for_selector('.importar-zona .admin-ok strong:has-text("importado")')
    dbf=pg.evaluate("window.__db"); b.close()
    b,pg,errs=nueva(p,IKA,dbf)
    ika=[r for r in filas if r['iniciales']=='IKA']
    dia_ct=next(r for r in ika if r['puesto'] and r['fecha'].startswith('2027-01') and not r['marca'])
    NOMBRE={'CT':'Operadores de Control','CP':'Operadores de Campo'}
    dia_marca=next(r for r in ika if r['marca'] in ('Xct','Yct') and r['fecha'].startswith('2027-01'))
    def celda(f): return pg.locator(f'.dia-calendario[data-fecha="{f["fecha"]}"]')
    comprobar('un M/T/N: arriba a la derecha pone su puesto ('+dia_ct['puesto']+')', celda(dia_ct).locator('.mitad-arriba .puesto-codigo').inner_text()==dia_ct['puesto'], celda(dia_ct).inner_html()[:300])
    comprobar('y abajo la letra del turno', celda(dia_ct).locator('.mitad-abajo').inner_text().strip()==dia_ct['turno'])
    comprobar('ya no sale la etiqueta flotante ni el icono de «cambiado a mano»', pg.locator('.cubre-tag').count()==0 and pg.locator('.dia-calendario.editado').count()==0)
    arr=celda(dia_marca).locator('.mitad-arriba .marca-codigo').inner_text()
    comprobar('una semana de partida enseña su marca (Xct / Yct) arriba', arr==dia_marca['marca'], arr)
    comprobar('y la marca no va acompañada de etiqueta de puesto', celda(dia_marca).locator('.puesto-codigo').count()==0)
    pg.screenshot(path='/tmp/t25_mes.png')
    # estrella de Google en una celda con puesto: sin pisarse
    pg.evaluate(f"(() => {{ const c=document.querySelector('.dia-calendario[data-fecha=\"{dia_ct['fecha']}\"]'); c.append(Object.assign(document.createElement('span'),{{className:'estrella-google',textContent:'★'}})); }})()")
    pg.screenshot(path='/tmp/t25_estrella.png')
    r1=pg.evaluate(f"(() => {{ const c=document.querySelector('.dia-calendario[data-fecha=\"{dia_ct['fecha']}\"]'); const e=c.querySelector('.estrella-google').getBoundingClientRect(), t=c.querySelector('.puesto-codigo').getBoundingClientRect(); return !(e.right<t.left||e.left>t.right||e.bottom<t.top||e.top>t.bottom); }})()")
    comprobar('la estrella de Google no se solapa con la etiqueta del puesto', r1 is False)
    r2=pg.evaluate(f"(() => {{ const c=document.querySelector('.dia-calendario[data-fecha=\"{dia_ct['fecha']}\"]'); const e=c.querySelector('.estrella-google').getBoundingClientRect(), t=c.querySelector('.turno-dia').getBoundingClientRect(); return !(e.right<t.left||e.left>t.right||e.bottom<t.top||e.top>t.bottom); }})()")
    comprobar('ni con la letra del turno', r2 is False)
    # ficha del día
    celda(dia_ct).click(); pg.wait_for_selector('#panelDetalleDia')
    comprobar('la ficha del día dice el puesto', 'Puesto' in pg.locator('#panelDetalleDia').inner_text() and (dia_ct['puesto']+' · '+NOMBRE[dia_ct['puesto']] in pg.locator('#panelDetalleDia').inner_text()), pg.locator('#panelDetalleDia').inner_text()[:300])
    pg.evaluate("ocultarDetalleDia()")
    # anual
    pg.evaluate("verCalendario(2027,'control')"); pg.wait_for_selector('.tabla-anual-unificada')
    comprobar('el anual no lleva etiquetas de puesto ni iconos de cambio', pg.locator('.td-etiqueta-puesto').count()==0 and pg.locator('.td-celda-turno.editado').count()==0)
    comprobar('en el anual de Control NO salen celdas partidas ni marcas de semana (solo las letras)', pg.locator('.tm-arriba').count()==0 and pg.locator('.td-celda-turno.con-marca').count()==0)
    comprobar('sin errores de JavaScript', not errs, str(errs)); b.close()

    print('5) Marcas de administración')
    b,pg,errs=nueva(p,ADM,dbf)
    pg.evaluate("verSemanasAdmin ? verSemanasAdmin() : null") if False else None
    cods=pg.evaluate("Object.keys(MARCAS)")
    comprobar('el catálogo incluye las seis marcas nuevas', all(m in cods for m in ['Xct','Yct','Xcp','Ycp','Xjt','Yjt']), str(cods))
    comprobar('cada una tiene su color definido', pg.evaluate("['xct','yct','xcp','ycp','xjt','yjt'].every(c => getComputedStyle(document.documentElement).getPropertyValue('--'+c+'-bg').trim().length>0)"))
    comprobar('y se pueden recolorear como las demás', pg.evaluate("['Xct','Yct','Xcp','Ycp','Xjt','Yjt'].every(c => PREFIJO_COLOR[c])"))
    comprobar('sin errores de JavaScript', not errs, str(errs)); b.close()
print('\nFALLOS:' if fallos else '\nTodo OK', fallos)
