// api/_lib/turnos-servidor.js
// Calcula el turno de cada día de una persona con EXACTAMENTE el mismo código que usa la app en el navegador
// (js/datos.js y js/turnos.js): se cargan en un contexto aislado de Node, se les pasan los datos leídos de Supabase
// y se llama a infoTurno() día a día. Así los cambios, festivos, intensivas, vacaciones y ediciones a mano salen igual
// que en pantalla, y no hay que mantener dos copias de las reglas.
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const RAIZ = path.join(__dirname, "..", "..");

const FUNCION = `
(function (entradaJson) {
    const e = JSON.parse(entradaJson);
    colectivos = e.colectivos;
    festivos = new Map(e.festivos);
    intensivas = e.intensivas;
    for (const [k, v] of e.excepciones) excepciones.set(k, v);
    for (const [k, v] of e.cubre) excepcionesCubre.set(k, v);
    for (const [k, v] of e.semanas) semanas.set(k, v);
    for (const [k, v] of e.marcasDia) marcasDia.set(k, v);
    const empleado = colectivos.flatMap(c => c.empleados).find(x => x.id === e.empleadoId);
    const salida = [];
    if (empleado) {
        rangoFechas(e.desde, e.hasta).forEach(f => {
            const i = infoTurno(f, empleado);
            if (i.codigo && i.codigo !== "?") salida.push({ fecha: f, codigo: i.codigo, texto: i.texto });
        });
    }
    return JSON.stringify(salida);
})
`;

let guion = null;
function cargarGuion() {
    if (!guion) {
        const datos = fs.readFileSync(path.join(RAIZ, "js", "datos.js"), "utf8");
        const turnos = fs.readFileSync(path.join(RAIZ, "js", "turnos.js"), "utf8");
        guion = new vm.Script(datos + "\n;\n" + turnos + "\n;\n" + FUNCION, { filename: "turnos-servidor.vm" });
    }
    return guion;
}

// entrada: { colectivos (con empleados), festivos: [[fecha, nombre]], intensivas, excepciones: [[clave, codigo]],
//            cubre: [[clave, colectivo]], semanas: [[clave, codigo]], marcasDia: [[clave, codigo]],
//            empleadoId, desde, hasta }
// Devuelve [{ fecha, codigo, texto }]
function calcularTurnos(entrada) {
    const contexto = vm.createContext({});     // sin acceso a nada del servidor (ni require, ni process, ni fetch)
    const funcion = cargarGuion().runInContext(contexto, { timeout: 5000 });
    return JSON.parse(funcion(JSON.stringify(entrada)));
}

module.exports = { calcularTurnos };
