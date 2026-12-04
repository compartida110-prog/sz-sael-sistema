const { origenesPermitidos } = require("../config/cors");
const { leerCookie, esClienteWeb } = require("../utils/cookieSesion");

const METODOS_SEGUROS = new Set(["GET", "HEAD", "OPTIONS"]);

// Un origen es aceptable si es uno de los listados en CORS_ORIGIN o es el mismo sitio que sirve la API (nginx con el frontend y /api
// en el mismo dominio: el Origin coincide con la cabecera Host).
function origenAceptado(origen, req) {
  if (origenesPermitidos().includes(origen)) return true;
  try {
    return new URL(origen).host === req.headers.host;
  } catch (e) {
    return false;
  }
}

// Proteccion contra CSRF para la sesion en cookie. Solo actua cuando la peticion cambia datos, viaja con la cookie de sesion y no trae
// `Authorization` (con una cabecera Authorization no hay autoridad "ambiente": otro sitio no puede poner esa cabecera):
//   1. exige la cabecera `X-Cliente: web`, que un formulario o una imagen de otro sitio no pueden enviar, y
//   2. si el navegador manda `Origin`, debe ser de un sitio permitido.
// La cookie es ademas SameSite=Strict: estas dos comprobaciones son la segunda barrera.
function protegerContraCsrf(req, res, next) {
  if (METODOS_SEGUROS.has(req.method) || req.headers.authorization || !leerCookie(req)) return next();
  if (!esClienteWeb(req)) {
    return res.status(403).json({ mensaje: "Peticion no permitida", codigo: "CSRF" });
  }
  const origen = req.headers.origin;
  if (origen && !origenAceptado(origen, req)) {
    return res.status(403).json({ mensaje: "Origen no permitido", codigo: "CSRF" });
  }
  return next();
}

module.exports = { protegerContraCsrf, origenAceptado };
