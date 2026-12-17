-- Fase 24 · Colectivo «Turno múltiple» (personal a turnos que trabaja en varios puestos)
-- Se ejecuta una vez en Supabase → SQL Editor (botón Run). Se puede repetir sin problema.
-- Va DESPUÉS de la fase 23. EJECÚTALO ANTES de subir los archivos de la app de esta fase.
--
-- Un colectivo de tipo «multiple» (por ejemplo «Turno múltiple») agrupa a quien es titular de varios
-- colectivos de turnos a la vez (ahora Control y Campo). Cada M, T o N que pone dice en qué puesto
-- trabaja ese día (columna excepciones.cubre, de la fase 23) y se ve con la etiqueta CT o CP.
--   · colectivos.sirve        a qué colectivos de turnos sirve (p. ej. {control,campo})
--   · colectivos.abreviatura  etiqueta corta de un colectivo de turnos (CT, CP, JT...)
-- No tiene ciclo: los días sin turno puesto salen como F. Sus horas cuentan como las de cualquiera.

-- 1) Estructura -----------------------------------------------------------------------------------------
alter table public.colectivos add column if not exists abreviatura text;
alter table public.colectivos add column if not exists sirve text[] not null default '{}';
alter table public.colectivos drop constraint if exists colectivos_abreviatura_valida;
alter table public.colectivos add constraint colectivos_abreviatura_valida
    check (abreviatura is null or char_length(btrim(abreviatura)) between 1 and 4);
alter table public.colectivos drop constraint if exists colectivos_tipo_valido;
alter table public.colectivos add constraint colectivos_tipo_valido check (tipo in ('turnos','correturnos','otro','multiple'));

update public.colectivos set abreviatura = 'CT' where codigo = 'control' and abreviatura is null;
update public.colectivos set abreviatura = 'CP' where codigo = 'campo'   and abreviatura is null;
update public.colectivos set abreviatura = 'JT' where codigo = 'jefes'   and abreviatura is null;

-- 2) Crear un colectivo de turno múltiple -------------------------------------------------------------
create or replace function public.admin_crear_turno_multiple(p_nombre text, p_sirve text[])
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
    v_nombre text := btrim(coalesce(p_nombre, ''));
    v_codigo text;
begin
    if public.mi_rol() is distinct from 'administrador' then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;
    if v_nombre = '' or length(v_nombre) > 40 then
        return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
    end if;
    if p_sirve is null or cardinality(p_sirve) < 1
       or exists (select 1 from unnest(p_sirve) s where not exists (select 1 from public.colectivos k where k.codigo = s and k.tipo = 'turnos')) then
        return jsonb_build_object('ok', false, 'motivo', 'sirve_invalido');
    end if;
    if exists (select 1 from public.colectivos where lower(nombre) = lower(v_nombre)) then
        return jsonb_build_object('ok', false, 'motivo', 'nombre_repetido');
    end if;

    v_codigo := 'tm' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
    insert into public.colectivos (codigo, nombre, icono, puesto, patron, dias_solape, orden, tipo, sirve)
    values (v_codigo, v_nombre, '🔀', v_nombre, array['F'], 0,
            coalesce((select max(orden) from public.colectivos), 0) + 1, 'multiple',
            (select array_agg(distinct s order by s) from unnest(p_sirve) s));
    return jsonb_build_object('ok', true, 'codigo', v_codigo);
end;
$$;

-- 3) Cambiar a qué colectivos sirve -------------------------------------------------------------------
create or replace function public.admin_guardar_sirve(p_codigo text, p_sirve text[])
returns jsonb
language plpgsql security definer
set search_path = public
as $$
begin
    if public.mi_rol() is distinct from 'administrador' then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;
    if not exists (select 1 from public.colectivos where codigo = p_codigo and tipo = 'multiple') then
        return jsonb_build_object('ok', false, 'motivo', 'no_encontrado');
    end if;
    if p_sirve is null or cardinality(p_sirve) < 1
       or exists (select 1 from unnest(p_sirve) s where not exists (select 1 from public.colectivos k where k.codigo = s and k.tipo = 'turnos')) then
        return jsonb_build_object('ok', false, 'motivo', 'sirve_invalido');
    end if;
    update public.colectivos
       set sirve = (select array_agg(distinct s order by s) from unnest(p_sirve) s)
     where codigo = p_codigo;
    return jsonb_build_object('ok', true);
end;
$$;

-- 4) Borrar subgrupos: ahora también los de turno múltiple (sin empleados) --------------------------------
create or replace function public.admin_borrar_subgrupo(p_codigo text)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
    v_c public.colectivos%rowtype;
begin
    if public.mi_rol() is distinct from 'administrador' then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;
    select * into v_c from public.colectivos where codigo = p_codigo;
    if not found then
        return jsonb_build_object('ok', false, 'motivo', 'no_encontrado');
    end if;
    if v_c.tipo not in ('otro', 'multiple') or v_c.codigo = 'jornada' then
        return jsonb_build_object('ok', false, 'motivo', 'no_permitido');
    end if;
    if exists (select 1 from public.empleados where colectivo = p_codigo) then
        return jsonb_build_object('ok', false, 'motivo', 'tiene_empleados');
    end if;
    begin
        delete from public.colectivos where codigo = p_codigo;
    exception when foreign_key_violation then
        return jsonb_build_object('ok', false, 'motivo', 'en_uso');
    end;
    return jsonb_build_object('ok', true);
end;
$$;

-- 5) Guardado de turnos (fases 19, 22 y 23): el turno múltiple dice en qué puesto trabaja ----------------
-- Es la misma función; ahora M, T y N de turno múltiple exigen un colectivo de los que sirve («falta_colectivo»).
create or replace function public.guardar_turnos(
    p_subir        jsonb,   -- [{"fecha":"2026-11-20","codigo":"V"}, ...]  turnos a poner a mano
    p_borrar       jsonb,   -- ["2026-11-21", ...]                         días que vuelven al ciclo
    p_horas_borrar jsonb,   -- ["2026-11-21", ...]                         ajustes de horas a quitar
    p_horas_poner  jsonb    -- [{"fecha":"2026-11-20","horas":7.5}, ...]   ajustes de horas a dejar
)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
    v_emp   uuid := public.mi_empleado();
    v_rol   text := public.mi_rol();
    v_tipo  text;
    v_libres boolean;
    v_cubre  text;
    v_sirve  text[];
    v_subir  jsonb := coalesce(p_subir, '[]'::jsonb);
    v_borrar jsonb := coalesce(p_borrar, '[]'::jsonb);
    v_hborr  jsonb := coalesce(p_horas_borrar, '[]'::jsonb);
    v_hpon   jsonb := coalesce(p_horas_poner, '[]'::jsonb);
    v_x      jsonb;
    v_fecha  date;
    v_codigo text;
    v_horas  numeric;
begin
    if v_emp is null or v_rol is null or v_rol not in ('administrador', 'supervisor', 'empleado') then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;

    if jsonb_typeof(v_subir) <> 'array' or jsonb_typeof(v_borrar) <> 'array'
       or jsonb_typeof(v_hborr) <> 'array' or jsonb_typeof(v_hpon) <> 'array'
       or jsonb_array_length(v_subir) > 800 or jsonb_array_length(v_borrar) > 800
       or jsonb_array_length(v_hborr) > 800 or jsonb_array_length(v_hpon) > 800 then
        return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
    end if;

    -- Los de jornada partida (tipo 'otro') no usan M, T, N ni solape (S), igual que el editor de la app,
    -- salvo que el administrador les haya activado «turnos libres» en su ficha
    select c.tipo, coalesce(e.turnos_libres, false), c.sirve into v_tipo, v_libres, v_sirve
      from public.empleados e join public.colectivos c on c.codigo = e.colectivo
     where e.id = v_emp;

    -- Primero se comprueba TODO (sin escribir nada); si algo está mal, no se toca la base de datos
    begin
        for v_x in select * from jsonb_array_elements(v_subir) loop
            v_fecha  := (v_x ->> 'fecha')::date;
            v_codigo := v_x ->> 'codigo';
            v_cubre := nullif(btrim(v_x ->> 'cubre'), '');
            if v_codigo in ('M','T','N') and (v_tipo in ('correturnos', 'multiple') or (v_tipo = 'otro' and v_libres))
               and (v_cubre is null or not exists (select 1 from public.colectivos k where k.codigo = v_cubre and k.tipo = 'turnos')
                    or (v_tipo = 'multiple' and not (v_cubre = any (v_sirve)))) then
                return jsonb_build_object('ok', false, 'motivo', 'falta_colectivo');
            end if;
            if v_fecha is null or v_codigo is null
               or v_codigo not in ('M','T','N','F','P','I','S','V','E','J','LD','B')
               or (v_tipo = 'otro' and not v_libres and v_codigo in ('M','T','N','S')) then
                return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
            end if;
        end loop;
        for v_x in select * from jsonb_array_elements(v_borrar) loop
            if (v_x #>> '{}')::date is null then
                return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
            end if;
        end loop;
        for v_x in select * from jsonb_array_elements(v_hborr) loop
            if (v_x #>> '{}')::date is null then
                return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
            end if;
        end loop;
        for v_x in select * from jsonb_array_elements(v_hpon) loop
            v_fecha := (v_x ->> 'fecha')::date;
            v_horas := (v_x ->> 'horas')::numeric;
            if v_fecha is null or v_horas is null or v_horas < 0 or v_horas > 24 then
                return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
            end if;
        end loop;
    exception
        when invalid_text_representation or invalid_datetime_format or datetime_field_overflow
             or numeric_value_out_of_range then
            return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
    end;

    -- Después se escribe todo. Si algo fallara aquí, la transacción entera se deshace
    for v_x in select * from jsonb_array_elements(v_subir) loop
        insert into public.excepciones (empleado_id, fecha, codigo, cubre)
        values (v_emp, (v_x ->> 'fecha')::date, v_x ->> 'codigo',
                case when v_x ->> 'codigo' in ('M','T','N') and (v_tipo in ('correturnos', 'multiple') or (v_tipo = 'otro' and v_libres))
                     then nullif(btrim(v_x ->> 'cubre'), '') end)
        on conflict (empleado_id, fecha) do update set codigo = excluded.codigo, cubre = excluded.cubre;
    end loop;

    for v_x in select * from jsonb_array_elements(v_borrar) loop
        delete from public.excepciones
         where empleado_id = v_emp and fecha = (v_x #>> '{}')::date;
    end loop;

    for v_x in select * from jsonb_array_elements(v_hborr) loop
        delete from public.horas_dia
         where empleado_id = v_emp and fecha = (v_x #>> '{}')::date;
    end loop;

    for v_x in select * from jsonb_array_elements(v_hpon) loop
        insert into public.horas_dia (empleado_id, fecha, horas)
        values (v_emp, (v_x ->> 'fecha')::date, (v_x ->> 'horas')::numeric)
        on conflict (empleado_id, fecha) do update set horas = excluded.horas;
    end loop;

    return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.guardar_turnos(jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.guardar_turnos(jsonb, jsonb, jsonb, jsonb) to authenticated;

revoke all on function public.admin_crear_turno_multiple(text, text[]) from public, anon;
revoke all on function public.admin_guardar_sirve(text, text[])        from public, anon;
revoke all on function public.admin_borrar_subgrupo(text)              from public, anon;
grant execute on function public.admin_crear_turno_multiple(text, text[]) to authenticated;
grant execute on function public.admin_guardar_sirve(text, text[])        to authenticated;
grant execute on function public.admin_borrar_subgrupo(text)              to authenticated;
