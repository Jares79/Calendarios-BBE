-- Deshacer la fase 26 (quita el modo borrador): todos los colectivos vuelven a verse para todos.
drop policy if exists colectivos_oculto on public.colectivos;
drop policy if exists empleados_oculto on public.empleados;
do $$
declare t text;
begin
    foreach t in array array['excepciones', 'semanas_especiales', 'marcas_dia', 'horas_dia', 'horas_anuales'] loop
        if to_regclass('public.' || t) is not null then
            execute format('drop policy if exists %I on public.%I', t || '_oculto', t);
        end if;
    end loop;
end $$;
