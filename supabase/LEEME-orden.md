# Scripts SQL de Supabase: orden y qué hace cada uno

Se ejecutan en Supabase > SQL Editor (botón Run), cada uno de una sola vez. Son aditivos y se pueden repetir,
**salvo que no hay que volver a ejecutar uno anterior después de uno posterior** (los posteriores redefinen funciones).
Orden en una base de datos nueva: 1 → 19 y después la 21 (la 20 se descartó y no existe). Si estás en la fase 9, ejecuta **en este orden** `fase10-baja-resumen.sql`,
`fase12-grupos-solapes.sql`, `admin-sin-ficha.sql` (solo si quieres un administrador sin ficha) y `fase15-anual-visibilidad.sql`
(las fases 11, 13 y 14 no tuvieron más SQL). Todos se pueden repetir sin problema.

| Orden | Archivo | Qué hace |
|---|---|---|
| 1 | `fase1-1-estructura.sql` | Tablas del calendario (colectivos, empleados, perfiles, excepciones, festivos, intensivas), RLS, funciones de login y de administración (`admin_crear_empleado`, `admin_crear_acceso`, `mi_rol()`, `mi_empleado()`, `guardar_colores`...). |
| 2 | `fase1-2-migrar-usuarios.sql` | Migra los usuarios del login antiguo a Supabase Auth. |
| 3 | `fase1-3-eliminar.sql` | Funciones de eliminar empleado / acceso familiar. |
| 4 | `fase3-excepciones.sql` | Cambios manuales de turno (`excepciones`) y sus permisos. |
| 5 | `fase4-correturnos.sql` | Colectivos Correturnos y Personal de jornada partida (ciclo P P P P I F F), tabla `semanas_especiales`, columna `colectivos.marcas` (retirada en la fase 9). |
| 6 | `fase4b-marcas-dia.sql` | Tabla `marcas_dia`: marca de un día suelto ("-" = ese día sin marca). |
| 7 | `fase5-cambios.sql` | Solicitudes de cambio: tablas `cambios_solicitudes`, `cambios_dias`, `cambios_mensajes` y funciones `crear_cambios`, `enviar_mensaje_cambio`, `responder_cambio`, `cancelar_cambio`, `marcar_visto_cambio`, `limpiar_cambios`. |
| 8 | `fase5-limpieza.sql` | (Opcional) programa `limpiar_cambios()` cada 15 min con pg_cron (activar antes la extensión en Database > Extensions). |
| 9 | `fase6-horas.sql` | Tablas de horas (primera versión, sin año) y `crear_cambios` con los correturnos. La fase 9 las migra. |
| 10 | `fase7-permutas.sql` | Tabla `cambios_hechos` (cambios aceptados, 30 días) y `responder_cambio` ampliado: sirve para avisar si uno deshace por su cuenta un cambio de dos. |
| 11 | `fase8-horas-dia.sql` | Tabla `horas_dia`: ajuste manual de las horas de un día. |
| 12 | `fase9-reorganizacion.sql` | Tipo de colectivo (`colectivos.tipo`), marcas por persona (`empleados.marcas`, G pasa a D, función `admin_guardar_marcas`), `crear_cambios` por tipo de colectivo, y horas por año (`horas_turno`, `config_horas`, `horas_anuales` con año). |
| 13 | `fase10-baja-resumen.sql` | Turno B (baja) en `excepciones` y en los colores, `config_horas.dias_ld`, `empleados.ver_horas` (+ `admin_guardar_ver_horas`), las horas anuales las escribe cada persona, y crea o repara `horas_dia`. |
| 14 | `fase12-grupos-solapes.sql` | Crear, renombrar y borrar subgrupos de jornada partida (`admin_crear_subgrupo`, `admin_renombrar_subgrupo`, `admin_borrar_subgrupo`), el colectivo `jornada` pasa a llamarse "Sin subgrupo" y `dias_solape` limitado a 0-366. |
| 15 | `admin-sin-ficha.sql` | (Opcional, una vez) Desvincula al usuario ADMIN de su ficha de empleado y la borra: administrador sin calendario ni colectivo. |
| 16 | `fase15-anual-visibilidad.sql` | `empleados.anual_ver` y `admin_guardar_anual_ver`: qué calendarios anuales ve cada persona. |
| 17 | **`fase17-push.sql`** | Avisos push: tablas `push_suscripciones` y `push_config`, funciones `push_guardar/preferencias/borrar` y los avisos a la función `enviar-push` (ver `PUSH-CONFIGURAR.md`). Requiere activar pg_net. |
| 18 | **`fase18-ver-calendario.sql`** | `empleados.ver_calendario_de` y `admin_guardar_ver_calendario`: el administrador deja que alguien vea en la mitad de arriba de su mes el calendario de otra persona (incompatible con las marcas; `admin_guardar_marcas` lo comprueba). Ejecutar después de la 17. |
| 19 | **`fase19-sincronizacion.sql`** | `guardar_turnos`: guarda turnos y ajustes de horas en una sola operación (o todo o nada). Y activa Realtime en `excepciones`, `semanas_especiales`, `marcas_dia`, `empleados`, `colectivos`, `festivos` e `intensivas` para que los cambios de los compañeros lleguen sin recargar. Ejecutar después de la 18. Se puede repetir. |
| 21 | **`fase21-calendario-pareja.sql`** | Segundo calendario privado (los turnos de la pareja): tablas `pareja_config`, `pareja_turnos` y `pareja_dias` (solo las lee su dueño) y las funciones `guardar_pareja_config`, `guardar_pareja_turno`, `borrar_pareja_turno` y `guardar_pareja_dias`. Ejecutar después de la 19; se puede repetir. Deshacer: `fase21-deshacer.sql` (borra ese calendario de todas las personas). |
| 30 | **`fase30-ics.sql`** | Compartir turnos con un enlace de calendario (ICS): columna `empleados.ics_activo`, tablas `ics_enlaces` (clave privada de cada persona, solo la ve su dueño) e `ics_horarios` (horas y nombres de los turnos en el calendario), y las funciones `ics_generar`, `ics_desactivar`, `admin_guardar_ics_activo` y `admin_guardar_ics_horarios`. Ejecutar después de la 28; se puede repetir. Necesita además la función de servidor de Vercel (`ICS-CONFIGURAR.md`). Deshacer: `fase30-deshacer.sql`. |

## Comprobar y exportar (solo leen, no cambian nada)
- **`schema-comprobar.sql`**: compara tu base de datos con lo que la app necesita (tablas, funciones, columnas, políticas
  de seguridad y Realtime). Devuelve «Todo en orden» o una fila por cada cosa que falte. Ejecutarlo tras cada SQL nuevo y
  después de montar un proyecto nuevo. La lista de lo esperado sale de los SQL de esta carpeta: si añades uno nuevo,
  hay que actualizarla.
- **`schema-exportar.sql`**: saca la estructura REAL de la base de datos (tablas, políticas, funciones, disparadores) tal como
  está. Guardar el resultado como `supabase/schema-actual.sql` deja una copia de referencia de la estructura (no de los datos).
- Para un proyecto de pruebas aparte: crear otro proyecto de Supabase, ejecutar los SQL en el orden de la tabla de arriba
  (saltando `fase1-2-migrar-usuarios.sql`, que solo migra usuarios del login antiguo, y los opcionales), seguir
  `PUSH-CONFIGURAR.md` si se quieren avisos, y comprobar con `schema-comprobar.sql`.

Otros: `fase1-deshacer.sql`, `fase3-deshacer.sql`, `fase4-deshacer`... (`*-deshacer.sql`) deshacen cada fase; `historico/` y
`seguridad.sql`, `pin-cambio.sql`, `admin-resetear-pin.sql` son del login antiguo (ya no se usan).

## Resumen del modelo de datos final
- `colectivos`: codigo, nombre, icono, puesto, patron (ciclo), dias_solape, orden, **tipo** (turnos | correturnos | otro).
- `empleados`: id, iniciales, nombre, colectivo, inicio (inicio del ciclo), orden, activo, **marcas** (text[]: D, CTD, CT1..CT4, CTY).
- `perfiles`: una fila por cuenta (rol, empleado_id, debe_cambiar_pin, activo, colores jsonb).
- `excepciones`(empleado_id, fecha, codigo): cambios manuales de turno. `festivos`, `intensivas`.
- `semanas_especiales`(empleado_id, semana = lunes, codigo) y `marcas_dia`(empleado_id, fecha, codigo | "-"): marcas de arriba de la celda.
- `cambios_solicitudes`, `cambios_dias`, `cambios_mensajes`, `cambios_hechos`: cambios entre compañeros.
- `horas_turno`(anio, codigo, horas), `config_horas`(anio, horas_dia_exceso, dias_vacaciones), `horas_anuales`(empleado_id, anio, horas), `horas_dia`(empleado_id, fecha, horas). Desde la fase 10: `config_horas.dias_ld`, `empleados.ver_horas` y el código de turno `B`.
- Todas con RLS. Las escrituras delicadas van por funciones `security definer`.
