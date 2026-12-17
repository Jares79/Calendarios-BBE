// js/turnos.js
// Cálculo de turnos. Todo se hace con fechas en texto "AAAA-MM-DD", sin horas ni zonas
// horarias: así el resultado es el mismo en cualquier móvil y cualquier país.
//
// Qué turno tiene alguien un día (de mayor a menor prioridad):
//   1. Un cambio puesto a mano por esa persona (excepciones).
//   2. Festivo: convierte en F una P o una I que salga del ciclo.
//   3. Intensiva: convierte en I cualquier P dentro de los periodos marcados.
//   4. El ciclo (patrón) de su colectivo, desde su fecha de inicio.
// La baja (B) se pone siempre a mano: se ve en el calendario y sigue sumando las horas previstas.

const TURNOS = {
    M:  { texto: "Mañana",            clase: "manana" },
    T:  { texto: "Tarde",             clase: "tarde" },
    N:  { texto: "Noche",             clase: "noche" },
    F:  { texto: "Fiesta",            clase: "fiesta" },
    P:  { texto: "Partida",           clase: "partida" },
    I:  { texto: "Intensiva",         clase: "intensiva" },
    S:  { texto: "Solape",            clase: "solape" },
    V:  { texto: "Vacaciones",        clase: "vacaciones" },
    E:  { texto: "Excesos",           clase: "excesos" },
    J:  { texto: "Permiso justificado", clase: "permiso" },
    LD: { texto: "Libre disposición", clase: "libredisp" },
    B:  { texto: "Baja",              clase: "baja" }
};

// Marcas (mitad de arriba de la celda) de quienes el administrador activa para ello:
// D = disponible, CTD, CT1... CTY (semanas de correturno) y Xct, Yct, Xcp, Ycp, Xjt, Yjt (semanas X / Y del turno múltiple).
// Se ponen por semana o por día.
// No son turnos del día: van por semana (de lunes a domingo) y no cambian el turno de abajo.
const MARCAS = {
    D:   { texto: "Disponible",     clase: "marca-d" },
    CTD: { texto: "Correturno CTD", clase: "marca-ctd" },
    CT1: { texto: "Correturno CT1", clase: "marca-ct1" },
    CT2: { texto: "Correturno CT2", clase: "marca-ct2" },
    CT3: { texto: "Correturno CT3", clase: "marca-ct3" },
    CT4: { texto: "Correturno CT4", clase: "marca-ct4" },
    CTY: { texto: "Correturno CTY", clase: "marca-cty" },
    // Semanas de jornada partida de un puesto (turno múltiple): X = primera semana de la pareja, Y = la segunda
    Xct: { texto: "Semana X de Control",         clase: "marca-xct" },
    Yct: { texto: "Semana Y de Control",         clase: "marca-yct" },
    Xcp: { texto: "Semana X de Campo",           clase: "marca-xcp" },
    Ycp: { texto: "Semana Y de Campo",           clase: "marca-ycp" },
    Xjt: { texto: "Semana X de Jefes de Turno",  clase: "marca-xjt" },
    Yjt: { texto: "Semana Y de Jefes de Turno",  clase: "marca-yjt" }
};
// Las que carga el CSV de la plantilla (Control, Campo y, por si hace falta, Jefes de Turno)
const MARCAS_XY = ["Xct", "Yct", "Xcp", "Ycp", "Xjt", "Yjt"];

// ¿Hay alguien con marcas activadas?
function hayMarcasEnUso() {
    return colectivos.some(c => c.empleados.some(e => e.marcas.length > 0));
}

// Turnos que cada persona puede poner. Los de jornada partida (sin turnos) no usan M, T, N ni solape (S),
// salvo que el administrador les haya activado «turnos libres» en su ficha; el resto de colectivos pueden poner todos.
const TURNOS_SOLO_DE_TURNOS = ["M", "T", "N", "S"];

function turnosPermitidosDe(empleado) {
    const todos = Object.entries(TURNOS);
    const colectivo = empleado ? buscarColectivo(empleado.colectivo) : null;
    if (colectivo && colectivo.tipo === "otro" && !(empleado && empleado.turnosLibres)) return todos.filter(([codigo]) => !TURNOS_SOLO_DE_TURNOS.includes(codigo));
    return todos;
}

// Turnos y marcas juntos (para el editor de colores)
const TIPOS_COLOR = { ...TURNOS, ...MARCAS };

// Letras que puede llevar el ciclo de un colectivo (las demás solo se ponen a mano)
const LETRAS_CICLO = ["M", "T", "N", "F", "P", "I", "S"];

// Date (hora local) -> "AAAA-MM-DD"
function aISO(fecha) {
    const a = fecha.getFullYear();
    const m = String(fecha.getMonth() + 1).padStart(2, "0");
    const d = String(fecha.getDate()).padStart(2, "0");
    return `${a}-${m}-${d}`;
}

// "AAAA-MM-DD" -> "DD/MM/AAAA"
function formatearFecha(iso) {
    const [a, m, d] = iso.split("-");
    return `${d}/${m}/${a}`;
}

// "AAAA-MM-DD" -> "Sábado, 14 de noviembre"
function fechaLarga(iso) {
    const [a, m, d] = iso.split("-").map(Number);
    const texto = new Date(a, m - 1, d).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
    return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function diaNumero(iso) {
    const [a, m, d] = iso.split("-").map(Number);
    return Math.round(Date.UTC(a, m - 1, d) / 86400000);
}

// Todas las fechas "AAAA-MM-DD" de un rango, ambos extremos incluidos
function rangoFechas(desdeISO, hastaISO) {
    const fechas = [];
    for (let n = diaNumero(desdeISO); n <= diaNumero(hastaISO); n++) {
        fechas.push(new Date(n * 86400000).toISOString().slice(0, 10));
    }
    return fechas;
}

// Código que da el ciclo de un colectivo ("M", "T", "N", "F", "P", "I", "S")
function codigoTurno(fechaISO, empleado, colectivo) {
    const patron = colectivo.patron;
    const n = patron.length;
    const dias = diaNumero(fechaISO) - diaNumero(empleado.inicio);
    return patron[((dias % n) + n) % n];
}

// Lunes de la semana de una fecha, como "AAAA-MM-DD" (el 1-1-1970 fue jueves)
function lunesDe(fechaISO) {
    const n = diaNumero(fechaISO);
    const diasDesdeLunes = (((n + 3) % 7) + 7) % 7;
    return new Date((n - diasDesdeLunes) * 86400000).toISOString().slice(0, 10);
}

function domingoDe(fechaISO) {
    return new Date((diaNumero(lunesDe(fechaISO)) + 6) * 86400000).toISOString().slice(0, 10);
}

function esLunes(fechaISO) {
    return lunesDe(fechaISO) === fechaISO;
}

function convertirMarca(codigo) {
    const m = MARCAS[codigo];
    return m
        ? { codigo, texto: m.texto, clase: m.clase }
        : { codigo, texto: codigo, clase: "" };
}

function claveExcepcion(empleadoId, fechaISO) {
    return empleadoId + "|" + fechaISO;
}

function enIntensiva(fechaISO) {
    return intensivas.some(p => fechaISO >= p.desde && fechaISO <= p.hasta);
}

// Turno sin contar los cambios manuales: ciclo, intensiva y festivo
function turnoAutomatico(fechaISO, empleado, colectivo) {
    let codigo = codigoTurno(fechaISO, empleado, colectivo);
    let origen = "ciclo";
    let nota = null;

    if (codigo === "P" && enIntensiva(fechaISO)) {
        codigo = "I";
        origen = "intensiva";
    }
    if ((codigo === "P" || codigo === "I") && festivos.has(fechaISO)) {
        codigo = "F";
        origen = "festivo";
        nota = festivos.get(fechaISO) || null;
    }
    return { codigo, origen, nota };
}

function convertirTurno(codigo) {
    const t = TURNOS[codigo];
    return t
        ? { codigo, texto: t.texto, clase: t.clase }
        : { codigo, texto: codigo, clase: "" };
}

// Marca (D, CT1...) de un empleado en una fecha, o null. Solo existe en los colectivos
// con marcas activadas; la semana va de lunes a domingo.
function marcaDeSemana(fechaISO, empleado, colectivo) {
    if (!empleado.marcas.length) return null;
    // Un día suelto manda sobre su semana ("-" = ese día sin marca)
    const suelta = marcasDia.get(claveExcepcion(empleado.id, fechaISO));
    if (suelta) return suelta === "-" ? null : { ...convertirMarca(suelta), dia: true };
    const codigo = semanas.get(claveExcepcion(empleado.id, lunesDe(fechaISO)));
    return codigo ? convertirMarca(codigo) : null;
}

// Información del turno de un empleado (objeto de datos.js) en una fecha:
// { codigo, texto, clase, origen: "manual" | "festivo" | "intensiva" | "ciclo", nota, manual,
//   partida: la celda se dibuja partida (colectivos con semanas), marca: mitad de arriba o null }
function infoTurno(fechaISO, empleado) {
    const colectivo = buscarColectivo(empleado.colectivo);
    if (!colectivo) return { ...convertirTurno("?"), origen: "ciclo", nota: null, manual: false, partida: false, marca: null };

    const partida = empleado.marcas.length > 0;   // solo se parte la celda a quien tiene marcas activadas
    const marca = marcaDeSemana(fechaISO, empleado, colectivo);

    const manual = excepciones.get(claveExcepcion(empleado.id, fechaISO));
    if (manual) {
        return { ...convertirTurno(manual), origen: "manual", nota: null, manual: true, partida, marca,
                 cubre: excepcionesCubre.get(claveExcepcion(empleado.id, fechaISO)) || null };   // colectivo que cubre (M, T, N)
    }

    const auto = turnoAutomatico(fechaISO, empleado, colectivo);
    return { ...convertirTurno(auto.codigo), origen: auto.origen, nota: auto.nota, manual: false, partida, marca };
}

// Letra que se pinta en la celda
function inicial(info) {
    return info.codigo || "?";
}

// Contenido de una celda partida en dos mitades (arriba la marca de la semana, abajo el turno).
// Devuelve HTML con textos ya escapados; las clases salen de constantes.
// puesto: etiqueta corta (CT, CP...) de quien trabaja en varios puestos; ocupa la mitad de arriba los días sin marca
function htmlMitades(info, extraArriba, puesto) {
    const claseArriba = info.marca ? info.marca.clase : "sin-marca";
    const codigoMarca = info.marca ? esc(info.marca.codigo) : "";
    const textoPuesto = !info.marca && puesto ? `<span class="marca-codigo puesto-codigo">${esc(puesto)}</span>` : "";
    return `<span class="mitad-arriba ${claseArriba}">${extraArriba || ""}${textoPuesto || `<span class="marca-codigo">${codigoMarca}</span>`}</span>` +
           `<span class="mitad-abajo"><span class="turno-dia">${esc(inicial(info))}</span></span>`;
}

// --- Ver el calendario de otra persona (ajuste del administrador) ---
// Si a un empleado se le asigna "ver a otra persona", en su mes la celda se parte: arriba lo de la otra
// persona, abajo lo suyo. Es incompatible con las marcas (D, CT...), que usan esa misma mitad.
function otraPersonaDe(empleado) {
    if (!empleado || !empleado.verCalendarioDe) return null;
    const otra = buscarEmpleadoPorId(empleado.verCalendarioDe);
    return otra && otra.activo ? otra : null;
}

// Lo que se ve de la otra persona un día: su marca (D) si la tiene; si no, su turno
function infoOtraPersona(fechaISO, otra) {
    const info = infoTurno(fechaISO, otra);
    if (info.marca) return { codigo: info.marca.codigo, texto: info.marca.texto, clase: info.marca.clase, esMarca: true };
    return { codigo: info.codigo, texto: info.texto, clase: info.clase, esMarca: false };
}

// Celda partida: arriba lo de la otra persona (con sus colores), abajo el turno de quien mira
function htmlMitadesOtra(info, ver, extraArriba) {
    return `<span class="mitad-arriba ${ver.clase || "sin-marca"}"${ver.estilo ? ` style="${esc(ver.estilo)}"` : ""}>${extraArriba || ""}<span class="marca-codigo">${esc(ver.codigo)}</span></span>` +
           `<span class="mitad-abajo"><span class="turno-dia">${esc(inicial(info))}</span></span>`;
}

// Clase extra para los códigos de dos letras (LD), que necesitan letra más pequeña
function claseLargo(info) {
    return info.codigo && info.codigo.length > 1 ? " largo" : "";
}

// ======================================================================
// CALENDARIO ADICIONAL (fase 21)
// Escrito a mano, privado y solo visual: ocupa la mitad de arriba de la celda y NUNCA suma horas.
// ======================================================================

// ¿Puede esta persona tenerlo? Solo quien no usa ya la mitad de arriba (marcas D/CT o «ver a otra persona»)
function puedeSegundoCalendario(empleado) {
    return !!empleado && !(empleado.marcas && empleado.marcas.length) && !empleado.verCalendarioDe;
}

// ¿Está activado y se ve en el calendario de esta persona? (solo el de quien tiene la sesión abierta)
function parejaActivaPara(empleado) {
    const mio = typeof obtenerEmpleadoActual === "function" ? obtenerEmpleadoActual() : null;
    return parejaDisponible && parejaConfig.activo && !!mio && !!empleado && mio.id === empleado.id && puedeSegundoCalendario(empleado);
}

// Lo que se ve del calendario adicional un día, con el mismo formato que infoOtraPersona
function infoPareja(fechaISO, empleado) {
    const codigo = parejaDias.get(claveExcepcion(empleado.id, fechaISO));
    const propio = codigo ? parejaTurnos.get(codigo) : null;
    if (propio) {
        const texto = typeof textoSobre === "function" ? textoSobre(propio.color) : "#ffffff";
        return {
            codigo: propio.letra, texto: propio.nombre, clase: "pareja-propio",
            estilo: `--bg:${propio.color};--fg:${texto};background:${propio.color};color:${texto}`
        };
    }
    if (codigo && TURNOS[codigo]) return { codigo, texto: TURNOS[codigo].texto, clase: TURNOS[codigo].clase };
    return { codigo: "", texto: "sin turno", clase: "sin-marca", vacio: true };   // sin turno, o turno propio ya borrado
}

// ======================================================================
// COLECTIVO QUE CUBREN LOS CORRETURNOS (fase 23)
// Quien es de correturnos (o de jornada partida con «turnos libres») y pone un M, T o N tiene que decir
// a qué colectivo de turnos cubre; así sale en el calendario anual de ese colectivo y en «Buscar un día».
// ======================================================================
const TURNOS_QUE_CUBREN = ["M", "T", "N"];

function esCubridor(empleado) {
    const c = empleado ? buscarColectivo(empleado.colectivo) : null;
    return !!c && (c.tipo === "correturnos" || c.tipo === "multiple" || (c.tipo === "otro" && !!empleado.turnosLibres));
}

// ======================================================================
// TURNO MÚLTIPLE (fase 24)
// Titulares de varios colectivos de turnos a la vez (ahora Control y Campo). Cada M, T o N dice en qué puesto
// trabaja ese día (el mismo dato que «cubre») y se ve con la etiqueta corta del colectivo (CT, CP...).
// ======================================================================
function esTurnoMultiple(empleado) {
    const c = empleado ? buscarColectivo(empleado.colectivo) : null;
    return !!c && c.tipo === "multiple";
}

// Etiqueta corta de un colectivo de turnos: la que le puso el administrador o, si no, sus dos primeras letras
function abreviaturaDe(codigoColectivo) {
    const c = buscarColectivo(codigoColectivo);
    if (!c) return "";
    return c.abreviatura || c.nombre.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ]/g, "").slice(0, 2).toUpperCase();
}

// Colectivos entre los que puede elegir quien pone un M, T o N: los que sirve su turno múltiple o, si no lo es, todos los de turnos
function opcionesCubreDe(empleado) {
    const turnos = colectivos.filter(k => k.tipo === "turnos");
    const propio = empleado ? buscarColectivo(empleado.colectivo) : null;
    return propio && propio.tipo === "multiple" ? turnos.filter(k => propio.sirve.includes(k.codigo)) : turnos;
}

// Titulares de turno múltiple de un colectivo de turnos (los de los colectivos «multiple» que lo sirven)
function titularesMultiplesDe(colectivoCodigo) {
    return colectivos.filter(k => k.tipo === "multiple" && k.sirve.includes(colectivoCodigo))
        .flatMap(k => empleadosActivos(k));
}

// ¿Tiene que elegir a quién cubre al poner M, T o N? (solo si la columna existe ya en Supabase)
function requiereColectivoQueCubre(empleado) {
    return cubreDisponible && esCubridor(empleado);
}

// Colectivo que queda anotado cuando un cubridor recibe un M, T o N de alguien de un colectivo de turnos
function colectivoQueCubre(receptor, otro, codigo, fechaISO) {
    if (!TURNOS_QUE_CUBREN.includes(codigo) || !receptor || !otro || !esCubridor(receptor)) return null;
    const c = buscarColectivo(otro.colectivo);
    if (c && c.tipo === "turnos") return c.codigo;
    // Turno múltiple que recibe el turno de otro del turno múltiple: se queda con el puesto de ese turno
    if (c && c.tipo === "multiple" && esTurnoMultiple(receptor) && fechaISO) {
        return excepcionesCubre.get(claveExcepcion(otro.id, fechaISO)) || null;
    }
    return null;
}

// Pone un turno manual en la memoria (con el colectivo que cubre, si lo hay)
function ponerExcepcionEnMemoria(empleadoId, fechaISO, codigo, cubre) {
    const clave = claveExcepcion(empleadoId, fechaISO);
    excepciones.set(clave, codigo);
    if (cubre) excepcionesCubre.set(clave, cubre); else excepcionesCubre.delete(clave);
}

// Cubridores (de todos los colectivos) que ese día cubren a un colectivo de turnos: [{ emp, info }]
function cubridoresDe(colectivoCodigo, fechaISO, excluirId) {
    const lista = [];
    colectivos.filter(k => k.tipo === "correturnos" || k.tipo === "otro" || k.tipo === "multiple").forEach(k => {
        empleadosActivos(k).forEach(e => {
            if (e.id === excluirId || !esCubridor(e)) return;
            if (excepcionesCubre.get(claveExcepcion(e.id, fechaISO)) !== colectivoCodigo) return;
            lista.push({ emp: e, info: infoTurno(fechaISO, e) });
        });
    });
    return lista;
}

