-- Fase 26 · Colectivos en borrador (ocultos para el resto de usuarios)
-- Se ejecuta una vez en Supabase → SQL Editor (botón Run). Se puede repetir sin problema.
-- Va DESPUÉS de la fase 25.
--
-- Un colectivo marcado como «oculto» solo lo ven los administradores y las personas que están en él (con sus
-- calendarios, turnos y horas). Para el resto de usuarios es como si no existiera, también en la versión de main.
-- Sirve para preparar algo que todavía no es oficial (ahora, el turno múltiple de Control y Campo).
-- Se activa y se quita desde Administración, en el colectivo (casilla «Borrador»).
-- Para deshacerlo del todo: fase26-deshacer.sql.

-- 1) La marca ---------------------------------------------------------------------------------------------
alter table public.colectivos add column if not exists oculto boolean not null default false;

-- 2) Qué colectivos y qué personas NO debe ver quien pregunta ------------------------------------------------
create or replace function public.colectivos_ocultos_para_mi()
returns setof text
language sql stable security definer
set search_path = public
as $$
    select c.codigo
      from public.colectivos c
     where c.oculto
       and public.mi_rol() is distinct from 'administrador'
       and c.codigo is distinct from (select e.colectivo from public.empleados e where e.id = public.mi_empleado())
$$;

create or replace function public.empleados_ocultos_para_mi()
returns setof uuid
language sql stable security definer
set search_path = public
as $$
    select e.id from public.empleados e
     where e.colectivo in (select public.colectivos_ocultos_para_mi())
$$;
revoke all on function public.colectivos_ocultos_para_mi() from public, anon;
revoke all on function public.empleados_ocultos_para_mi()  from public, anon;
grant execute on function public.colectivos_ocultos_para_mi() to authenticated;
grant execute on function public.empleados_ocultos_para_mi()  to authenticated;

-- 3) Filtros de lectura (RESTRICTIVOS: se suman a las políticas que ya hay, no las sustituyen) -----------------
drop policy if exists colectivos_oculto on public.colectivos;
create policy colectivos_oculto on public.colectivos as restrictive
    for select to authenticated
    using (codigo <> all (array(select public.colectivos_ocultos_para_mi())));

drop policy if exists empleados_oculto on public.empleados;
create policy empleados_oculto on public.empleados as restrictive
    for select to authenticated
    using (id <> all (array(select public.empleados_ocultos_para_mi())));

do $$
declare
    t text;
begin
    foreach t in array array['excepciones', 'semanas_especiales', 'marcas_dia', 'horas_dia', 'horas_anuales'] loop
        if to_regclass('public.' || t) is not null then
            execute format('drop policy if exists %I on public.%I', t || '_oculto', t);
            execute format('create policy %I on public.%I as restrictive for select to authenticated using (empleado_id <> all (array(select public.empleados_ocultos_para_mi())))',
                           t || '_oculto', t);
        end if;
    end loop;
end $$;

-- 4) Lo que hay ahora: los turnos múltiples existentes pasan a borrador ------------------------------------------
update public.colectivos set oculto = true where tipo = 'multiple' and not oculto;

-- 5) Un turno múltiple nuevo nace como borrador -----------------------------------------------------------------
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
    insert into public.colectivos (codigo, nombre, icono, puesto, patron, dias_solape, orden, tipo, sirve, oculto)
    values (v_codigo, v_nombre, '🔀', v_nombre, array['F'], 0,
            coalesce((select max(orden) from public.colectivos), 0) + 1, 'multiple',
            (select array_agg(distinct s order by s) from unnest(p_sirve) s), true);   -- nace como borrador
    return jsonb_build_object('ok', true, 'codigo', v_codigo);
end;
$$;
