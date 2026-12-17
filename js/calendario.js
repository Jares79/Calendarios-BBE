// js/calendario.js
// Búsqueda por día, detalle de un día y calendario anual.

// Vista de resultados abierta que se puede repintar sola cuando llegan datos nuevos de otras personas
// (búsqueda por día, calendario anual de un grupo, "Mi año"). Se guarda junto al nodo que dibujó: si otra
// pantalla ocupa luego el sitio, el nodo ya no coincide y no se repinta nada por error.
let vistaAbierta = null;
function registrarVista(repintar) {
    vistaAbierta = { nodo: document.getElementById("resultado").firstElementChild, repintar };
}

function pintar(nombre, info) {
    return `
        <div class="tarjeta-resultado">
            <span class="nombre-empleado">${esc(nombre)}</span>
            <span class="badges">
                ${info.marca ? `<span class="badge-turno ${info.marca.clase}">${esc(info.marca.codigo)}</span>` : ""}
                <span class="badge-turno ${info.clase}">${esc(info.texto)}</span>
            </span>
        </div>
    `;
}

function agregarResumen(resumen, nombre, turno) {
    if (!resumen[turno]) resumen[turno] = [];
    resumen[turno].push(nombre);
}

// --- BÚSQUEDA POR DÍA ---
async function consultar() {
    ocultarDetalleDia();
    terminarModoEdicion();

    const valor = document.getElementById("fecha").value;
    if (!valor) {
        alert("Selecciona una fecha");
        return;
    }
    await asegurarAnio(Number(valor.slice(0, 4)));

    const resumen = {};

    let html = `
        <div class="resultado-cabecera">
            <h2>${esc(fechaLarga(valor))}</h2>
            <button type="button" class="btn-secundario" onclick="cerrarVistaResultado()">Volver</button>
        </div>
    `;

    colectivos.forEach(c => {
        html += `<h3 class="grupo-titulo">${esc(c.icono)} ${esc(c.nombre)}</h3><div class="resultado-grid">`;
        empleadosActivos(c).forEach(emp => {
            const info = infoTurno(valor, emp);
            html += pintar(emp.nombre, info);
            agregarResumen(resumen, emp.nombre, info.texto);
        });
        // Quien ese día cubre a este colectivo (correturnos…): ya sale en el resumen del día por su propio colectivo
        if (c.tipo === "turnos") {
            cubridoresDe(c.codigo, valor).forEach(({ emp, info }) => {
                // El turno múltiple es titular del puesto (no «cubre»): sale con la etiqueta de ese colectivo
                html += pintar(esTurnoMultiple(emp) ? `${emp.nombre} · ${abreviaturaDe(c.codigo)}` : `${emp.nombre} · cubre`, info);
            });
        }
        html += "</div>";
    });

    html += `<h3 class="grupo-titulo resumen-titulo">Resumen del día</h3>`;

    Object.values(TURNOS).forEach(({ texto: turno, clase }) => {
        if (!resumen[turno]) return;
        html += `<div class="resumen-turno ${clase}"><span class="resumen-nombre">${esc(turno)}</span><div class="chips">`;
        resumen[turno].forEach(persona => {
            html += `<span class="chip">${esc(persona)}</span>`;
        });
        html += `</div></div>`;
    });

    mostrarEnResultado(html);
    registrarVista(() => consultar());
}

function mostrarEnResultado(html) {
    const contenedor = document.getElementById("resultado");
    contenedor.innerHTML = html;
    contenedor.style.display = "block";
    document.getElementById("cardCalendario").style.display = "none";
    document.body.classList.add("vista-resultado");
    window.scrollTo(0, 0);
}

function cerrarVistaResultado() {
    vistaAbierta = null;
    ocultarDetalleDia();
    document.getElementById("resultado").style.display = "none";
    document.getElementById("cardCalendario").style.display = "block";
    document.body.classList.remove("vista-resultado");
    verMiCalendario();
    window.scrollTo(0, 0);
}

function ocultarDetalleDia() {
    const panelDetalle = document.getElementById("panelDetalleDia");
    if (panelDetalle) panelDetalle.remove();
    // Si se dejó de repintar la pantalla porque había una hoja de edición abierta, se hace ahora
    if (typeof repintadoPendiente !== "undefined" && repintadoPendiente) programarRepintado();
}

// --- DETALLE DE UN DÍA (clic en una celda): hoja que sube desde abajo ---
function seleccionarDia(fechaISO, empleadoId, sinAnimar) {
    ocultarDetalleDia();

    // En la selección de varios días para pedir un cambio, tocar un día lo marca o desmarca
    if (typeof modoCambio !== "undefined" && modoCambio) {
        alternarDiaCambio(fechaISO, empleadoId);
        return;
    }

    // En modo edición, tocar un día de tu calendario abre el selector de turnos (o el del calendario adicional, si estás editando ese)
    if (modoEdicion) {
        const mio = obtenerEmpleadoActual();
        if (mio && mio.id === empleadoId) {
            if ((typeof modoPareja !== "undefined" && modoPareja) || esPerfilFamiliar()) abrirSelectorPareja(fechaISO);
            else abrirSelectorTurno(fechaISO);
            return;
        }
    }

    const empleado = buscarEmpleadoPorId(empleadoId);
    if (!empleado) return;
    const colectivo = buscarColectivo(empleado.colectivo);
    const info = infoTurno(fechaISO, empleado);

    // Compañeros con el mismo turno (solo si es mañana, tarde o noche)
    const compis = [];
    if (["M", "T", "N"].includes(info.codigo)) {
        colectivos.forEach(c => {
            empleadosActivos(c).forEach(otro => {
                if (otro.id !== empleado.id && infoTurno(fechaISO, otro).codigo === info.codigo) {
                    compis.push(otro.nombre);
                }
            });
        });
    }

    // Si en tu calendario ves también a otra persona (ajuste del administrador): su turno o su D de ese día
    const miFicha = obtenerEmpleadoActual();
    const otraPersona = miFicha && miFicha.id === empleado.id ? otraPersonaDe(empleado) : null;
    const verOtra = otraPersona ? infoOtraPersona(fechaISO, otraPersona) : null;
    // Si está activado el calendario adicional, también su turno de ese día
    const esMio = !!miFicha && miFicha.id === empleado.id;
    const verPareja = esMio && !otraPersona && parejaActivaPara(empleado) ? infoPareja(fechaISO, empleado) : null;

    const panel = el("div", { id: "panelDetalleDia", class: "detalle-dia " + info.clase, role: "dialog", "aria-label": "Detalle del día", "data-fecha": fechaISO, "data-emp": empleadoId },
        el("div", { class: "detalle-cabecera" },
            el("div", { class: "detalle-titulo" },
                el("span", { class: "detalle-letra" + claseLargo(info), text: info.codigo }),
                el("div", { class: "detalle-textos" },
                    el("strong", { text: info.texto }),
                    el("span", { class: "detalle-fecha", text: fechaLarga(fechaISO) })
                )
            ),
            el("button", { type: "button", class: "btn-cerrar", "aria-label": "Cerrar", text: "×", onclick: ocultarDetalleDia })
        ),
        el("p", { class: "detalle-linea" },
            el("span", { class: "detalle-etiqueta", text: "Empleado" }),
            `${empleado.nombre} · ${colectivo.puesto}`
        ),
        el("p", { class: "detalle-linea" },
            el("span", { class: "detalle-etiqueta", text: "Origen" }),
            textoOrigen(info)
        ),
        info.cubre && buscarColectivo(info.cubre)
            ? (esTurnoMultiple(empleado)
                ? el("p", { class: "detalle-linea" },
                    el("span", { class: "detalle-etiqueta", text: "Puesto" }),
                    el("span", { text: `${abreviaturaDe(info.cubre)} · ${buscarColectivo(info.cubre).nombre}` }))
                : el("p", { class: "detalle-linea" },
                    el("span", { class: "detalle-etiqueta", text: "Cubre" }),
                    el("span", { text: `${buscarColectivo(info.cubre).icono} ${buscarColectivo(info.cubre).nombre}` })))
            : null,
        esMio && !esPerfilFamiliar() && typeof crearLineaHorasFicha === "function" ? crearLineaHorasFicha(fechaISO, empleado) : null,
        verPareja
            ? el("p", { class: "detalle-linea" },
                el("span", { class: "detalle-etiqueta", text: parejaConfig.nombre }),
                verPareja.vacio
                    ? el("span", { text: "Sin turno" })
                    : el("span", { class: "badge-turno " + verPareja.clase, style: verPareja.estilo || null, text: `${verPareja.codigo} · ${verPareja.texto}` })
              )
            : null,
        verOtra
            ? el("p", { class: "detalle-linea" },
                el("span", { class: "detalle-etiqueta", text: otraPersona.nombre }),
                el("span", { class: "badge-turno " + verOtra.clase, text: `${verOtra.codigo} · ${verOtra.texto}` })
              )
            : null,
        info.marca
            ? el("p", { class: "detalle-linea" },
                el("span", { class: "detalle-etiqueta", text: "Marca" }),
                el("span", { class: "badge-turno " + info.marca.clase, text: info.marca.texto }),
                (info.marca.dia ? " · solo este día" : ` · del ${formatearFecha(lunesDe(fechaISO))} al ${formatearFecha(domingoDe(fechaISO))}`)
              )
            : null,
        compis.length
            ? el("div", { class: "detalle-linea" },
                el("span", { class: "detalle-etiqueta", text: "Mismo turno" }),
                el("div", { class: "chips" }, compis.map(n => el("span", { class: "chip", text: n })))
              )
            : null,
        (typeof crearSeccionGoogle === "function") ? crearSeccionGoogle(empleado, fechaISO) : null,
        puedeSolicitarCambioEnFicha(empleado, fechaISO, info)
            ? el("button", {
                type: "button", class: "btn-ancho btn-editar-ficha",
                text: "Solicitar cambio",
                onclick: () => { ocultarDetalleDia(); setTimeout(() => abrirSolicitudCambio([fechaISO]), 0); }
            })
            : null,
        puedeSolicitarCambioEnFicha(empleado, fechaISO, info)
            ? el("button", {
                type: "button", class: "btn-secundario btn-ancho btn-editar-ficha",
                text: "Cambio de varios días",
                onclick: () => { ocultarDetalleDia(); setTimeout(() => iniciarModoCambio(fechaISO), 0); }
            })
            : null,
        puedeEditarDesdeFicha(empleado)
            ? el("button", {
                type: "button", class: "btn-secundario btn-ancho btn-editar-ficha",
                text: "Editar este día",
                // setTimeout: así el mismo clic no cierra al instante el selector recién abierto
                onclick: () => { activarModoEdicion(); setTimeout(() => abrirSelectorTurno(fechaISO), 0); }
            })
            : null,
        verPareja && puedeEditarAdicionalDesdeFicha(empleado)
            ? el("button", {
                type: "button", class: "btn-secundario btn-ancho btn-editar-ficha",
                text: `Editar «${parejaConfig.nombre}» este día`,
                onclick: () => { activarModoEdicion(); modoPareja = true; pintarBarraEdicion(); setTimeout(() => abrirSelectorPareja(fechaISO), 0); }
            })
            : null
    );

    if (sinAnimar) panel.style.animation = "none";   // al reconstruirla con datos nuevos no vuelve a subir
    document.body.append(panel);
}

// El botón "Editar este día" de la ficha: solo en tu propio calendario (no familiares)
// y solo si se está viendo el calendario mensual, no una vista de resultados
// El botón «Editar «nombre» este día» del calendario adicional: en tu calendario o, si eres su familiar, en el del titular
function puedeEditarAdicionalDesdeFicha(empleado) {
    const mio = obtenerEmpleadoActual();
    const resultado = document.getElementById("resultado");
    return !!mio && mio.id === empleado.id && parejaActivaPara(empleado)
        && !(resultado && resultado.style.display === "block");
}

function puedeEditarDesdeFicha(empleado) {
    const mio = obtenerEmpleadoActual();
    const resultado = document.getElementById("resultado");
    return !!mio && mio.id === empleado.id && !esPerfilFamiliar()
        && !(resultado && resultado.style.display === "block");
}

function textoOrigen(info) {
    if (info.origen === "manual") return "Cambio manual";
    if (info.origen === "festivo") return info.nota ? `Festivo: ${info.nota}` : "Festivo";
    if (info.origen === "intensiva") return "Periodo de intensiva";
    return "Ciclo de turnos";
}

// Un solo "oyente" para todas las celdas: los botones llevan data-fecha y data-emp
document.addEventListener("click", function (evento) {
    const boton = evento.target.closest("button[data-fecha][data-emp]");
    if (boton) seleccionarDia(boton.dataset.fecha, boton.dataset.emp);
});

// --- CALENDARIO ANUAL ---
async function verCalendario(anioParam, colectivoParam) {
    ocultarDetalleDia();
    terminarModoEdicion();

    const selectAnio = document.getElementById("anioAnualSelect");
    const anio = Number(anioParam) || (selectAnio ? Number(selectAnio.value) : new Date().getFullYear());
    await asegurarAnio(anio);

    const selectColectivo = document.getElementById("colectivoAnual");
    const esMovil = window.innerWidth <= 768;
    const visibles = colectivosVisiblesAnual();
    if (!visibles.length) return;
    let codigo = colectivoParam || (selectColectivo ? selectColectivo.value : (esMovil || visibles.length === 1 ? visibles[0].codigo : "todos"));
    // Solo se puede ver lo que el administrador ha dado a esta persona
    if (codigo !== "todos" && !visibles.some(c => c.codigo === codigo)) codigo = visibles[0].codigo;
    if (codigo === "todos" && visibles.length === 1) codigo = visibles[0].codigo;

    // Columnas: las personas de cada colectivo y, al final de los de turnos, quienes lo cubren algún día del año
    // (correturnos…): cada una con cubreDe = colectivo que cubre, y su turno solo en esos días
    const invitadosDe = (c) => {
        if (c.tipo !== "turnos") return [];
        const ids = new Set();
        for (const [clave, col] of excepcionesCubre) if (col === c.codigo && clave.slice(-10).startsWith(`${anio}-`)) ids.add(clave.slice(0, -11));
        return [...ids].map(buscarEmpleadoPorId).filter(e => e && e.activo !== false && !esTurnoMultiple(e))
            .sort((x, y) => x.nombre.localeCompare(y.nombre)).map(emp => ({ emp, cubreDe: c.codigo }));
    };
    // Los de turno múltiple son titulares de los colectivos que sirven: una columna más en cada uno (puesto = ese colectivo),
    // con su turno M, T o N solo los días que trabajan en ese puesto
    const titularesDe = (c) => c.tipo === "turnos" ? titularesMultiplesDe(c.codigo).map(emp => ({ emp, cubreDe: null, puesto: c.codigo })) : [];
    const columnasDe = (c) => [...empleadosActivos(c).map(emp => ({ emp, cubreDe: null, puesto: null })), ...titularesDe(c), ...invitadosDe(c)];
    let columnas = [];
    let tituloVista = "Planificación anual";
    if (codigo === "todos") {
        visibles.forEach(c => columnas.push(...columnasDe(c)));
    } else {
        const c = buscarColectivo(codigo) || visibles[0];
        columnas = columnasDe(c);
        tituloVista = c.nombre;
    }

    const hoyISO = aISO(new Date());

    let html = `
        <div class="resultado-cabecera">
            <h2>${esc(tituloVista)} · ${anio}</h2>
            <div class="resultado-acciones">
                <select id="anioVistaAnual" aria-label="Año"></select>
                <button type="button" class="btn-secundario" onclick="cerrarVistaResultado()">Volver</button>
            </div>
        </div>
    `;

    html += `<div class="anual-scroll"><table class="tabla-anual-unificada"><thead><tr>`;
    html += `<th class="col-fecha"><span>Fecha</span></th><th class="col-dia"><span>Día</span></th>`;
    columnas.forEach(({ emp, cubreDe, puesto }) => {
        html += cubreDe
            ? `<th class="th-vertical th-invitado"><span>${esc(emp.nombre)} · cubre</span></th>`
            : `<th class="th-vertical${puesto ? " th-multiple" : ""}"><span>${esc(emp.nombre)}</span></th>`;
    });
    html += `</tr></thead><tbody>`;

    const diasCortos = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

    const fechaIterador = new Date(anio, 0, 1);
    const fechaFin = new Date(anio, 11, 31);

    while (fechaIterador <= fechaFin) {
        const iso = aISO(fechaIterador);
        const [, mesF, diaF] = iso.split("-");
        const nombreDia = diasCortos[fechaIterador.getDay()];
        const esFinDeSemana = fechaIterador.getDay() === 0 || fechaIterador.getDay() === 6;

        const clases = [];
        if (esFinDeSemana) clases.push("fila-finde");
        if (diaF === "01") clases.push("inicio-mes");
        if (iso === hoyISO) clases.push("fila-hoy");

        html += `<tr${clases.length ? ` class="${clases.join(" ")}"` : ""}>`;
        html += `<td class="celda-fecha col-fecha">${diaF}/${mesF}</td>`;
        html += `<td class="celda-fecha col-dia">${nombreDia}</td>`;

        columnas.forEach(({ emp, cubreDe, puesto }) => {
            // Quien cubre a este colectivo solo tiene celda los días que lo cubre
            if (cubreDe && excepcionesCubre.get(claveExcepcion(emp.id, iso)) !== cubreDe) {
                html += `<td class="celda-turno celda-invitado"></td>`;
                return;
            }
            const info = infoTurno(iso, emp);
            // Turno múltiple en la columna de un colectivo: un M, T o N solo se ve si ese día trabaja en ese puesto
            if (puesto && TURNOS_QUE_CUBREN.includes(info.codigo) && info.cubre !== puesto) {
                html += `<td class="celda-turno celda-fuera-puesto"></td>`;
                return;
            }
            const titulo = `${emp.nombre} · ${formatearFecha(iso)} (${nombreDia}): ${info.texto}${info.marca ? " · " + info.marca.texto : ""}`;
            const sinPartir = esTurnoMultiple(emp);   // turno múltiple: solo la letra del turno, sin celda partida ni marcas de semana
            const interior = info.partida && !sinPartir
                ? `<span class="tm-arriba ${info.marca ? info.marca.clase : "sin-marca"}">${info.marca ? esc(info.marca.codigo) : ""}</span><span class="tm-abajo">${esc(inicial(info))}</span>`
                : esc(inicial(info));
            html += `
                <td class="celda-turno">
                    <button type="button" class="td-celda-turno ${info.clase}${claseLargo(info)}${info.manual && !esTurnoMultiple(emp) ? " editado" : ""}${info.partida && !sinPartir ? " con-marca" : ""}" data-fecha="${iso}" data-emp="${esc(emp.id)}" title="${esc(titulo)}">${interior}</button>
                </td>
            `;
        });

        html += `</tr>`;
        fechaIterador.setDate(fechaIterador.getDate() + 1);
    }

    html += `</tbody></table></div>`;

    mostrarEnResultado(html);

    const selectVista = document.getElementById("anioVistaAnual");
    rellenarAnios(selectVista, anio);
    selectVista.addEventListener("change", () => verCalendario(selectVista.value, codigo));
    registrarVista(() => verCalendario(anio, codigo));

    // Deja a la vista el día de hoy si se mira el año en curso
    const filaHoy = document.querySelector(".fila-hoy");
    const contenedorScroll = document.querySelector(".anual-scroll");
    if (filaHoy && contenedorScroll) {
        contenedorScroll.scrollTop = filaHoy.offsetTop - contenedorScroll.clientHeight / 2;
    }
}

function toggleSeccionPanel(tipo) {
    const secciones = {
        busqueda: { sec: "seccionBusqueda", btn: "btnToggleBusqueda" },
        anual:    { sec: "seccionAnual",    btn: "btnToggleAnual" }
    };
    if (!secciones[tipo]) return;

    const secActual = document.getElementById(secciones[tipo].sec);
    if (!secActual) return;
    const estabaAbierta = secActual.style.display === "block";

    // Abre la sección pulsada (o la cierra si ya estaba abierta) y cierra las demás
    Object.keys(secciones).forEach(clave => {
        const sec = document.getElementById(secciones[clave].sec);
        const btn = document.getElementById(secciones[clave].btn);
        const abrir = (clave === tipo) && !estabaAbierta;
        if (sec) sec.style.display = abrir ? "block" : "none";
        if (btn) btn.classList.toggle("activo", abrir);
    });
}
