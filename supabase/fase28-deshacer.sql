-- Deshacer la fase 28 (borra el tablón y todas sus notas).
drop trigger if exists push_novedad on public.novedades;
drop function if exists public.tg_push_novedad();
drop function if exists public.admin_publicar_novedad(text, text);
drop function if exists public.admin_editar_novedad(uuid, text, text);
drop function if exists public.admin_borrar_novedad(uuid);
drop function if exists public.marcar_novedades_vistas();
drop table if exists public.novedades_lectura;
drop table if exists public.novedades;
