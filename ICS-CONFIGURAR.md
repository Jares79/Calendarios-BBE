# Compartir los turnos con un enlace de calendario (ICS)

Cada persona a la que el administrador se lo active puede crear en **Ajustes → Compartir mis turnos** un enlace privado
(`https://<tu-dominio>/api/ics/<clave>.ics`) y suscribirse desde Google Calendar, Apple Calendar u otra aplicación.

Cómo funciona: el calendario lo monta una función de servidor de Vercel (`api/ics/[token].js`). Lee los datos de Supabase
con la clave de servicio y calcula los turnos con **el mismo código que usa la app** (`js/datos.js` y `js/turnos.js`), así que
salen los cambios con compañeros, vacaciones, festivos, intensivas y ediciones a mano igual que en pantalla. Solo se publica el
nombre del turno de cada día (sin notas ni con quién se cambió). Rango: tres años naturales completos, del 1 de enero del año pasado al 31 de diciembre del año que viene.

## Puesta en marcha (una sola vez)

1. **Supabase → SQL Editor**: pegar y ejecutar `supabase/fase30-ics.sql` (antes de subir los archivos de la app).
2. **Vercel → tu proyecto → Settings → Environment Variables**, añadir (marcando *Production* y *Preview*, para que valga en `main` y en `develop`):
   - `SUPABASE_URL` → la dirección del proyecto (Supabase → Project Settings → API → *Project URL*).
   - `SUPABASE_SERVICE_ROLE_KEY` → la clave **service_role** (Supabase → Project Settings → API → *service_role*, «Reveal»).
     Es secreta: no se pega en ningún archivo de la app ni se comparte; solo va en esta variable de Vercel.
   - Opcionales: `ICS_NOMBRE_CALENDARIO` (nombre que verá quien se suscribe; por defecto «Mis turnos»), `ICS_ZONA_HORARIA`
     (por defecto `Europe/Madrid`) e `ICS_DOMINIO_UID` (parte final de los identificadores de evento; por defecto `turnos.invalid`).
3. Subir a GitHub (primero `develop`) todo lo del parche, **incluidas la carpeta `api` y el archivo `vercel.json`**.
4. Después de añadir o cambiar variables hay que **volver a desplegar** (Vercel → Deployments → los tres puntos del último → *Redeploy*), porque las variables solo se leen al desplegar.
5. Comprobar que la función está viva: abrir `https://<tu-dominio>/api/ics/prueba.ics`. Tiene que salir el texto **«No encontrado»** (es la respuesta de nuestra función a una clave que no existe). Si sale una página 404 de Vercel, la ruta no se ha desplegado.

## Uso

- **Administrador**: en la ficha de cada persona (Empleados y accesos) marcar *«Dejarle compartir sus turnos con un enlace de calendario»*.
  En el menú **Calendario ICS** se ponen las horas de inicio y fin de cada turno, el nombre con el que sale y qué turnos se incluyen
  (por ejemplo, dejar fuera los libres). La app solo guarda cuántas horas cuenta cada turno, no a qué hora empieza, por eso esas horas se
  configuran aquí; sin horas, el evento es de día completo.
- **Cada persona**: Ajustes → Compartir mis turnos → *Crear mi enlace* → *Copiar enlace*. Desde ahí también puede **regenerarlo** (el anterior deja de
  funcionar al instante) o **desactivarlo**. Si el administrador le quita la opción, su enlace se desactiva solo.
- **Google Calendar** (ordenador): *Otros calendarios* → **+** → *Desde URL* → pegar el enlace. Google puede tardar hasta un día en refrescar los cambios.
- **Apple Calendar**: botón *Abrir en Apple Calendar* (o Archivo → Nueva suscripción a calendario) y elegir cada cuánto actualizar.
- **Otras aplicaciones**: «suscribirse a un calendario» o «añadir calendario por URL» con el mismo enlace.

## Seguridad

- La clave tiene 64 caracteres al azar (unos 240 bits). Se guarda en `ics_enlaces`, protegida con RLS: solo su dueño la lee, y solo se cambia con las funciones
  `ics_generar` / `ics_desactivar`. Las cuentas de familiar y el administrador no la ven.
- Cualquiera que tenga el enlace ve los turnos de esa persona: se avisa en la propia pantalla. Regenerarlo lo invalida.
- La respuesta de «clave desconocida», «desactivada» y «sin permiso» es la misma (404), para no dar pistas.
- La función no guarda la clave en ningún registro. El service worker de la app no guarda en su caché nada de `/api/`.
- Si la función falla, responde con un error genérico, sin detalles.

## Nota sobre `develop` y Vercel

Si en Vercel está activada la *Deployment Protection* (Vercel Authentication) para las vistas previas, las aplicaciones de calendario no podrán leer
el enlace de `develop` (recibirán la página de acceso de Vercel). La pantalla de Ajustes y el panel se pueden probar igual, pero para comprobar la suscripción
real conviene hacerlo en `main` (el dominio de producción no lleva esa protección) o desactivar la protección de las vistas previas durante la prueba.

## Deshacer

`supabase/fase30-deshacer.sql` borra las tablas, las funciones y la columna. Para quitar la función de servidor basta con eliminar la carpeta `api` y `vercel.json` del repositorio.
