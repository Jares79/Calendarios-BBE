// js/edicion.js
// Editor de tu propio calendario: cambiar el turno de un día o de un rango de fechas.
// Cada persona solo puede editar el suyo (lo garantiza la base de datos); los demás ven tus cambios.

let modoEdicion = false;
let modoPareja = false;   // editando el calendario adicional en lugar del propio

// --- Aviso breve en pantalla ---
let temporizadorAviso = null;

function mostrarToast(texto, esError) {
    let aviso = document.getElementById("toast");
    if (!aviso) {
        aviso = el("div", { id: "toast", class: "toast", role: "status" });
        document.body.append(aviso);
    }
    aviso.textContent = texto;
    aviso.className = "toast visible" + (esError ? " toast-error" : "");
    clearTimeout(temporizadorAviso);
    temporizadorAviso = setTimeout(() => aviso.classList.remove("visible"), esError ? 3500 : 1800);
}

// --- Entrar y salir del modo edición ---
function activarModoEdicion() {
    cerrarPanelUsuario();
    if (typeof terminarModoCambio === "function") terminarModoCambio();
    ocultarDetalleDia();

    // Si había una vista de resultados abierta (anual, búsqueda...), se vuelve al calendario
    const resultado = document.getElementById("resultado");
    if (resultado && resultado.style.display === "block") cerrarVistaResultado();

    if (!obtenerEmpleadoActual()) {
        mostrarToast("No tienes ficha de empleado, así que no puedes editar un calendario.", true);
        return;
    }

    modoEdicion = true;
    modoPareja = false;
    document.body.classList.add("modo-edicion");
    pintarBarraEdicion();
    window.scrollTo({ top: 0, behavior: "smooth" });
}

function terminarModoEdicion() {
    if (typeof terminarModoCambio === "function") terminarModoCambio();
    modoEdicion = false;
    modoPareja = false;
    document.body.classList.remove("modo-edicion");
    const barra = document.getElementById("barraEdicion");
    if (barra) barra.remove();
    ocultarDetalleDia();
    ajustarAlturaCalendario();
}

function pintarBarraEdicion() {
    let barra = document.getElementById("barraEdicion");
    if (barra) barra.remove();

    // Si está activado el calendario adicional, la barra deja elegir cuál de los dos se edita.
    // La cuenta de familia solo puede editar el calendario adicional del titular (nunca el suyo).
    const mio = obtenerEmpleadoActual();
    const conPareja = !!mio && parejaActivaPara(mio);
    const familiar = esPerfilFamiliar();
    if (familiar && !conPareja) { terminarModoEdicion(); return; }
    if (!conPareja) modoPareja = false;
    else if (familiar) modoPareja = true;
    const cambiarA = (pareja) => { modoPareja = pareja; ocultarDetalleDia(); pintarBarraEdicion(); };
    const selector = conPareja && !familiar
        ? el("div", { class: "selector-calendario", role: "group", "aria-label": "Qué calendario editar" },
            el("button", { type: "button", class: modoPareja ? "" : "elegido", "aria-pressed": modoPareja ? "false" : "true", text: "Mi calendario", onclick: () => cambiarA(false) }),
            el("button", { type: "button", class: modoPareja ? "elegido" : "", "aria-pressed": modoPareja ? "true" : "false", text: parejaConfig.nombre, onclick: () => cambiarA(true) }))
        : null;

    barra = el("div", { id: "barraEdicion", class: "barra-edicion" + (modoPareja ? " barra-pareja" : "") },
        el("div", { class: "barra-edicion-texto" },
            el("strong", { text: modoPareja ? `Editando «${parejaConfig.nombre}»` : "Editando tu calendario" }),
            el("span", { text: modoPareja ? "Toca un día para ponerle un turno (no suma horas)" : "Toca un día para cambiar su turno" }),
            selector
        ),
        el("div", { class: "barra-edicion-acciones" },
            el("button", { type: "button", class: "btn-secundario", text: "Varios días", onclick: () => (modoPareja ? abrirEditorRangoPareja() : abrirEditorRango()) }),
            el("button", { type: "button", text: "Listo", onclick: terminarModoEdicion })
        )
    );
    const calendario = document.getElementById("miCalendario");
    calendario.parentNode.insertBefore(barra, calendario);
    ajustarAlturaCalendario();
}

// --- Rejilla de turnos disponibles (la usan el selector de un día y el de un rango) ---
function crearRejillaTurnos(alElegir, seleccionado) {
    return el("div", { class: "rejilla-turnos", role: "group", "aria-label": "Turnos disponibles" },
        turnosPermitidosDe(obtenerEmpleadoActual()).map(([codigo, t]) =>
            el("button", {
                type: "button",
                class: "opcion-turno " + t.clase + (codigo.length > 1 ? " largo" : "") + (codigo === seleccionado ? " elegido" : ""),
                "data-codigo": codigo,
                "aria-pressed": codigo === seleccionado ? "true" : "false",
                onclick: () => alElegir(codigo)
            },
                el("span", { class: "opcion-letra", text: codigo }),
                el("span", { class: "opcion-nombre", text: t.texto })
            ))
    );
}

// --- Cambiar el turno de un día ---
async function abrirSelectorTurno(fechaISO) {
    ocultarDetalleDia();
    const empleado = obtenerEmpleadoActual();
    if (!empleado) return;
    if (typeof prepararHoras === "function") await prepararHoras(fechaISO);   // horas de cada turno y ajustes
    const info = infoTurno(fechaISO, empleado);
    const seccionHoras = typeof crearSeccionHorasDia === "function" ? crearSeccionHorasDia(fechaISO, empleado) : null;
    const seccionSemana = crearSeccionSemana(fechaISO, empleado);   // solo en colectivos con semanas
    // Correturnos (y jornada partida con turnos libres): a qué colectivo cubren cuando ponen M, T o N
    const selectorCubre = requiereColectivoQueCubre(empleado) ? crearSelectorCubre(empleado, info.cubre) : null;

    const panel = el("div", { id: "panelDetalleDia", class: "detalle-dia hoja-edicion", role: "dialog", "aria-label": "Cambiar turno" },
        el("div", { class: "detalle-cabecera" },
            el("div", { class: "detalle-textos" },
                el("strong", { text: "Cambiar turno" }),
                el("span", { class: "detalle-fecha", text: `${fechaLarga(fechaISO)} · ahora: ${info.texto}` })
            ),
            el("button", { type: "button", class: "btn-cerrar", "aria-label": "Cerrar", text: "×", onclick: ocultarDetalleDia })
        ),
        seccionSemana ? el("p", { class: "detalle-etiqueta", text: "Turno del día (mitad de abajo)" }) : null,
        selectorCubre ? selectorCubre.elemento : null,
        crearRejillaTurnos((codigo) => {
            const cubre = selectorCubre ? selectorCubre.valorPara(codigo) : null;
            if (cubre === undefined) return;   // falta elegir el colectivo: ya se ha avisado en pantalla
            ocultarDetalleDia();
            guardarCambiosCalendario([{ fecha: fechaISO, codigo, cubre }]);
        }, info.manual ? info.codigo : null),
        el("button", {
            type: "button", class: "btn-secundario btn-ancho btn-ciclo",
            text: "Volver al turno del ciclo",
            disabled: info.manual ? null : true,
            onclick: () => {
                ocultarDetalleDia();
                guardarCambiosCalendario([{ fecha: fechaISO, codigo: null }]);
            }
        }),
        seccionHoras,
        seccionSemana
    );
    document.body.append(panel);
}

// --- Cambiar varios días a la vez ---
async function abrirEditorRango() {
    ocultarDetalleDia();
    const hoy = aISO(new Date());
    let elegido = null;
    const empleadoActual = obtenerEmpleadoActual();
    if (typeof prepararHoras === "function") await prepararHoras(hoy);
    const bloqueHoras = typeof crearBloqueHorasRango === "function" && empleadoActual ? crearBloqueHorasRango(empleadoActual) : null;

    const desde = el("input", { type: "date", value: hoy, "aria-label": "Desde" });
    const hasta = el("input", { type: "date", value: hoy, "aria-label": "Hasta" });
    const error = el("p", { class: "error-texto", role: "alert" });
    const rejilla = el("div");
    const selectorCubre = empleadoActual && requiereColectivoQueCubre(empleadoActual) ? crearSelectorCubre(empleadoActual, null) : null;

    const pintarRejilla = () => {
        rejilla.replaceChildren(crearRejillaTurnos((codigo) => { elegido = codigo; pintarRejilla(); }, elegido));
    };
    pintarRejilla();

    const fechasValidas = () => {
        if (!desde.value || !hasta.value) { error.textContent = "Elige las dos fechas."; return null; }
        if (hasta.value < desde.value) { error.textContent = "La fecha final no puede ser anterior a la inicial."; return null; }
        const fechas = rangoFechas(desde.value, hasta.value);
        if (fechas.length > 366) { error.textContent = "El máximo son 366 días de una vez."; return null; }
        error.textContent = "";
        return fechas;
    };

    const panel = el("div", { id: "panelDetalleDia", class: "detalle-dia hoja-edicion", role: "dialog", "aria-label": "Cambiar varios días" },
        el("div", { class: "detalle-cabecera" },
            el("div", { class: "detalle-textos" },
                el("strong", { text: "Varios días" }),
                el("span", { class: "detalle-fecha", text: "Elige las fechas y el turno" })
            ),
            el("button", { type: "button", class: "btn-cerrar", "aria-label": "Cerrar", text: "×", onclick: ocultarDetalleDia })
        ),
        el("div", { class: "rango-fechas" },
            el("label", { class: "campo" }, el("span", { text: "Desde" }), desde),
            el("label", { class: "campo" }, el("span", { text: "Hasta" }), hasta)
        ),
        selectorCubre ? selectorCubre.elemento : null,
        rejilla,
        bloqueHoras ? bloqueHoras.elemento : null,
        error,
        el("div", { class: "barra-edicion-acciones" },
            el("button", {
                type: "button", text: "Aplicar turno",
                onclick: async () => {
                    const fechas = fechasValidas();
                    if (!fechas) return;
                    if (!elegido) { error.textContent = "Elige un turno."; return; }
                    const cubre = selectorCubre ? selectorCubre.valorPara(elegido) : null;
                    if (cubre === undefined) return;   // falta elegir el colectivo: ya se ha avisado en pantalla
                    ocultarDetalleDia();
                    const guardado = await guardarCambiosCalendario(fechas.map(fecha => ({ fecha, codigo: elegido, cubre })));
                    if (guardado && bloqueHoras) await bloqueHoras.aplicar(fechas);   // las horas se ajustan después del turno
                }
            }),
            bloqueHoras ? el("button", {
                type: "button", class: "btn-secundario", text: "Solo horas",
                onclick: async () => {
                    const fechas = fechasValidas();
                    if (!fechas) return;
                    if (!bloqueHoras.hayAccion()) { error.textContent = "Elige qué hacer con las horas."; return; }
                    ocultarDetalleDia();
                    await bloqueHoras.aplicar(fechas);
                }
            }) : null,
            el("button", {
                type: "button", class: "btn-secundario", text: "Volver al ciclo",
                onclick: () => {
                    const fechas = fechasValidas();
                    if (!fechas) return;
                    ocultarDetalleDia();
                    guardarCambiosCalendario(fechas.map(fecha => ({ fecha, codigo: null })));
                }
            })
        )
    );
    document.body.append(panel);
}

// --- Guardar ---
// cambios: [{ fecha: "AAAA-MM-DD", codigo: "V" | null, cubre?: colectivo }]  (null = volver al turno del ciclo;
// cubre: a qué colectivo cubre un correturno que pone M, T o N)
async function guardarCambiosCalendario(cambios) {
    const empleado = obtenerEmpleadoActual();
    const colectivo = empleado ? buscarColectivo(empleado.colectivo) : null;
    if (!empleado || !colectivo) {
        mostrarToast("No se pudo guardar: falta tu ficha de empleado.", true);
        return false;
    }

    // Correturnos (y jornada partida con turnos libres): un M, T o N siempre dice a qué colectivo cubre
    if (requiereColectivoQueCubre(empleado) && cambios.some(c => c.codigo && TURNOS_QUE_CUBREN.includes(c.codigo) && !c.cubre)) {
        mostrarToast(esTurnoMultiple(empleado) ? "Elige el puesto." : "Elige a qué colectivo cubres.", true);
        return false;
    }

    // Se asegura de tener cargados los años afectados antes de decidir qué se sube o se borra
    const anios = [...new Set(cambios.map(c => Number(c.fecha.slice(0, 4))))];
    await Promise.all(anios.map(asegurarAnio));

    // Avisos antes de tocar el turno: si viene de un cambio con otra persona, o si ese turno ya está cubierto
    if (typeof revisarAntesDeGuardar === "function") {
        const decision = await revisarAntesDeGuardar(empleado, colectivo, cambios);
        if (decision !== "guardar") return false;
    }

    // Baja (B), libre disposición (LD), permiso (J) y solape a mano (S) mantienen las horas previstas. Si el día
    // traía otras horas que las del ciclo (un turno puesto a mano) y no hay ajuste de horas, se conservan como
    // ajuste para que el nuevo turno siga sumándolas.
    const conservarHoras = [];
    const sumaPrev = typeof CODIGOS_SUMAN_PREVISTAS !== "undefined" ? CODIGOS_SUMAN_PREVISTAS : [];
    if (cambios.some(c => sumaPrev.includes(c.codigo)) && typeof cargarHoras === "function" && await cargarHoras()) {
        await Promise.all(anios.map(asegurarHorasDia));
        cambios.forEach(({ fecha, codigo }) => {
            if (!sumaPrev.includes(codigo)) return;
            const previo = infoTurno(fecha, empleado).codigo;
            if (previo === codigo || horasDia.has(claveExcepcion(empleado.id, fecha))) return;
            const eran = horasDeDia(empleado, fecha, previo);
            const delCiclo = horasDelCiclo(fecha, empleado).horas;   // las horas del turno que tocaba por ciclo
            if (Math.abs(eran - delCiclo) > 0.001) conservarHoras.push({ fecha, horas: eran });
        });
    }

    const subir = [];
    const borrar = [];
    const anterior = new Map();
    const anteriorCubre = new Map();

    cambios.forEach(({ fecha, codigo, cubre }) => {
        const clave = claveExcepcion(empleado.id, fecha);
        anterior.set(clave, excepciones.get(clave));
        anteriorCubre.set(clave, excepcionesCubre.get(clave));

        // Si el turno elegido es el que ya da el ciclo, no hace falta guardar un cambio
        const efectivo = codigo && turnoAutomatico(fecha, empleado, colectivo).codigo === codigo ? null : codigo;
        const cubreEfectivo = efectivo && requiereColectivoQueCubre(empleado) && TURNOS_QUE_CUBREN.includes(efectivo) ? (cubre || null) : null;

        if (efectivo) subir.push({ empleado_id: empleado.id, fecha, codigo: efectivo, cubre: cubreEfectivo });
        else if (excepciones.has(clave)) borrar.push(fecha);
    });

    if (!subir.length && !borrar.length) {
        mostrarToast("Ya estaba así");
        return true;
    }

    // Cambiar el turno de un día quita su ajuste manual de horas (salvo al pasar a B, LD, J o S, que lo mantienen).
    // Se decide ahora para guardarlo todo junto con los turnos.
    const fechasSinSuma = [...subir.filter(r => !sumaPrev.includes(r.codigo)).map(r => r.fecha), ...borrar];
    let limpiarHoras = [];
    if (fechasSinSuma.length && typeof asegurarHorasDia === "function" && typeof horasDia !== "undefined") {
        await Promise.all(anios.map(asegurarHorasDia));
        limpiarHoras = fechasSinSuma.filter(f => horasDia.has(claveExcepcion(empleado.id, f)));
    }

    // Se refleja al instante y se confirma con el servidor
    subir.forEach(r => ponerExcepcionEnMemoria(r.empleado_id, r.fecha, r.codigo, r.cubre));
    borrar.forEach(f => { excepciones.delete(claveExcepcion(empleado.id, f)); excepcionesCubre.delete(claveExcepcion(empleado.id, f)); });
    verMiCalendario();

    const { fallo } = await conEscrituraLocal(() => guardarTurnosEnServidor(empleado, subir, borrar, limpiarHoras, conservarHoras));

    if (fallo) {
        console.error("Error al guardar cambios:", fallo);
        anterior.forEach((valor, clave) => {
            if (valor === undefined) excepciones.delete(clave);
            else excepciones.set(clave, valor);
            const c = anteriorCubre.get(clave);
            if (c === undefined) excepcionesCubre.delete(clave); else excepcionesCubre.set(clave, c);
        });
        verMiCalendario();
        const motivo = fallo.motivo === "no_autorizado" ? " No tienes permiso para guardar este calendario."
            : fallo.motivo === "falta_colectivo" ? (esTurnoMultiple(empleado) ? " Elige el puesto." : " Elige a qué colectivo cubres.")
            : fallo.motivo === "datos_invalidos" ? " Algún dato no es válido." : "";
        mostrarToast("No se pudo guardar." + (motivo || " Inténtalo de nuevo."), true);
        return false;
    }

    mostrarToast(cambios.length > 1 ? "Cambios guardados" : "Guardado");
    return true;
}

// Guarda turnos y ajustes de horas en una sola operación del servidor (función guardar_turnos, fase 19):
// o se guarda todo o no se guarda nada. Si esa función aún no existe en Supabase, o son demasiados días,
// se guarda por partes como antes. Devuelve { fallo: null } o { fallo: <error> }.
async function guardarTurnosEnServidor(empleado, subir, borrar, limpiarHoras, ponerHoras) {
    const cabe = [subir, borrar, limpiarHoras, ponerHoras].every(lista => lista.length <= 800);
    if (cabe) {
        const { data, error } = await supabaseClient.rpc("guardar_turnos", {
            p_subir: subir.map(r => ({ fecha: r.fecha, codigo: r.codigo, cubre: r.cubre || null })),
            p_borrar: borrar,
            p_horas_borrar: limpiarHoras,
            p_horas_poner: ponerHoras
        });
        const noExiste = error && (error.code === "PGRST202" || error.code === "42883" || error.status === 404);
        if (!error && data && data.ok) {
            if (typeof horasDia !== "undefined") {
                limpiarHoras.forEach(f => horasDia.delete(claveExcepcion(empleado.id, f)));
                ponerHoras.forEach(r => horasDia.set(claveExcepcion(empleado.id, r.fecha), r.horas));
            }
            return { fallo: null };
        }
        if (!noExiste) return { fallo: error || data || { motivo: "desconocido" } };
    }

    // Por partes (como antes de la fase 19)
    let fallo = null;
    for (let i = 0; i < subir.length && !fallo; i += 200) {
        const r = await supabaseClient.from("excepciones")
            .upsert(subir.slice(i, i + 200).map(r => cubreDisponible ? r : { empleado_id: r.empleado_id, fecha: r.fecha, codigo: r.codigo }), { onConflict: "empleado_id,fecha" });
        fallo = r.error;
    }
    for (let i = 0; i < borrar.length && !fallo; i += 100) {
        const r = await supabaseClient.from("excepciones")
            .delete().eq("empleado_id", empleado.id).in("fecha", borrar.slice(i, i + 100));
        fallo = r.error;
    }
    if (fallo) return { fallo };

    if (limpiarHoras.length && typeof guardarHorasDia === "function") {
        await guardarHorasDia(empleado, limpiarHoras.map(fecha => ({ fecha, horas: null })), true);
    }
    if (ponerHoras.length && typeof guardarHorasDia === "function") {
        await guardarHorasDia(empleado, ponerHoras, true);
    }
    return { fallo: null };
}


// ======================================================================
// COLECTIVO QUE CUBREN LOS CORRETURNOS (fase 23)
// ======================================================================
function ultimoCubre(empleado) {
    try {
        const v = localStorage.getItem("bbe-cubre-" + empleado.id);
        return opcionesCubreDe(empleado).some(c => c.codigo === v) ? v : null;
    } catch (e) { return null; }
}
function guardarUltimoCubre(empleado, codigo) {
    try { localStorage.setItem("bbe-cubre-" + empleado.id, codigo); } catch (e) { /* sin almacenamiento: no pasa nada */ }
}

// «¿A qué colectivo cubres?»: botones con los colectivos de turnos. Se acuerda del último que se eligió.
function crearSelectorCubre(empleado, actual) {
    const cols = opcionesCubreDe(empleado);
    const multiple = esTurnoMultiple(empleado);
    // Quien es de turno múltiple y solo sirve a un colectivo no tiene que elegir
    let elegido = actual && cols.some(c => c.codigo === actual) ? actual : (ultimoCubre(empleado) || (multiple && cols.length === 1 ? cols[0].codigo : null));
    const aviso = el("p", { class: "error-texto", role: "alert" });
    const fila = el("div", { class: "selector-cubre", role: "group", "aria-label": multiple ? "Puesto en el que trabajas" : "Colectivo que cubres" });
    const pintar = () => fila.replaceChildren(...cols.map(c => el("button", {
        type: "button", "data-cubre": c.codigo,
        class: "chip-cubre" + (c.codigo === elegido ? " elegido" : ""),
        "aria-pressed": c.codigo === elegido ? "true" : "false",
        text: multiple ? `${abreviaturaDe(c.codigo)} · ${c.nombre}` : `${c.icono} ${c.nombre}`,
        onclick: () => { elegido = c.codigo; aviso.textContent = ""; pintar(); }
    })));
    pintar();
    const elemento = el("div", { class: "bloque-cubre" },
        el("p", { class: "detalle-etiqueta", text: multiple ? "Si pones M, T o N: ¿en qué puesto?" : "Si pones M, T o N: ¿a qué colectivo cubres?" }), fila, aviso);
    return {
        elemento,
        // Colectivo que se guarda con ese turno: null si no hace falta; undefined si hace falta y no se ha elegido (se avisa)
        valorPara(codigo) {
            if (!TURNOS_QUE_CUBREN.includes(codigo)) return null;
            if (!elegido) { aviso.textContent = multiple ? "Elige el puesto." : "Elige a qué colectivo cubres."; return undefined; }
            guardarUltimoCubre(empleado, elegido);
            return elegido;
        }
    };
}

// ======================================================================
// CALENDARIO ADICIONAL (fase 21)
// Escrito a mano y privado (solo lo ve su dueño). Se puede usar cualquier turno de BBE o turnos propios
// (nombre, letra y color). Es solo una referencia visual: nunca suma horas ni cuenta para nada más.
// ======================================================================

function mensajeErrorPareja(error, data) {
    if (error && (error.code === "PGRST202" || error.code === "42883" || error.status === 404)) {
        return "Falta activar el calendario adicional en el servidor (SQL de la fase 21).";
    }
    if (data && data.motivo === "datos_invalidos") return "Algún dato no es válido.";
    if (data && data.motivo === "no_autorizado") return "No tienes permiso para hacer eso.";
    if (data && data.motivo === "demasiados") return "Ya tienes el máximo de 12 turnos propios.";
    return "No se pudo guardar. Inténtalo de nuevo.";
}

const COLORES_PROPIOS = ["#8e44ad", "#16a085", "#d35400", "#2980b9", "#c0392b", "#7f8c8d", "#27ae60", "#f39c12"];

// Rejilla de turnos para el calendario adicional: todos los de BBE y, después, los propios
function crearRejillaPareja(alElegir, seleccionado) {
    const deBBE = Object.entries(TURNOS).map(([codigo, t]) =>
        el("button", {
            type: "button",
            class: "opcion-turno " + t.clase + (codigo.length > 1 ? " largo" : "") + (codigo === seleccionado ? " elegido" : ""),
            "data-codigo": codigo,
            "aria-pressed": codigo === seleccionado ? "true" : "false",
            onclick: () => alElegir(codigo)
        },
            el("span", { class: "opcion-letra", text: codigo }),
            el("span", { class: "opcion-nombre", text: t.texto })
        ));
    const propios = [...parejaTurnos.values()]
        .sort((x, y) => x.codigo.localeCompare(y.codigo, undefined, { numeric: true }))
        .map(t => {
            const texto = textoSobre(t.color);
            return el("button", {
                type: "button",
                class: "opcion-turno propio" + (t.letra.length > 1 ? " largo" : "") + (t.codigo === seleccionado ? " elegido" : ""),
                style: `--bg:${t.color};--fg:${texto};background:${t.color};color:${texto}`,
                "data-codigo": t.codigo,
                "aria-pressed": t.codigo === seleccionado ? "true" : "false",
                onclick: () => alElegir(t.codigo)
            },
                el("span", { class: "opcion-letra", text: t.letra }),
                el("span", { class: "opcion-nombre", text: t.nombre })
            );
        });
    return el("div", { class: "rejilla-turnos", role: "group", "aria-label": "Turnos disponibles" }, deBBE, propios);
}

// Poner o quitar el turno del calendario adicional en uno o varios días: [{ fecha, codigo | null }] (null = quitar)
async function guardarParejaDias(cambios) {
    const empleado = obtenerEmpleadoActual();
    if (!empleado || !cambios.length) return false;

    const subir = [], borrar = [];
    const anterior = new Map();
    cambios.forEach(({ fecha, codigo }) => {
        anterior.set(claveExcepcion(empleado.id, fecha), parejaDias.get(claveExcepcion(empleado.id, fecha)));
        if (codigo) subir.push({ fecha, codigo }); else borrar.push(fecha);
    });

    // Se refleja al instante y se confirma con el servidor
    subir.forEach(r => parejaDias.set(claveExcepcion(empleado.id, r.fecha), r.codigo));
    borrar.forEach(f => parejaDias.delete(claveExcepcion(empleado.id, f)));
    verMiCalendario();

    const { data, error } = await conEscrituraLocal(() =>
        supabaseClient.rpc("guardar_pareja_dias", { p_subir: subir, p_borrar: borrar }));

    if (error || !data || !data.ok) {
        console.error("Error al guardar el calendario adicional:", error || data);
        anterior.forEach((valor, clave) => {
            if (valor === undefined) parejaDias.delete(clave); else parejaDias.set(clave, valor);
        });
        verMiCalendario();
        mostrarToast(mensajeErrorPareja(error, data), true);
        return false;
    }
    mostrarToast(cambios.length > 1 ? "Cambios guardados" : "Guardado");
    return true;
}

// Cambiar el turno del calendario adicional en un día
function abrirSelectorPareja(fechaISO) {
    ocultarDetalleDia();
    const empleado = obtenerEmpleadoActual();
    if (!empleado || !parejaActivaPara(empleado)) return;
    const info = infoPareja(fechaISO, empleado);
    const actual = parejaDias.get(claveExcepcion(empleado.id, fechaISO)) || null;

    const panel = el("div", { id: "panelDetalleDia", class: "detalle-dia hoja-edicion", role: "dialog", "aria-label": "Cambiar turno del calendario adicional" },
        el("div", { class: "detalle-cabecera" },
            el("div", { class: "detalle-textos" },
                el("strong", { text: `${parejaConfig.nombre}: cambiar turno` }),
                el("span", { class: "detalle-fecha", text: `${fechaLarga(fechaISO)} · ahora: ${info.vacio ? "sin turno" : info.texto}` })
            ),
            el("button", { type: "button", class: "btn-cerrar", "aria-label": "Cerrar", text: "×", onclick: ocultarDetalleDia })
        ),
        el("p", { class: "admin-nota", text: "Es solo una referencia: no suma horas." }),
        crearRejillaPareja((codigo) => {
            ocultarDetalleDia();
            guardarParejaDias([{ fecha: fechaISO, codigo }]);
        }, actual),
        el("button", {
            type: "button", class: "btn-secundario btn-ancho",
            text: "Crear un turno propio",
            // setTimeout: así el mismo clic no cierra al instante la hoja recién abierta (el clic fuera la cierra)
            onclick: () => { ocultarDetalleDia(); setTimeout(() => abrirEditorTurnoPareja(null, () => abrirSelectorPareja(fechaISO)), 0); }
        }),
        el("button", {
            type: "button", class: "btn-secundario btn-ancho btn-ciclo",
            text: "Quitar el turno de este día",
            disabled: actual ? null : true,
            onclick: () => { ocultarDetalleDia(); guardarParejaDias([{ fecha: fechaISO, codigo: null }]); }
        })
    );
    document.body.append(panel);
}

// Cambiar el turno del calendario adicional en varios días a la vez (un rango de fechas)
function abrirEditorRangoPareja() {
    ocultarDetalleDia();
    const empleado = obtenerEmpleadoActual();
    if (!empleado || !parejaActivaPara(empleado)) return;
    const hoy = aISO(new Date());
    let elegido = null;

    const desde = el("input", { type: "date", value: hoy, "aria-label": "Desde" });
    const hasta = el("input", { type: "date", value: hoy, "aria-label": "Hasta" });
    const error = el("p", { class: "error-texto", role: "alert" });
    const rejilla = el("div");
    const pintarRejilla = () => {
        rejilla.replaceChildren(crearRejillaPareja((codigo) => { elegido = codigo; pintarRejilla(); }, elegido));
    };
    pintarRejilla();

    const fechasValidas = () => {
        if (!desde.value || !hasta.value) { error.textContent = "Elige las dos fechas."; return null; }
        if (hasta.value < desde.value) { error.textContent = "La fecha final no puede ser anterior a la inicial."; return null; }
        const fechas = rangoFechas(desde.value, hasta.value);
        if (fechas.length > 366) { error.textContent = "El máximo son 366 días de una vez."; return null; }
        error.textContent = "";
        return fechas;
    };

    const panel = el("div", { id: "panelDetalleDia", class: "detalle-dia hoja-edicion", role: "dialog", "aria-label": "Cambiar varios días del calendario adicional" },
        el("div", { class: "detalle-cabecera" },
            el("div", { class: "detalle-textos" },
                el("strong", { text: `${parejaConfig.nombre}: varios días` }),
                el("span", { class: "detalle-fecha", text: "Elige las fechas y el turno (no suma horas)" })
            ),
            el("button", { type: "button", class: "btn-cerrar", "aria-label": "Cerrar", text: "×", onclick: ocultarDetalleDia })
        ),
        el("div", { class: "rango-fechas" },
            el("label", { class: "campo" }, el("span", { text: "Desde" }), desde),
            el("label", { class: "campo" }, el("span", { text: "Hasta" }), hasta)
        ),
        rejilla,
        error,
        el("div", { class: "barra-edicion-acciones" },
            el("button", {
                type: "button", text: "Aplicar turno",
                onclick: () => {
                    const fechas = fechasValidas();
                    if (!fechas) return;
                    if (!elegido) { error.textContent = "Elige un turno."; return; }
                    ocultarDetalleDia();
                    guardarParejaDias(fechas.map(fecha => ({ fecha, codigo: elegido })));
                }
            }),
            el("button", {
                type: "button", class: "btn-secundario", text: "Quitar turnos",
                onclick: () => {
                    const fechas = fechasValidas();
                    if (!fechas) return;
                    ocultarDetalleDia();
                    guardarParejaDias(fechas.map(fecha => ({ fecha, codigo: null })));
                }
            })
        )
    );
    document.body.append(panel);
}

// Crear (codigo = null) o modificar un turno propio. alTerminar se llama al guardar o borrar.
function abrirEditorTurnoPareja(codigo, alTerminar) {
    ocultarDetalleDia();
    const existente = codigo ? parejaTurnos.get(codigo) : null;
    const nombre = el("input", { type: "text", maxlength: "24", placeholder: "Ej: Mañana larga", "aria-label": "Nombre del turno" });
    const letra = el("input", { type: "text", maxlength: "2", placeholder: "Ej: ML", class: "input-corto", "aria-label": "Letra del turno (1 o 2 caracteres)" });
    const color = el("input", { type: "color", "aria-label": "Color del turno" });
    nombre.value = existente ? existente.nombre : "";
    letra.value = existente ? existente.letra : "";
    color.value = existente ? existente.color : COLORES_PROPIOS[parejaTurnos.size % COLORES_PROPIOS.length];
    const error = el("p", { class: "error-texto", role: "alert" });

    const guardar = async () => {
        const n = nombre.value.trim(), l = letra.value.trim().toUpperCase();
        if (!n) { error.textContent = "Ponle un nombre al turno."; return; }
        if (!l) { error.textContent = "Ponle una letra (1 o 2 caracteres)."; return; }
        error.textContent = "";
        const { data, error: fallo } = await supabaseClient.rpc("guardar_pareja_turno",
            { p_codigo: codigo, p_nombre: n, p_letra: l, p_color: color.value });
        if (fallo || !data || !data.ok) {
            error.textContent = mensajeErrorPareja(fallo, data);
            return;
        }
        const clave = data.codigo || codigo;
        parejaTurnos.set(clave, { codigo: clave, nombre: n, letra: l, color: color.value });
        ocultarDetalleDia();
        refrescarCalendarioPropio();
        mostrarToast("Turno guardado");
        if (alTerminar) setTimeout(alTerminar, 0);
    };

    const borrar = async () => {
        if (!confirm(`¿Borrar el turno «${existente.nombre}»? Los días de ${parejaConfig.nombre} que lo usan se quedarán sin turno.`)) return;
        const { data, error: fallo } = await supabaseClient.rpc("borrar_pareja_turno", { p_codigo: codigo });
        if (fallo || !data || !data.ok) { error.textContent = mensajeErrorPareja(fallo, data); return; }
        parejaTurnos.delete(codigo);
        for (const [clave, valor] of [...parejaDias]) if (valor === codigo) parejaDias.delete(clave);
        ocultarDetalleDia();
        refrescarCalendarioPropio();
        mostrarToast("Turno borrado");
        if (alTerminar) setTimeout(alTerminar, 0);
    };

    const panel = el("div", { id: "panelDetalleDia", class: "detalle-dia hoja-edicion", role: "dialog", "aria-label": existente ? "Modificar turno propio" : "Crear turno propio" },
        el("div", { class: "detalle-cabecera" },
            el("div", { class: "detalle-textos" },
                el("strong", { text: existente ? "Modificar turno propio" : "Crear un turno propio" }),
                el("span", { class: "detalle-fecha", text: "Solo lo ves tú y no suma horas" })
            ),
            el("button", { type: "button", class: "btn-cerrar", "aria-label": "Cerrar", text: "×", onclick: () => { ocultarDetalleDia(); if (alTerminar) setTimeout(alTerminar, 0); } })
        ),
        el("label", { class: "campo" }, el("span", { text: "Nombre" }), nombre),
        el("div", { class: "rango-fechas" },
            el("label", { class: "campo" }, el("span", { text: "Letra" }), letra),
            el("label", { class: "campo" }, el("span", { text: "Color" }), color)
        ),
        error,
        el("div", { class: "barra-edicion-acciones" },
            el("button", { type: "button", text: "Guardar", onclick: guardar }),
            existente ? el("button", { type: "button", class: "btn-secundario", text: "Borrar turno", onclick: borrar }) : null
        )
    );
    document.body.append(panel);
}

// Activar o desactivar el calendario adicional y cambiarle el nombre
async function guardarParejaConfig(activo, nombre) {
    const n = (nombre || "").trim() || "Adicional";
    const { data, error } = await supabaseClient.rpc("guardar_pareja_config", { p_activo: activo, p_nombre: n });
    if (error || !data || !data.ok) {
        mostrarToast(mensajeErrorPareja(error, data), true);
        return false;
    }
    const eraActivo = parejaConfig.activo;
    parejaConfig = { activo, nombre: n };
    if (activo && !eraActivo) await recargarParejaDias();   // hasta ahora no se pedían sus días
    refrescarCalendarioPropio();
    return true;
}

// Bloque de Ajustes: activar el calendario adicional, su nombre y los turnos propios
function pintarParejaAjustes(contenedor) {
    const mio = obtenerEmpleadoActual();
    if (!parejaDisponible || !mio || esPerfilFamiliar() || !puedeSegundoCalendario(mio)) {
        contenedor.replaceChildren();
        return;
    }

    const interruptor = el("input", { type: "checkbox", id: "parejaInterruptor" });
    interruptor.checked = parejaConfig.activo;
    interruptor.addEventListener("change", async () => {
        interruptor.disabled = true;
        const ok = await guardarParejaConfig(interruptor.checked, parejaConfig.nombre);
        if (!ok) interruptor.checked = !interruptor.checked;
        pintarParejaAjustes(contenedor);
    });

    const nombre = el("input", { type: "text", maxlength: "20", id: "parejaNombre", "aria-label": "Nombre del calendario adicional" });
    nombre.value = parejaConfig.nombre;
    const guardarNombre = el("button", {
        type: "button", class: "btn-secundario", text: "Guardar nombre",
        onclick: async () => {
            if (await guardarParejaConfig(parejaConfig.activo, nombre.value)) {
                mostrarToast("Nombre guardado");
                pintarParejaAjustes(contenedor);
            }
        }
    });

    const propios = [...parejaTurnos.values()].sort((x, y) => x.codigo.localeCompare(y.codigo, undefined, { numeric: true }));
    const lista = propios.length
        ? el("ul", { class: "lista-turnos-propios" }, propios.map(t => {
            const texto = textoSobre(t.color);
            return el("li", {},
                el("span", { class: "chip-turno-propio", style: `background:${t.color};color:${texto}`, text: t.letra }),
                el("span", { class: "turno-propio-nombre", text: t.nombre }),
                el("button", {
                    type: "button", class: "btn-secundario", text: "Modificar",
                    onclick: () => setTimeout(() => abrirEditorTurnoPareja(t.codigo, () => pintarParejaAjustes(contenedor)), 0)
                }));
        }))
        : el("p", { class: "admin-nota", text: "Aún no has creado turnos propios. Puedes usar los de BBE o crear los tuyos." });

    contenedor.replaceChildren(
        el("h3", { class: "grupo-titulo", text: "Calendario adicional" }),
        el("p", { class: "admin-nota", text: "Un segundo calendario, escrito a mano y privado: solo lo ves tú y tu cuenta de familia, que también puede escribir en él (y solo en él). Se ve en la mitad de arriba de cada día, es solo una referencia y no suma horas. Se edita desde «Editar calendario»." }),
        el("label", { class: "push-fila push-principal" }, interruptor, el("span", { text: "Mostrar el calendario adicional" })),
        el("label", { class: "campo" }, el("span", { text: "Nombre" }), nombre),
        guardarNombre,
        el("h4", { class: "grupo-subtitulo", text: "Mis turnos propios" }),
        lista,
        el("button", {
            type: "button", class: "btn-secundario",
            text: "Crear un turno propio",
            onclick: () => setTimeout(() => abrirEditorTurnoPareja(null, () => pintarParejaAjustes(contenedor)), 0)
        })
    );
}
