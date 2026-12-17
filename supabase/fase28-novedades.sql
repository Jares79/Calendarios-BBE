-- =====================================================================
-- FASE 28 · Tablón de novedades
-- Ejecutar en Supabase > SQL Editor (botón Run). Se puede repetir sin problema. Va DESPUÉS de la fase 17 (avisos push).
-- Después hay que actualizar la función de avisos (ver LEEME-PARCHE-FASE28.txt), si se quieren notificaciones.
--
-- El administrador publica notas con título y texto desde la opción «Novedades» del menú.
-- Todos las leen; a quien no las ha abierto le sale un punto rojo; y a quien tiene los avisos del móvil activados
-- le llega además una notificación.
-- =====================================================================

-- 1) Las notas --------------------------------------------------------------------------------------
create table if not exists public.novedades (
    id        uuid primary key default gen_random_uuid(),
    titulo    text not null check (char_length(btrim(titulo)) between 1 and 80),
    texto     text not null check (char_length(btrim(texto)) between 1 and 2000),
    creada_en timestamptz not null default now(),
    autor     uuid references auth.users(id) on delete set null
);
create index if not exists novedades_fecha on public.novedades (creada_en desc);

-- 2) Hasta cuándo ha leído cada persona --------------------------------------------------------------
create table if not exists public.novedades_lectura (
    user_id     uuid primary key references auth.users(id) on delete cascade,
    visto_hasta timestamptz not null
);

alter table public.novedades         enable row level security;
alter table public.novedades_lectura enable row level security;
revoke all on public.novedades, public.novedades_lectura from anon, authenticated;
grant select on public.novedades, public.novedades_lectura to authenticated;

drop policy if exists novedades_leer on public.novedades;
create policy novedades_leer on public.novedades
    for select to authenticated using (public.mi_rol() is not null);

drop policy if exists novedades_lectura_leer on public.novedades_lectura;
create policy novedades_lectura_leer on public.novedades_lectura
    for select to authenticated using (user_id = auth.uid());

-- La función de avisos (service_role) necesita leer las notas y los dispositivos
grant select on public.novedades to service_role;

-- 3) Funciones (solo el administrador escribe) ---------------------------------------------------------
create or replace function public.admin_publicar_novedad(p_titulo text, p_texto text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_id uuid;
begin
    if public.mi_rol() is distinct from 'administrador' then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;
    if char_length(btrim(coalesce(p_titulo, ''))) not between 1 and 80
       or char_length(btrim(coalesce(p_texto, ''))) not between 1 and 2000 then
        return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
    end if;
    insert into public.novedades (titulo, texto, autor)
    values (btrim(p_titulo), btrim(p_texto), auth.uid())
    returning id into v_id;
    return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

create or replace function public.admin_editar_novedad(p_id uuid, p_titulo text, p_texto text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
begin
    if public.mi_rol() is distinct from 'administrador' then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;
    if char_length(btrim(coalesce(p_titulo, ''))) not between 1 and 80
       or char_length(btrim(coalesce(p_texto, ''))) not between 1 and 2000 then
        return jsonb_build_object('ok', false, 'motivo', 'datos_invalidos');
    end if;
    update public.novedades set titulo = btrim(p_titulo), texto = btrim(p_texto) where id = p_id;
    if not found then return jsonb_build_object('ok', false, 'motivo', 'no_encontrado'); end if;
    return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.admin_borrar_novedad(p_id uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
begin
    if public.mi_rol() is distinct from 'administrador' then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;
    delete from public.novedades where id = p_id;
    if not found then return jsonb_build_object('ok', false, 'motivo', 'no_encontrado'); end if;
    return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.marcar_novedades_vistas()
returns jsonb
language plpgsql security definer set search_path = public
as $$
begin
    if auth.uid() is null or public.mi_rol() is null then
        return jsonb_build_object('ok', false, 'motivo', 'no_autorizado');
    end if;
    insert into public.novedades_lectura (user_id, visto_hasta) values (auth.uid(), now())
    on conflict (user_id) do update set visto_hasta = excluded.visto_hasta;
    return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.admin_publicar_novedad(text, text)       from public, anon;
revoke all on function public.admin_editar_novedad(uuid, text, text)   from public, anon;
revoke all on function public.admin_borrar_novedad(uuid)               from public, anon;
revoke all on function public.marcar_novedades_vistas()                from public, anon;
grant execute on function public.admin_publicar_novedad(text, text)     to authenticated;
grant execute on function public.admin_editar_novedad(uuid, text, text) to authenticated;
grant execute on function public.admin_borrar_novedad(uuid)             to authenticated;
grant execute on function public.marcar_novedades_vistas()              to authenticated;

-- 4) Aviso al móvil al publicar (un fallo al avisar nunca impide publicar) ----------------------------------
create or replace function public.tg_push_novedad()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
    perform public.push_avisar('novedad', new.id);
    return null;
end;
$$;
drop trigger if exists push_novedad on public.novedades;
create trigger push_novedad after insert on public.novedades
    for each row execute function public.tg_push_novedad();
