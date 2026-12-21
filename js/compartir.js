// js/compartir.js
// Compartir y sacar en papel «Mi calendario» (mes) y «Mi año»: imagen PNG (para enviar por el móvil),
// texto para WhatsApp e impresión / guardar en PDF. Solo el calendario propio. No toca datos.

const _coloresCache = new Map();

// Colores (fondo y letra) de una clase de turno o de marca, tal como se ven en pantalla
function coloresDeClase(clase) {
    if (_coloresCache.has(clase)) return _coloresCache.get(clase);
    let res = { bg: "#c9d3de", fg: "#10243a" };
    try {
        const sonda = document.createElement("span");
        sonda.className = clase;
        sonda.style.display = "none";
        document.body.appendChild(sonda);
        const cs = getComputedStyle(sonda);
        const bg = cs.getPropertyValue("--bg").trim();
        const fg = cs.getPropertyValue("--fg").trim();
        if (bg) res = { bg, fg: fg || res.fg };
        sonda.remove();
    } catch (e) { /* se queda el gris */ }
    _coloresCache.set(clase, res);
    return res;
}

function datosCompartir() {
    const empleado = typeof obtenerEmpleadoActual === "function" ? obtenerEmpleadoActual() : null;
    if (!empleado) return null;
    const colectivo = buscarColectivo(empleado.colectivo);
    return { empleado, puesto: colectivo ? colectivo.puesto : "" };
}

// Dibuja un mes (cabecera de días + cuadrícula) en el lienzo; devuelve el alto usado.
// leyenda: conjuntos donde se anotan los turnos y marcas que salen
function dibujarMesEnLienzo(ctx, x, y, ancho, anio, mes, empleado, leyenda, pequeno) {
    const celda = ancho / 7;
    const diasMes = new Date(anio, mes + 1, 0).getDate();
    let hueco = new Date(anio, mes, 1).getDay();
    hueco = hueco === 0 ? 6 : hueco - 1;
    const multiple = typeof esTurnoMultiple === "function" && esTurnoMultiple(empleado);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#536579";
    ctx.font = `600 ${Math.round(celda * (pequeno ? 0.34 : 0.3))}px sans-serif`;
    const dias = ["L", "M", "X", "J", "V", "S", "D"];
    const altoCab = celda * (pequeno ? 0.5 : 0.55);
    dias.forEach((d, i) => ctx.fillText(d, x + celda * i + celda / 2, y + altoCab / 2));

    let fila = 0;
    let col = hueco;
    const sep = pequeno ? 1.5 : 3;
    for (let dia = 1; dia <= diasMes; dia++) {
        const iso = aISO(new Date(anio, mes, dia));
        const info = infoTurno(iso, empleado);
        const cx = x + col * celda + sep / 2;
        const cy = y + altoCab + fila * celda + sep / 2;
        const lado = celda - sep;
        const c = coloresDeClase(info.clase);
        leyenda.turnos.add(info.codigo);

        ctx.fillStyle = c.bg;
        ctx.fillRect(cx, cy, lado, lado);

        if (info.partida) {
            // Arriba la marca de la semana (o el puesto en el turno múltiple), abajo el turno
            const claseArriba = info.marca ? info.marca.clase : null;
            const arriba = claseArriba ? coloresDeClase(claseArriba) : null;
            ctx.fillStyle = arriba ? arriba.bg : "rgba(0,0,0,0.12)";
            ctx.fillRect(cx, cy, lado, lado / 2);
            let textoArriba = "";
            if (info.marca) { textoArriba = info.marca.codigo; leyenda.marcas.add(info.marca.codigo); }
            else if (multiple && info.cubre) textoArriba = abreviaturaDe(info.cubre);
            ctx.fillStyle = arriba ? arriba.fg : c.fg;
            ctx.font = `700 ${Math.round(lado * (pequeno ? 0.3 : 0.24))}px sans-serif`;
            ctx.fillText(textoArriba, cx + lado / 2, cy + lado * 0.27);
            ctx.fillStyle = c.fg;
            ctx.font = `700 ${Math.round(lado * (pequeno ? 0.4 : 0.34))}px sans-serif`;
            ctx.fillText(inicial(info), cx + lado / 2, cy + lado * 0.76);
            if (!pequeno) {
                ctx.textAlign = "left";
                ctx.fillStyle = arriba ? arriba.fg : c.fg;
                ctx.font = `600 ${Math.round(lado * 0.17)}px sans-serif`;
                ctx.fillText(String(dia), cx + lado * 0.07, cy + lado * 0.14);
                ctx.textAlign = "center";
            }
        } else {
            ctx.fillStyle = c.fg;
            ctx.font = `700 ${Math.round(lado * (pequeno ? 0.5 : (info.codigo.length > 1 ? 0.34 : 0.46)))}px sans-serif`;
            ctx.fillText(inicial(info), cx + lado / 2, cy + lado * (pequeno ? 0.52 : 0.6));
            if (!pequeno) {
                ctx.textAlign = "left";
                ctx.font = `600 ${Math.round(lado * 0.17)}px sans-serif`;
                ctx.fillText(String(dia), cx + lado * 0.07, cy + lado * 0.14);
                ctx.textAlign = "center";
            }
        }
        if (iso === aISO(new Date())) {
            ctx.strokeStyle = "#10243a";
            ctx.lineWidth = pequeno ? 2 : 3;
            ctx.strokeRect(cx + 1, cy + 1, lado - 2, lado - 2);
        }
        col++;
        if (col === 7) { col = 0; fila++; }
    }
    const filas = Math.ceil((hueco + diasMes) / 7);
    return altoCab + filas * celda;
}

// Leyenda corta: solo lo que sale en la imagen, en filas de «cuadradito + nombre»
function dibujarLeyenda(ctx, x, y, anchoMax, leyenda, tam) {
    const items = [];
    leyenda.turnos.forEach(cod => { const t = TURNOS[cod]; if (t) items.push({ clase: t.clase, letra: cod, texto: t.texto }); });
    leyenda.marcas.forEach(cod => { const m = MARCAS[cod]; if (m) items.push({ clase: m.clase, letra: cod, texto: m.texto }); });
    let px = x, py = y;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = `500 ${Math.round(tam * 0.7)}px sans-serif`;
    items.forEach(it => {
        const ancho = tam * 1.5 + ctx.measureText(it.texto).width + tam;
        if (px + ancho > x + anchoMax && px > x) { px = x; py += tam * 1.5; }
        const c = coloresDeClase(it.clase);
        ctx.fillStyle = c.bg;
        ctx.fillRect(px, py, tam, tam);
        ctx.fillStyle = c.fg;
        ctx.textAlign = "center";
        ctx.font = `700 ${Math.round(tam * 0.55)}px sans-serif`;
        ctx.fillText(it.letra.length > 2 ? "" : it.letra, px + tam / 2, py + tam / 2 + 1);
        ctx.textAlign = "left";
        ctx.fillStyle = "#10243a";
        ctx.font = `500 ${Math.round(tam * 0.7)}px sans-serif`;
        ctx.fillText(it.texto, px + tam * 1.3, py + tam / 2 + 1);
        px += ancho;
    });
    return items.length ? py + tam * 1.5 - y : 0;
}

function lienzoBase(ancho, alto) {
    const lienzo = document.createElement("canvas");
    lienzo.width = ancho;
    lienzo.height = alto;
    const ctx = lienzo.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, ancho, alto);
    return { lienzo, ctx };
}

function imagenMes(anio, mes) {
    const d = datosCompartir();
    if (!d) return null;
    const ancho = 1080, margen = 60;
    const celda = (ancho - margen * 2) / 7;
    const filas = Math.ceil((((new Date(anio, mes, 1).getDay() + 6) % 7) + new Date(anio, mes + 1, 0).getDate()) / 7);
    const altoMes = celda * 0.55 + filas * celda;
    const altoLeyenda = 240;
    const { lienzo, ctx } = lienzoBase(ancho, Math.ceil(170 + altoMes + altoLeyenda));
    ctx.fillStyle = "#10243a";
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.font = "700 54px sans-serif";
    ctx.fillText(`${NOMBRES_MESES[mes]} ${anio}`, margen, 90);
    ctx.fillStyle = "#536579";
    ctx.font = "500 32px sans-serif";
    ctx.fillText(d.empleado.nombre + (d.puesto ? " · " + d.puesto : ""), margen, 138);
    const leyenda = { turnos: new Set(), marcas: new Set() };
    const usado = dibujarMesEnLienzo(ctx, margen, 170, ancho - margen * 2, anio, mes, d.empleado, leyenda, false);
    const altoLey = dibujarLeyenda(ctx, margen, 170 + usado + 30, ancho - margen * 2, leyenda, 34);
    // Recorta el sobrante
    const alto = Math.ceil(170 + usado + 30 + altoLey + 40);
    const recorte = document.createElement("canvas");
    recorte.width = ancho; recorte.height = alto;
    recorte.getContext("2d").drawImage(lienzo, 0, 0);
    return recorte;
}

// Imagen del año: 4 columnas x 3 filas (para ver en pantalla / enviar)
function imagenAnio(anio, paraPdf) {
    if (paraPdf) return imagenAnioA4(anio);
    const d = datosCompartir();
    if (!d) return null;
    const columnas = 4, margen = 50, hueco = 36;
    const anchoMes = 330;
    const celda = anchoMes / 7;
    const altoMes = celda * 0.5 + 6 * celda;
    const altoTitulo = 46;
    const alto = 190 + 3 * (altoTitulo + altoMes + 30) + 150;
    const ancho = margen * 2 + columnas * anchoMes + (columnas - 1) * hueco;
    const { lienzo, ctx } = lienzoBase(ancho, alto);
    ctx.fillStyle = "#10243a";
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    ctx.font = "700 56px sans-serif";
    ctx.fillText(`Año ${anio}`, margen, 90);
    ctx.fillStyle = "#536579";
    ctx.font = "500 30px sans-serif";
    ctx.fillText(d.empleado.nombre + (d.puesto ? " · " + d.puesto : ""), margen, 138);
    const leyenda = { turnos: new Set(), marcas: new Set() };
    for (let mes = 0; mes < 12; mes++) {
        const x = margen + (mes % columnas) * (anchoMes + hueco);
        const y = 190 + Math.floor(mes / columnas) * (altoTitulo + altoMes + 30);
        ctx.fillStyle = "#10243a";
        ctx.textAlign = "left";
        ctx.textBaseline = "alphabetic";
        ctx.font = "700 26px sans-serif";
        ctx.fillText(NOMBRES_MESES[mes], x, y + 30);
        dibujarMesEnLienzo(ctx, x, y + altoTitulo, anchoMes, anio, mes, d.empleado, leyenda, true);
    }
    dibujarLeyenda(ctx, margen, 190 + 3 * (altoTitulo + altoMes + 30) + 10, ancho - margen * 2, leyenda, 30);
    return lienzo;
}

// Para el PDF: hoja A4 vertical, 3 columnas x 4 filas, ocupando toda la página
function imagenAnioA4(anio) {
    const d = datosCompartir();
    if (!d) return null;
    // Hoja A4 vertical (150 ppp): 3 columnas x 4 filas de meses, ocupando toda la página
    const ancho = 1240, alto = 1754, margen = 60;
    const arriba = 160, abajo = 150, altoTitulo = 44, sepFilas = 22;
    const celdaAncho = ((ancho - margen * 2) - 2 * 40) / 3 / 7;
    const celdaAlto = ((alto - arriba - abajo) - 4 * (altoTitulo + sepFilas)) / 4 / 6.5;
    const celda = Math.min(celdaAncho, celdaAlto);
    const anchoMes = celda * 7;
    const hueco = ((ancho - margen * 2) - 3 * anchoMes) / 2;
    const altoMes = celda * 6.5;
    const pasoFila = (alto - arriba - abajo) / 4;
    const { lienzo, ctx } = lienzoBase(ancho, alto);
    ctx.fillStyle = "#10243a";
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    ctx.font = "700 60px sans-serif";
    ctx.fillText(`Año ${anio}`, margen, 85);
    ctx.fillStyle = "#536579";
    ctx.font = "500 32px sans-serif";
    ctx.fillText(d.empleado.nombre + (d.puesto ? " · " + d.puesto : ""), margen, 130);
    const leyenda = { turnos: new Set(), marcas: new Set() };
    for (let mes = 0; mes < 12; mes++) {
        const x = margen + (mes % 3) * (anchoMes + hueco);
        const y = arriba + Math.floor(mes / 3) * pasoFila;
        ctx.fillStyle = "#10243a";
        ctx.textAlign = "left";
        ctx.textBaseline = "alphabetic";
        ctx.font = "700 28px sans-serif";
        ctx.fillText(NOMBRES_MESES[mes], x, y + 32);
        dibujarMesEnLienzo(ctx, x, y + altoTitulo, anchoMes, anio, mes, d.empleado, leyenda, true);
    }
    dibujarLeyenda(ctx, margen, alto - abajo + 30, ancho - margen * 2, leyenda, 32);
    return lienzo;
}

function lienzoABlob(lienzo) {
    return new Promise(res => lienzo.toBlob(b => res(b), "image/png"));
}

function descargarBlob(blob, nombre) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = nombre;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// ---- Acciones sobre la imagen y el PDF ----
function nombreArchivo(tipo, ext) {
    const anio = tipo === "anio" ? anioVista : fechaCalendario.getFullYear();
    return tipo === "anio" ? `Calendario ${anio}.${ext}` : `Calendario ${NOMBRES_MESES[fechaCalendario.getMonth()]} ${anio}.${ext}`;
}

function lienzoDe(tipo, formato) {
    return tipo === "anio" ? imagenAnio(anioVista, formato === "pdf") : imagenMes(fechaCalendario.getFullYear(), fechaCalendario.getMonth());
}

// Crea un PDF de una página A4 con la imagen JPEG dentro (sin librerías)
function crearPdfConImagen(jpeg, anchoPx, altoPx) {
    const A4w = 595, A4h = 842, m = 8;
    const esc = Math.min((A4w - 2 * m) / anchoPx, (A4h - 2 * m) / altoPx);
    const w = anchoPx * esc, h = altoPx * esc;
    const x = (A4w - w) / 2, y = A4h - m - h;
    const enc = new TextEncoder();
    const partes = [];
    const offsets = [];
    let largo = 0;
    const poner = (dato) => { const b = typeof dato === "string" ? enc.encode(dato) : dato; partes.push(b); largo += b.length; };
    const objeto = (n, cuerpo) => { offsets[n] = largo; poner(`${n} 0 obj\n`); cuerpo(); poner("\nendobj\n"); };
    poner("%PDF-1.4\n");
    objeto(1, () => poner("<< /Type /Catalog /Pages 2 0 R >>"));
    objeto(2, () => poner("<< /Type /Pages /Kids [3 0 R] /Count 1 >>"));
    objeto(3, () => poner(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4w} ${A4h}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`));
    objeto(4, () => {
        poner(`<< /Type /XObject /Subtype /Image /Width ${anchoPx} /Height ${altoPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
        poner(jpeg);
        poner("\nendstream");
    });
    const contenido = `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im0 Do Q`;
    objeto(5, () => poner(`<< /Length ${contenido.length} >>\nstream\n${contenido}\nendstream`));
    const xref = largo;
    let tabla = "xref\n0 6\n0000000000 65535 f \n";
    for (let i = 1; i <= 5; i++) tabla += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
    poner(tabla + `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
    return new Blob(partes, { type: "application/pdf" });
}

async function crearArchivo(tipo, formato) {
    const lienzo = lienzoDe(tipo, formato);
    if (!lienzo) { mostrarToast("No se ha encontrado tu ficha de empleado.", true); return null; }
    if (formato === "imagen") {
        const blob = await lienzoABlob(lienzo);
        return blob ? new File([blob], nombreArchivo(tipo, "png"), { type: "image/png" }) : null;
    }
    const jpg = await new Promise(res => lienzo.toBlob(b => res(b), "image/jpeg", 0.92));
    if (!jpg) return null;
    const bytes = new Uint8Array(await jpg.arrayBuffer());
    return new File([crearPdfConImagen(bytes, lienzo.width, lienzo.height)], nombreArchivo(tipo, "pdf"), { type: "application/pdf" });
}

// formato: "imagen" | "pdf"; accion: "guardar" | "compartir" | "imprimir"
async function accionCompartir(tipo, formato, accion) {
    cerrarModal();
    try {
        if (accion === "imprimir" && formato === "pdf") { imprimirCalendario(tipo); return; }
        const archivo = await crearArchivo(tipo, formato);
        if (!archivo) throw new Error("sin archivo");
        if (accion === "guardar") {
            descargarBlob(archivo, archivo.name);
            mostrarToast("Guardado en tus descargas.");
        } else if (accion === "compartir") {
            if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
                try { await navigator.share({ files: [archivo], title: archivo.name.replace(/\.\w+$/, "") }); }
                catch (e) { if (e && e.name !== "AbortError") throw e; }
            } else {
                descargarBlob(archivo, archivo.name);
                mostrarToast("Este dispositivo no puede compartir directamente: se ha guardado el archivo.");
            }
        } else {
            imprimirImagen(archivo);
        }
    } catch (e) {
        console.warn("accionCompartir:", e);
        mostrarToast("No se pudo completar la acción.", true);
    }
}

// Imprime la imagen (PNG) a página completa, usando un marco oculto
function imprimirImagen(archivo) {
    const url = URL.createObjectURL(archivo);
    const marco = document.createElement("iframe");
    marco.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
    marco.srcdoc = `<!doctype html><html><head><style>@page{margin:10mm}html,body{margin:0}img{max-width:100%;max-height:270mm;display:block;margin:0 auto}</style></head><body><img src="${url}"></body></html>`;
    marco.onload = () => {
        const img = marco.contentDocument.querySelector("img");
        const lanzar = () => { try { marco.contentWindow.focus(); marco.contentWindow.print(); } finally { setTimeout(() => { marco.remove(); URL.revokeObjectURL(url); }, 60000); } };
        if (img.complete) lanzar(); else img.onload = lanzar;
    };
    document.body.appendChild(marco);
}

// Imprimir o guardar en PDF: el navegador solo saca lo marcado con data-imprimir (ver @media print)
function imprimirCalendario(tipo) {
    const d = datosCompartir();
    if (!d) { mostrarToast("No se ha encontrado tu ficha de empleado.", true); return; }
    const anio = tipo === "anio" ? anioVista : fechaCalendario.getFullYear();
    const titulo = tipo === "anio" ? `Año ${anio}` : `${NOMBRES_MESES[fechaCalendario.getMonth()]} ${anio}`;
    const cab = document.getElementById(tipo === "anio" ? "cabImpresionAnio" : "cabImpresion");
    if (cab) {
        const marcasUsadas = new Set(), turnosUsados = new Set();
        const rango = tipo === "anio" ? [0, 11] : [fechaCalendario.getMonth(), fechaCalendario.getMonth()];
        for (let m = rango[0]; m <= rango[1]; m++) {
            const n = new Date(anio, m + 1, 0).getDate();
            for (let dia = 1; dia <= n; dia++) {
                const i = infoTurno(aISO(new Date(anio, m, dia)), d.empleado);
                turnosUsados.add(i.codigo);
                if (i.marca) marcasUsadas.add(i.marca.codigo);
            }
        }
        const partes = [];
        turnosUsados.forEach(c => { if (TURNOS[c]) partes.push(`${c} = ${TURNOS[c].texto}`); });
        marcasUsadas.forEach(c => { if (MARCAS[c]) partes.push(`${c} = ${MARCAS[c].texto}`); });
        cab.replaceChildren(
            el("h2", { text: `${titulo} · ${d.empleado.nombre}` }),
            el("p", { text: (d.puesto ? d.puesto + " · " : "") + partes.join(" · ") })
        );
    }
    document.body.dataset.imprimir = tipo;
    const limpiar = () => { delete document.body.dataset.imprimir; window.removeEventListener("afterprint", limpiar); };
    window.addEventListener("afterprint", limpiar);
    try { window.print(); } finally { if (!window.matchMedia("print").matches && !("onafterprint" in window)) limpiar(); }
}

const ICONO_COMPARTIR = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>';

const ICONOS_ACCION = {
    guardar: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2"/><polyline points="7 11 12 16 17 11"/><line x1="12" y1="4" x2="12" y2="16"/></svg>',
    compartir: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="12" r="3"/><circle cx="18" cy="6" r="3"/><circle cx="18" cy="18" r="3"/><line x1="8.7" y1="10.7" x2="15.3" y2="7.3"/><line x1="8.7" y1="13.3" x2="15.3" y2="16.7"/></svg>',
    imprimir: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 6 3 18 3 18 9"/><path d="M6 18H4a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-2"/><rect x="6" y="14" width="12" height="7"/></svg>'
};
const TEXTO_ACCION = { guardar: "Guardar", compartir: "Compartir", imprimir: "Imprimir" };

// Ventana: título, selector Imagen / PDF, vista previa y tres botones grandes (Guardar · Compartir · Imprimir)
function abrirMenuCompartir(tipo) {
    let formato = "imagen";
    const titulo = tipo === "anio"
        ? `Compartir mi año ${anioVista}`
        : `Compartir ${NOMBRES_MESES[fechaCalendario.getMonth()].toLowerCase()} ${fechaCalendario.getFullYear()}`;

    const previa = el("div", { class: "compartir-previa", "aria-hidden": "true" });
    const pintarPrevia = () => {
        let lienzo = null;
        try { lienzo = lienzoDe(tipo, formato); } catch (e) { console.warn("vista previa:", e); }
        if (lienzo) { previa.replaceChildren(lienzo); }
        else previa.replaceChildren(el("span", { class: "admin-nota", text: "Sin vista previa" }));
    };

    const pestana = (valor, texto) => el("button", {
        type: "button", role: "tab", class: "compartir-formato" + (valor === formato ? " activo" : ""),
        "aria-selected": valor === formato ? "true" : "false", "data-formato": valor, text: texto,
        onclick: (e) => {
            formato = valor;
            selector.querySelectorAll(".compartir-formato").forEach(b => {
                const activo = b.dataset.formato === valor;
                b.classList.toggle("activo", activo);
                b.setAttribute("aria-selected", activo ? "true" : "false");
            });
            botones.querySelectorAll("button").forEach(b => { b.dataset.accion = `${formato}-${b.dataset.a}`; });
            pintarPrevia();
        }
    });
    const selector = el("div", { class: "compartir-formatos", role: "tablist", "aria-label": "Formato" },
        pestana("imagen", "Imagen"), pestana("pdf", "PDF"));

    const botones = el("div", { class: "compartir-acciones" },
        ["guardar", "compartir", "imprimir"].map(a => {
            const b = el("button", {
                type: "button", class: "compartir-accion compartir-" + a, "data-a": a, "data-accion": `${formato}-${a}`,
                onclick: () => accionCompartir(tipo, formato, a)
            });
            b.innerHTML = ICONOS_ACCION[a];
            b.append(el("span", { text: TEXTO_ACCION[a] }));
            return b;
        }));

    const cerrar = el("button", { type: "button", class: "btn-icono compartir-cerrar", "aria-label": "Cerrar", onclick: cerrarModal });
    cerrar.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>';

    const fondo = abrirModal(
        el("div", { class: "compartir-cabecera" }, el("h3", { text: titulo }), cerrar),
        selector, previa, botones
    );
    fondo.classList.add("modal-centrado", "modal-compartir");
    fondo.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrarModal(); });
    pintarPrevia();
}

// Botón pequeño (solo icono) que abre el menú
function botonCompartir(tipo) {
    const b = el("button", { type: "button", class: "btn-icono btn-compartir no-imprimir", "data-compartir": "menu", "aria-label": "Guardar, compartir o imprimir", title: "Guardar, compartir o imprimir", onclick: () => abrirMenuCompartir(tipo) });
    b.innerHTML = ICONO_COMPARTIR;
    return b;
}

function iniciarCompartir() {
    const hueco = document.getElementById("accionesMes");
    if (hueco && !hueco.firstChild) hueco.appendChild(botonCompartir("mes"));
}
