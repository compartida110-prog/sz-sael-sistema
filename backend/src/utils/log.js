const { AsyncLocalStorage } = require("node:async_hooks");

// Registro (log) del servidor. Dos formatos, elegidos con LOG_FORMATO en el .env:
//   texto (por defecto): igual que escribir con console.* (lo que ya se leia en PM2 o en la terminal).
//   json: una linea JSON por evento ({ fecha, nivel, mensaje, error, ...contexto }), lista para que un recolector de logs la lea
//         (PM2, Docker, journald, Loki, CloudWatch...) y se pueda filtrar por nivel, ruta o id de peticion.
// Dentro de una peticion (ver middleware/registroPeticiones.js) cada linea trae su id, metodo y ruta, asi un error 500 se une
// con la peticion que lo causo. Nunca se escriben cuerpos, cabeceras ni parametros de la URL: solo lo que se pasa aqui.
const contexto = new AsyncLocalStorage();

const formatoJson = () => String(process.env.LOG_FORMATO || "").toLowerCase() === "json";

function datosDelError(err) {
  if (err === undefined || err === null) return undefined;
  if (!(err instanceof Error)) return { mensaje: String(err) };
  return { nombre: err.name, mensaje: err.message, ...(err.code ? { codigo: String(err.code) } : {}), pila: err.stack };
}

// nivel: "info" | "warn" | "error". `error` (opcional) es el Error o el motivo; `campos` (opcional) se suma a la linea JSON.
function escribir(nivel, mensaje, error, campos) {
  const metodo = nivel === "info" ? "log" : nivel;
  const ambiente = contexto.getStore();
  if (formatoJson()) {
    const linea = { fecha: new Date().toISOString(), nivel, mensaje, ...(ambiente || {}), ...(campos || {}) };
    const detalle = datosDelError(error);
    if (detalle) linea.error = detalle;
    console[metodo](JSON.stringify(linea));
    return;
  }
  const marca = ambiente && ambiente.id ? ` [${ambiente.id}]` : "";
  if (error === undefined) console[metodo](`${mensaje}${marca}`);
  else console[metodo](`${mensaje}${marca}`, error);
}

const error = (mensaje, err, campos) => escribir("error", mensaje, err, campos);
const warn = (mensaje, err, campos) => escribir("warn", mensaje, err, campos);
const info = (mensaje, campos) => escribir("info", mensaje, undefined, campos);

module.exports = { error, warn, info, contexto, formatoJson };
