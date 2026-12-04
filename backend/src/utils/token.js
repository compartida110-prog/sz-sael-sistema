const jwt = require("jsonwebtoken");

// Firma el token de sesion. Lleva la version de sesion del usuario (`sv`): si en la base la version es otra, el token ya
// no vale (cambiar o restablecer la contrasena y dar de baja la suben; ver middleware/auth.js). Lleva ademas el identificador
// de su sesion (`sid`, tabla sesiones): cerrar una sesion o pasar su limite absoluto lo invalida sin tocar las demas.
function firmarToken({ id_usuario, usuario, rol, version_sesion, sid }) {
  const datos = { id_usuario, usuario, rol, sv: Number(version_sesion) || 0 };
  if (sid) datos.sid = sid;
  return jwt.sign(datos, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || "8h",
  });
}

module.exports = { firmarToken };
