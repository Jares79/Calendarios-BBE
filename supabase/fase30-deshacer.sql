-- Deshace la fase 30 (enlaces de calendario ICS). Borra todos los enlaces creados y los horarios guardados.
drop function if exists public.admin_guardar_ics_horarios(jsonb);
drop function if exists public.admin_guardar_ics_activo(uuid, boolean);
drop function if exists public.ics_desactivar();
drop function if exists public.ics_generar();
drop function if exists public._ics_token();
drop table if exists public.ics_horarios;
drop table if exists public.ics_enlaces;
alter table public.empleados drop column if exists ics_activo;
