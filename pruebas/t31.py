from run import *
import json, sys
# Fase 31: icono de la app en la cabecera y en la pantalla de acceso
fallos=[]
def comprobar(n, c, d=''):
    print(('  OK  ' if c else '  FALLO '), n, '' if c else d)
    if not c: fallos.append(n)
DB={'colectivos':[{'codigo':'turnos','nombre':'Turnos','icono':'T','puesto':'Turno','patron':['M','M','T','T','N','N','F','F'],'dias_solape':0,'orden':1,'tipo':'turnos','abreviatura':None,'sirve':[]}],
    'empleados':[{'id':'e-ct','iniciales':'CTA','nombre':'Persona Uno','colectivo':'turnos','inicio':'2026-01-05','orden':1,'activo':True,'marcas':[]}],
    'excepciones':[],'semanas_especiales':[],'horas_turno':[],'config_horas':[],'horas_anuales':[]}
def nueva(p, vp):
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':vp[0],'height':vp[1]}); pg=ctx.new_page(); errs=[]
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.route('**/@supabase/supabase-js@2', lambda r: r.fulfill(body=FAKE, content_type='application/javascript')); pg.route('**/fonts.googleapis.com/**', lambda r: r.abort())
    pg.add_init_script('window.__USER='+json.dumps({'iniciales':'CTA','rol':'empleado','empleadoId':'e-ct'})+';window.__DB_INIT='+json.dumps(DB)); pg.clock.install(time='2027-01-18T10:00:00'); pg.goto('http://127.0.0.1:8765/index.html'); pg.wait_for_selector('.dia-calendario', timeout=8000)
    return b,pg,errs
with sync_playwright() as p:
    for nombre,vp in (('movil',(360,740)),('escritorio',(1280,800))):
        print(nombre)
        b,pg,errs=nueva(p,vp)
        r=pg.evaluate("""() => { const i=document.querySelector('.topbar .marca-icono img'); const h=document.querySelector('.topbar h1'); const u=document.querySelector('.topbar .usuarioCabecera');
            const b=document.querySelector('.topbar-interior').getBoundingClientRect();
            return { ok: !!i && i.naturalWidth>0, w:i&&i.getBoundingClientRect().width, h1w:h.getBoundingClientRect().width, h1sw:h.scrollWidth, desborda: document.documentElement.scrollWidth>innerWidth, derecha: u.getBoundingClientRect().right<=innerWidth+1, alto:b.height, src:i&&i.getAttribute('src') } }""")
        print('   ',r)
        comprobar(nombre+': el icono de la cabecera carga', r['ok'] and r['src']=='img/logo-app.png')
        comprobar(nombre+': la página no se desborda y el título cabe', (not r['desborda']) and r['derecha'] and r['h1sw']<=r['h1w']+1, str(r))
        pg.screenshot(path=f'/home/claude/t31_cabecera_{nombre}.png', clip={'x':0,'y':0,'width':vp[0],'height':90})
        pg.evaluate("pantallaAcceso('<h2>Acceso</h2><p>Texto de ejemplo</p>')"); pg.wait_for_timeout(300)
        a=pg.evaluate("""()=>{const i=document.querySelector('.acceso-logo img'); return {ok:i.naturalWidth>0,w:i.getBoundingClientRect().width,h:i.getBoundingClientRect().height,alt:i.alt}}""")
        print('   ',a)
        comprobar(nombre+': el icono del acceso carga y mide ~76 px', a['ok'] and 70<=a['w']<=80 and 70<=a['h']<=80 and a['alt']=='Calendario BBE', str(a))
        pg.screenshot(path=f'/home/claude/t31_acceso_{nombre}.png')
        comprobar(nombre+': sin errores de JavaScript', not errs, str(errs)); b.close()
print('FALLOS:', fallos); sys.exit(1 if fallos else 0)
