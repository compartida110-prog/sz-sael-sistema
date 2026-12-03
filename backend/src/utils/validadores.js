// Validaciones reutilizables para los controladores del backend.

const REGEX_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REGEX_FECHA = /^\d{4}-\d{2}-\d{2}$/;

function esCorreoValido(correo) {
  if (!correo) return true; // el correo es opcional en varios formularios
  return REGEX_CORREO.test(correo);
}

function esNumeroDocumentoValido(tipoCliente, numeroDocumento) {
  if (!numeroDocumento) return false;
  const limpio = String(numeroDocumento).trim();
  if (tipoCliente === "Natural") return /^\d{8}$/.test(limpio);
  if (tipoCliente === "Juridica") return /^\d{11}$/.test(limpio);
  return /^\d{8,11}$/.test(limpio); // fallback si no se especifica el tipo
}

// Fecha real AAAA-MM-DD. Antes solo se comprobaba que Date la pudiera leer, y "2026-02-31" pasaba;
// ahora se compara el dia reconstruido con el escrito, asi que los dias que no existen se rechazan.
function esFechaValida(fecha) {
  if (!fecha || typeof fecha !== "string" || !REGEX_FECHA.test(fecha)) return false;
  const [anio, mes, dia] = fecha.split("-").map(Number);
  const d = new Date(Date.UTC(anio, mes - 1, dia));
  return d.getUTCFullYear() === anio && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

module.exports = { esCorreoValido, esNumeroDocumentoValido, esFechaValida };
