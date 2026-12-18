// js/ics.js
// Compartir mis turnos con un enlace de calendario (ICS).
//  · Ajustes (solo quien tiene la opción activada por el administrador): crear, copiar, regenerar y desactivar el enlace.
//  · Menú de administrador «Calendario ICS»: horas de inicio y fin de cada turno, nombre en el calendario y qué turnos salen.
// El calendario lo monta una función de servidor (api/ics/[token].js); aquí solo se gestiona la clave del enlace.
// La clave la crea Supabase (función ics_generar) y solo la ve su dueño.

const MOTIVOS_ICS = {
    no_autorizado: "No tienes permiso para hacer esto.",
    no_habilitado: "El administrador no te ha activado esta opción.",
    no_encontrado: "No se ha encontrado a esa persona.",
    datos_invalidos: "Los datos no son válidos.",
    turno_invalido: "Hay un turno que no es válido.",
    nombre_invalido: "Un nombre es demasiado largo (60 letras como mucho).",
    horas_incompletas: "En cada turno hay que poner la hora de inicio y la de fin, o ninguna de las dos.",
    hora_invalida: "Hay una hora que no es válida."
};
const CODIGOS_ICS = ["M", "T", "N", "F", "P", "I", "S", "V", "E", "J", "LD", "B"];

async function rpcIcs(nombre, args) {
    try {
        const { data, error } = await supabaseClient.rpc(nombre, args || {});
        if (error || !data) { console.error(error || data); return { ok: false, motivo: "error", sinFuncion: !!(error && (error.code === "PGRST202" || /does not exist|Could not find/i.test(error.message || ""))) }; }
        return data;
    } catch (e) {
        console.error(e);
        return { ok: false, motivo: "error" };
    }
}

function textoErrorIcs(r) {
    if (r && r.sinFuncion) return "Falta activar esta función en Supabase (script de la fase 30).";
    return (r && MOTIVOS_ICS[r.motivo]) || "No se pudo completar. Inténtalo de nuevo.";
}

// ¿Puede esta persona compartir sus turnos? (el administrador se lo activa en su ficha)
function puedeCompartirIcs() {
    if (!usuarioActual || (usuarioActual.rol !== "empleado" && usuarioActual.rol !== "supervisor")) return false;
    const yo = typeof obtenerEmpleadoActual === "function" ? obtenerEmpleadoActual() : null;
    return !!yo && yo.icsActivo === true;
}

function urlIcs(token) {
    return `${location.origin}/api/ics/${token}.ics`;
}

async function copiarTextoIcs(texto, campo) {
    try {
        await navigator.clipboard.writeText(texto);
        return true;
    } catch (e) {
        try {
            campo.focus();
            campo.select();
            campo.setSelectionRange(0, texto.length);
            return document.execCommand("copy");
        } catch (e2) { return false; }
    }
}

// Ventana de confirmación (mismo estilo que el resto de la app)
function confirmarIcs(titulo, texto, textoBoton, accion) {
    const cancelar = el("button", { type: "button", class: "btn-secundario", text: "Cancelar", onclick: () => cerrarModal() });
    const aceptar = el("button", { type: "button", class: "btn-peligro", text: textoBoton });
    const fondo = abrirModal(
        el("div", { class: "dialogo-salir" },
            el("h3", { text: titulo }),
            el("p", { class: "dialogo-texto", text: texto }),
            el("div", { class: "modal-acciones modal-acciones-columna" }, aceptar, cancelar)
        )
    );
    fondo.classList.add("modal-centrado");
    aceptar.addEventListener("click", async () => {
        aceptar.disabled = true;
        cerrarModal();
        await accion();
    });
    cancelar.focus();
}

// --- Sección en Ajustes ---
function pintarIcsAjustes(contenedor) {
    if (!puedeCompartirIcs()) { contenedor.replaceChildren(); return; }

    const vista = (...hijos) => contenedor.replaceChildren(el("h3", { class: "grupo-titulo", text: "Compartir mis turnos" }), ...hijos);

    async function cargar() {
        vista(el("p", { class: "admin-nota", text: "Cargando…" }));
        const { data, error } = await supabaseClient.from("ics_enlaces").select("token, activo, creado_en").maybeSingle();
        if (error) {
            console.error(error);
            vista(el("p", { class: "error-texto", text: "No se pudo cargar. Puede que falte activar esta función en Supabase (script de la fase 30)." }));
            return;
        }
        if (data && data.activo) pintarEnlace(data.token); else pintarSinEnlace(!!data);
    }

    function explicacion() {
        return el("p", { class: "admin-nota", text: "Crea un enlace privado para ver tus turnos en Google Calendar, Apple Calendar u otra aplicación de calendario. El calendario se actualiza solo cuando cambian tus turnos (algunas aplicaciones tardan horas en refrescar). Solo muestra el nombre del turno de cada día: ni notas ni con quién has cambiado." });
    }

    function pintarSinEnlace(habiaUno) {
        vista(
            explicacion(),
            habiaUno ? el("p", { class: "admin-nota", text: "Tu enlace anterior está desactivado y ya no funciona." }) : null,
            el("button", { type: "button", class: "btn-ancho", text: "Crear mi enlace", onclick: crear })
        );
    }

    async function crear() {
        const r = await rpcIcs("ics_generar");
        if (!r.ok || !r.token) { mostrarToast(textoErrorIcs(r), true); return; }
        pintarEnlace(r.token);
        mostrarToast("Enlace creado.");
    }

    function pintarEnlace(token) {
        const url = urlIcs(token);
        const campo = el("input", { type: "text", class: "ics-url", readonly: true, value: url, "aria-label": "Enlace de tu calendario", onfocus: () => campo.select() });
        const webcal = "webcal://" + url.replace(/^https?:\/\//, "");
        vista(
            explicacion(),
            campo,
            el("div", { class: "fila-botones" },
                el("button", { type: "button", class: "btn-ancho", "data-ics": "copiar", text: "Copiar enlace", onclick: async () => {
                    mostrarToast(await copiarTextoIcs(url, campo) ? "Enlace copiado." : "No se pudo copiar: selecciónalo y cópialo a mano.", false);
                } }),
                el("a", { class: "btn-secundario ics-apple", href: webcal, text: "Abrir en Apple Calendar" })
            ),
            el("p", { class: "ics-aviso", text: "Cualquiera que tenga este enlace puede ver tus turnos. No lo compartas." }),
            el("div", { class: "fila-botones" },
                el("button", { type: "button", class: "btn-secundario", "data-ics": "regenerar", text: "Regenerar enlace", onclick: () => confirmarIcs(
                    "¿Regenerar el enlace?",
                    "El enlace actual dejará de funcionar ahora mismo y tendrás que volver a suscribirte con el nuevo.",
                    "Regenerar", async () => {
                        const r = await rpcIcs("ics_generar");
                        if (!r.ok || !r.token) { mostrarToast(textoErrorIcs(r), true); return; }
                        pintarEnlace(r.token);
                        mostrarToast("Enlace nuevo creado. El anterior ya no funciona.");
                    }) }),
                el("button", { type: "button", class: "btn-secundario", "data-ics": "desactivar", text: "Desactivar", onclick: () => confirmarIcs(
                    "¿Desactivar el enlace?",
                    "Dejará de funcionar ahora mismo. Si quieres volver a usarlo tendrás que crear uno nuevo.",
                    "Desactivar", async () => {
                        const r = await rpcIcs("ics_desactivar");
                        if (!r.ok) { mostrarToast(textoErrorIcs(r), true); return; }
                        pintarSinEnlace(true);
                        mostrarToast("Enlace desactivado.");
                    }) })
            ),
            el("details", { class: "ics-ayuda" },
                el("summary", { text: "Cómo suscribirse" }),
                el("p", { class: "admin-nota", text: "Google Calendar (en el ordenador):" }),
                el("ol", {}, [
                    "Copia el enlace.",
                    "En calendar.google.com, junto a «Otros calendarios», pulsa + y elige «Desde URL».",
                    "Pega el enlace y pulsa «Añadir calendario»."
                ].map(t => el("li", { text: t }))),
                el("p", { class: "admin-nota", text: "Apple Calendar (iPhone, iPad o Mac): pulsa «Abrir en Apple Calendar» y confirma la suscripción. Otras aplicaciones: busca «suscribirse a un calendario» o «añadir calendario por URL». Google puede tardar hasta un día en refrescar los cambios." })
            )
        );
    }

    cargar();
}

// --- Menú de administrador: horas y nombres de los turnos en el calendario ---
async function verAdminIcs() {
    if (!usuarioActual || !puedeGestionarUsuarios(usuarioActual)) return;
    const contenedor = mostrarVistaAdmin();
    const cabecera = el("div", { class: "resultado-cabecera" },
        el("h2", { text: "Calendario ICS" }),
        el("button", { type: "button", class: "btn-secundario", text: "Volver", onclick: cerrarVistaResultado }));
    contenedor.replaceChildren(el("p", { class: "aviso-vacio", text: "Cargando…" }));

    const { data, error } = await supabaseClient.from("ics_horarios").select("*");
    if (error) {
        console.error(error);
        reemplazarHijos(contenedor, cabecera,
            el("p", { class: "error-texto", text: "No se pudieron cargar los datos. Puede que falte ejecutar el script de la fase 30 en Supabase." }));
        return;
    }
    const guardados = new Map(data.map(f => [f.codigo, f]));
    const personas = colectivos.reduce((n, c) => n + c.empleados.filter(e => e.activo && e.icsActivo).length, 0);

    const filas = CODIGOS_ICS.map(codigo => {
        const g = guardados.get(codigo) || {};
        const incluir = el("input", { type: "checkbox", "aria-label": `Incluir ${TURNOS[codigo].texto}` });
        incluir.checked = g.incluir !== false;
        const nombre = el("input", { type: "text", maxlength: "60", placeholder: TURNOS[codigo].texto, value: g.nombre || "", "aria-label": `Nombre de ${TURNOS[codigo].texto} en el calendario` });
        const inicio = el("input", { type: "time", value: g.inicio ? String(g.inicio).slice(0, 5) : "", "aria-label": `Hora de inicio de ${TURNOS[codigo].texto}` });
        const fin = el("input", { type: "time", value: g.fin ? String(g.fin).slice(0, 5) : "", "aria-label": `Hora de fin de ${TURNOS[codigo].texto}` });
        const fila = el("div", { class: "ics-fila", "data-codigo": codigo },
            el("span", { class: "ics-letra " + TURNOS[codigo].clase, text: codigo }),
            el("label", { class: "ics-incluir" }, incluir, el("span", { text: "Incluir" })),
            nombre,
            el("label", { class: "ics-hora" }, el("span", { text: "Inicio" }), inicio),
            el("label", { class: "ics-hora" }, el("span", { text: "Fin" }), fin));
        return { codigo, incluir, nombre, inicio, fin, fila };
    });

    const aviso = el("div", { class: "admin-aviso", style: "display:none" });
    const guardar = el("button", { type: "button", class: "btn-ancho", text: "Guardar" });
    guardar.addEventListener("click", async () => {
        const lista = [];
        for (const f of filas) {
            if (!f.inicio.value !== !f.fin.value) {
                aviso.textContent = `${TURNOS[f.codigo].texto}: pon la hora de inicio y la de fin, o ninguna de las dos.`;
                aviso.className = "admin-aviso admin-error"; aviso.style.display = "block";
                return;
            }
            lista.push({ codigo: f.codigo, nombre: f.nombre.value.trim() || null, inicio: f.inicio.value || null, fin: f.fin.value || null, incluir: f.incluir.checked });
        }
        guardar.disabled = true;
        const r = await rpcIcs("admin_guardar_ics_horarios", { p_filas: lista });
        guardar.disabled = false;
        aviso.textContent = r.ok ? "Guardado. Los calendarios ya lo usan (las aplicaciones lo reflejan al refrescar)." : textoErrorIcs(r);
        aviso.className = "admin-aviso " + (r.ok ? "admin-ok" : "admin-error");
        aviso.style.display = "block";
    });

    reemplazarHijos(contenedor, cabecera,
        el("p", { class: "admin-nota", text: "Aquí defines cómo salen los turnos en los calendarios que comparten las personas a las que les has activado la opción (se activa en la ficha de cada persona, en «Empleados y accesos»). Vale para todas por igual." }),
        el("p", { class: "admin-nota", text: `Ahora lo tienen activado ${personas} ${personas === 1 ? "persona" : "personas"}.` }),
        el("p", { class: "admin-nota", text: "La app guarda cuántas horas cuenta cada turno, pero no a qué hora empieza. Si pones hora de inicio y de fin, el evento sale a esa hora (si el fin es anterior o igual al inicio, acaba al día siguiente, como la noche). Si las dejas vacías, el evento es de día completo. Si quitas «Incluir», ese turno no sale en el calendario. El nombre en blanco usa el de la app." }),
        el("div", { class: "ics-tabla" }, filas.map(f => f.fila)),
        guardar, aviso);
}
