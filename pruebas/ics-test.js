// Prueba de la ruta /api/ics: se simula Supabase (PostgREST) en memoria y se llama a la función como lo haría Vercel.
// Uso: node pruebas/ics-test.js [fichero.ics de salida]
"use strict";
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const TOKEN = "a".repeat(32) + "b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6";
const TOKEN_OFF = "c".repeat(64);
const TOKEN_SIN_PERMISO = "d".repeat(64);
const EMP = "11111111-1111-1111-1111-111111111111";
const EMP2 = "22222222-2222-2222-2222-222222222222";
const EMP3 = "33333333-3333-3333-3333-333333333333";

const TOKEN_JP = "e".repeat(64), TOKEN_MU = "f".repeat(64);
const EMP4 = "44444444-4444-4444-4444-444444444444", EMP5 = "55555555-5555-5555-5555-555555555555";
const hoy = new Date().toISOString().slice(0, 10);
const sumar = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);

const tablas = {
    ics_enlaces: [
        { empleado_id: EMP, token: TOKEN, activo: true },
        { empleado_id: EMP2, token: TOKEN_OFF, activo: false },
        { empleado_id: EMP3, token: TOKEN_SIN_PERMISO, activo: true }
    ],
    empleados: [
        { id: EMP, nombre: "Persona Uno", iniciales: "PU1", colectivo: "turnos", inicio: "2026-01-05", orden: 1, activo: true, marcas: [], ics_activo: true },
        { id: EMP2, nombre: "Persona Dos", iniciales: "PD2", colectivo: "turnos", inicio: "2026-01-05", orden: 2, activo: true, marcas: [], ics_activo: true },
        { id: EMP3, nombre: "Persona Tres", iniciales: "PT3", colectivo: "turnos", inicio: "2026-01-05", orden: 3, activo: true, marcas: [], ics_activo: false }
    ],
    colectivos: [{ codigo: "turnos", nombre: "Turnos", icono: "T", puesto: "Puesto", patron: ["M", "M", "T", "T", "N", "N", "F", "F"], dias_solape: 0, orden: 1, tipo: "turnos" }],
    festivos: [], intensivas: [],
    excepciones: [
        { empleado_id: EMP, fecha: sumar(hoy, 3), codigo: "V", cubre: null },
        { empleado_id: EMP, fecha: sumar(hoy, 4), codigo: "J", cubre: null },
        { empleado_id: EMP2, fecha: sumar(hoy, 3), codigo: "B", cubre: null }
    ],
    semanas_especiales: [], marcas_dia: [],
    ics_horarios: [
        { codigo: "M", nombre: null, inicio: "06:00:00", fin: "14:00:00", incluir: true },
        { codigo: "T", nombre: null, inicio: "14:00:00", fin: "22:00:00", incluir: true },
        { codigo: "N", nombre: "Noche, larga; con \"signos\"", inicio: "22:00:00", fin: "06:00:00", incluir: true },
        { codigo: "F", nombre: null, inicio: null, fin: null, incluir: false }
    ],
    notas_privadas: [{ empleado_id: EMP, fecha: hoy, texto: "NOTA-PRIVADA-SECRETA" }],
    cambios_solicitudes: [{ id: "x", solicitante: EMP, texto: "CAMBIO-CON-JUAN" }]
};

const diaIntensiva = sumar(hoy, 40), diaFestivo = sumar(hoy, 41);
tablas.ics_enlaces.push({ empleado_id: EMP4, token: TOKEN_JP, activo: true }, { empleado_id: EMP5, token: TOKEN_MU, activo: true });
tablas.empleados.push(
    { id: EMP4, nombre: "Persona Cuatro", iniciales: "PC4", colectivo: "jornada", inicio: "2026-01-05", orden: 4, activo: true, marcas: ["D"], ics_activo: true },
    { id: EMP5, nombre: "Persona Cinco", iniciales: "PC5", colectivo: "multi", inicio: "2026-01-05", orden: 5, activo: true, marcas: ["Xct"], ics_activo: true });
tablas.colectivos.push(
    { codigo: "jornada", nombre: "Jornada", icono: "J", puesto: "Jornada", patron: ["P", "P", "P", "P", "I", "F", "F"], dias_solape: 0, orden: 2, tipo: "otro" },
    { codigo: "multi", nombre: "Múltiple", icono: "M", puesto: "Múltiple", patron: ["F"], dias_solape: 0, orden: 3, tipo: "multiple", sirve: ["turnos"] });
tablas.intensivas.push({ id: "i1", desde: diaIntensiva, hasta: sumar(diaIntensiva, 6), nota: null });
tablas.festivos.push({ fecha: diaFestivo, nombre: "Festivo de prueba" });
tablas.excepciones.push({ empleado_id: EMP5, fecha: sumar(hoy, 5), codigo: "M", cubre: "turnos" }, { empleado_id: EMP4, fecha: sumar(hoy, 6), codigo: "LD", cubre: null });
tablas.semanas_especiales.push({ empleado_id: EMP5, semana: "2020-01-06", codigo: "Xct" });
tablas.ics_horarios.push({ codigo: "P", nombre: null, inicio: null, fin: null, incluir: true }, { codigo: "I", nombre: "Intensiva (prueba)", inicio: "08:00:00", fin: "15:00:00", incluir: true });
let peticiones = [];
global.fetch = async (url) => {
    const u = new URL(url);
    peticiones.push(u.pathname + u.search);
    assert.strictEqual(u.origin, "https://proyecto-de-prueba.supabase.co");
    const tabla = u.pathname.replace("/rest/v1/", "");
    if (!(tabla in tablas) || globalThis.__fallarColumna && tabla === "excepciones" && u.searchParams.get("select").includes("cubre")) {
        return { ok: false, status: 400, json: async () => ({}) };
    }
    let filas = tablas[tabla].slice();
    for (const [k, v] of u.searchParams.entries()) {
        const m = /^(eq|gte|lte)\.(.*)$/.exec(v);
        if (!m || ["select", "order", "limit", "offset"].includes(k)) continue;
        filas = filas.filter(r => m[1] === "eq" ? String(r[k]) === m[2] : m[1] === "gte" ? String(r[k]) >= m[2] : String(r[k]) <= m[2]);
    }
    const orden = u.searchParams.get("order");
    if (orden) filas.sort((a, b) => String(a[orden]).localeCompare(String(b[orden])));
    const off = Number(u.searchParams.get("offset") || 0), lim = Number(u.searchParams.get("limit") || 1000);
    return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(filas.slice(off, off + lim))) };
};

process.env.SUPABASE_URL = "https://proyecto-de-prueba.supabase.co/";
process.env.SUPABASE_SERVICE_ROLE_KEY = "clave-de-servicio-de-prueba";

const handler = require(path.join(__dirname, "..", "api", "ics", "[token].js"));
const { construirICS, rangoCalendario, sumarMeses, plegar } = require("../api/_lib/ics");

async function llamar(req) {
    const res = { cabeceras: {}, statusCode: 0, cuerpo: "", headersSent: false,
        setHeader(k, v) { this.cabeceras[k.toLowerCase()] = v; }, end(c) { this.cuerpo = c || ""; this.headersSent = true; } };
    await handler(Object.assign({ method: "GET", url: "/", query: {} }, req), res);
    return res;
}

let fallos = 0;
const t = async (nombre, fn) => { try { await fn(); console.log("  OK   " + nombre); } catch (e) { fallos++; console.log("  FALLO " + nombre + "\n       " + e.message.split("\n")[0]); } };

(async () => {
    const r = await llamar({ url: `/api/ics/${TOKEN}.ics`, query: { token: TOKEN + ".ics" } });
    const ics = r.cuerpo;
    const lineasDe = (s) => s.replace(/\r\n /g, "").split("\r\n");
    const L = lineasDe(ics);
    const eventos = []; let actual = null;
    for (const l of L) { if (l === "BEGIN:VEVENT") actual = {}; else if (l === "END:VEVENT") { eventos.push(actual); actual = null; } else if (actual) { const i = l.indexOf(":"); actual[l.slice(0, i)] = l.slice(i + 1); } }
    if (process.argv[2]) fs.writeFileSync(process.argv[2], ics);

    await t("responde 200 con text/calendar; charset=utf-8", () => {
        assert.strictEqual(r.statusCode, 200);
        assert.strictEqual(r.cabeceras["content-type"], "text/calendar; charset=utf-8");
    });
    await t("caché de unos 15 minutos y privada", () => assert.match(r.cabeceras["cache-control"], /private, max-age=900/));
    await t("estructura VCALENDAR, CRLF y líneas de 75 octetos como mucho", () => {
        assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n"));
        assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
        assert.ok(!/[^\r]\n/.test(ics));
        ics.split("\r\n").forEach(l => assert.ok(Buffer.byteLength(l) <= 75, "línea larga: " + l));
    });
    await t("incluye la zona Europe/Madrid", () => assert.ok(ics.includes("BEGIN:VTIMEZONE\r\nTZID:Europe/Madrid")));

    // Rango
    const { desde, hasta } = rangoCalendario(hoy);
    const fechas = eventos.map(e => (e["DTSTART;TZID=Europe/Madrid"] || e["DTSTART;VALUE=DATE"]).slice(0, 8));
    const iso = (s) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
    await t("el rango va del 1 de enero del año pasado al 31 de diciembre del año que viene", () => {
        const anio = Number(hoy.slice(0, 4));
        assert.strictEqual(desde, `${anio - 1}-01-01`);
        assert.strictEqual(hasta, `${anio + 1}-12-31`);
        assert.ok(iso(fechas[0]) >= desde && iso(fechas[fechas.length - 1]) <= sumar(hasta, 1));
        assert.ok(iso(fechas[0]) <= sumar(desde, 3), "primer evento " + fechas[0]);
        assert.ok(iso(fechas[fechas.length - 1]) >= sumar(hasta, -3));
        const r1 = rangoCalendario("2026-01-01"), r2 = rangoCalendario("2026-12-31");
        assert.deepStrictEqual([r1.desde, r1.hasta, r2.desde, r2.hasta], ["2025-01-01", "2027-12-31", "2025-01-01", "2027-12-31"]);
    });

    // Turno real de cada día: ciclo + cambios manuales; coherente con el patrón
    const patron = ["M", "M", "T", "T", "N", "N", "F", "F"];
    const manuales = new Map(tablas.excepciones.filter(x => x.empleado_id === EMP).map(x => [x.fecha, x.codigo]));
    await t("cada día tiene el turno que toca (ciclo y cambios a mano), con CATEGORIES = letra", () => {
        let revisados = 0, vac = 0;
        for (const e of eventos) {
            const f = iso((e["DTSTART;TZID=Europe/Madrid"] || e["DTSTART;VALUE=DATE"]).slice(0, 8));
            const dias = Math.round((Date.parse(f) - Date.parse("2026-01-05")) / 86400000);
            const esperado = manuales.get(f) || patron[((dias % 8) + 8) % 8];
            assert.strictEqual(e.CATEGORIES, esperado, f);
            revisados++; if (esperado === "V") vac++;
        }
        assert.ok(revisados > 300 && vac === 1, `revisados ${revisados}, V ${vac}`);
    });
    await t("los días F no salen (incluir = false), y no hay dos eventos el mismo día", () => {
        assert.ok(!eventos.some(e => e.CATEGORIES === "F"));
        assert.strictEqual(new Set(fechas).size, fechas.length);
    });
    await t("nombres: Mañana, Tarde, Vacaciones, Permiso justificado y el nombre personalizado de Noche", () => {
        const nombres = new Set(eventos.map(e => e.SUMMARY));
        ["Mañana", "Tarde", "Vacaciones", "Permiso justificado", "Noche\\, larga\\; con \"signos\""].forEach(n => assert.ok(nombres.has(n), n + " no está; hay " + [...nombres].join(" | ")));
    });
    await t("horas: M 06-14, T 14-22 y N 22-06 del día siguiente, en Europe/Madrid", () => {
        const m = eventos.find(e => e.CATEGORIES === "M"), n = eventos.find(e => e.CATEGORIES === "N");
        assert.ok(m["DTSTART;TZID=Europe/Madrid"].endsWith("T060000") && m["DTEND;TZID=Europe/Madrid"].endsWith("T140000"));
        const di = m["DTSTART;TZID=Europe/Madrid"].slice(0, 8), df = m["DTEND;TZID=Europe/Madrid"].slice(0, 8);
        assert.strictEqual(di, df);
        const ni = n["DTSTART;TZID=Europe/Madrid"], nf = n["DTEND;TZID=Europe/Madrid"];
        assert.ok(ni.endsWith("T220000") && nf.endsWith("T060000"));
        assert.strictEqual(iso(nf.slice(0, 8)), sumar(iso(ni.slice(0, 8)), 1));
    });
    await t("sin horas = día completo (V y J)", () => {
        const v = eventos.find(e => e.CATEGORIES === "V");
        assert.ok("DTSTART;VALUE=DATE" in v && "DTEND;VALUE=DATE" in v);
        assert.strictEqual(iso(v["DTEND;VALUE=DATE"]), sumar(iso(v["DTSTART;VALUE=DATE"]), 1));
    });
    await t("UID estable por día y persona; distinto entre personas; no muestra el identificador interno", async () => {
        const otra = await llamar({ url: "/", query: { token: TOKEN } });
        const uids = (s) => [...s.cuerpo.matchAll(/UID:(\S+)/g)].map(x => x[1]);
        assert.deepStrictEqual(uids(otra), uids(r));
        assert.ok(!ics.includes(EMP) && !ics.includes("Persona Uno"));
        assert.strictEqual(new Set(uids(r)).size, uids(r).length);
        assert.match(uids(r)[0], /^\d{4}-\d{2}-\d{2}-[0-9a-f]{16}@turnos\.invalid$/);
    });
    await t("no hay datos privados (notas, con quién se cambió, nombres, iniciales)", () => {
        ["NOTA-PRIVADA-SECRETA", "CAMBIO-CON-JUAN", "PU1", "Persona", "clave-de-servicio", TOKEN].forEach(x => assert.ok(!ics.includes(x), x));
    });

    // Seguridad
    await t("clave desconocida, mal formada, desactivada o de quien no tiene permiso: 404 igual", async () => {
        for (const tok of ["z".repeat(64), "corta", "../../etc/passwd", TOKEN_OFF, TOKEN_SIN_PERMISO, ""]) {
            const x = await llamar({ url: "/", query: { token: tok } });
            assert.strictEqual(x.statusCode, 404, tok);
            assert.strictEqual(x.cuerpo, "No encontrado");
        }
    });
    await t("la clave de una persona sin permiso no se consulta con datos de otras (no se pide su calendario)", async () => {
        peticiones = [];
        await llamar({ url: "/", query: { token: TOKEN_SIN_PERMISO } });
        assert.ok(!peticiones.some(p => p.startsWith("/rest/v1/excepciones")), "se leyeron excepciones de alguien sin permiso");
    });
    await t("clave tomada de la dirección si no hay query", async () => {
        const x = await llamar({ url: `/api/ics/${TOKEN}.ics?x=1`, query: {} });
        assert.strictEqual(x.statusCode, 200);
    });
    await t("método POST rechazado; HEAD sin cuerpo", async () => {
        assert.strictEqual((await llamar({ method: "POST", query: { token: TOKEN } })).statusCode, 405);
        const h = await llamar({ method: "HEAD", query: { token: TOKEN } });
        assert.strictEqual(h.statusCode, 200); assert.strictEqual(h.cuerpo, "");
    });
    await t("sin variables de entorno: 500 sin detalles", async () => {
        const a = process.env.SUPABASE_URL; delete process.env.SUPABASE_URL;
        const x = await llamar({ query: { token: TOKEN } }); process.env.SUPABASE_URL = a;
        assert.strictEqual(x.statusCode, 500); assert.strictEqual(x.cuerpo, "Servicio no configurado");
    });
    await t("si falla la columna «cubre» se sigue sin ella", async () => {
        globalThis.__fallarColumna = true;
        const x = await llamar({ query: { token: TOKEN } }); globalThis.__fallarColumna = false;
        assert.strictEqual(x.statusCode, 200);
    });
    await t("si falla Supabase: 502 genérico", async () => {
        const antes = global.fetch; global.fetch = async () => ({ ok: false, status: 503, json: async () => ({}) });
        const x = await llamar({ query: { token: TOKEN } }); global.fetch = antes;
        assert.strictEqual(x.statusCode, 502); assert.ok(!x.cuerpo.includes(TOKEN));
    });

    // Otros colectivos: la misma lógica que la app (festivos e intensivas sobre el ciclo; turno múltiple con puesto)
    const eventosDe = (cuerpo) => { const out = new Map(); for (const bloque of cuerpo.replace(/\r\n /g, "").split("BEGIN:VEVENT").slice(1)) { const f = /DTSTART[^:]*:(\d{8})/.exec(bloque)[1]; out.set(`${f.slice(0, 4)}-${f.slice(4, 6)}-${f.slice(6, 8)}`, { cat: /CATEGORIES:(.*)/.exec(bloque)[1].trim(), res: /SUMMARY:(.*)/.exec(bloque)[1].trim() }); } return out; };
    await t("jornada partida: P pasa a I en la intensiva, y el festivo la convierte en F", async () => {
        const x = eventosDe((await llamar({ query: { token: TOKEN_JP } })).cuerpo);
        const ciclo = (f) => ["P", "P", "P", "P", "I", "F", "F"][(((Math.round((Date.parse(f) - Date.parse("2026-01-05")) / 86400000)) % 7) + 7) % 7];
        let enIntensiva = 0, festivos = 0;
        for (let k = 0; k < 7; k++) {
            const f = sumar(diaIntensiva, k), base = ciclo(f), e = x.get(f);
            const esperado = f === diaFestivo ? ((base === "P" || base === "I") ? "F" : base) : (base === "P" ? "I" : base);
            // Los F no salen en el calendario (en esta prueba «F» está con incluir = false)
            assert.strictEqual(e ? e.cat : "F", esperado, `${f} base ${base} obtenido ${e && e.cat} esperado ${esperado}`); if (base === "P") enIntensiva++;
        }
        assert.ok(!x.has(diaFestivo), "el festivo tiene que ser F (y las F no salen)");
        assert.ok(enIntensiva > 0);
        assert.strictEqual(x.get(sumar(hoy, 6)).cat, "LD");
        assert.strictEqual(x.get(sumar(diaIntensiva, 0)).res.length > 0, true);
    });
    await t("turno múltiple: el turno manual con puesto sale como M y sin dar el puesto", async () => {
        const r5 = await llamar({ query: { token: TOKEN_MU } });
        const x = eventosDe(r5.cuerpo);
        assert.strictEqual(x.get(sumar(hoy, 5)).cat, "M");
        assert.ok(!r5.cuerpo.includes("turnos") || r5.cuerpo.includes("turnos.invalid"));
        assert.ok(!r5.cuerpo.includes("Xct"));
    });

    // Piezas sueltas
    await t("plegado de líneas con caracteres de varios octetos", () => {
        const p = plegar("SUMMARY:" + "ñ".repeat(80));
        p.split("\r\n").forEach(l => assert.ok(Buffer.byteLength(l) <= 75));
        assert.strictEqual(p.replace(/\r\n /g, ""), "SUMMARY:" + "ñ".repeat(80));
    });
    await t("sumarMeses no se pasa de fin de mes", () => {
        assert.strictEqual(sumarMeses("2027-05-31", 1), "2027-06-30");
        assert.strictEqual(sumarMeses("2028-02-29", 12), "2029-02-28");
        assert.strictEqual(sumarMeses("2027-01-31", -3), "2026-10-31");
    });
    await t("otra zona horaria: horas en UTC correctas (verano e invierno)", () => {
        const s = construirICS([{ fecha: "2027-07-01", codigo: "M", texto: "Mañana" }, { fecha: "2027-01-10", codigo: "M", texto: "Mañana" }],
            new Map([["M", { inicio: "06:00", fin: "14:00", incluir: true }]]), { empleadoId: "x", tz: "America/Mexico_City" });
        assert.ok(s.includes("DTSTART:20270110T120000Z"), s);       // UTC-6 en invierno
        assert.ok(s.includes("DTSTART:20270701T120000Z"), s);       // México ya no tiene horario de verano
        const s2 = construirICS([{ fecha: "2027-07-01", codigo: "M", texto: "Mañana" }],
            new Map([["M", { inicio: "06:00", fin: "14:00", incluir: true }]]), { empleadoId: "x", tz: "Asia/Tokyo" });
        assert.ok(s2.includes("DTSTART:20270630T210000Z"), s2);
        assert.ok(!s2.includes("VTIMEZONE"));
    });
    console.log(fallos ? `\n${fallos} FALLOS` : "\nTodo bien");
    process.exit(fallos ? 1 : 0);
})();
