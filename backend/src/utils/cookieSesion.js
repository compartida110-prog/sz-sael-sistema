const jwt = require("jsonwebtoken");

// Sesion en una cookie HttpOnly. El navegador (frontend) NO guarda el token en localStorage: el servidor lo entrega en una cookie que
// el JavaScript de la pagina no puede leer, asi que un fallo de XSS no permite robar la sesion. Los demas clientes (scripts, pruebas,
// herramientas) siguen usando `Authorization: Bearer <token>` y reciben el token en la respuesta, como siempre.
//
// El modo cookie lo pide el navegador con la cabecera `X-Cliente: web` en el login. Esa misma cabecera es la defensa contra CSRF
// (middleware/csrf.js): un formulario o una imagen de otro sitio no puede ponerla, y un fetch de otro origen exige antes el permiso CORS.
// Ademas la cookie es SameSite=Strict y, si la peticion llego por HTTPS, Secure.
const NOMBRE_COOKIE = "sz_sesion";
const CABECERA_CLIENTE = "x-cliente";
const VALOR_CLIENTE = "web";

// La cookie solo viaja hacia la API (no hacia los archivos del frontend).
const RUTA_COOKIE = "/api";

function leerCookie(req, nombre = NOMBRE_COOKIE) {
  const crudo = req.headers && req.headers.cookie;
  if (!crudo) return null;
  for (const par of String(crudo).split(";")) {
    const i = par.indexOf("=");
    if (i < 0 || par.slice(0, i).trim() !== nombre) continue;
    try {
      return decodeURIComponent(par.slice(i + 1).trim()) || null;
    } catch (e) {
      return null;
    }
  }
  return null;
}

function esClienteWeb(req) {
  return String((req.headers && req.headers[CABECERA_CLIENTE]) || "").trim().toLowerCase() === VALOR_CLIENTE;
}

// COOKIE_SECURE=true la exige siempre; false nunca; sin definir (lo normal) es Secure cuando la peticion llego por HTTPS
// (detras de nginx hace falta TRUST_PROXY=1 para que Express vea X-Forwarded-Proto). Asi funciona igual en localhost o en una red
// interna sin HTTPS y queda Secure en un servidor real.
function cookieSegura(req, env = process.env) {
  const v = String(env.COOKIE_SECURE || "").trim().toLowerCase();
  if (v === "true") return true;
  if (v === "false") return false;
  return Boolean(req.secure);
}

function opcionesBase(req) {
  return { httpOnly: true, sameSite: "strict", secure: cookieSegura(req), path: RUTA_COOKIE };
}

// Entrega el token de una sesion nueva o renovada. En modo cookie lo deja en la cookie y la respuesta solo lleva cuando se emitio y cuando
// vence (para que el navegador sepa cuando renovar, sin poder leer el token); en modo token lo devuelve en el cuerpo, como antes.
function entregarSesion(req, res, token, extra, modoCookie) {
  if (!modoCookie) return { token, ...extra };
  const datos = jwt.decode(token) || {};
  const restanteMs = Math.max(0, (datos.exp || 0) * 1000 - Date.now());
  res.cookie(NOMBRE_COOKIE, token, { ...opcionesBase(req), maxAge: restanteMs });
  return { ...extra, emitido_en: datos.iat, expira_en: datos.exp };
}

function limpiarCookie(req, res) {
  if (leerCookie(req)) res.clearCookie(NOMBRE_COOKIE, opcionesBase(req));
}

module.exports = { NOMBRE_COOKIE, CABECERA_CLIENTE, VALOR_CLIENTE, leerCookie, esClienteWeb, cookieSegura, entregarSesion, limpiarCookie };
