-- Fase 27 · Cambios de turno con el turno múltiple
-- Se ejecuta una vez en Supabase → SQL Editor (Run). Se puede repetir. Va DESPUÉS de las fases 24, 25 y 26.
--
-- Qué permite:
--   · Una persona del turno múltiple puede pedir cambios a la gente de los colectivos de turnos a los que sirve
--     (y estos a ella), y entre las personas del mismo turno múltiple.
--   · El puesto (CT, CP...) viaja con el turno: quien recibe un M, T o N de un colectivo de turnos queda
--     trabajando en ese colectivo; entre dos del turno múltiple cada uno recibe el turno CON su puesto.
--   · Un M, T o N del turno múltiple solo se puede ceder a alguien del colectivo donde ese día trabaja.
-- Cambia las funciones crear_cambios y responder_cambio. No toca ninguna tabla.

create or replace function public.crear_cambios(p_destinatario uuid, p_dias jsonb, p_mensaje text default null)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
    v_yo      uuid := public.mi_empleado();
    v_rol     text := public.mi_rol();
    v_col_yo  text;
    v_col_des text;
    v_dia     jsonb;
    v_fecha   date;
    v_primer  date;
    v_id      uuid;
    v_validos text[] := array['M','T','N','P','I','S','F'];
    v_tipo_yo  text;
    v_tipo_des text;
    v_cubre    text;
begin
    if v_yo is null or v_rol is null or v_rol = 'familiar' then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;

    select colectivo into v_col_yo  from public.empleados where id = v_yo           and activo;
    select colectivo into v_col_des from public.empleados where id = p_destinatario and activo;
    if v_col_yo is null or v_col_des is null or p_destinatario = v_yo then
        return jsonb_build_object('ok', false, 'motivo', 'destinatario_invalido');
    end if;

    select tipo into v_tipo_yo  from public.colectivos where codigo = v_col_yo;
    select tipo into v_tipo_des from public.colectivos where codigo = v_col_des;

    -- tipo 'turnos' = jefes de turno, operadores de control y de campo; 'correturnos'; 'otro' = sin cambios.
    -- Se puede pedir: entre compañeros del mismo colectivo de turnos; de un correturno a cualquiera de los
    -- colectivos de turnos; y de un colectivo de turnos a un correturno (los días en que este tiene un M, T o N).
    if v_tipo_yo = 'turnos' and v_col_yo = v_col_des then
        null;
    elsif v_tipo_yo = 'correturnos' and v_tipo_des = 'turnos' then
        null;
    elsif v_tipo_yo = 'turnos' and v_tipo_des = 'correturnos' then
        null;
    -- Turno múltiple: entre ellos (del mismo colectivo) y con la gente de los colectivos de turnos a los que sirve
    elsif v_tipo_yo = 'multiple' and v_tipo_des = 'multiple' and v_col_yo = v_col_des then
        null;
    elsif v_tipo_yo = 'multiple' and v_tipo_des = 'turnos'
          and v_col_des = any (coalesce((select sirve from public.colectivos where codigo = v_col_yo), '{}')) then
        null;
    elsif v_tipo_yo = 'turnos' and v_tipo_des = 'multiple'
          and v_col_yo = any (coalesce((select sirve from public.colectivos where codigo = v_col_des), '{}')) then
        null;
    elsif v_tipo_yo = 'otro' then
        return jsonb_build_object('ok', false, 'motivo', 'colectivo_no_permitido');
    else
        return jsonb_build_object('ok', false, 'motivo', 'destinatario_invalido');
    end if;

    if p_dias is null or jsonb_typeof(p_dias) <> 'array'
       or jsonb_array_length(p_dias) < 1 or jsonb_array_length(p_dias) > 31 then
        return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
    end if;

    for v_dia in select value from jsonb_array_elements(p_dias) loop
        begin
            v_fecha := (v_dia ->> 'fecha')::date;
        exception when others then
            return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
        end;
        if v_fecha is null
           or coalesce((v_dia ->> 'codigo_solicitante')  = any (v_validos), false) = false
           or coalesce((v_dia ->> 'codigo_destinatario') = any (v_validos), false) = false then
            return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
        end if;
        -- Un colectivo de turnos solo puede pedir a un correturno los días en que tiene un turno M, T o N
        if v_tipo_yo = 'turnos' and v_tipo_des = 'correturnos'
           and coalesce((v_dia ->> 'codigo_destinatario') = any (array['M','T','N']), false) = false then
            return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
        end if;
        -- Turno múltiple con un colectivo de turnos: su M, T o N solo se cede a quien trabaja en ese mismo puesto
        if v_tipo_yo = 'multiple' and v_tipo_des = 'turnos'
           and coalesce((v_dia ->> 'codigo_solicitante') = any (array['M','T','N']), false) then
            select cubre into v_cubre from public.excepciones where empleado_id = v_yo and fecha = v_fecha;
            if v_cubre is distinct from v_col_des then
                return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
            end if;
        end if;
        if v_tipo_yo = 'turnos' and v_tipo_des = 'multiple'
           and coalesce((v_dia ->> 'codigo_destinatario') = any (array['M','T','N']), false) then
            select cubre into v_cubre from public.excepciones where empleado_id = p_destinatario and fecha = v_fecha;
            if v_cubre is distinct from v_col_yo then
                return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
            end if;
        end if;
        -- Solo desde mañana: la solicitud caduca el propio día del cambio
        if v_fecha <= public.hoy_es() then
            return jsonb_build_object('ok', false, 'motivo', 'fecha_pasada');
        end if;
        -- Un mismo día no puede estar en dos solicitudes abiertas de las mismas personas
        if exists (
            select 1 from public.cambios_dias d
            join public.cambios_solicitudes s on s.id = d.solicitud_id
            where s.estado = 'pendiente' and d.fecha = v_fecha
              and (s.solicitante_id in (v_yo, p_destinatario) or s.destinatario_id in (v_yo, p_destinatario))
        ) then
            return jsonb_build_object('ok', false, 'motivo', 'ya_hay_solicitud');
        end if;
    end loop;

    if (select count(distinct x ->> 'fecha') from jsonb_array_elements(p_dias) x) <> jsonb_array_length(p_dias) then
        return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
    end if;

    select min((x ->> 'fecha')::date) into v_primer from jsonb_array_elements(p_dias) x;

    insert into public.cambios_solicitudes (solicitante_id, destinatario_id, primer_dia)
    values (v_yo, p_destinatario, v_primer)
    returning id into v_id;

    insert into public.cambios_dias (solicitud_id, fecha, codigo_solicitante, codigo_destinatario)
    select v_id, (x ->> 'fecha')::date, x ->> 'codigo_solicitante', x ->> 'codigo_destinatario'
    from jsonb_array_elements(p_dias) x;

    if p_mensaje is not null and btrim(p_mensaje) <> '' then
        insert into public.cambios_mensajes (solicitud_id, autor_id, texto)
        values (v_id, v_yo, left(btrim(p_mensaje), 500));
    end if;

    return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

revoke all on function public.crear_cambios(uuid, jsonb, text) from public, anon;
grant execute on function public.crear_cambios(uuid, jsonb, text) to authenticated;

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
    v_cubre_sol text; v_cubre_des text;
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
            -- Puesto que tenían ese día (el turno múltiple lo lleva con su turno)
            select cubre into v_cubre_sol from public.excepciones where empleado_id = v_s.solicitante_id and fecha = v_d.fecha;
            select cubre into v_cubre_des from public.excepciones where empleado_id = v_s.destinatario_id and fecha = v_d.fecha;
            insert into public.excepciones (empleado_id, fecha, codigo, cubre)
            values (v_s.solicitante_id, v_d.fecha, v_d.codigo_destinatario,
                    case when v_d.codigo_destinatario in ('M','T','N')
                          and (v_sol_tipo = 'correturnos' or (v_sol_tipo = 'otro' and v_sol_libres))
                          and v_des_tipo = 'turnos' then v_des_col
                         when v_d.codigo_destinatario in ('M','T','N') and v_sol_tipo = 'multiple' and v_des_tipo = 'turnos' then v_des_col
                         when v_d.codigo_destinatario in ('M','T','N') and v_sol_tipo = 'multiple' and v_des_tipo = 'multiple' then v_cubre_des end)
            on conflict (empleado_id, fecha) do update set codigo = excluded.codigo, cubre = excluded.cubre;

            insert into public.excepciones (empleado_id, fecha, codigo, cubre)
            values (v_s.destinatario_id, v_d.fecha, v_d.codigo_solicitante,
                    case when v_d.codigo_solicitante in ('M','T','N')
                          and (v_des_tipo = 'correturnos' or (v_des_tipo = 'otro' and v_des_libres))
                          and v_sol_tipo = 'turnos' then v_sol_col
                         when v_d.codigo_solicitante in ('M','T','N') and v_des_tipo = 'multiple' and v_sol_tipo = 'turnos' then v_sol_col
                         when v_d.codigo_solicitante in ('M','T','N') and v_des_tipo = 'multiple' and v_sol_tipo = 'multiple' then v_cubre_sol end)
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
