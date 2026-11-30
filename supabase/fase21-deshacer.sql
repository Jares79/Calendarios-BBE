-- Deshacer la fase 21: borra el calendario adicional de TODAS las personas, sus turnos propios y las funciones.
-- Lo borrado no se recupera. La app sigue funcionando: simplemente no ofrece el calendario adicional.
drop function if exists public.guardar_pareja_dias(jsonb, jsonb);
drop function if exists public.borrar_pareja_turno(text);
drop function if exists public.guardar_pareja_turno(text, text, text, text);
drop function if exists public.guardar_pareja_config(boolean, text);
drop table if exists public.pareja_dias;
drop table if exists public.pareja_turnos;
drop table if exists public.pareja_config;
