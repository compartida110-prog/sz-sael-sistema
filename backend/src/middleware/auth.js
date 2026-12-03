const jwt = require("jsonwebtoken");
const sesion = require("../utils/sesion");

// Valida el token y, ademas, comprueba en la base que el usuario siga existiendo y activo. El rol que se usa en
// `autorizar` es el ACTUAL de la base, no el que quedo escrito en el token al iniciar sesion.
async function autenticar(req, res, next) {
  const header = req.headers["authorization"];
  const token = header && header.startsWith("Bearer ") ? header.slice(7) : null;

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
    req.usuario = { id_usuario: actual.id_usuario, usuario: actual.usuario, rol: actual.rol };
    return next();
  } catch (err) {
    console.error("No se pudo verificar la sesion:", err.message);
    return res.status(500).json({ mensaje: "Error al verificar la sesion" });
  }
}

function autorizar(...rolesPermitidos) {
  return (req, res, next) => {
    if (!req.usuario || !rolesPermitidos.includes(req.usuario.rol)) {
      return res.status(403).json({ mensaje: "No tiene permisos para esta accion" });
    }
    next();
  };
}

module.exports = { autenticar, autorizar };
