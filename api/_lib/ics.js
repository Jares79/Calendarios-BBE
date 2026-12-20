// api/_lib/ics.js
// Monta un calendario iCalendar (RFC 5545) a partir de la lista de turnos de una persona.
// Es una función pura (no lee nada de internet ni de la base de datos) para poder probarla sola.
"use strict";

const crypto = require("crypto");

const CRLF = "\r\n";
const TZ_POR_DEFECTO = "Europe/Madrid";

// Definición de la zona horaria por defecto (RFC 5545 obliga a incluirla cuando se usa TZID)
const VTIMEZONE_MADRID = [
    "BEGIN:VTIMEZONE",
    "TZID:Europe/Madrid",
    "X-LIC-LOCATION:Europe/Madrid",
    "BEGIN:DAYLIGHT",
    "TZOFFSETFROM:+0100",
    "TZOFFSETTO:+0200",
    "TZNAME:CEST",
    "DTSTART:19700329T020000",
    "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU",
    "END:DAYLIGHT",
    "BEGIN:STANDARD",
    "TZOFFSETFROM:+0200",
    "TZOFFSETTO:+0100",
    "TZNAME:CET",
    "DTSTART:19701025T030000",
    "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU",
    "END:STANDARD",
    "END:VTIMEZONE"
];

// Texto de una propiedad: se escapan \ ; , y los saltos de línea
function escapar(texto) {
    return String(texto)
        .replace(/\\/g, "\\\\")
        .replace(/;/g, "\\;")
        .replace(/,/g, "\\,")
        .replace(/\r?\n/g, "\\n");
}

// Las líneas no pueden pasar de 75 octetos: se parten (sin cortar un carácter por la mitad) y la continuación empieza por un espacio
function plegar(linea) {
    const bytes = Buffer.from(linea, "utf8");
    if (bytes.length <= 75) return linea;
    const partes = [];
    let inicio = 0;
    let limite = 75;
    while (inicio < bytes.length) {
        let fin = Math.min(inicio + limite, bytes.length);
        while (fin < bytes.length && (bytes[fin] & 0xc0) === 0x80) fin--;
        partes.push(bytes.slice(inicio, fin).toString("utf8"));
        inicio = fin;
        limite = 74;
    }
    return partes.join(CRLF + " ");
}

function sumarDias(fechaISO, n) {
    const [a, m, d] = fechaISO.split("-").map(Number);
    return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}

const compacta = (fechaISO) => fechaISO.replace(/-/g, "");
const horaCompacta = (hhmm) => hhmm.slice(0, 5).replace(":", "") + "00";

function marcaUTC(fecha) {
    return fecha.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

// Diferencia (en minutos) entre la hora local de una zona y UTC en un instante
function desfaseMinutos(tz, ms) {
    const f = new Intl.DateTimeFormat("en-US", {
        timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", second: "2-digit"
    });
    const p = Object.fromEntries(f.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
    const comoUTC = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
    return (comoUTC - Math.floor(ms / 1000) * 1000) / 60000;
}

// Fecha y hora locales de una zona -> instante UTC (solo se usa con zonas distintas de la de por defecto)
function localAUTC(fechaISO, hhmm, tz) {
    const [a, m, d] = fechaISO.split("-").map(Number);
    const [h, mi] = hhmm.split(":").map(Number);
    const supuesto = Date.UTC(a, m - 1, d, h, mi);
    let t = supuesto - desfaseMinutos(tz, supuesto) * 60000;
    t = supuesto - desfaseMinutos(tz, t) * 60000;
    return new Date(t);
}

function zonaValida(tz) {
    try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch (e) { return false; }
}

// Fecha de hoy (AAAA-MM-DD) en una zona horaria
function hoyEn(tz, ahora) {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(ahora || new Date());
}

// Suma meses a una fecha sin pasarse del último día del mes (31 de mayo + 1 mes = 30 de junio)
function sumarMeses(fechaISO, n) {
    const [a, m, d] = fechaISO.split("-").map(Number);
    const ultimo = new Date(Date.UTC(a, m - 1 + n + 1, 0)).getUTCDate();
    return new Date(Date.UTC(a, m - 1 + n, Math.min(d, ultimo))).toISOString().slice(0, 10);
}

// Rango del calendario: tres años naturales completos, del 1 de enero del año pasado
// al 31 de diciembre del año que viene (el 1 de enero se desplaza solo)
function rangoCalendario(hoyISO) {
    const anio = Number(hoyISO.slice(0, 4));
    return { desde: `${anio - 1}-01-01`, hasta: `${anio + 1}-12-31` };
}

// Colores de fondo por defecto de cada turno (los de :root en css/styles.css, tema claro). Una prueba
// (pruebas/ics-test.js) comprueba que siguen iguales a los de la hoja de estilos.
// CT2, CT3 y CT4 siguen a CT1 mientras la persona no les haya asignado uno propio, como en la app.
const COLORES_POR_DEFECTO = {
    M: "#f7c948", T: "#ee8a3c", N: "#2a2f72", F: "#e3e9f0", P: "#4f6b86", I: "#b7d3e6", S: "#0e9fb3",
    V: "#2e9e5b", E: "#a6e3bb", J: "#9b2f78", LD: "#fff3a6", B: "#f08ca4",
    D: "#c0392b", CTD: "#6d4c9f", CT1: "#1f7a8c", CT2: "#1f7a8c", CT3: "#1f7a8c", CT4: "#1f7a8c", CTY: "#5c6b73",
    Xct: "#2f6fb5", Yct: "#1b4a80", Xcp: "#3d9a58", Ycp: "#26703d", Xjt: "#d9822b", Yjt: "#a85a14"
};
const COLOR_VALIDO = /^#[0-9a-fA-F]{6}$/;

// Color de un turno: el que esa persona tiene guardado en la app, o el de por defecto. null si el turno no tiene color.
function colorDeTurno(codigo, personalizados) {
    const propios = personalizados && typeof personalizados === "object" ? personalizados : {};
    const valido = (c) => (typeof c === "string" && COLOR_VALIDO.test(c) ? c.toLowerCase() : null);
    let color = valido(propios[codigo]);
    if (!color && /^CT[234]$/.test(codigo)) color = valido(propios.CT1);   // siguen a CT1 hasta que tengan color propio
    return color || (COLORES_POR_DEFECTO[codigo] || null);
}

// dias: [{ fecha: "AAAA-MM-DD", codigo: "M", texto: "Mañana" }]
// horarios: Map código -> { nombre, inicio: "HH:MM" | null, fin: "HH:MM" | null, incluir }
// opciones: { empleadoId, nombreCalendario, tz, dominioUid, ahora, colores (los de la persona: código -> #rrggbb) }
function construirICS(dias, horarios, opciones) {
    const o = opciones || {};
    const tz = o.tz && zonaValida(o.tz) ? o.tz : TZ_POR_DEFECTO;
    const conTZID = tz === TZ_POR_DEFECTO;
    const dominio = o.dominioUid || "turnos.invalid";
    const ahora = o.ahora || new Date();
    // La parte del UID que identifica a la persona no deja ver su identificador interno
    const persona = crypto.createHash("sha256").update(String(o.empleadoId || "")).digest("hex").slice(0, 16);

    const lineas = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Turnos//Calendario ICS//ES",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "X-WR-CALNAME:" + escapar(o.nombreCalendario || "Mis turnos"),
        "X-WR-TIMEZONE:" + tz,
        "REFRESH-INTERVAL;VALUE=DURATION:PT15M",
        "X-PUBLISHED-TTL:PT15M"
    ];
    if (conTZID) lineas.push(...VTIMEZONE_MADRID);

    const sello = marcaUTC(ahora);
    for (const dia of dias) {
        const cfg = (horarios && horarios.get(dia.codigo)) || {};
        if (cfg.incluir === false) continue;
        const resumen = cfg.nombre || dia.texto || dia.codigo;
        lineas.push("BEGIN:VEVENT");
        lineas.push(`UID:${dia.fecha}-${persona}@${dominio}`);
        lineas.push("DTSTAMP:" + sello);
        if (cfg.inicio && cfg.fin) {
            const finDia = cfg.fin <= cfg.inicio ? sumarDias(dia.fecha, 1) : dia.fecha;   // turnos de noche acaban al día siguiente
            if (conTZID) {
                lineas.push(`DTSTART;TZID=${tz}:${compacta(dia.fecha)}T${horaCompacta(cfg.inicio)}`);
                lineas.push(`DTEND;TZID=${tz}:${compacta(finDia)}T${horaCompacta(cfg.fin)}`);
            } else {
                lineas.push("DTSTART:" + marcaUTC(localAUTC(dia.fecha, cfg.inicio, tz)));
                lineas.push("DTEND:" + marcaUTC(localAUTC(finDia, cfg.fin, tz)));
            }
        } else {
            lineas.push("DTSTART;VALUE=DATE:" + compacta(dia.fecha));
            lineas.push("DTEND;VALUE=DATE:" + compacta(sumarDias(dia.fecha, 1)));
        }
        lineas.push("SUMMARY:" + escapar(resumen));
        lineas.push("CATEGORIES:" + escapar(dia.codigo));
        const color = colorDeTurno(dia.codigo, o.colores);
        if (color) lineas.push("X-TURNO-COLOR:" + color);
        lineas.push("END:VEVENT");
    }
    lineas.push("END:VCALENDAR");
    return lineas.map(plegar).join(CRLF) + CRLF;
}

module.exports = { construirICS, colorDeTurno, COLORES_POR_DEFECTO, rangoCalendario, hoyEn, zonaValida, escapar, plegar, sumarMeses, TZ_POR_DEFECTO };
