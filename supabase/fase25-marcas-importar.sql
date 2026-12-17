-- Fase 25 · Turno múltiple, parte 2: marcas de semana X / Y y carga del cuadrante desde la plantilla
-- Se ejecuta una vez en Supabase → SQL Editor (botón Run). Se puede repetir sin problema.
-- Va DESPUÉS de la fase 24. EJECÚTALO ANTES de subir los archivos de la app de esta fase.
--
--   · Marcas nuevas de semana (mitad de arriba de la celda): Xct, Yct (semana X / Y de Control), Xcp, Ycp (de Campo)
--     y Xjt, Yjt (de Jefes de Turno, preparadas por si hacen falta). Se activan por persona en
--     Administración > Disponibilidades y CT, como las demás.
--   · admin_importar_cuadrante: carga de golpe el CSV de la plantilla de Excel (fecha, iniciales, turno, puesto, marca).
--     Todo o nada. Sustituye los turnos que esas personas ya tengan puestos en esos días.

-- 1) Marcas nuevas en las comprobaciones --------------------------------------------------------------
alter table public.empleados drop constraint if exists empleados_marcas_validas;
alter table public.empleados add constraint empleados_marcas_validas
    check (marcas <@ array['D','CTD','CT1','CT2','CT3','CT4','CTY','Xct','Yct','Xcp','Ycp','Xjt','Yjt']);
alter table public.semanas_especiales drop constraint if exists semanas_codigo_valido;
alter table public.semanas_especiales add constraint semanas_codigo_valido
    check (codigo in ('D','CTD','CT1','CT2','CT3','CT4','CTY','Xct','Yct','Xcp','Ycp','Xjt','Yjt'));
alter table public.marcas_dia drop constraint if exists marcas_dia_codigo_valido;
alter table public.marcas_dia add constraint marcas_dia_codigo_valido
    check (codigo in ('-','D','CTD','CT1','CT2','CT3','CT4','CTY','Xct','Yct','Xcp','Ycp','Xjt','Yjt'));

-- 2) Funciones que conocen la lista de marcas (colores propios y marcas por persona) ---------------------
create or replace function public.guardar_colores(p_colores jsonb)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
    v_clave text;
    v_valor text;
begin
    if auth.uid() is null or public.mi_rol() is null then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;
    if p_colores is null or jsonb_typeof(p_colores) <> 'object' then
        return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
    end if;
    for v_clave, v_valor in select key, value #>> '{}' from jsonb_each(p_colores) loop
        if v_clave not in ('M','T','N','F','P','I','S','V','E','J','LD','B',
                           'D','CTD','CT1','CT2','CT3','CT4','CTY',
                           'Xct','Yct','Xcp','Ycp','Xjt','Yjt')
           or v_valor is null or v_valor !~ '^#[0-9a-fA-F]{6}$' then
            return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
        end if;
    end loop;
    update public.perfiles set colores = p_colores where id = auth.uid();
    return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.guardar_colores(jsonb) from public, anon;
grant execute on function public.guardar_colores(jsonb) to authenticated;

create or replace function public.admin_guardar_marcas(p_empleado uuid, p_marcas text[])
returns jsonb
language plpgsql security definer
set search_path = public
as $$
begin
    if public.mi_rol() is distinct from 'administrador' then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;
    if p_marcas is null or not (p_marcas <@ array['D','CTD','CT1','CT2','CT3','CT4','CTY','Xct','Yct','Xcp','Ycp','Xjt','Yjt']) then
        return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
    end if;
    if cardinality(p_marcas) > 0
       and exists (select 1 from public.empleados where id = p_empleado and ver_calendario_de is not null) then
        return jsonb_build_object('ok', false, 'motivo', 'incompatible');
    end if;
    update public.empleados
       set marcas = coalesce((select array_agg(distinct m order by m) from unnest(p_marcas) m), '{}')
     where id = p_empleado;
    if not found then
        return jsonb_build_object('ok', false, 'motivo', 'no_encontrado');
    end if;
    return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.admin_guardar_marcas(uuid, text[]) from public, anon;
grant execute on function public.admin_guardar_marcas(uuid, text[]) to authenticated;

-- 3) Cargar el cuadrante de golpe -------------------------------------------------------------------------
-- p_filas: [{"fecha":"2027-01-05","iniciales":"IKA","turno":"M","puesto":"CT","marca":"Xct"}, ...]
--   · iniciales: de alguien activo de un colectivo de turno múltiple
--   · turno: M, T, N, P, I o F; con M, T o N el puesto es obligatorio (abreviatura o código de un colectivo que sirva)
--   · marca: vacía o una de Xct, Yct, Xcp, Ycp, Xjt, Yjt; es de la semana entera (lunes a domingo)
-- Si algo está mal no se toca nada y se devuelve el motivo y el primer dato que falla.
create or replace function public.admin_importar_cuadrante(p_filas jsonb)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
    v_n        int;
    v_malo     text;
    v_marcas   text[] := array['Xct','Yct','Xcp','Ycp','Xjt','Yjt'];
    v_min      date;
    v_max      date;
    v_dias     int;
    v_semanas  int;
    v_personas int;
begin
    if public.mi_rol() is distinct from 'administrador' then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;
    if p_filas is null or jsonb_typeof(p_filas) <> 'array' then
        return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
    end if;
    v_n := jsonb_array_length(p_filas);
    if v_n < 1 or v_n > 3000 then
        return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos', 'detalle', 'filas: ' || v_n);
    end if;

    drop table if exists _imp;
    create temp table _imp (
        ord int, f text, ini text, t text, pu text, m text,
        fecha date, emp uuid, cubre text
    ) on commit drop;

    insert into _imp (ord, f, ini, t, pu, m)
    select x.ord::int, btrim(coalesce(x.fila ->> 'fecha', '')), upper(btrim(coalesce(x.fila ->> 'iniciales', ''))),
           upper(btrim(coalesce(x.fila ->> 'turno', ''))), upper(btrim(coalesce(x.fila ->> 'puesto', ''))),
           btrim(coalesce(x.fila ->> 'marca', ''))
      from jsonb_array_elements(p_filas) with ordinality as x(fila, ord);

    -- fechas: aaaa-mm-dd, con mes y día que existen (se comprueba antes de convertir, sin capturar errores)
    select 'fila ' || (ord + 1) || ': ' || f into v_malo from _imp
     where case when f ~ '^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'
                then substr(f, 9, 2)::int > extract(day from (make_date(substr(f, 1, 4)::int, substr(f, 6, 2)::int, 1) + interval '1 month' - interval '1 day'))
                else true end
     order by ord limit 1;
    if v_malo is not null then
        return jsonb_build_object('ok', false, 'motivo', 'fecha_invalida', 'detalle', v_malo);
    end if;
    update _imp set fecha = f::date where ord is not null;   -- (Supabase no admite UPDATE sin WHERE)
    select 'fila ' || (ord + 1) || ': ' || f into v_malo from _imp where fecha not between date '2020-01-01' and date '2100-12-31' order by ord limit 1;
    if v_malo is not null then
        return jsonb_build_object('ok', false, 'motivo', 'fecha_invalida', 'detalle', v_malo);
    end if;

    -- turnos y marcas
    select 'fila ' || (ord + 1) || ': ' || t into v_malo from _imp where t not in ('M','T','N','P','I','F') order by ord limit 1;
    if v_malo is not null then
        return jsonb_build_object('ok', false, 'motivo', 'turno_invalido', 'detalle', v_malo);
    end if;
    select 'fila ' || (ord + 1) || ': ' || m into v_malo from _imp where m <> '' and not (m = any (v_marcas)) order by ord limit 1;
    if v_malo is not null then
        return jsonb_build_object('ok', false, 'motivo', 'marca_invalida', 'detalle', v_malo);
    end if;

    -- personas: activas y de un colectivo de turno múltiple
    update _imp i set emp = e.id
      from public.empleados e
      join public.colectivos c on c.codigo = e.colectivo and c.tipo = 'multiple'
     where upper(e.iniciales) = i.ini and e.activo;
    select 'fila ' || (ord + 1) || ': ' || ini into v_malo from _imp where emp is null order by ord limit 1;
    if v_malo is not null then
        return jsonb_build_object('ok', false, 'motivo', 'persona_desconocida', 'detalle', v_malo);
    end if;

    -- puesto: obligatorio en M, T y N (un colectivo de turnos que sirva su turno múltiple); no va en el resto
    select 'fila ' || (ord + 1) || ': ' || pu into v_malo from _imp where t not in ('M','T','N') and pu <> '' order by ord limit 1;
    if v_malo is not null then
        return jsonb_build_object('ok', false, 'motivo', 'puesto_sobra', 'detalle', v_malo);
    end if;
    update _imp i set cubre = k.codigo
      from public.empleados e
      join public.colectivos c on c.codigo = e.colectivo
      join public.colectivos k on k.tipo = 'turnos' and k.codigo = any (c.sirve)
     where e.id = i.emp and i.t in ('M','T','N')
       and (upper(k.abreviatura) = i.pu or upper(k.codigo) = i.pu);
    select 'fila ' || (ord + 1) || ': ' || ini || ' ' || t || ' ' || coalesce(nullif(pu, ''), '(sin puesto)') into v_malo
      from _imp where t in ('M','T','N') and cubre is null order by ord limit 1;
    if v_malo is not null then
        return jsonb_build_object('ok', false, 'motivo', 'puesto_invalido', 'detalle', v_malo);
    end if;

    -- repetidos y marcas incoherentes dentro de una semana
    select 'fila ' || (min(ord) + 1) || ': ' || ini || ' ' || f into v_malo from _imp group by ini, f having count(*) > 1 limit 1;
    if v_malo is not null then
        return jsonb_build_object('ok', false, 'motivo', 'duplicado', 'detalle', v_malo);
    end if;
    select ini || ' semana del ' || date_trunc('week', fecha)::date into v_malo from _imp where m <> ''
     group by ini, date_trunc('week', fecha) having count(distinct m) > 1 limit 1;
    if v_malo is not null then
        return jsonb_build_object('ok', false, 'motivo', 'marca_incoherente', 'detalle', v_malo);
    end if;
    -- quien ve el calendario de otra persona no puede tener marcas
    select e.iniciales into v_malo from public.empleados e
     where e.id in (select emp from _imp where m <> '') and e.ver_calendario_de is not null limit 1;
    if v_malo is not null then
        return jsonb_build_object('ok', false, 'motivo', 'incompatible', 'detalle', v_malo);
    end if;

    -- Todo en orden: se escribe
    select min(fecha), max(fecha), count(distinct emp) into v_min, v_max, v_personas from _imp;

    insert into public.excepciones (empleado_id, fecha, codigo, cubre)
    select emp, fecha, t, case when t in ('M','T','N') then cubre end from _imp
    on conflict (empleado_id, fecha) do update set codigo = excluded.codigo, cubre = excluded.cubre;
    get diagnostics v_dias = row_count;

    -- Las marcas X/Y de estas personas en estas fechas se sustituyen por las del fichero
    delete from public.semanas_especiales
     where empleado_id in (select emp from _imp)
       and codigo = any (v_marcas)
       and semana between date_trunc('week', v_min)::date and date_trunc('week', v_max)::date;
    insert into public.semanas_especiales (empleado_id, semana, codigo)
    select emp, date_trunc('week', fecha)::date, max(m) from _imp where m <> '' group by emp, date_trunc('week', fecha)
    on conflict (empleado_id, semana) do update set codigo = excluded.codigo;
    get diagnostics v_semanas = row_count;

    -- Se activan a cada persona las marcas que usa
    update public.empleados e
       set marcas = (select array_agg(distinct x order by x) from unnest(e.marcas || u.usadas) x)
      from (select emp, array_agg(distinct m) as usadas from _imp where m <> '' group by emp) u
     where e.id = u.emp;

    return jsonb_build_object('ok', true, 'dias', v_dias, 'semanas', v_semanas, 'personas', v_personas,
                              'desde', v_min, 'hasta', v_max);
end;
$$;
revoke all on function public.admin_importar_cuadrante(jsonb) from public, anon;
grant execute on function public.admin_importar_cuadrante(jsonb) to authenticated;
