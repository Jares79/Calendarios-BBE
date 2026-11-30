-- Fase 21 · Calendario adicional (un segundo calendario privado) y turnos propios
-- Se ejecuta una vez en Supabase → SQL Editor (botón Run). Se puede repetir sin problema.
-- Va DESPUÉS de la fase 19.
--
-- Cada persona puede tener un calendario adicional, escrito a mano, que se ve en la mitad de arriba de
-- cada día (por ejemplo, para apuntar los turnos de su pareja). Es PRIVADO: las políticas de seguridad solo
-- dejan leerlo a su titular y a su cuenta de familia (ni los compañeros ni el administrador de la app lo
-- ven en la app). Quien administra Supabase podría leer las tablas desde su panel, igual que el resto de datos.
-- No suma horas ni cuenta para nada: es solo una referencia visual.
--
-- La cuenta de familia del titular puede escribir en él (es lo ÚNICO que puede modificar en toda la app):
--   · puede poner y quitar el turno de cualquier día y crear turnos propios nuevos;
--   · NO puede activarlo, cambiarle el nombre ni modificar o borrar turnos propios: eso es del titular.
--
-- (Los nombres internos siguen siendo «pareja»: pareja_config, pareja_turnos, pareja_dias, guardar_pareja_*.)
-- Tablas:  pareja_config (activado y nombre), pareja_turnos (turnos propios: nombre, letra y color),
--          pareja_dias (el turno de cada día; puede ser uno de los de BBE o uno propio).
-- Las tablas solo se pueden LEER directamente; para escribir hay cuatro funciones que validan todo
-- y guardan en una sola operación.

-- 1) Tablas ---------------------------------------------------------------------------------------
create table if not exists public.pareja_config (
    empleado_id uuid primary key references public.empleados(id) on delete cascade,
    activo      boolean not null default false,
    nombre      text not null default 'Adicional' check (char_length(nombre) between 1 and 20)
);

create table if not exists public.pareja_turnos (
    empleado_id uuid not null references public.empleados(id) on delete cascade,
    codigo      text not null check (codigo ~ '^x[0-9]{1,2}$'),
    nombre      text not null check (char_length(nombre) between 1 and 24),
    letra       text not null check (char_length(letra) between 1 and 2),
    color       text not null check (color ~ '^#[0-9a-fA-F]{6}$'),
    primary key (empleado_id, codigo)
);

create table if not exists public.pareja_dias (
    empleado_id uuid not null references public.empleados(id) on delete cascade,
    fecha       date not null,
    codigo      text not null check (
        codigo in ('M','T','N','F','P','I','S','V','E','J','LD','B') or codigo ~ '^x[0-9]{1,2}$'),
    primary key (empleado_id, fecha)
);

-- 2) Seguridad: solo el titular y su cuenta de familia leen lo suyo; nadie escribe directamente ------------------------------
alter table public.pareja_config  enable row level security;
alter table public.pareja_turnos  enable row level security;
alter table public.pareja_dias    enable row level security;

drop policy if exists pareja_config_leer on public.pareja_config;
create policy pareja_config_leer on public.pareja_config
    for select to authenticated using (
        empleado_id = public.mi_empleado()
        and public.mi_rol() in ('administrador','supervisor','empleado','familiar'));

drop policy if exists pareja_turnos_leer on public.pareja_turnos;
create policy pareja_turnos_leer on public.pareja_turnos
    for select to authenticated using (
        empleado_id = public.mi_empleado()
        and public.mi_rol() in ('administrador','supervisor','empleado','familiar'));

drop policy if exists pareja_dias_leer on public.pareja_dias;
create policy pareja_dias_leer on public.pareja_dias
    for select to authenticated using (
        empleado_id = public.mi_empleado()
        and public.mi_rol() in ('administrador','supervisor','empleado','familiar'));

revoke all on public.pareja_config, public.pareja_turnos, public.pareja_dias from public, anon, authenticated;
grant select on public.pareja_config, public.pareja_turnos, public.pareja_dias to authenticated;
grant select, insert, update, delete on public.pareja_config, public.pareja_turnos, public.pareja_dias to service_role;

-- 3) Funciones para escribir ----------------------------------------------------------------------

-- Activar o desactivar el calendario adicional y ponerle nombre (solo el titular, no la cuenta de familia)
create or replace function public.guardar_pareja_config(p_activo boolean, p_nombre text)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
    v_emp    uuid := public.mi_empleado();
    v_nombre text := btrim(coalesce(p_nombre, ''));
begin
    if v_emp is null or public.mi_rol() is null or public.mi_rol() not in ('administrador','supervisor','empleado') then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;
    if p_activo is null or char_length(v_nombre) not between 1 and 20 then
        return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
    end if;

    insert into public.pareja_config (empleado_id, activo, nombre)
    values (v_emp, p_activo, v_nombre)
    on conflict (empleado_id) do update set activo = excluded.activo, nombre = excluded.nombre;
    return jsonb_build_object('ok', true);
end;
$$;

-- Crear (p_codigo nulo) o modificar un turno propio. Devuelve el código del turno ("x1", "x2"...)
-- La cuenta de familia solo puede CREAR; modificar es cosa del titular.
create or replace function public.guardar_pareja_turno(p_codigo text, p_nombre text, p_letra text, p_color text)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
    v_emp    uuid := public.mi_empleado();
    v_rol    text := public.mi_rol();
    v_nombre text := btrim(coalesce(p_nombre, ''));
    v_letra  text := btrim(coalesce(p_letra, ''));
    v_codigo text := p_codigo;
    v_n      int;
begin
    if v_emp is null or v_rol is null or v_rol not in ('administrador','supervisor','empleado','familiar')
       or (v_rol = 'familiar' and p_codigo is not null) then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;
    if char_length(v_nombre) not between 1 and 24 or char_length(v_letra) not between 1 and 2
       or p_color is null or p_color !~ '^#[0-9a-fA-F]{6}$' then
        return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
    end if;

    if v_codigo is null then
        -- Nuevo: el primer código libre (como máximo 12 turnos propios)
        if (select count(*) from public.pareja_turnos where empleado_id = v_emp) >= 12 then
            return jsonb_build_object('ok', false, 'motivo', 'demasiados');
        end if;
        select 'x' || g into v_codigo
          from generate_series(1, 12) g
         where not exists (select 1 from public.pareja_turnos t
                            where t.empleado_id = v_emp and t.codigo = 'x' || g)
         order by g limit 1;
        insert into public.pareja_turnos (empleado_id, codigo, nombre, letra, color)
        values (v_emp, v_codigo, v_nombre, v_letra, p_color);
    else
        update public.pareja_turnos
           set nombre = v_nombre, letra = v_letra, color = p_color
         where empleado_id = v_emp and codigo = v_codigo;
        get diagnostics v_n = row_count;
        if v_n = 0 then
            return jsonb_build_object('ok', false, 'motivo', 'no_existe');
        end if;
    end if;
    return jsonb_build_object('ok', true, 'codigo', v_codigo);
end;
$$;

-- Borrar un turno propio y los días que lo usaban (todo junto)
create or replace function public.borrar_pareja_turno(p_codigo text)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
    v_emp uuid := public.mi_empleado();
    v_n   int;
begin
    if v_emp is null or public.mi_rol() is null or public.mi_rol() not in ('administrador','supervisor','empleado') then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;
    if p_codigo is null or p_codigo !~ '^x[0-9]{1,2}$' then
        return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
    end if;

    delete from public.pareja_dias where empleado_id = v_emp and codigo = p_codigo;
    get diagnostics v_n = row_count;
    delete from public.pareja_turnos where empleado_id = v_emp and codigo = p_codigo;
    return jsonb_build_object('ok', true, 'dias', v_n);
end;
$$;

-- Poner o quitar el turno del calendario adicional en uno o varios días, todo junto o nada (también la cuenta de familia)
--   p_subir:  [{"fecha":"2026-11-20","codigo":"M"}, ...]   (código de BBE o propio)
--   p_borrar: ["2026-11-21", ...]
create or replace function public.guardar_pareja_dias(p_subir jsonb, p_borrar jsonb)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
    v_emp    uuid := public.mi_empleado();
    v_subir  jsonb := coalesce(p_subir, '[]'::jsonb);
    v_borrar jsonb := coalesce(p_borrar, '[]'::jsonb);
    v_x      jsonb;
    v_fecha  date;
    v_codigo text;
begin
    if v_emp is null or public.mi_rol() is null or public.mi_rol() not in ('administrador','supervisor','empleado','familiar') then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;
    if jsonb_typeof(v_subir) <> 'array' or jsonb_typeof(v_borrar) <> 'array'
       or jsonb_array_length(v_subir) > 800 or jsonb_array_length(v_borrar) > 800 then
        return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
    end if;

    -- Primero se comprueba todo, sin escribir nada
    begin
        for v_x in select * from jsonb_array_elements(v_subir) loop
            v_fecha  := (v_x ->> 'fecha')::date;
            v_codigo := v_x ->> 'codigo';
            if v_fecha is null or v_fecha < date '2020-01-01' or v_fecha > date '2100-12-31' or v_codigo is null then
                return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
            end if;
            if v_codigo not in ('M','T','N','F','P','I','S','V','E','J','LD','B')
               and not exists (select 1 from public.pareja_turnos t
                                where t.empleado_id = v_emp and t.codigo = v_codigo) then
                return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
            end if;
        end loop;
        for v_x in select * from jsonb_array_elements(v_borrar) loop
            if (v_x #>> '{}')::date is null then
                return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
            end if;
        end loop;
    exception
        when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
            return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
    end;

    -- Después se escribe todo; si algo fallara, la transacción entera se deshace
    for v_x in select * from jsonb_array_elements(v_subir) loop
        insert into public.pareja_dias (empleado_id, fecha, codigo)
        values (v_emp, (v_x ->> 'fecha')::date, v_x ->> 'codigo')
        on conflict (empleado_id, fecha) do update set codigo = excluded.codigo;
    end loop;
    for v_x in select * from jsonb_array_elements(v_borrar) loop
        delete from public.pareja_dias where empleado_id = v_emp and fecha = (v_x #>> '{}')::date;
    end loop;

    return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.guardar_pareja_config(boolean, text)              from public, anon;
revoke all on function public.guardar_pareja_turno(text, text, text, text)      from public, anon;
revoke all on function public.borrar_pareja_turno(text)                         from public, anon;
revoke all on function public.guardar_pareja_dias(jsonb, jsonb)                 from public, anon;
grant execute on function public.guardar_pareja_config(boolean, text)          to authenticated;
grant execute on function public.guardar_pareja_turno(text, text, text, text)  to authenticated;
grant execute on function public.borrar_pareja_turno(text)                     to authenticated;
grant execute on function public.guardar_pareja_dias(jsonb, jsonb)             to authenticated;
