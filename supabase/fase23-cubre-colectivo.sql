-- Fase 23 · A qué colectivo cubren los correturnos (y la jornada partida con turnos libres)
-- Se ejecuta una vez en Supabase → SQL Editor (botón Run). Se puede repetir sin problema.
-- Va DESPUÉS de las fases 19 y 22. EJECÚTALO ANTES de subir los archivos de la app de esta fase.
--
-- Cuando alguien de correturnos (o de jornada partida con «turnos libres») pone un M, T o N, tiene que decir
-- a qué colectivo de turnos cubre (jefes de turno, control o campo). Ese dato:
--   · sale en el calendario anual de ese colectivo (como una columna más: «Nombre · cubre»),
--   · se ve en la ficha del día y en una etiqueta en la celda,
--   · sale también en «Buscar un día» dentro del colectivo que cubre,
--   · y hace que los avisos de cobertura sean por colectivo.
-- Si el cambio de turno es con alguien de un colectivo de turnos, el colectivo se anota solo.
-- Sus horas siguen contando como siempre: esto no las toca.

-- 1) Dónde se guarda: una columna en los turnos manuales ----------------------------------------------
alter table public.excepciones
    add column if not exists cubre text references public.colectivos(codigo) on update cascade on delete set null;

-- 2) Guardado de turnos (fases 19 y 22) con el colectivo que se cubre ------------------------------------
-- Es la misma función; ahora M, T y N de correturnos / jornada con turnos libres exigen colectivo («falta_colectivo»).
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
            v_cubre := nullif(btrim(v_x ->> 'cubre'), '');
            if v_codigo in ('M','T','N') and (v_tipo = 'correturnos' or (v_tipo = 'otro' and v_libres))
               and (v_cubre is null or not exists (select 1 from public.colectivos k where k.codigo = v_cubre and k.tipo = 'turnos')) then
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
                case when v_x ->> 'codigo' in ('M','T','N') and (v_tipo = 'correturnos' or (v_tipo = 'otro' and v_libres))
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

-- 3) Cambios entre compañeros (fase 7): el colectivo se anota solo --------------------------------------
-- Es la misma función; al aceptar, quien es de correturnos (o jornada con turnos libres) y recibe un M, T o N
-- de alguien de un colectivo de turnos queda anotado como que cubre a ese colectivo.
create or replace function public.responder_cambio(p_solicitud uuid, p_aceptar boolean)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
    v_yo uuid := public.mi_empleado();
    v_s  public.cambios_solicitudes%rowtype;
    v_d  record;
    v_sol_col text; v_sol_tipo text; v_sol_libres boolean;
    v_des_col text; v_des_tipo text; v_des_libres boolean;
begin
    select * into v_s from public.cambios_solicitudes where id = p_solicitud for update;
    if not found or v_yo is null or v_s.destinatario_id <> v_yo
       or public.mi_rol() not in ('administrador','supervisor','empleado') then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;
    if v_s.estado <> 'pendiente' then
        return jsonb_build_object('ok', false, 'motivo', 'ya_cerrada');
    end if;
    if v_s.primer_dia <= public.hoy_es() then
        update public.cambios_solicitudes
           set estado = 'caducada', cerrada_en = now(), visto_solicitante = false, visto_destinatario = false
         where id = p_solicitud;
        return jsonb_build_object('ok', false, 'motivo', 'caducada');
    end if;

    if p_aceptar then
        -- Colectivo de cada uno: quien es de correturnos (o de jornada partida con turnos libres) y recibe un M, T o N
        -- de alguien de un colectivo de turnos, queda anotado como que cubre a ese colectivo
        select e.colectivo, c.tipo, coalesce(e.turnos_libres, false) into v_sol_col, v_sol_tipo, v_sol_libres
          from public.empleados e join public.colectivos c on c.codigo = e.colectivo where e.id = v_s.solicitante_id;
        select e.colectivo, c.tipo, coalesce(e.turnos_libres, false) into v_des_col, v_des_tipo, v_des_libres
          from public.empleados e join public.colectivos c on c.codigo = e.colectivo where e.id = v_s.destinatario_id;

        for v_d in select * from public.cambios_dias where solicitud_id = p_solicitud loop
            insert into public.excepciones (empleado_id, fecha, codigo, cubre)
            values (v_s.solicitante_id, v_d.fecha, v_d.codigo_destinatario,
                    case when v_d.codigo_destinatario in ('M','T','N')
                          and (v_sol_tipo = 'correturnos' or (v_sol_tipo = 'otro' and v_sol_libres))
                          and v_des_tipo = 'turnos' then v_des_col end)
            on conflict (empleado_id, fecha) do update set codigo = excluded.codigo, cubre = excluded.cubre;

            insert into public.excepciones (empleado_id, fecha, codigo, cubre)
            values (v_s.destinatario_id, v_d.fecha, v_d.codigo_solicitante,
                    case when v_d.codigo_solicitante in ('M','T','N')
                          and (v_des_tipo = 'correturnos' or (v_des_tipo = 'otro' and v_des_libres))
                          and v_sol_tipo = 'turnos' then v_sol_col end)
            on conflict (empleado_id, fecha) do update set codigo = excluded.codigo, cubre = excluded.cubre;

            -- Se anota el cambio en los dos (para avisar si luego uno lo toca por su cuenta).
            -- Si este cambio devuelve a cada uno el turno que cedió antes, es un "deshacer": se borra la anotación.
            if exists (
                select 1 from public.cambios_hechos h
                where h.empleado_id = v_s.solicitante_id and h.fecha = v_d.fecha
                  and h.con_empleado_id = v_s.destinatario_id and h.codigo_cedido = v_d.codigo_destinatario
            ) then
                delete from public.cambios_hechos
                 where fecha = v_d.fecha and empleado_id in (v_s.solicitante_id, v_s.destinatario_id);
            else
                insert into public.cambios_hechos (empleado_id, fecha, con_empleado_id, codigo_recibido, codigo_cedido)
                values (v_s.solicitante_id, v_d.fecha, v_s.destinatario_id, v_d.codigo_destinatario, v_d.codigo_solicitante)
                on conflict (empleado_id, fecha) do update
                   set con_empleado_id = excluded.con_empleado_id, codigo_recibido = excluded.codigo_recibido,
                       codigo_cedido = excluded.codigo_cedido, hecho_en = now();

                insert into public.cambios_hechos (empleado_id, fecha, con_empleado_id, codigo_recibido, codigo_cedido)
                values (v_s.destinatario_id, v_d.fecha, v_s.solicitante_id, v_d.codigo_solicitante, v_d.codigo_destinatario)
                on conflict (empleado_id, fecha) do update
                   set con_empleado_id = excluded.con_empleado_id, codigo_recibido = excluded.codigo_recibido,
                       codigo_cedido = excluded.codigo_cedido, hecho_en = now();
            end if;
        end loop;
    end if;

    update public.cambios_solicitudes
       set estado = case when p_aceptar then 'aceptada' else 'rechazada' end,
           cerrada_en = now(), visto_solicitante = false, visto_destinatario = true
     where id = p_solicitud;
    return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.responder_cambio(uuid, boolean) from public, anon;
grant execute on function public.responder_cambio(uuid, boolean) to authenticated;
