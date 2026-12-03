-- Fase 22 · Turnos libres para jornada partida
-- Se ejecuta una vez en Supabase → SQL Editor (botón Run). Se puede repetir sin problema.
-- Va DESPUÉS de la fase 19.
--
-- Hasta ahora la gente de jornada partida no podía poner a mano los turnos M, T, N ni solape (S).
-- Ahora el administrador puede dejárselo a quien quiera, desde su ficha en el panel de administrador
-- (casilla «turnos libres»). Es una marca por persona; por defecto, desactivada (todo sigue como estaba).

-- 1) La marca en cada empleado ----------------------------------------------------------------------
alter table public.empleados add column if not exists turnos_libres boolean not null default false;

-- 2) Función del panel de administrador: activar o quitar la marca -------------------------------------
create or replace function public.admin_guardar_turnos_libres(p_empleado uuid, p_libres boolean)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
begin
    if public.mi_rol() is distinct from 'administrador' then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;
    if p_libres is null then
        return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
    end if;
    update public.empleados set turnos_libres = p_libres where id = p_empleado;
    if not found then
        return jsonb_build_object('ok', false, 'motivo', 'no_encontrado');
    end if;
    return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.admin_guardar_turnos_libres(uuid, boolean) from public, anon;
grant execute on function public.admin_guardar_turnos_libres(uuid, boolean) to authenticated;

-- 3) El guardado de turnos (fase 19) respeta la marca ------------------------------------------------
-- Es la misma función de la fase 19; solo cambia la comprobación de los turnos M, T, N y S.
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
    select c.tipo, coalesce(e.turnos_libres, false) into v_tipo, v_libres
      from public.empleados e join public.colectivos c on c.codigo = e.colectivo
     where e.id = v_emp;

    -- Primero se comprueba TODO (sin escribir nada); si algo está mal, no se toca la base de datos
    begin
        for v_x in select * from jsonb_array_elements(v_subir) loop
            v_fecha  := (v_x ->> 'fecha')::date;
            v_codigo := v_x ->> 'codigo';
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
        insert into public.excepciones (empleado_id, fecha, codigo)
        values (v_emp, (v_x ->> 'fecha')::date, v_x ->> 'codigo')
        on conflict (empleado_id, fecha) do update set codigo = excluded.codigo;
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
