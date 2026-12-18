-- =====================================================================
-- FASE 30 · Compartir mis turnos con un enlace de calendario (ICS)
-- Ejecutar en Supabase > SQL Editor (botón Run). Se puede repetir sin problema.
-- Va DESPUÉS de la fase 28. Después hay que configurar la función de servidor de Vercel (ver LEEME-PARCHE-FASE30.txt).
--
-- Cada persona a la que el administrador se lo active puede crear en Ajustes un enlace privado
-- (https://<dominio>/api/ics/<clave>.ics) y suscribirse desde Google Calendar, Apple Calendar, etc.
-- La clave (64 caracteres al azar) solo la ve su dueño. La ruta pública del servidor la comprueba con la
-- clave de servicio, que nunca llega al navegador.
-- =====================================================================

-- 1) Quién puede usarlo (lo activa el administrador, persona a persona) ----------------------------
alter table public.empleados add column if not exists ics_activo boolean not null default false;

-- 2) Los enlaces: uno por persona ---------------------------------------------------------------------
create table if not exists public.ics_enlaces (
    empleado_id uuid primary key references public.empleados(id) on delete cascade,
    token       text not null unique check (char_length(token) >= 32),
    activo      boolean not null default true,
    creado_en   timestamptz not null default now()
);

alter table public.ics_enlaces enable row level security;
revoke all on public.ics_enlaces from anon, authenticated;
grant select on public.ics_enlaces to authenticated;

-- Solo su dueño la ve (las cuentas de familiar y el administrador no)
drop policy if exists ics_enlaces_leer on public.ics_enlaces;
create policy ics_enlaces_leer on public.ics_enlaces
    for select to authenticated
    using (empleado_id = public.mi_empleado() and coalesce(public.mi_rol(), '') in ('empleado', 'supervisor'));

-- 3) Horas de inicio y fin de cada turno en el calendario (las pone el administrador) ----------------
--    Sin horas = evento de día completo. «incluir» = false deja ese turno fuera del calendario (p. ej. los libres).
create table if not exists public.ics_horarios (
    codigo  text primary key check (codigo in ('M','T','N','F','P','I','S','V','E','J','LD','B')),
    nombre  text check (nombre is null or char_length(btrim(nombre)) between 1 and 60),
    inicio  time,
    fin     time,
    incluir boolean not null default true,
    constraint ics_horarios_par check ((inicio is null) = (fin is null))
);

alter table public.ics_horarios enable row level security;
revoke all on public.ics_horarios from anon, authenticated;
grant select on public.ics_horarios to authenticated;

drop policy if exists ics_horarios_leer on public.ics_horarios;
create policy ics_horarios_leer on public.ics_horarios
    for select to authenticated using (public.mi_rol() = 'administrador');

-- 4) La función de servidor (rol service_role) lee lo que necesita para montar el calendario ---------
grant select on public.ics_enlaces, public.ics_horarios to service_role;
grant select on public.empleados, public.colectivos, public.excepciones, public.festivos, public.intensivas to service_role;
do $$
begin
    if to_regclass('public.semanas_especiales') is not null then
        execute 'grant select on public.semanas_especiales to service_role';
    end if;
    if to_regclass('public.marcas_dia') is not null then
        execute 'grant select on public.marcas_dia to service_role';
    end if;
end $$;

-- 5) Funciones ---------------------------------------------------------------------------------------
-- Clave al azar: dos UUID v4 sin guiones = 64 caracteres hexadecimales (unos 240 bits de azar)
create or replace function public._ics_token()
returns text
language sql volatile
as $$
    select replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
$$;
revoke all on function public._ics_token() from public, anon, authenticated;

-- Crear el enlace o regenerarlo (el anterior deja de funcionar en ese mismo momento)
create or replace function public.ics_generar()
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
    v_emp   uuid := public.mi_empleado();
    v_token text;
begin
    if v_emp is null or coalesce(public.mi_rol(), '') not in ('empleado', 'supervisor') then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;
    if not exists (select 1 from public.empleados where id = v_emp and ics_activo and activo) then
        return jsonb_build_object('ok', false, 'motivo', 'no_habilitado');
    end if;
    v_token := public._ics_token();
    insert into public.ics_enlaces (empleado_id, token, activo, creado_en)
    values (v_emp, v_token, true, now())
    on conflict (empleado_id) do update
        set token = excluded.token, activo = true, creado_en = now();
    return jsonb_build_object('ok', true, 'token', v_token);
end;
$$;
revoke all on function public.ics_generar() from public, anon;
grant execute on function public.ics_generar() to authenticated;

-- Desactivar el enlace (deja de funcionar al instante; para volver a usarlo hay que generar uno nuevo)
create or replace function public.ics_desactivar()
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
    v_emp uuid := public.mi_empleado();
begin
    if v_emp is null or coalesce(public.mi_rol(), '') not in ('empleado', 'supervisor') then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;
    update public.ics_enlaces set activo = false where empleado_id = v_emp;
    return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.ics_desactivar() from public, anon;
grant execute on function public.ics_desactivar() to authenticated;

-- Administrador: darle o quitarle la opción a una persona (al quitarla, su enlace se desactiva)
create or replace function public.admin_guardar_ics_activo(p_empleado uuid, p_activo boolean)
returns jsonb
language plpgsql security definer set search_path = public
as $$
begin
    if public.mi_rol() is distinct from 'administrador' then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;
    if p_activo is null then
        return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
    end if;
    update public.empleados set ics_activo = p_activo where id = p_empleado;
    if not found then
        return jsonb_build_object('ok', false, 'motivo', 'no_encontrado');
    end if;
    if not p_activo then
        update public.ics_enlaces set activo = false where empleado_id = p_empleado;
    end if;
    return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.admin_guardar_ics_activo(uuid, boolean) from public, anon;
grant execute on function public.admin_guardar_ics_activo(uuid, boolean) to authenticated;

-- Administrador: guardar de una vez los nombres, horas e inclusión de los turnos.
-- p_filas = [{ "codigo": "M", "nombre": null | "Mañana", "inicio": "06:00" | null, "fin": "14:00" | null, "incluir": true }, ...]
-- Una fila sin nombre, sin horas y con incluir = true no necesita guardarse: se borra (vuelve a lo normal).
create or replace function public.admin_guardar_ics_horarios(p_filas jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
    f        jsonb;
    v_codigo text;
    v_nombre text;
    v_inicio text;
    v_fin    text;
    v_incl   boolean;
begin
    if public.mi_rol() is distinct from 'administrador' then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;
    if p_filas is null or jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) > 20 then
        return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
    end if;

    -- Primero se valida todo; si algo está mal no se guarda nada
    for f in select * from jsonb_array_elements(p_filas) loop
        v_codigo := f->>'codigo';
        v_nombre := nullif(btrim(coalesce(f->>'nombre', '')), '');
        v_inicio := nullif(btrim(coalesce(f->>'inicio', '')), '');
        v_fin    := nullif(btrim(coalesce(f->>'fin', '')), '');
        if v_codigo is null or v_codigo not in ('M','T','N','F','P','I','S','V','E','J','LD','B') then
            return jsonb_build_object('ok', false, 'motivo', 'turno_invalido');
        end if;
        if v_nombre is not null and char_length(v_nombre) > 60 then
            return jsonb_build_object('ok', false, 'motivo', 'nombre_invalido');
        end if;
        if (v_inicio is null) <> (v_fin is null) then
            return jsonb_build_object('ok', false, 'motivo', 'horas_incompletas');
        end if;
        if (v_inicio is not null and v_inicio !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
           or (v_fin is not null and v_fin !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') then
            return jsonb_build_object('ok', false, 'motivo', 'hora_invalida');
        end if;
        if jsonb_typeof(f->'incluir') is distinct from 'boolean' then
            return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
        end if;
    end loop;

    for f in select * from jsonb_array_elements(p_filas) loop
        v_codigo := f->>'codigo';
        v_nombre := nullif(btrim(coalesce(f->>'nombre', '')), '');
        v_inicio := nullif(btrim(coalesce(f->>'inicio', '')), '');
        v_fin    := nullif(btrim(coalesce(f->>'fin', '')), '');
        v_incl   := (f->>'incluir')::boolean;
        if v_nombre is null and v_inicio is null and v_incl then
            delete from public.ics_horarios where codigo = v_codigo;
        else
            insert into public.ics_horarios (codigo, nombre, inicio, fin, incluir)
            values (v_codigo, v_nombre, v_inicio::time, v_fin::time, v_incl)
            on conflict (codigo) do update
                set nombre = excluded.nombre, inicio = excluded.inicio, fin = excluded.fin, incluir = excluded.incluir;
        end if;
    end loop;
    return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.admin_guardar_ics_horarios(jsonb) from public, anon;
grant execute on function public.admin_guardar_ics_horarios(jsonb) to authenticated;
