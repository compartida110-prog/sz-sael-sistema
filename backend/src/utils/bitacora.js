const pool = require("../config/db");

// Registra una accion en la bitacora de auditoria.
// No lanza error si falla: una falla al auditar no debe interrumpir la operacion principal.
async function registrarAccion(idUsuario, accion, entidadAfectada) {
  try {
    await pool.query(
      "INSERT INTO bitacora (id_usuario, accion, entidad_afectada) VALUES (?, ?, ?)",
      [idUsuario, accion, entidadAfectada || null]
    );
  } catch (err) {
    console.error("No se pudo registrar en bitacora:", err.message);
  }
}

module.exports = { registrarAccion };
