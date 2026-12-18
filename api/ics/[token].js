// api/ics/[token].js
// Ruta pública del calendario: GET /api/ics/<clave>.ics  ->  turnos de una persona en formato iCalendar (RFC 5545).
// No hay sesión: la clave larga y secreta del enlace es lo que identifica a la persona. Todo se lee de Supabase con
// la clave de servicio, que solo existe aquí (variables de entorno de Vercel), nunca en el navegador.
//
// Variables de entorno (Vercel > Settings > Environment Variables):
//   SUPABASE_URL                  dirección del proyecto de Supabase (https://xxxx.supabase.co)
//   SUPABASE_SERVICE_ROLE_KEY     clave «service_role» (secreta)
//   ICS_NOMBRE_CALENDARIO         (opcional) nombre del calendario; por defecto «Mis turnos»
//   ICS_ZONA_HORARIA              (opcional) por defecto Europe/Madrid
//   ICS_DOMINIO_UID               (opcional) parte final de los identificadores de evento; por defecto turnos.invalid
"use strict";

const { construirICS, rangoCalendario, hoyEn, zonaValida, TZ_POR_DEFECTO } = require("../_lib/ics");
const { calcularTurnos } = require("../_lib/turnos-servidor");

const FORMATO_CLAVE = /^[A-Za-z0-9_-]{32,128}$/;

function responder(res, estado, cuerpo, tipo, extra) {
    res.statusCode = estado;
    res.setHeader("Content-Type", tipo || "text/plain; charset=utf-8");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    Object.entries(extra || {}).forEach(([k, v]) => res.setHeader(k, v));
    res.end(cuerpo);
}

// La clave puede llegar como req.query.token (con o sin «.ics») o dentro de la propia dirección
function extraerClave(req) {
    let valor = req.query && req.query.token;
    if (Array.isArray(valor)) valor = valor[0];
    if (!valor) {
        const ruta = String(req.url || "").split("?")[0];
        valor = ruta.split("/").filter(Boolean).pop() || "";
    }
    try { valor = decodeURIComponent(valor); } catch (e) { return ""; }
    return valor.replace(/\.ics$/i, "");
}

function crearCliente(base, clave) {
    const cabeceras = { apikey: clave, Accept: "application/json" };
    // Las claves antiguas (service_role) son JWT y van también en Authorization;
    // las nuevas (sb_secret_...) no son JWT y solo van en apikey.
    if (/^eyJ/.test(clave)) cabeceras.Authorization = "Bearer " + clave;
    const pedir = async (ruta) => {
        const r = await fetch(base + "/rest/v1/" + ruta, { headers: cabeceras });
        if (!r.ok) { const e = new Error("PostgREST " + r.status); e.estado = r.status; throw e; }
        return r.json();
    };
    // Lee de mil en mil (límite habitual de Supabase)
    const pedirTodo = async (ruta) => {
        const filas = [];
        for (let desplazamiento = 0; ; desplazamiento += 1000) {
            const trozo = await pedir(`${ruta}${ruta.includes("?") ? "&" : "?"}limit=1000&offset=${desplazamiento}`);
            filas.push(...trozo);
            if (trozo.length < 1000) break;
        }
        return filas;
    };
    return { pedir, pedirTodo };
}

// Lunes de la semana de una fecha (para pedir las semanas con marca que empiezan antes del rango)
function lunesDe(fechaISO) {
    const [a, m, d] = fechaISO.split("-").map(Number);
    const dia = Date.UTC(a, m - 1, d);
    const desdeLunes = (new Date(dia).getUTCDay() + 6) % 7;
    return new Date(dia - desdeLunes * 86400000).toISOString().slice(0, 10);
}

function empleadoComoEnLaApp(e) {
    return {
        id: e.id, nombre: e.nombre, iniciales: e.iniciales, inicio: e.inicio, colectivo: e.colectivo,
        activo: e.activo, orden: e.orden,
        marcas: Array.isArray(e.marcas) ? e.marcas : [],
        verHoras: e.ver_horas === true, turnosLibres: e.turnos_libres === true,
        verCalendarioDe: e.ver_calendario_de || null, anualVer: Array.isArray(e.anual_ver) ? e.anual_ver : []
    };
}

function colectivoComoEnLaApp(c, empleados) {
    return {
        codigo: c.codigo, nombre: c.nombre, icono: c.icono, puesto: c.puesto, patron: c.patron,
        diasSolape: c.dias_solape, abreviatura: c.abreviatura || null, oculto: !!c.oculto,
        sirve: Array.isArray(c.sirve) ? c.sirve : [],
        tipo: c.tipo || (c.codigo === "correturnos" ? "correturnos" : c.codigo === "jornada" ? "otro" : "turnos"),
        empleados
    };
}

async function manejar(req, res) {
    if (req.method !== "GET" && req.method !== "HEAD") {
        return responder(res, 405, "Método no permitido", null, { Allow: "GET, HEAD" });
    }
    const base = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
    const claveServicio = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
    if (!base || !claveServicio) {
        console.error("ics: faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en las variables de entorno");
        return responder(res, 500, "Servicio no configurado");
    }

    const token = extraerClave(req);
    if (!FORMATO_CLAVE.test(token)) return responder(res, 404, "No encontrado");

    const { pedir, pedirTodo } = crearCliente(base, claveServicio);

    // 1) ¿De quién es la clave, y sigue activa?
    const enlaces = await pedir(`ics_enlaces?select=empleado_id,activo&token=eq.${encodeURIComponent(token)}&limit=1`);
    if (!enlaces.length || !enlaces[0].activo) return responder(res, 404, "No encontrado");
    const empleadoId = enlaces[0].empleado_id;

    // 2) Rango y datos
    const tz = process.env.ICS_ZONA_HORARIA && zonaValida(process.env.ICS_ZONA_HORARIA) ? process.env.ICS_ZONA_HORARIA : TZ_POR_DEFECTO;
    const { desde, hasta } = rangoCalendario(hoyEn(tz));
    const id = encodeURIComponent(empleadoId);
    const rango = (campo) => `${campo}=gte.${desde}&${campo}=lte.${hasta}`;

    const opcional = (promesa) => promesa.catch(() => []);   // tablas que quizá aún no existan: se sigue sin ellas
    const [empleados, colectivos, festivosFilas, intensivasFilas, horariosFilas, semanasFilas, marcasFilas, perfilesFilas] = await Promise.all([
        pedir(`empleados?select=*&id=eq.${id}&limit=1`),
        pedirTodo("colectivos?select=*&order=orden"),
        pedirTodo(`festivos?select=fecha,nombre&${rango("fecha")}&order=fecha`),
        pedirTodo(`intensivas?select=id,desde,hasta,nota&hasta=gte.${desde}&desde=lte.${hasta}&order=desde`),
        opcional(pedirTodo("ics_horarios?select=*")),
        opcional(pedirTodo(`semanas_especiales?select=empleado_id,semana,codigo&empleado_id=eq.${id}&semana=gte.${lunesDe(desde)}&semana=lte.${hasta}&order=semana`)),
        opcional(pedirTodo(`marcas_dia?select=empleado_id,fecha,codigo&empleado_id=eq.${id}&${rango("fecha")}&order=fecha`)),
        // Colores que la persona ha elegido para sus turnos (si no se pueden leer, salen los de por defecto)
        opcional(pedirTodo(`perfiles?select=rol,colores&empleado_id=eq.${id}`))
    ]);

    const e = empleados[0];
    if (!e || !e.activo || e.ics_activo !== true) return responder(res, 404, "No encontrado");

    // Los cambios manuales (vienen de aquí: cambios con compañeros, vacaciones, ediciones a mano...). La columna «cubre» puede no existir.
    let excepcionesFilas;
    try {
        excepcionesFilas = await pedirTodo(`excepciones?select=empleado_id,fecha,codigo,cubre&empleado_id=eq.${id}&${rango("fecha")}&order=fecha`);
    } catch (err) {
        excepcionesFilas = await pedirTodo(`excepciones?select=empleado_id,fecha,codigo&empleado_id=eq.${id}&${rango("fecha")}&order=fecha`);
    }

    const clave = (fecha) => `${e.id}|${fecha}`;
    const emp = empleadoComoEnLaApp(e);
    const dias = calcularTurnos({
        colectivos: colectivos.map(c => colectivoComoEnLaApp(c, c.codigo === e.colectivo ? [emp] : [])),
        festivos: festivosFilas.map(f => [f.fecha, f.nombre]),
        intensivas: intensivasFilas,
        excepciones: excepcionesFilas.map(x => [clave(x.fecha), x.codigo]),
        cubre: excepcionesFilas.filter(x => x.cubre).map(x => [clave(x.fecha), x.cubre]),
        semanas: semanasFilas.map(x => [clave(x.semana), x.codigo]),
        marcasDia: marcasFilas.map(x => [clave(x.fecha), x.codigo]),
        empleadoId: e.id, desde, hasta
    });

    const horarios = new Map(horariosFilas.map(h => [h.codigo, {
        nombre: h.nombre || null,
        inicio: h.inicio ? String(h.inicio).slice(0, 5) : null,
        fin: h.fin ? String(h.fin).slice(0, 5) : null,
        incluir: h.incluir !== false
    }]));

    // Vale el perfil de la propia persona, no el de la cuenta de familiar que pueda tener
    const perfilPropio = perfilesFilas.find(p => p.rol !== "familiar");
    const ics = construirICS(dias, horarios, {
        empleadoId: e.id,
        colores: perfilPropio && perfilPropio.colores,
        nombreCalendario: process.env.ICS_NOMBRE_CALENDARIO || "Mis turnos",
        tz,
        dominioUid: process.env.ICS_DOMINIO_UID || "turnos.invalid"
    });

    return responder(res, 200, req.method === "HEAD" ? "" : ics, "text/calendar; charset=utf-8", {
        "Cache-Control": "private, max-age=900",
        "Content-Disposition": 'inline; filename="turnos.ics"'
    });
}

module.exports = async function handler(req, res) {
    try {
        await manejar(req, res);
    } catch (err) {
        // No se escribe la clave del enlace en el registro
        console.error("ics: error", err && err.message);
        if (!res.headersSent) responder(res, 502, "No se pudo generar el calendario");
    }
};
