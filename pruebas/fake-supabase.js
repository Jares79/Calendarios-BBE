// Supabase simulado en memoria para probar la app sin internet
(function () {
  const U = window.__USER || { iniciales: 'CTA', rol: 'empleado', empleadoId: 'e-ct' };
  const P = ['P','P','P','P','I','F','F'];
  const db = {
    colectivos: [
      { codigo:'jefes', nombre:'Jefes de Turno', icono:'J', puesto:'Jefe de Turno', patron:['M','M','T','T','N','N','F','F'], dias_solape:3, orden:1, tipo:'turnos' },
      { codigo:'correturnos', nombre:'Correturnos', icono:'C', puesto:'Correturno', patron:P, dias_solape:0, orden:4, tipo:'correturnos' },
      { codigo:'jornada', nombre:'Sin subgrupo', icono:'H', puesto:'Personal de jornada partida', patron:P, dias_solape:0, orden:5, tipo:'otro' }
    ],
    empleados: [
      { id:'e-jefe', iniciales:'JEF', nombre:'Jefe Uno', colectivo:'jefes', inicio:'2026-03-02', orden:1, activo:true, marcas:[] },
      { id:'e-jefe2', iniciales:'JE2', nombre:'Jefe Dos', colectivo:'jefes', inicio:'2026-03-04', orden:2, activo:true, marcas:[] },
      { id:'e-jefe3', iniciales:'JE3', nombre:'Jefe Tres', colectivo:'jefes', inicio:'2026-03-06', orden:3, activo:true, marcas:[] },
      { id:'e-ct', iniciales:'CTA', nombre:'Corre Uno', colectivo:'correturnos', inicio:'2026-01-05', orden:1, activo:true, marcas:['CTD','CT1','CT2','CT3','CT4','CTY'] },
      { id:'e-ct2', iniciales:'CTB', nombre:'Corre Dos', colectivo:'correturnos', inicio:'2026-01-05', orden:2, activo:true, marcas:['CTD','CT1','CT2','CT3','CT4','CTY'] },
      { id:'e-jp', iniciales:'JPA', nombre:'Partida Uno', colectivo:'jornada', inicio:'2026-01-05', orden:1, activo:true, marcas:['D'] }
    ],
    festivos: [ { fecha:'2026-12-08', nombre:'Inmaculada' }, { fecha:'2026-11-18', nombre:'Prueba' } ],
    intensivas: [ { id:'i1', desde:'2026-06-15', hasta:'2026-09-15', nota:null } ],
    excepciones: [ { empleado_id:'e-ct', fecha:'2026-11-17', codigo:'M' } ],
    semanas_especiales: [
      { empleado_id:'e-ct', semana:'2026-11-16', codigo:'CT2' },
      { empleado_id:'e-jp', semana:'2026-11-16', codigo:'D' }
    ],
    horas_turno: [], config_horas: [], horas_anuales: [], horas_dia: [],
    cambios_hechos: [], push_suscripciones: [],
    marcas_dia: [], cambios_solicitudes: [], cambios_dias: [], cambios_mensajes: [],
    perfiles: [ { id:'u1', iniciales:U.iniciales, rol:U.rol, empleado_id:U.empleadoId, activo:true } ]
  };
  // Fase 21: segundo calendario (la pareja). Con window.__sinPareja = true se simula que falta el SQL en Supabase.
  if (!window.__sinPareja) Object.assign(db, { pareja_config: [], pareja_turnos: [], pareja_dias: [] });
  if (window.__DB_INIT) Object.assign(db, window.__DB_INIT);
  window.__db = db; window.__writes = [];
  const ops = { eq:(a,b)=>a===b, gte:(a,b)=>a>=b, lte:(a,b)=>a<=b, in:(a,b)=>b.includes(a) };
  function qb(table) {
    let desc=false, lim=null, op='select', filters=[], orders=[], rng=null, payload=null, opts={}, sel=false, uno=false;
    const run = () => {
      let rows = db[table];
      if (table==='ics_enlaces' && rows) rows = rows.filter(r => r.empleado_id===U.empleadoId);   // RLS: solo el dueño
      if (!rows) return { data:null, error:{ message:'relation does not exist' } };
      const match = r => filters.every(([k,f,v]) => ops[f](r[k], v));
      if (op==='upsert') {
        [].concat(payload).forEach(n => { const keys = opts.onConflict.split(',');
          const i = rows.findIndex(r => keys.every(k => r[k]===n[k])); if (i>=0) Object.assign(rows[i], n); else rows.push({...n}); });
        window.__writes.push(['upsert',table]); return { data:null, error:null };
      }
      if (op==='delete') { db[table] = rows.filter(r => !match(r)); window.__writes.push(['delete',table]); return { data:null, error:null }; }
      if (op==='insert') { rows.push(...[].concat(payload)); return { data:null, error:null }; }
      if (op==='update') { const t = rows.filter(match); t.forEach(r=>Object.assign(r,payload)); return { data:t, error:null }; }
      let out = rows.filter(match).slice();
      orders.forEach(k => out.sort((a,b)=> String(a[k]).localeCompare(String(b[k]))));
      if (desc) out.reverse();
      if (lim!==null) out = out.slice(0, lim);
      if (rng) out = out.slice(rng[0], rng[1]+1);
      if (uno) return { data: out.length ? JSON.parse(JSON.stringify(out[0])) : null, error:null };
      return { data: JSON.parse(JSON.stringify(out)), error:null };
    };
    const self = {
      select(){ sel=true; return self; }, maybeSingle(){ uno=true; return self; }, order(k,o){ orders.push(k); if (o && o.ascending===false) desc=true; return self; }, limit(n){ lim=n; return self; }, range(a,b){ rng=[a,b]; return self; },
      eq(k,v){ filters.push([k,'eq',v]); return self; }, gte(k,v){ filters.push([k,'gte',v]); return self; },
      lte(k,v){ filters.push([k,'lte',v]); return self; }, in(k,v){ filters.push([k,'in',v]); return self; },
      upsert(p,o){ op='upsert'; payload=p; opts=o||{}; return self; }, delete(){ op='delete'; return self; },
      insert(p){ op='insert'; payload=p; return self; }, update(p){ op='update'; payload=p; return self; },
      then(res, rej){ return Promise.resolve(run()).then(res, rej); }
    };
    return self;
  }
  const canales = [];
  window.__emitir = (tabla, cambio) => canales.forEach(c => c.manejadores.forEach(m => { if (m.filtro.table === tabla) m.cb(cambio); }));
  window.__reconectar = () => canales.forEach(c => c.estadoCb && c.estadoCb('SUBSCRIBED'));
  const client = {
    from: qb,
    functions: { invoke: async (nombre, o) => { window.__invocado = [nombre, o && o.body]; return { data:{ ok:true, enviados: db.push_suscripciones.length }, error:null }; } },
    // Realtime simulado: las pruebas lanzan cambios con window.__emitir(tabla, { eventType, new, old })
    channel(nombre) {
      const c = { nombre, manejadores: [], estadoCb: null,
        on(tipo, filtro, cb) { c.manejadores.push({ filtro, cb }); return c; },
        subscribe(cb) { c.estadoCb = cb; canales.push(c); setTimeout(() => cb && cb('SUBSCRIBED'), 0); return c; } };
      return c;
    },
    auth: { getSession: async()=>({ data:{ session:{ user:{id:'u1'} } } }), signOut: async()=>({}), onAuthStateChange(){} },
    rpc: async (name, a) => {
      a = a || {};
      const me = U.empleadoId, nowIso = new Date().toISOString(), hoy = nowIso.slice(0,10);
      const emp = id => db.empleados.find(e => e.id === id);
      const sol = id => db.cambios_solicitudes.find(s => s.id === id);
      const ok = (x) => ({ data: Object.assign({ ok:true }, x||{}), error:null });
      if (name==='admin_publicar_novedad' || name==='admin_editar_novedad' || name==='admin_borrar_novedad') {
        if (U.rol!=='administrador') return { data:{ ok:false, motivo:'no_autorizado' }, error:null };
        if (!db.novedades) return { data:null, error:{ message:'function does not exist' } };
        if (name==='admin_borrar_novedad') { db.novedades = db.novedades.filter(n => n.id!==a.p_id); return { data:{ ok:true }, error:null }; }
        if (!(a.p_titulo||'').trim() || !(a.p_texto||'').trim()) return { data:{ ok:false, motivo:'datos_invalidos' }, error:null };
        if (name==='admin_editar_novedad') { const n = db.novedades.find(x=>x.id===a.p_id); Object.assign(n, { titulo:a.p_titulo.trim(), texto:a.p_texto.trim() }); return { data:{ ok:true }, error:null }; }
        db.novedades.push({ id:'nv'+(db.novedades.length+1), titulo:a.p_titulo.trim(), texto:a.p_texto.trim(), creada_en:new Date(Date.now()+db.novedades.length*1000).toISOString() });
        window.__avisoPush = 'novedad';
        return { data:{ ok:true }, error:null };
      }
      if (name==='marcar_novedades_vistas') { if (!db.novedades_lectura) return { data:null, error:{ message:'function does not exist' } }; db.novedades_lectura = [{ user_id:'u1', visto_hasta:new Date(Date.now()+60000).toISOString() }]; return { data:{ ok:true }, error:null }; }
      const no = (m) => ({ data:{ ok:false, motivo:m }, error:null });
      if (name==='ics_generar' || name==='ics_desactivar') {   // fase 30
        if (!db.ics_enlaces) return { data:null, error:{ code:'PGRST202', message:'Could not find the function' } };
        if (!['empleado','supervisor'].includes(U.rol)) return no('no_autorizado');
        const yo = db.empleados.find(e => e.id===me);
        window.__writes.push(['rpc', name]);
        if (name==='ics_desactivar') { db.ics_enlaces.forEach(r => { if (r.empleado_id===me) r.activo = false; }); return ok(); }
        if (!yo || !yo.ics_activo) return no('no_habilitado');
        let t = ''; const h = '0123456789abcdef'; for (let i=0;i<64;i++) t += h[Math.floor(Math.random()*16)];
        const f = db.ics_enlaces.find(r => r.empleado_id===me);
        if (f) Object.assign(f, { token:t, activo:true }); else db.ics_enlaces.push({ empleado_id:me, token:t, activo:true, creado_en:new Date().toISOString() });
        return ok({ token:t });
      }
      if (name==='admin_guardar_ics_activo') {
        if (U.rol!=='administrador') return no('no_autorizado');
        const e = db.empleados.find(x => x.id===a.p_empleado); if (!e) return no('no_encontrado');
        e.ics_activo = a.p_activo; if (!a.p_activo && db.ics_enlaces) db.ics_enlaces.forEach(r => { if (r.empleado_id===e.id) r.activo = false; });
        window.__writes.push(['rpc', name]); return ok();
      }
      if (name==='admin_guardar_ics_horarios') {
        if (U.rol!=='administrador') return no('no_autorizado');
        if (!db.ics_horarios) return { data:null, error:{ code:'PGRST202', message:'Could not find the function' } };
        for (const f of a.p_filas) { if (!f.inicio !== !f.fin) return no('horas_incompletas'); }
        db.ics_horarios = a.p_filas.filter(f => f.nombre || f.inicio || !f.incluir).map(f => ({ codigo:f.codigo, nombre:f.nombre, inicio:f.inicio ? f.inicio+':00' : null, fin:f.fin ? f.fin+':00' : null, incluir:f.incluir }));
        window.__writes.push(['rpc', name]); return ok();
      }
      if (name==='mi_perfil') return { data:{ iniciales:U.iniciales, nombre:'Usuario', rol:U.rol, empleadoId:U.empleadoId, empleadoNombre:'X', debeCambiarPin:false, colores:{} }, error:null };
      window.__writes.push(['rpc', name]);
      if (name.startsWith('guardar_pareja') || name==='borrar_pareja_turno') {   // fase 21
        if (window.__sinPareja) return { data:null, error:{ code:'PGRST202', message:'Could not find the function' } };
        if (window.__falloPareja) return { data:null, error:{ code:'XX000', message:'fallo simulado' } };
        window.__llamadasPareja = (window.__llamadasPareja||[]).concat([[name, a]]);
        const BBE = ['M','T','N','F','P','I','S','V','E','J','LD','B'];
        if (name==='guardar_pareja_config') {
          const n = String(a.p_nombre||'').trim(); if (!n || n.length>20) return no('datos_invalidos');
          const i = db.pareja_config.findIndex(r => r.empleado_id===me);
          if (i>=0) Object.assign(db.pareja_config[i], { activo:a.p_activo, nombre:n }); else db.pareja_config.push({ empleado_id:me, activo:a.p_activo, nombre:n });
          return ok();
        }
        if (name==='guardar_pareja_turno') {
          const n = String(a.p_nombre||'').trim(), l = String(a.p_letra||'').trim();
          if (!n || n.length>24 || !l || l.length>2 || !/^#[0-9a-fA-F]{6}$/.test(a.p_color||'')) return no('datos_invalidos');
          const mios = db.pareja_turnos.filter(r => r.empleado_id===me);
          if (a.p_codigo) {
            const t = mios.find(r => r.codigo===a.p_codigo); if (!t) return no('no_existe');
            Object.assign(t, { nombre:n, letra:l, color:a.p_color }); return ok({ codigo:a.p_codigo });
          }
          if (mios.length >= 12) return no('demasiados');
          let k = 1; while (mios.some(r => r.codigo==='x'+k)) k++;
          db.pareja_turnos.push({ empleado_id:me, codigo:'x'+k, nombre:n, letra:l, color:a.p_color });
          return ok({ codigo:'x'+k });
        }
        if (name==='borrar_pareja_turno') {
          const antes = db.pareja_dias.length;
          db.pareja_dias = db.pareja_dias.filter(r => !(r.empleado_id===me && r.codigo===a.p_codigo));
          db.pareja_turnos = db.pareja_turnos.filter(r => !(r.empleado_id===me && r.codigo===a.p_codigo));
          return ok({ dias: antes - db.pareja_dias.length });
        }
        // guardar_pareja_dias: valida todo antes de escribir
        const sub = a.p_subir||[], bor = a.p_borrar||[];
        const propios = db.pareja_turnos.filter(r => r.empleado_id===me).map(r => r.codigo);
        if (sub.some(x => !x.fecha || !x.codigo || !(BBE.includes(x.codigo) || propios.includes(x.codigo)))) return no('datos_invalidos');
        sub.forEach(x => { const i = db.pareja_dias.findIndex(r => r.empleado_id===me && r.fecha===x.fecha); if (i>=0) db.pareja_dias[i].codigo = x.codigo; else db.pareja_dias.push({ empleado_id:me, fecha:x.fecha, codigo:x.codigo }); });
        db.pareja_dias = db.pareja_dias.filter(r => !(r.empleado_id===me && bor.includes(r.fecha)));
        return ok();
      }
      if (name==='guardar_turnos') {   // fase 19: guardado de turnos y horas en una sola operación
        if (window.__sinGuardarTurnos) return { data:null, error:{ code:'PGRST202', message:'Could not find the function public.guardar_turnos' } };
        if (window.__falloGuardarTurnos) return { data:null, error:{ code:'XX000', message:'fallo simulado' } };
        const sub = a.p_subir||[], bor = a.p_borrar||[], hb = a.p_horas_borrar||[], hp = a.p_horas_poner||[];
        if (sub.some(x => !x.codigo || !x.fecha)) return no('datos_invalidos');
        window.__ultimoGuardarTurnos = { subir:sub, borrar:bor, horasBorrar:hb, horasPoner:hp };
        // Fases 23 y 24: correturnos y turno múltiple dicen a qué colectivo cubren (en el múltiple, uno de los que sirve)
        const yo = db.empleados.find(e => e.id===me), col = yo && db.colectivos.find(c => c.codigo===yo.colectivo);
        const cubridor = !!col && (col.tipo==='correturnos' || col.tipo==='multiple');
        for (const x of sub) {
          if (cubridor && ['M','T','N'].includes(x.codigo) && (!x.cubre || !db.colectivos.some(c => c.codigo===x.cubre && c.tipo==='turnos') || (col.tipo==='multiple' && !(col.sirve||[]).includes(x.cubre)))) return no('falta_colectivo');
        }
        sub.forEach(x => { const cu = cubridor && ['M','T','N'].includes(x.codigo) ? (x.cubre||null) : null; const i = db.excepciones.findIndex(r => r.empleado_id===me && r.fecha===x.fecha); if (i>=0) { db.excepciones[i].codigo = x.codigo; db.excepciones[i].cubre = cu; } else db.excepciones.push({ empleado_id:me, fecha:x.fecha, codigo:x.codigo, cubre:cu }); });
        db.excepciones = db.excepciones.filter(r => !(r.empleado_id===me && bor.includes(r.fecha)));
        db.horas_dia = db.horas_dia.filter(r => !(r.empleado_id===me && hb.includes(r.fecha)));
        hp.forEach(x => { const i = db.horas_dia.findIndex(r => r.empleado_id===me && r.fecha===x.fecha); if (i>=0) db.horas_dia[i].horas = x.horas; else db.horas_dia.push({ empleado_id:me, fecha:x.fecha, horas:x.horas }); });
        return ok();
      }
      if (name==='push_guardar') { const i = db.push_suscripciones.findIndex(x=>x.endpoint===a.p_endpoint); const fila = { id:'ps'+(db.push_suscripciones.length+1), user_id:'u1', empleado_id:me, endpoint:a.p_endpoint, p256dh:a.p_p256dh, auth:a.p_auth, avisar_cambios:true, avisar_mensajes:true }; if (i>=0) Object.assign(db.push_suscripciones[i], { p256dh:a.p_p256dh, auth:a.p_auth }); else db.push_suscripciones.push(fila); return { data:{ ok: !window.__pushFallo }, error:null }; }
      if (name==='push_preferencias') { const f = db.push_suscripciones.find(x=>x.endpoint===a.p_endpoint); if (f) { if (a.p_cambios!=null) f.avisar_cambios=a.p_cambios; if (a.p_mensajes!=null) f.avisar_mensajes=a.p_mensajes; } return { data:{ ok:!!f }, error:null }; }
      if (name==='push_borrar') { db.push_suscripciones = db.push_suscripciones.filter(x=>x.endpoint!==a.p_endpoint); return { data:{ ok:true }, error:null }; }
      if (name==='admin_editar_empleado') { const e = db.empleados.find(x=>x.id===a.p_id); if (!e) return no('no_encontrado'); if (!db.colectivos.some(c=>c.codigo===a.p_colectivo)) return no('datos_invalidos'); Object.assign(e, { nombre:a.p_nombre, iniciales:a.p_iniciales, colectivo:a.p_colectivo, inicio:a.p_inicio }); return ok(); }
      if (name==='admin_crear_subgrupo') { if (U.rol!=='administrador') return no('no_autorizado'); const n=(a.p_nombre||'').trim(); if(!n||n.length>40) return no('datos_invalidos'); if (db.colectivos.some(c=>c.nombre.toLowerCase()===n.toLowerCase())) return no('nombre_repetido'); const cod='sg'+(db.colectivos.length+1); db.colectivos.push({codigo:cod,nombre:n,icono:'👥',puesto:n,patron:db.colectivos.find(c=>c.codigo==='jornada').patron,dias_solape:0,orden:db.colectivos.length+1,tipo:'otro'}); return { data:{ok:true,codigo:cod}, error:null }; }
      if (name==='admin_crear_turno_multiple') { if (U.rol!=='administrador') return no('no_autorizado'); const n=(a.p_nombre||'').trim(); if(!n||n.length>40) return no('datos_invalidos'); const sv=a.p_sirve||[]; if(!sv.length||sv.some(s=>!db.colectivos.some(c=>c.codigo===s&&c.tipo==='turnos'))) return no('sirve_invalido'); if (db.colectivos.some(c=>c.nombre.toLowerCase()===n.toLowerCase())) return no('nombre_repetido'); const cod='tm'+(db.colectivos.length+1); db.colectivos.push({codigo:cod,nombre:n,icono:'🔀',puesto:n,patron:['F'],dias_solape:0,orden:db.colectivos.length+1,tipo:'multiple',sirve:[...new Set(sv)].sort(),abreviatura:null,oculto:true}); window.__ultimaLlamada = [name, a]; return { data:{ok:true,codigo:cod}, error:null }; }
      if (name==='admin_importar_cuadrante') {   // fase 25 (el servidor real se prueba aparte, en PostgreSQL)
        if (U.rol!=='administrador') return no('no_autorizado');
        window.__ultimaImportacion = a.p_filas;
        const MX=['Xct','Yct','Xcp','Ycp','Xjt','Yjt'], porIni = {};
        db.empleados.forEach(e => { const c = db.colectivos.find(k => k.codigo===e.colectivo); if (c && c.tipo==='multiple') porIni[e.iniciales.toUpperCase()] = { e, c }; });
        const lun = (f) => { const d = new Date(f+'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay()+6)%7)); return d.toISOString().slice(0,10); };
        let min=null, max=null; const ids = new Set(); const marcas = new Map();
        for (const x of a.p_filas) {
          const p = porIni[(x.iniciales||'').toUpperCase()]; if (!p) return { data:{ ok:false, motivo:'persona_desconocida', detalle:x.iniciales }, error:null };
          let cubre = null;
          if (['M','T','N'].includes(x.turno)) { const k = db.colectivos.find(k => k.tipo==='turnos' && p.c.sirve.includes(k.codigo) && ((k.abreviatura||'').toUpperCase()===x.puesto || k.codigo.toUpperCase()===x.puesto)); if (!k) return { data:{ ok:false, motivo:'puesto_invalido', detalle:x.iniciales }, error:null }; cubre = k.codigo; }
          const i = db.excepciones.findIndex(r => r.empleado_id===p.e.id && r.fecha===x.fecha);
          const fila = { empleado_id:p.e.id, fecha:x.fecha, codigo:x.turno, cubre };
          if (i>=0) db.excepciones[i] = fila; else db.excepciones.push(fila);
          ids.add(p.e.id); if (min===null||x.fecha<min) min=x.fecha; if (max===null||x.fecha>max) max=x.fecha;
          if (x.marca) { marcas.set(p.e.id+'|'+lun(x.fecha), x.marca); p.e.marcas = [...new Set([...(p.e.marcas||[]), x.marca])].sort(); }
        }
        db.semanas_especiales = db.semanas_especiales.filter(r => !(ids.has(r.empleado_id) && MX.includes(r.codigo) && r.semana>=lun(min) && r.semana<=lun(max)));
        marcas.forEach((m,k) => { const [id,sem] = k.split('|'); db.semanas_especiales.push({ empleado_id:id, semana:sem, codigo:m }); });
        return { data:{ ok:true, dias:a.p_filas.length, semanas:marcas.size, personas:ids.size, desde:min, hasta:max }, error:null };
      }
      if (name==='admin_guardar_sirve') { if (U.rol!=='administrador') return no('no_autorizado'); const c=db.colectivos.find(x=>x.codigo===a.p_codigo&&x.tipo==='multiple'); if(!c) return no('no_encontrado'); const sv=a.p_sirve||[]; if(!sv.length||sv.some(s=>!db.colectivos.some(k=>k.codigo===s&&k.tipo==='turnos'))) return no('sirve_invalido'); c.sirve=[...new Set(sv)].sort(); return ok(); }
      if (name==='admin_renombrar_subgrupo') { const c=db.colectivos.find(x=>x.codigo===a.p_codigo); if(!c) return no('no_encontrado'); if(c.tipo==='turnos') return no('no_permitido'); const n=(a.p_nombre||'').trim(); if(!n) return no('datos_invalidos'); if (db.colectivos.some(x=>x.codigo!==c.codigo && x.nombre.toLowerCase()===n.toLowerCase())) return no('nombre_repetido'); c.nombre=n; return ok(); }
      if (name==='admin_borrar_subgrupo') { const c=db.colectivos.find(x=>x.codigo===a.p_codigo); if(!c) return no('no_encontrado'); if(!['otro','multiple'].includes(c.tipo)||c.codigo==='jornada') return no('no_permitido'); if (db.empleados.some(e=>e.colectivo===c.codigo)) return no('tiene_empleados'); db.colectivos=db.colectivos.filter(x=>x!==c); return ok(); }
      if (name==='admin_guardar_anual_ver') { if (U.rol!=='administrador') return no('no_autorizado'); const e = emp(a.p_empleado); if (!e) return no('no_encontrado'); e.anual_ver = a.p_ver; return ok(); }
      if (name==='admin_guardar_ver_horas') { if (U.rol!=='administrador') return no('no_autorizado'); const e = emp(a.p_empleado); if (!e) return no('no_encontrado'); e.ver_horas = a.p_ver; return ok(); }
      if (name==='admin_guardar_marcas') { if (U.rol!=='administrador') return no('no_autorizado'); const e = emp(a.p_empleado); if (a.p_marcas.length && e.ver_calendario_de) return no('incompatible'); e.marcas = a.p_marcas; return ok(); }
      if (name==='admin_guardar_ver_calendario') { if (U.rol!=='administrador') return no('no_autorizado'); const e = emp(a.p_empleado); if (!e) return no('no_encontrado'); if (a.p_otro) { const o = emp(a.p_otro); if (!o || !o.activo || o.id===e.id) return no('datos_invalidos'); if ((e.marcas||[]).length) return no('incompatible'); } e.ver_calendario_de = a.p_otro || null; return ok(); }
      if (name==='limpiar_cambios') {
        db.cambios_solicitudes.forEach(s => { if (s.estado==='pendiente' && s.primer_dia <= hoy) { s.estado='caducada'; s.cerrada_en=nowIso; s.visto_solicitante=false; s.visto_destinatario=false; } });
        const antes = db.cambios_solicitudes.length;
        db.cambios_solicitudes = db.cambios_solicitudes.filter(s => !(s.cerrada_en && Date.parse(s.cerrada_en) < Date.now() - 24*3600*1000));
        const vivos = new Set(db.cambios_solicitudes.map(s=>s.id));
        db.cambios_dias = db.cambios_dias.filter(d => vivos.has(d.solicitud_id)); db.cambios_mensajes = db.cambios_mensajes.filter(m => vivos.has(m.solicitud_id));
        return ok();
      }
      if (name==='crear_cambios') {
        const y = emp(me), d = emp(a.p_destinatario);
        if (!y || !d || y.id===d.id) return no('destinatario_invalido');
        const tur = c => db.colectivos.find(x=>x.codigo===c).tipo==='turnos';
        const cy = db.colectivos.find(x=>x.codigo===y.colectivo), cd = db.colectivos.find(x=>x.codigo===d.colectivo);
        const exc = (e,f) => db.excepciones.find(r=>r.empleado_id===e && r.fecha===f);
        const mult = (cy.tipo==='multiple' && ((cd.tipo==='multiple' && cy.codigo===cd.codigo) || (cd.tipo==='turnos' && (cy.sirve||[]).includes(cd.codigo)))) || (cy.tipo==='turnos' && cd.tipo==='multiple' && (cd.sirve||[]).includes(cy.codigo));
        if (mult) { for (const x of a.p_dias) {
            if (cy.tipo==='multiple' && cd.tipo==='turnos' && ['M','T','N'].includes(x.codigo_solicitante) && (exc(y.id,x.fecha)||{}).cubre!==cd.codigo) return no('datos_invalidos');
            if (cy.tipo==='turnos' && cd.tipo==='multiple' && ['M','T','N'].includes(x.codigo_destinatario) && (exc(d.id,x.fecha)||{}).cubre!==cy.codigo) return no('datos_invalidos');
            if (x.fecha <= hoy) return no('fecha_pasada');
        } }
        else if (cy.tipo==='multiple' || cd.tipo==='multiple') return no('destinatario_invalido');
        if (!mult) if (!((tur(y.colectivo) && y.colectivo===d.colectivo) || (db.colectivos.find(x=>x.codigo===y.colectivo).tipo==='correturnos' && tur(d.colectivo)) || (tur(y.colectivo) && db.colectivos.find(x=>x.codigo===d.colectivo).tipo==='correturnos'))) return no(tur(y.colectivo)||y.colectivo==='correturnos' ? 'destinatario_invalido' : 'colectivo_no_permitido');
        for (const x of a.p_dias) {
          if (!mult && tur(y.colectivo) && db.colectivos.find(x=>x.codigo===d.colectivo).tipo==='correturnos' && !['M','T','N'].includes(x.codigo_destinatario)) return no('datos_invalidos');
          if (x.fecha <= hoy) return no('fecha_pasada');
          if (db.cambios_solicitudes.some(s => s.estado==='pendiente' && db.cambios_dias.some(q => q.solicitud_id===s.id && q.fecha===x.fecha) && [s.solicitante_id,s.destinatario_id].some(i => i===y.id||i===d.id))) return no('ya_hay_solicitud');
        }
        const id = 'sol' + (db.cambios_solicitudes.length + 1 + Math.floor(Math.random()*1e6));
        db.cambios_solicitudes.push({ id, solicitante_id:me, destinatario_id:d.id, estado:'pendiente', primer_dia:a.p_dias.map(x=>x.fecha).sort()[0], visto_solicitante:true, visto_destinatario:false, creada_en:nowIso, cerrada_en:null });
        a.p_dias.forEach(x => db.cambios_dias.push({ solicitud_id:id, ...x }));
        if (a.p_mensaje) db.cambios_mensajes.push({ id:'m'+Math.random(), solicitud_id:id, autor_id:me, texto:a.p_mensaje, creado_en:nowIso });
        return ok({ id });
      }
      if (name==='enviar_mensaje_cambio') {
        const s = sol(a.p_solicitud); if (!s || ![s.solicitante_id,s.destinatario_id].includes(me)) return no('no_autorizado');
        if (s.estado!=='pendiente') return no('ya_cerrada');
        db.cambios_mensajes.push({ id:'m'+Math.random(), solicitud_id:s.id, autor_id:me, texto:a.p_texto, creado_en:nowIso });
        if (me===s.solicitante_id) s.visto_destinatario=false; else s.visto_solicitante=false; return ok();
      }
      if (name==='responder_cambio') {
        const s = sol(a.p_solicitud); if (!s || s.destinatario_id!==me) return no('no_autorizado');
        if (s.estado!=='pendiente') return no('ya_cerrada');
        if (s.primer_dia <= hoy) { s.estado='caducada'; s.cerrada_en=nowIso; return no('caducada'); }
        if (a.p_aceptar) db.cambios_dias.filter(d=>d.solicitud_id===s.id).forEach(d => {
          const put = (e,c,cub) => { const r = db.excepciones.find(x=>x.empleado_id===e && x.fecha===d.fecha); if (r) { r.codigo=c; if (cub!==undefined) r.cubre=cub; } else db.excepciones.push({ empleado_id:e, fecha:d.fecha, codigo:c, cubre:cub||null }); };
          const em = i => db.empleados.find(x=>x.id===i), ct = i => db.colectivos.find(x=>x.codigo===em(i).colectivo), cb = (i) => (db.excepciones.find(x=>x.empleado_id===i && x.fecha===d.fecha)||{}).cubre||null;
          const mtn = c => ['M','T','N'].includes(c);
          const cubSol = ct(s.solicitante_id).tipo==='multiple' && mtn(d.codigo_destinatario) ? (ct(s.destinatario_id).tipo==='turnos' ? ct(s.destinatario_id).codigo : ct(s.destinatario_id).tipo==='multiple' ? cb(s.destinatario_id) : null) : undefined;
          const cubDes = ct(s.destinatario_id).tipo==='multiple' && mtn(d.codigo_solicitante) ? (ct(s.solicitante_id).tipo==='turnos' ? ct(s.solicitante_id).codigo : ct(s.solicitante_id).tipo==='multiple' ? cb(s.solicitante_id) : null) : undefined;
          put(s.solicitante_id, d.codigo_destinatario, cubSol); put(s.destinatario_id, d.codigo_solicitante, cubDes);
          const h = db.cambios_hechos;
          if (h.some(x => x.empleado_id===s.solicitante_id && x.fecha===d.fecha && x.con_empleado_id===s.destinatario_id && x.codigo_cedido===d.codigo_destinatario)) {
            db.cambios_hechos = h.filter(x => !(x.fecha===d.fecha && [s.solicitante_id,s.destinatario_id].includes(x.empleado_id)));
          } else {
            db.cambios_hechos = h.filter(x => !(x.fecha===d.fecha && [s.solicitante_id,s.destinatario_id].includes(x.empleado_id)));
            db.cambios_hechos.push({ empleado_id:s.solicitante_id, fecha:d.fecha, con_empleado_id:s.destinatario_id, codigo_recibido:d.codigo_destinatario, codigo_cedido:d.codigo_solicitante });
            db.cambios_hechos.push({ empleado_id:s.destinatario_id, fecha:d.fecha, con_empleado_id:s.solicitante_id, codigo_recibido:d.codigo_solicitante, codigo_cedido:d.codigo_destinatario });
          } });
        s.estado = a.p_aceptar ? 'aceptada' : 'rechazada'; s.cerrada_en = nowIso; s.visto_solicitante=false; s.visto_destinatario=true; return ok();
      }
      if (name==='cancelar_cambio') {
        const s = sol(a.p_solicitud); if (!s || s.solicitante_id!==me) return no('no_autorizado');
        if (s.estado!=='pendiente') return no('ya_cerrada');
        s.estado='cancelada'; s.cerrada_en=nowIso; s.visto_destinatario=false; return ok();
      }
      if (name==='marcar_visto_cambio') { const s = sol(a.p_solicitud); if (s) { if (s.solicitante_id===me) s.visto_solicitante=true; if (s.destinatario_id===me) s.visto_destinatario=true; } return { data:null, error:null }; }
      return ok();
    }
  };
  window.supabase = { createClient: () => client };
})();
