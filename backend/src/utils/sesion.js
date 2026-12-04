const pool = require("../config/db");
const { sqlPasswordVencida } = require("./caducidad");

// Datos VIGENTES del usuario de un token: si existe, si sigue activo y cual es su rol AHORA.
// El token (JWT) se firma al iniciar sesion y dura hasta 8 horas; sin esta consulta, un usuario dado de baja
// o con el rol cambiado conservaria sus permisos anteriores hasta que el token venza.
// Va en su propio archivo para que las pruebas puedan simularla sin tocar pool.query (ver test/helpers.js).
async function cargarUsuarioVigente(payload) {
  const [rows] = await pool.query(
    `SELECT u.id_usuario, u.usuario, u.estado, u.debe_cambiar_password, ${sqlPasswordVencida("u")} AS password_vencida,
            u.version_sesion, r.nombre_rol AS rol
     FROM usuarios u
     JOIN roles r ON r.id_rol = u.id_rol
     WHERE u.id_usuario = ? LIMIT 1`,
    [payload.id_usuario]
  );
  return rows[0] || null;
}

module.exports = { cargarUsuarioVigente };
