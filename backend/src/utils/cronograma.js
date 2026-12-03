// Logica pura del cronograma de obligaciones por ultimo digito del RUC (sin base de datos, facil de probar).
const { esFechaValida } = require("./validadores");

const REGEX_PERIODO = /^(\d{4})-(\d{2})$/;

// "2026-11" -> { anio: 2026, mes: 11, inicio: "2026-11-01", etiqueta: "11/2026" }. null si no es un mes real (2000 a 2100).
function leerPeriodo(valor) {
  if (typeof valor !== "string") return null;
  const m = REGEX_PERIODO.exec(valor.trim());
  if (!m) return null;
  const anio = Number(m[1]);
  const mes = Number(m[2]);
  if (anio < 2000 || anio > 2100 || mes < 1 || mes > 12) return null;
  return { anio, mes, inicio: `${m[1]}-${m[2]}-01`, etiqueta: `${m[2]}/${m[1]}` };
}

function validarPeriodo(valor, campo = "periodo", { obligatorio = true } = {}) {
  if (valor === undefined || valor === null || valor === "") return obligatorio ? `${campo} es obligatorio` : null;
  return leerPeriodo(valor) ? null : `${campo} debe ser un mes real con formato AAAA-MM`;
}

// Ultimo digito del RUC como numero (0 a 9). El RUC tiene 11 digitos; cualquier otro valor no tiene cronograma.
function ultimoDigitoRuc(numeroDocumento) {
  const limpio = String(numeroDocumento ?? "").trim();
  return /^\d{11}$/.test(limpio) ? Number(limpio[10]) : null;
}

// Valida el cuerpo `fechas` de la carga: un objeto { "0": "2026-12-15", "1": "2026-12-16", ... }.
// Devuelve { error } o { filas: [[digito, "AAAA-MM-DD"], ...] } ordenado por digito.
function normalizarFechas(fechas, inicioPeriodo) {
  if (fechas === null || typeof fechas !== "object" || Array.isArray(fechas)) {
    return { error: "fechas debe ser un objeto con el ultimo digito del RUC como clave y la fecha como valor" };
  }
  const claves = Object.keys(fechas);
  if (claves.length === 0) return { error: "Indique al menos una fecha" };
  const filas = [];
  for (const clave of claves) {
    if (!/^[0-9]$/.test(clave)) return { error: `El ultimo digito del RUC debe estar entre 0 y 9 (se recibio "${clave}")` };
    const fecha = fechas[clave];
    if (typeof fecha !== "string" || !esFechaValida(fecha)) {
      return { error: `La fecha del digito ${clave} debe ser una fecha real con formato AAAA-MM-DD` };
    }
    if (inicioPeriodo && fecha < inicioPeriodo) {
      return { error: `La fecha del digito ${clave} no puede ser anterior al inicio del periodo (${inicioPeriodo})` };
    }
    filas.push([Number(clave), fecha]);
  }
  return { filas: filas.sort((a, b) => a[0] - b[0]) };
}

function observacionGenerada(periodo, digito) {
  return `Periodo ${periodo.etiqueta} (cronograma), RUC termina en ${digito}`;
}

module.exports = { leerPeriodo, validarPeriodo, ultimoDigitoRuc, normalizarFechas, observacionGenerada };
