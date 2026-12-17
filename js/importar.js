// js/importar.js
// Menú de administrador: importar el cuadrante de las personas de turno múltiple desde el CSV de la plantilla de Excel
// (hoja «Carga app»: fecha;iniciales;turno;puesto;marca). Aquí solo se lee y se comprueba el fichero; la carga la hace
// la función admin_importar_cuadrante de Supabase, de una vez (todo o nada), y comprueba lo mismo en el servidor.

const TURNOS_IMPORTABLES = ["M", "T", "N", "P", "I", "F"];
const MAX_FILAS_IMPORTAR = 3000;
const MOTIVOS_IMPORTAR = {
    no_autorizado: "No tienes permiso para hacer esto.",
    datos_invalidos: "El fichero no tiene un formato válido.",
    fecha_invalida: "Hay una fecha que no es válida.",
    turno_invalido: "Hay un turno que no es M, T, N, P, I ni F.",
    marca_invalida: "Hay una marca que no es Xct, Yct, Xcp, Ycp, Xjt ni Yjt.",
    persona_desconocida: "Hay iniciales que no son de nadie activo de un turno múltiple.",
    puesto_sobra: "Hay un puesto en un turno que no es M, T ni N.",
    puesto_invalido: "Hay un M, T o N sin puesto, o con un puesto que esa persona no sirve.",
    duplicado: "Hay una persona con dos filas el mismo día.",
    marca_incoherente: "Hay dos marcas distintas en la misma semana de una persona.",
    incompatible: "Hay alguien que ve el calendario de otra persona y no puede tener marcas."
};

// --- Lectura del CSV (separador ; o ,; comillas; BOM) ---
function parsearCSV(texto) {
    const t = String(texto).replace(/^\uFEFF/, "");
    const primera = t.split(/\r?\n/, 1)[0] || "";
    const sep = (primera.match(/;/g) || []).length >= (primera.match(/,/g) || []).length ? ";" : ",";
    const filas = [];
    let fila = [], campo = "", comillas = false;
    for (let i = 0; i < t.length; i++) {
        const c = t[i];
        if (comillas) {
            if (c === '"') { if (t[i + 1] === '"') { campo += '"'; i++; } else comillas = false; }
            else campo += c;
        } else if (c === '"') comillas = true;
        else if (c === sep) { fila.push(campo); campo = ""; }
        else if (c === "\n" || c === "\r") {
            if (c === "\r" && t[i + 1] === "\n") i++;
            fila.push(campo); campo = "";
            filas.push(fila); fila = [];
        } else campo += c;
    }
    if (campo !== "" || fila.length) { fila.push(campo); filas.push(fila); }
    return filas;
}

// Devuelve { filas: [{ fecha, iniciales, turno, puesto, marca, linea }], errores: [texto] }
function leerFilasImportacion(texto) {
    const crudas = parsearCSV(texto);
    const errores = [];
    if (!crudas.length) return { filas: [], errores: ["El fichero está vacío."] };
    const cab = crudas[0].map(x => x.trim().toLowerCase());
    const col = (n) => cab.indexOf(n);
    const idx = { fecha: col("fecha"), iniciales: col("iniciales"), turno: col("turno"), puesto: col("puesto"), marca: col("marca") };
    const faltan = Object.entries(idx).filter(([, i]) => i < 0).map(([n]) => n);
    if (faltan.length) return { filas: [], errores: [`Faltan columnas en la primera fila: ${faltan.join(", ")}. ¿Es el CSV de la hoja «Carga app»?`] };
    const filas = [];
    crudas.slice(1).forEach((r, k) => {
        const dato = (n) => (r[idx[n]] || "").trim();
        // Las filas vacías del final de la hoja se ignoran
        if (!dato("fecha") && !dato("iniciales") && !dato("turno") && !dato("puesto") && !dato("marca")) return;
        filas.push({ fecha: dato("fecha"), iniciales: dato("iniciales").toUpperCase(), turno: dato("turno").toUpperCase(),
                     puesto: dato("puesto").toUpperCase(), marca: dato("marca"), linea: k + 2 });
    });
    if (!filas.length) errores.push("No hay ninguna fila con datos.");
    if (filas.length > MAX_FILAS_IMPORTAR) errores.push(`Hay ${filas.length} filas y el máximo es ${MAX_FILAS_IMPORTAR}.`);
    return { filas, errores };
}

// Personas activas de colectivos de turno múltiple, por iniciales
function personasMultiples() {
    const mapa = new Map();
    colectivos.filter(c => c.tipo === "multiple").forEach(c => empleadosActivos(c).forEach(e => mapa.set(e.iniciales.toUpperCase(), { emp: e, col: c })));
    return mapa;
}

function fechaValidaISO(f) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) return false;
    const d = new Date(f + "T00:00:00Z");
    return !isNaN(d) && d.toISOString().slice(0, 10) === f && f >= "2020-01-01" && f <= "2100-12-31";
}

// Comprueba las filas como lo hará el servidor y prepara el resumen. Devuelve { errores, resumen }
function comprobarFilasImportacion(filas) {
    const errores = [];
    const personas = personasMultiples();
    const vistos = new Set();
    const semanasMarca = new Map();   // "INI|lunes" -> marca
    const porPersona = new Map();
    const porPuesto = new Map();
    const marcas = new Map();
    let desde = null, hasta = null;
    const anotar = (f, texto) => { if (errores.length < 15) errores.push(`Fila ${f.linea}: ${texto}`); };
    for (const f of filas) {
        const p = personas.get(f.iniciales);
        if (!fechaValidaISO(f.fecha)) { anotar(f, `la fecha «${f.fecha}» no es válida (debe ser aaaa-mm-dd).`); continue; }
        if (!p) { anotar(f, `«${f.iniciales}» no es de nadie activo de un turno múltiple.`); continue; }
        if (!TURNOS_IMPORTABLES.includes(f.turno)) { anotar(f, `el turno «${f.turno}» no es M, T, N, P, I ni F.`); continue; }
        if (f.marca && !MARCAS_XY.includes(f.marca)) { anotar(f, `la marca «${f.marca}» no es válida.`); continue; }
        let cubre = null;
        if (["M", "T", "N"].includes(f.turno)) {
            const sirve = colectivos.filter(k => k.tipo === "turnos" && p.col.sirve.includes(k.codigo));
            cubre = sirve.find(k => f.puesto && (abreviaturaDe(k.codigo).toUpperCase() === f.puesto || k.codigo.toUpperCase() === f.puesto));
            if (!cubre) { anotar(f, `${f.turno} de ${f.iniciales} sin un puesto válido (${f.puesto ? "«" + f.puesto + "»" : "vacío"}; esa persona sirve a ${sirve.map(k => abreviaturaDe(k.codigo)).join(" y ") || "ninguno"}).`); continue; }
        } else if (f.puesto) { anotar(f, `${f.turno} no lleva puesto (pone «${f.puesto}»).`); continue; }
        const clave = f.iniciales + "|" + f.fecha;
        if (vistos.has(clave)) { anotar(f, `${f.iniciales} ya tiene una fila el ${f.fecha}.`); continue; }
        vistos.add(clave);
        if (f.marca) {
            const sem = f.iniciales + "|" + lunesDe(f.fecha);
            if (semanasMarca.has(sem) && semanasMarca.get(sem) !== f.marca) { anotar(f, `${f.iniciales} tiene dos marcas distintas la semana del ${lunesDe(f.fecha)}.`); continue; }
            semanasMarca.set(sem, f.marca);
        }
        if (p.emp.verCalendarioDe && f.marca) { anotar(f, `${f.iniciales} ve el calendario de otra persona y no puede tener marcas.`); continue; }
        if (desde === null || f.fecha < desde) desde = f.fecha;
        if (hasta === null || f.fecha > hasta) hasta = f.fecha;
        porPersona.set(f.iniciales, (porPersona.get(f.iniciales) || 0) + 1);
        if (cubre) porPuesto.set(abreviaturaDe(cubre.codigo), (porPuesto.get(abreviaturaDe(cubre.codigo)) || 0) + 1);
    }
    semanasMarca.forEach(m => marcas.set(m, (marcas.get(m) || 0) + 1));
    const resumen = { filas: filas.length, desde, hasta, porPersona, porPuesto, marcas, semanas: semanasMarca.size, personas: personas };
    return { errores, resumen };
}

function resumenImportacionHTML(r) {
    const lista = (m) => [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${esc(k)}: ${v}`).join(" · ") || "—";
    const nombre = (ini) => { const p = r.personas.get(ini); return p ? `${esc(p.emp.nombre)} (${esc(ini)})` : esc(ini); };
    return [
        `<li><strong>${r.filas}</strong> filas, del ${esc(r.desde || "?")} al ${esc(r.hasta || "?")}.</li>`,
        `<li>Personas y días: ${[...r.porPersona.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([i, n]) => `${nombre(i)}: ${n}`).join(" · ") || "—"}.</li>`,
        `<li>Turnos M, T y N por puesto: ${lista(r.porPuesto)}.</li>`,
        `<li>Semanas con marca: <strong>${r.semanas}</strong> (${lista(r.marcas)}).</li>`
    ].join("");
}

let filasPendientesImportar = null;

function verImportarCuadrante() {
    if (!usuarioActual || !puedeGestionarUsuarios(usuarioActual)) return;
    const contenedor = mostrarVistaAdmin();
    filasPendientesImportar = null;

    const entrada = el("input", { type: "file", accept: ".csv,.txt,text/csv,text/plain", "aria-label": "Fichero CSV del cuadrante" });
    const zona = el("div", { class: "importar-zona", "aria-live": "polite" });
    const boton = el("button", { type: "button", text: "Importar", disabled: true });

    const pintarErrores = (lista, titulo) => {
        zona.replaceChildren(el("div", { class: "admin-aviso admin-error" },
            el("strong", { text: titulo }),
            el("ul", {}, lista.map(t => el("li", { text: t })))));
    };

    entrada.addEventListener("change", async () => {
        boton.disabled = true; filasPendientesImportar = null;
        const fichero = entrada.files && entrada.files[0];
        if (!fichero) { zona.replaceChildren(); return; }
        zona.replaceChildren(el("p", { class: "aviso-vacio", text: "Leyendo el fichero…" }));
        let texto;
        try { texto = await fichero.text(); } catch (e) { pintarErrores(["No se pudo leer el fichero."], "No se puede importar"); return; }
        await cargarDatos();    // por si se acaban de crear las cuentas o el colectivo
        const { filas, errores: erroresLectura } = leerFilasImportacion(texto);
        if (erroresLectura.length) { pintarErrores(erroresLectura, "No se puede importar"); return; }
        const { errores, resumen } = comprobarFilasImportacion(filas);
        if (errores.length) { pintarErrores(errores, "Corrige esto en la hoja y vuelve a guardar el CSV"); return; }
        filasPendientesImportar = filas;
        const aviso = el("div", { class: "admin-aviso admin-ok" });
        aviso.innerHTML = `<strong>Todo en orden. Esto es lo que se va a cargar:</strong><ul>${resumenImportacionHTML(resumen)}</ul>` +
            `<p>Se sustituye lo que esas personas ya tengan puesto en esos días y las marcas X / Y de esas semanas. Se activan a cada persona las marcas que usa.</p>`;
        zona.replaceChildren(aviso);
        boton.disabled = false;
    });

    boton.addEventListener("click", async () => {
        if (!filasPendientesImportar) return;
        boton.disabled = true; boton.textContent = "Importando…";
        const envio = filasPendientesImportar.map(f => ({ fecha: f.fecha, iniciales: f.iniciales, turno: f.turno, puesto: f.puesto, marca: f.marca }));
        const { data, error } = await supabaseClient.rpc("admin_importar_cuadrante", { p_filas: envio });
        boton.textContent = "Importar";
        if (error || !data || !data.ok) {
            if (error) console.error("Error al importar el cuadrante:", error);
            const motivo = data && data.motivo ? (MOTIVOS_IMPORTAR[data.motivo] || data.motivo)
                : "No se pudo importar. ¿Falta ejecutar el script de la fase 25 en Supabase?" + (error ? ` (${error.message || error.code || "error"})` : "");
            pintarErrores([motivo + (data && data.detalle ? ` (${data.detalle})` : "")], "No se ha cambiado nada");
            boton.disabled = false;
            return;
        }
        filasPendientesImportar = null;
        await refrescarDatos();
        zona.replaceChildren(el("div", { class: "admin-aviso admin-ok" },
            el("strong", { text: "Cuadrante importado." }),
            el("p", { text: `${data.dias} días de ${data.personas} personas (del ${data.desde} al ${data.hasta}) y ${data.semanas} semanas con marca.` })));
        entrada.value = "";
    });

    reemplazarHijos(contenedor,
        el("div", { class: "resultado-cabecera" },
            el("h2", { text: "Importar cuadrante" }),
            el("button", { type: "button", class: "btn-secundario", text: "Volver", onclick: cerrarVistaResultado })),
        el("p", { class: "admin-nota", text: "Sube el CSV de la hoja «Carga app» de la plantilla de Excel (Archivo > Guardar como > CSV UTF-8). Se comprueba antes de guardar y se carga todo de una vez o nada." }),
        el("div", { class: "importar-entrada" }, entrada),
        zona,
        el("div", { class: "importar-acciones" }, boton));
}
