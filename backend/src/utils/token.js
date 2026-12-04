const jwt = require("jsonwebtoken");

// Firma el token de sesion. Lleva la version de sesion del usuario (`sv`): si en la base la version es otra, el token ya
// no vale (cerrar sesion, cambiar o restablecer la contrasena y dar de baja la suben; ver middleware/auth.js).
function firmarToken({ id_usuario, usuario, rol, version_sesion }) {
  return jwt.sign({ id_usuario, usuario, rol, sv: Number(version_sesion) || 0 }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || "8h",
  });
}

module.exports = { firmarToken };
