const jwt = require("jsonwebtoken");
const sesion = require("../utils/sesion");
const { MENSAJE_VENCIDA, MENSAJE_INICIAL } = require("../utils/caducidad");
const log = require("../utils/log");
const { leerCookie } = require("../utils/cookieSesion");

// Valida el token y, ademas, comprueba en la base que el usuario siga existiendo y activo. El rol que se usa en
// `autorizar` es el ACTUAL de la base, no el que quedo escrito en el token al iniciar sesion.
// Si el usuario todavia tiene la contrasena inicial (debe_cambiar_password) o su contrasena vencio, responde 403 con el codigo
// CAMBIO_PASSWORD_OBLIGATORIO en toda ruta salvo la del cambio de contrasena (`autenticarPermitiendoClaveInicial`):
// asi la obligacion la impone el servidor y no depende de que el navegador la respete.
function crearAutenticador({ permitirClaveInicial }) {
  return async function autenticarSesion(req, res, next) {
    const header = req.headers["authorization"];
    // El token viene en `Authorization: Bearer` (scripts y herramientas) o, en el navegador, en la cookie HttpOnly de la sesion.
    const delHeader = header && header.startsWith("Bearer ") ? header.slice(7) : null;
    const token = delHeader || leerCookie(req);
    const porCookie = !delHeader && Boolean(token);

    if (!token) {
      return res.status(401).json({ mensaje: "Token no proporcionado" });
    }

    let payload;
    try {
      payload = jwt.verify(token, process.env.JWT_SECRET);
    } catch (err) {
      return res.status(401).json({ mensaje: "Token invalido o expirado" });
    }
    if (!Number.isInteger(payload.id_usuario)) {
      return res.status(401).json({ mensaje: "Token invalido o expirado" });
    }

    try {
      const actual = await sesion.cargarUsuarioVigente(payload);
      if (!actual || actual.estado !== "Activo") {
        return res.status(401).json({ mensaje: "Sesion no valida: el usuario ya no esta activo" });
      }
      // Sesion revocada: se cerro la sesion, se cambio o restablecio la contrasena o hubo una baja despues de emitir este
      // token. Un token de antes de existir la version (sin `sv`) cuenta como version 0, la de partida.
      if ((payload.sv || 0) !== (actual.version_sesion || 0)) {
        return res.status(401).json({ mensaje: "Sesion cerrada: vuelva a iniciar sesion", codigo: "SESION_REVOCADA" });
      }
      // Sesion (`sid`) cerrada desde Mi cuenta o por "Salir", o que ya paso su limite absoluto (SESION_MAX_HORAS). Un token sin `sid`
      // es de antes de existir las sesiones y vale hasta que venza (8 horas como maximo).
      if (payload.sid && !actual.sesion_vigente) {
        const vencida = Boolean(actual.sesion_vencida);
        return res.status(401).json({
          mensaje: vencida ? "Sesion vencida: vuelva a iniciar sesion" : "Sesion cerrada: vuelva a iniciar sesion",
          codigo: vencida ? "SESION_VENCIDA" : "SESION_REVOCADA",
        });
      }
      // Contrasena provisional o vencida (PASSWORD_MAX_DIAS): en ambos casos solo queda abierta la ruta para cambiarla.
      if ((actual.debe_cambiar_password || actual.password_vencida) && !permitirClaveInicial) {
        const vencida = !actual.debe_cambiar_password;
        return res.status(403).json({
          mensaje: vencida ? MENSAJE_VENCIDA : MENSAJE_INICIAL,
          codigo: "CAMBIO_PASSWORD_OBLIGATORIO",
          motivo: vencida ? "vencida" : "inicial",
        });
      }
      req.usuario = { id_usuario: actual.id_usuario, usuario: actual.usuario, rol: actual.rol };
      req.sesion = { sid: typeof payload.sid === "string" ? payload.sid : null, version_sesion: actual.version_sesion || 0 };
      req.autenticadoPorCookie = porCookie;
      return next();
    } catch (err) {
      log.error("No se pudo verificar la sesion", err);
      return res.status(500).json({ mensaje: "Error al verificar la sesion" });
    }
  };
}

const autenticar = crearAutenticador({ permitirClaveInicial: false });
const autenticarPermitiendoClaveInicial = crearAutenticador({ permitirClaveInicial: true });

function autorizar(...rolesPermitidos) {
  return (req, res, next) => {
    if (!req.usuario || !rolesPermitidos.includes(req.usuario.rol)) {
      return res.status(403).json({ mensaje: "No tiene permisos para esta accion" });
    }
    next();
  };
}

module.exports = { autenticar, autenticarPermitiendoClaveInicial, autorizar };
