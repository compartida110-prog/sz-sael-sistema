const pool = require("../config/db");
const log = require("./log");

// Registra una accion en la bitacora de auditoria.
// detalle (opcional): lo que cambio, normalmente { antes: {...}, despues: {...} } de utils/bitacora.diferencias; se guarda como JSON.
// No lanza error si falla: una falla al auditar no debe interrumpir la operacion principal.
async function registrarAccion(idUsuario, accion, entidadAfectada, detalle) {
  try {
    if (detalle && Object.keys(detalle).length > 0) {
      await pool.query(
        "INSERT INTO bitacora (id_usuario, accion, entidad_afectada, detalle) VALUES (?, ?, ?, ?)",
        [idUsuario, accion, entidadAfectada || null, JSON.stringify(detalle)]
      );
      return;
    }
    await pool.query(
      "INSERT INTO bitacora (id_usuario, accion, entidad_afectada) VALUES (?, ?, ?)",
      [idUsuario, accion, entidadAfectada || null]
    );
  } catch (err) {
    log.error("No se pudo registrar en bitacora", err);
  }
}

// Compara el registro de antes con los valores nuevos y devuelve solo lo que cambio: { antes: {campo: valor}, despues: {campo: valor} },
// o null si no cambio nada. Solo mira los campos de la lista (asi nunca se cuela una contrasena ni un dato que no se quiere guardar) y
// solo los que vienen en "despues" (un campo que no se envio no se considero). Vacio, null y undefined cuentan como "sin valor".
function diferencias(antes, despues, campos) {
  const sinValor = (v) => v === undefined || v === null || v === "";
  const out = { antes: {}, despues: {} };
  for (const campo of campos) {
    if (despues[campo] === undefined) continue;
    const a = sinValor(antes[campo]) ? null : antes[campo];
    const d = sinValor(despues[campo]) ? null : despues[campo];
    if (String(a) === String(d)) continue;
    out.antes[campo] = a;
    out.despues[campo] = d;
  }
  return Object.keys(out.despues).length > 0 ? out : null;
}

module.exports = { registrarAccion, diferencias };
