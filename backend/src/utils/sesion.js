const pool = require("../config/db");
const { sqlPasswordVencida } = require("./caducidad");

// Datos VIGENTES del usuario de un token: si existe, si sigue activo, cual es su rol AHORA y si su sesion (`sid`) sigue abierta.
// El token (JWT) se firma al iniciar sesion y dura hasta 8 horas; sin esta consulta, un usuario dado de baja
// o con el rol cambiado conservaria sus permisos anteriores hasta que el token venza.
// Va en su propio archivo para que las pruebas puedan simularla sin tocar pool.query (ver test/helpers.js).
// La sesion vale si existe, es de este usuario, no se cerro, se abrio con la version de sesion actual y no paso su limite.
async function cargarUsuarioVigente(payload) {
  const [rows] = await pool.query(
    `SELECT u.id_usuario, u.usuario, u.estado, u.debe_cambiar_password, ${sqlPasswordVencida("u")} AS password_vencida,
            u.version_sesion, r.nombre_rol AS rol,
            (s.id_sesion IS NOT NULL AND s.revocada = 0 AND s.version_sesion = u.version_sesion AND s.expira_en > NOW()) AS sesion_vigente,
            (s.id_sesion IS NOT NULL AND s.expira_en <= NOW()) AS sesion_vencida
     FROM usuarios u
     JOIN roles r ON r.id_rol = u.id_rol
     LEFT JOIN sesiones s ON s.id_sesion = ? AND s.id_usuario = u.id_usuario
     WHERE u.id_usuario = ? LIMIT 1`,
    [typeof payload.sid === "string" ? payload.sid : "", payload.id_usuario]
  );
  return rows[0] || null;
}

module.exports = { cargarUsuarioVigente };
