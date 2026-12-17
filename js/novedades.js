// js/novedades.js
// Tablón de novedades: el administrador publica notas (título y texto) y todos las leen desde «Novedades» en el menú.
// A quien no las ha abierto le sale un punto rojo (en el menú y junto a su nombre); a quien tiene los avisos del móvil
// activados le llega además una notificación (la envía la función de Supabase al publicar).
// La base de datos comprueba en el servidor que solo el administrador escribe.

let novedades = [];                 // [{ id, titulo, texto, creada_en }], la más nueva primero
let novedadesVistoHasta = null;     // hasta cuándo las ha leído esta persona (ISO) o null
let novedadesSinVer = 0;
let temporizadorNovedades = null;

function puedeVerNovedades() {
    return !!usuarioActual && !esPerfilFamiliar();
}

function esAdminNovedades() {
    return !!usuarioActual && usuarioActual.rol === "administrador";
}

async function cargarNovedades() {
    const [n, l] = await Promise.all([
        supabaseClient.from("novedades").select("id, titulo, texto, creada_en").order("creada_en", { ascending: false }).limit(100),
        supabaseClient.from("novedades_lectura").select("visto_hasta").maybeSingle()
    ]);
    if (n.error) {
        console.warn("No se pudieron cargar las novedades:", n.error);
        return false;
    }
    novedades = n.data || [];
    novedadesVistoHasta = l && l.data ? l.data.visto_hasta : null;
    actualizarPuntoNovedades();
    return true;
}

function esNovedadSinVer(nota, vistoHasta) {
    return !vistoHasta || Date.parse(nota.creada_en) > Date.parse(vistoHasta);
}

// Punto rojo: en el menú y junto al nombre
function actualizarPuntoNovedades() {
    novedadesSinVer = novedades.filter(n => esNovedadSinVer(n, novedadesVistoHasta)).length;
    const punto = document.getElementById("puntoNovedades");
    if (punto) punto.style.display = novedadesSinVer ? "" : "none";
    const flecha = document.querySelector("#infoUsuario .flecha");
    if (typeof pintarCabeceraUsuario === "function") pintarCabeceraUsuario(flecha ? flecha.textContent : "▼");
}

async function marcarNovedadesVistas() {
    const { data, error } = await supabaseClient.rpc("marcar_novedades_vistas");
    if (error || (data && data.ok === false)) return;
    novedadesVistoHasta = new Date().toISOString();
    actualizarPuntoNovedades();
}

async function tickNovedades() {
    if (!puedeVerNovedades()) return;
    await cargarNovedades();
}

// Se llama al entrar en la app
function iniciarNovedades() {
    const boton = document.getElementById("btnNovedades");
    if (boton) boton.style.display = puedeVerNovedades() ? "" : "none";
    if (temporizadorNovedades) clearInterval(temporizadorNovedades);
    temporizadorNovedades = null;
    novedades = []; novedadesVistoHasta = null; novedadesSinVer = 0;
    if (!puedeVerNovedades()) return;
    tickNovedades();
    temporizadorNovedades = setInterval(tickNovedades, 5 * 60000);
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) tickNovedades(); });

function textoFechaNovedad(iso) {
    return new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
}

function mensajeErrorNovedades(motivo) {
    return ({
        no_autorizado: "No tienes permiso para hacer eso.",
        datos_invalidos: "Pon un título (hasta 80 letras) y un texto (hasta 2000).",
        no_encontrado: "Esa novedad ya no existe."
    })[motivo] || "No se pudo completar. Inténtalo de nuevo.";
}

async function rpcNovedades(nombre, argumentos) {
    const { data, error } = await supabaseClient.rpc(nombre, argumentos);
    if (error) {
        console.error(`Error en ${nombre}:`, error);
        return { ok: false, motivo: "error", error };
    }
    return data || { ok: true };
}

// --- Pantalla ---
async function verNovedades() {
    if (!puedeVerNovedades()) return;
    const contenedor = mostrarVistaAdmin();
    contenedor.replaceChildren(el("p", { class: "aviso-vacio", text: "Cargando…" }));
    const ok = await cargarNovedades();
    if (!ok) {
        reemplazarHijos(contenedor, cabeceraNovedades(),
            el("p", { class: "error-texto", text: "No se pudieron cargar las novedades. Puede que falte activar esta función en Supabase (script de la fase 28)." }));
        return;
    }
    const anteriorVisto = novedadesVistoHasta;     // para resaltar las que aún no había leído
    pintarNovedades(anteriorVisto);
    await marcarNovedadesVistas();
}

function cabeceraNovedades() {
    return el("div", { class: "resultado-cabecera" },
        el("h2", { text: "Novedades" }),
        el("button", { type: "button", class: "btn-secundario", text: "Volver", onclick: cerrarVistaResultado })
    );
}

function pintarNovedades(vistoAntes) {
    const contenedor = document.getElementById("resultado");
    const hijos = [cabeceraNovedades()];
    if (esAdminNovedades()) hijos.push(formularioNovedad());
    if (!novedades.length) {
        hijos.push(el("p", { class: "aviso-vacio", text: "Todavía no hay novedades." }));
    } else {
        hijos.push(el("div", { class: "lista-novedades" }, novedades.map(n => tarjetaNovedad(n, vistoAntes))));
    }
    reemplazarHijos(contenedor, ...hijos);
}

function tarjetaNovedad(nota, vistoAntes) {
    const nueva = esNovedadSinVer(nota, vistoAntes);
    const tarjeta = el("article", { class: "tarjeta-novedad" + (nueva ? " nueva" : ""), "data-id": nota.id },
        el("div", { class: "tarjeta-novedad-cabecera" },
            el("h3", { text: nota.titulo }),
            nueva ? el("span", { class: "etiqueta-nueva", text: "Nueva" }) : null),
        el("p", { class: "tarjeta-novedad-fecha", text: textoFechaNovedad(nota.creada_en) }),
        el("p", { class: "tarjeta-novedad-texto", text: nota.texto }));
    if (esAdminNovedades()) {
        tarjeta.append(el("div", { class: "tarjeta-novedad-acciones" },
            el("button", { type: "button", class: "btn-secundario", text: "Editar", onclick: () => editarNovedad(nota, tarjeta) }),
            el("button", { type: "button", class: "btn-secundario btn-peligro-texto", text: "Borrar", onclick: () => confirmarBorrarNovedad(nota) })));
    }
    return tarjeta;
}

// Formulario de alta (nueva) o de edición (con la nota)
function formularioNovedad(nota, alTerminar) {
    const titulo = el("input", { type: "text", maxlength: "80", placeholder: "Título", "aria-label": "Título de la novedad" });
    const texto = el("textarea", { rows: "4", maxlength: "2000", placeholder: "Texto", "aria-label": "Texto de la novedad" });
    if (nota) { titulo.value = nota.titulo; texto.value = nota.texto; }
    const guardar = el("button", { type: "button", text: nota ? "Guardar" : "Publicar" });
    guardar.addEventListener("click", async () => {
        const t = titulo.value.trim(), x = texto.value.trim();
        if (!t || !x) { mostrarToast("Pon un título y un texto.", true); return; }
        guardar.disabled = true;
        const r = nota
            ? await rpcNovedades("admin_editar_novedad", { p_id: nota.id, p_titulo: t, p_texto: x })
            : await rpcNovedades("admin_publicar_novedad", { p_titulo: t, p_texto: x });
        guardar.disabled = false;
        if (!r.ok) { mostrarToast(mensajeErrorNovedades(r.motivo) + (r.error ? detalleError(r.error) : ""), true); return; }
        mostrarToast(nota ? "Novedad guardada." : "Novedad publicada.", false);
        await cargarNovedades();
        pintarNovedades(novedadesVistoHasta);
        await marcarNovedadesVistas();      // lo publicado por el propio administrador no le sale como pendiente
        if (alTerminar) alTerminar();
    });
    const botones = [guardar];
    if (nota) botones.push(el("button", { type: "button", class: "btn-secundario", text: "Cancelar", onclick: () => pintarNovedades(novedadesVistoHasta) }));
    return el("div", { class: "formulario-novedad" },
        el("h3", { text: nota ? "Editar novedad" : "Nueva novedad" }),
        titulo, texto,
        nota ? null : el("p", { class: "admin-nota", text: "Se avisará con una notificación a quien tenga los avisos activados en el móvil." }),
        el("div", { class: "formulario-novedad-acciones" }, botones));
}

function editarNovedad(nota, tarjeta) {
    tarjeta.replaceWith(formularioNovedad(nota));
}

function confirmarBorrarNovedad(nota) {
    const cancelar = el("button", { type: "button", class: "btn-secundario", text: "Cancelar", onclick: () => cerrarModal() });
    const borrar = el("button", { type: "button", class: "btn-peligro", text: "Borrar" });
    const fondo = abrirModal(
        el("div", { class: "dialogo-salir" },
            el("h3", { text: "¿Borrar esta novedad?" }),
            el("p", { class: "dialogo-texto", text: `«${nota.titulo}» dejará de verse para todos.` }),
            el("div", { class: "modal-acciones modal-acciones-columna" }, borrar, cancelar)
        )
    );
    fondo.classList.add("modal-centrado");
    borrar.addEventListener("click", async () => {
        borrar.disabled = true;
        const r = await rpcNovedades("admin_borrar_novedad", { p_id: nota.id });
        cerrarModal();
        if (!r.ok) { mostrarToast(mensajeErrorNovedades(r.motivo), true); return; }
        mostrarToast("Novedad borrada.", false);
        await cargarNovedades();
        pintarNovedades(novedadesVistoHasta);
    });
    cancelar.focus();
}
