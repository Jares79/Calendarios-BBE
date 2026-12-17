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

function imagenAnio(anio) {
    const d = datosCompartir();
    if (!d) return null;
    const columnas = 4, margen = 50, hueco = 36;
    const anchoMes = 330;
    const ancho = margen * 2 + columnas * anchoMes + (columnas - 1) * hueco;
    const celda = anchoMes / 7;
    const altoMes = celda * 0.5 + 6 * celda;
    const altoTitulo = 46;
    const alto = 190 + 3 * (altoTitulo + altoMes + 30) + 150;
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
    const yLey = 190 + 3 * (altoTitulo + altoMes + 30) + 10;
    dibujarLeyenda(ctx, margen, yLey, ancho - margen * 2, leyenda, 30);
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

// Genera la imagen y la comparte con el menú del móvil (WhatsApp, correo...). Sin menú, la descarga.
async function compartirImagen(tipo) {
    try {
        const anio = tipo === "anio" ? anioVista : fechaCalendario.getFullYear();
        const mes = fechaCalendario.getMonth();
        const lienzo = tipo === "anio" ? imagenAnio(anio) : imagenMes(anio, mes);
        if (!lienzo) { mostrarToast("No se ha encontrado tu ficha de empleado.", true); return; }
        const blob = await lienzoABlob(lienzo);
        if (!blob) throw new Error("sin imagen");
        const nombre = tipo === "anio" ? `Calendario ${anio}.png` : `Calendario ${NOMBRES_MESES[mes]} ${anio}.png`;
        const archivo = new File([blob], nombre, { type: "image/png" });
        if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
            try { await navigator.share({ files: [archivo], title: nombre.replace(".png", "") }); }
            catch (e) { if (e && e.name !== "AbortError") throw e; }
            return;
        }
        descargarBlob(blob, nombre);
        mostrarToast("Imagen descargada. Ya puedes enviarla.");
    } catch (e) {
        console.warn("compartirImagen:", e);
        mostrarToast("No se pudo crear la imagen.", true);
    }
}

// Texto para WhatsApp: mes (un renglón por semana) o año (un renglón por mes)
function textoCalendario(tipo, anio, mes) {
    const d = datosCompartir();
    if (!d) return "";
    const lineas = [];
    const codigo = (iso) => { const i = infoTurno(iso, d.empleado); return i.codigo + (i.marca ? `(${i.marca.codigo})` : ""); };
    if (tipo === "anio") {
        lineas.push(`Mi calendario ${anio} · ${d.empleado.nombre}`);
        for (let m = 0; m < 12; m++) {
            const n = new Date(anio, m + 1, 0).getDate();
            const cs = [];
            for (let dia = 1; dia <= n; dia++) cs.push(codigo(aISO(new Date(anio, m, dia))));
            lineas.push(`${NOMBRES_MESES[m]}: ${cs.join(" ")}`);
        }
    } else {
        lineas.push(`Mi calendario de ${NOMBRES_MESES[mes].toLowerCase()} ${anio} · ${d.empleado.nombre}`);
        const n = new Date(anio, mes + 1, 0).getDate();
        const nombres = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
        for (let dia = 1; dia <= n; dia++) {
            const f = new Date(anio, mes, dia);
            lineas.push(`${nombres[f.getDay()]} ${dia}: ${codigo(aISO(f))}`);
        }
    }
    return lineas.join("\n");
}

function compartirWhatsApp(tipo) {
    const anio = tipo === "anio" ? anioVista : fechaCalendario.getFullYear();
    const texto = textoCalendario(tipo, anio, fechaCalendario.getMonth());
    if (!texto) { mostrarToast("No se ha encontrado tu ficha de empleado.", true); return; }
    window.open("https://wa.me/?text=" + encodeURIComponent(texto), "_blank", "noopener");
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

// Fila de tres botones: Compartir imagen · WhatsApp · Imprimir / PDF
function botonesCompartir(tipo) {
    return el("div", { class: "acciones-compartir no-imprimir" },
        el("button", { type: "button", class: "btn-secundario", "data-compartir": "imagen", text: "Compartir imagen", onclick: () => compartirImagen(tipo) }),
        el("button", { type: "button", class: "btn-secundario", "data-compartir": "whatsapp", text: "WhatsApp", onclick: () => compartirWhatsApp(tipo) }),
        el("button", { type: "button", class: "btn-secundario", "data-compartir": "imprimir", text: "Imprimir / PDF", onclick: () => imprimirCalendario(tipo) })
    );
}

function iniciarCompartir() {
    const hueco = document.getElementById("accionesMes");
    if (hueco && !hueco.firstChild) hueco.appendChild(botonesCompartir("mes"));
}
