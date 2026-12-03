// Validaciones simples (sin librerias) para body, params y query.
// Cada funcion devuelve un mensaje de error (texto) o null si el valor es correcto, y se combinan con
// primerError(...). Un valor invalido del cliente responde 400 y nunca debe llegar a la consulta SQL.
const { esFechaValida } = require("./validadores");

const MAX_ID = 2147483647; // INT con signo de MySQL

function esObjetoPlano(valor) {
  return valor !== null && typeof valor === "object" && !Array.isArray(valor);
}

// Texto con largo maximo. Rechaza numeros, arreglos y objetos (un objeto en un parametro de mysql2.query()
// se expandiria a "`campo` = valor" dentro del SQL). Un valor vacio solo es valido si no es obligatorio.
function validarTexto(valor, campo, { max, obligatorio = false } = {}) {
  if (valor === undefined || valor === null) return obligatorio ? `${campo} es obligatorio` : null;
  if (typeof valor !== "string") return `${campo} debe ser texto`;
  const limpio = valor.trim();
  if (limpio === "") return obligatorio ? `${campo} es obligatorio` : null;
  if (max !== undefined && limpio.length > max) return `${campo} no puede superar ${max} caracteres`;
  return null;
}

// Convierte a entero un numero o un texto de solo digitos ("12" viene asi de params y de los formularios).
// Devuelve null si no es un entero valido.
function aEntero(valor) {
  if (typeof valor === "number") return Number.isInteger(valor) ? valor : null;
  if (typeof valor === "string" && /^-?\d+$/.test(valor.trim())) return Number(valor.trim());
  return null;
}

function validarEntero(valor, campo, { min = 1, max = MAX_ID, obligatorio = true } = {}) {
  if (valor === undefined || valor === null || valor === "") return obligatorio ? `${campo} es obligatorio` : null;
  const n = aEntero(valor);
  if (n === null) return `${campo} debe ser un numero entero`;
  if (n < min || n > max) return `${campo} debe estar entre ${min} y ${max}`;
  return null;
}

function validarEnum(valor, campo, permitidos, { obligatorio = true } = {}) {
  if (valor === undefined || valor === null || valor === "") return obligatorio ? `${campo} es obligatorio` : null;
  if (typeof valor !== "string" || !permitidos.includes(valor)) {
    return `${campo} debe ser uno de: ${permitidos.join(", ")}`;
  }
  return null;
}

// Fecha real AAAA-MM-DD: rechaza 2026-02-31, 2026-13-01 y cualquier otro formato.
function validarFecha(valor, campo, { obligatorio = true } = {}) {
  if (valor === undefined || valor === null || valor === "") return obligatorio ? `${campo} es obligatorio` : null;
  if (typeof valor !== "string" || !esFechaValida(valor)) return `${campo} debe ser una fecha real con formato AAAA-MM-DD`;
  return null;
}

// Un id de la URL (/clientes/:id). Devuelve { id } o { error }.
function leerIdParam(valor, campo = "id") {
  const error = validarEntero(valor, campo);
  return error ? { error } : { id: aEntero(valor) };
}

function primerError(...errores) {
  return errores.find((e) => e) || null;
}

module.exports = {
  MAX_ID,
  esObjetoPlano,
  validarTexto,
  aEntero,
  validarEntero,
  validarEnum,
  validarFecha,
  leerIdParam,
  primerError,
};
