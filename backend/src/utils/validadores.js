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

function esFechaValida(fecha) {
  if (!fecha || !REGEX_FECHA.test(fecha)) return false;
  const d = new Date(`${fecha}T00:00:00`);
  return !Number.isNaN(d.getTime());
}

module.exports = { esCorreoValido, esNumeroDocumentoValido, esFechaValida };
