// Sesiones renovables (tabla `sesiones`, migracion 010). Cada inicio de sesion crea una fila y el token lleva su identificador (`sid`):
// asi se puede renovar el token, cerrar solo UNA sesion y mostrarle a cada persona sus sesiones abiertas.
// Cambiar o restablecer la contrasena y dar de baja suben usuarios.version_sesion y cierran TODAS (la fila guarda la version con la
// que se abrio, y una fila de otra version ya no vale). El token en si dura JWT_EXPIRES_IN (8 h) y se renueva; la sesion tiene un
// limite absoluto, SESION_MAX_HORAS desde el ingreso, pasado el cual hay que volver a escribir la contrasena.
const crypto = require("node:crypto");
const pool = require("../config/db");

const HORAS_POR_DEFECTO = 72;

function horasMaximas(env = process.env) {
  const horas = Number(String(env.SESION_MAX_HORAS ?? "").trim());
  return Number.isInteger(horas) && horas > 0 ? horas : HORAS_POR_DEFECTO;
}

// Navegador de quien ingresa, recortado y sin caracteres de control (se muestra en Mi cuenta y se guarda tal cual).
function equipoDe(req) {
  // eslint-disable-next-line no-control-regex
  return String(req.headers["user-agent"] || "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 120);
}

// Abre una sesion para el usuario y devuelve su identificador. `version_sesion` es la que tiene el usuario ahora.
async function crearSesion(req, id_usuario, version_sesion) {
  const id = crypto.randomBytes(16).toString("hex");
  await pool.query(
    "INSERT INTO sesiones (id_sesion, id_usuario, version_sesion, expira_en, ip, equipo) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL ? HOUR), ?, ?)",
    [id, id_usuario, Number(version_sesion) || 0, horasMaximas(), String(req.ip || "").slice(0, 45) || null, equipoDe(req) || null]
  );
  // Limpieza barata: al abrir una sesion se borran unas pocas de hace mas de una semana (vencidas o cerradas).
  await pool.query(
    "DELETE FROM sesiones WHERE expira_en < DATE_SUB(NOW(), INTERVAL 7 DAY) OR (revocada = 1 AND ultima_actividad < DATE_SUB(NOW(), INTERVAL 7 DAY)) LIMIT 200"
  );
  return id;
}

const ID_VALIDO = /^[0-9a-f]{32}$/;

module.exports = { crearSesion, horasMaximas, equipoDe, ID_VALIDO, HORAS_POR_DEFECTO };
