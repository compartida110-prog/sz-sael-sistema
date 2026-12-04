const bcrypt = require("bcryptjs");
const pool = require("../config/db");
const { registrarAccion } = require("../utils/bitacora");
const { errorDePassword, costoBcrypt } = require("../utils/usuarios");
const { esCorreoValido } = require("../utils/validadores");
const { correoHabilitado, configuracionCorreo, urlDeLaApp, enviarEnSegundoPlano } = require("../utils/correo");
const { minutosDeRecuperacion, ESPERA_ENTRE_SOLICITUDES_SEG, hashDeToken, nuevoToken, REGEX_TOKEN } = require("../utils/recuperacion");
const log = require("../utils/log");

const RESPUESTA_GENERICA =
  "Si el correo corresponde a un usuario activo, recibirá en unos minutos un enlace para elegir una nueva contraseña. Revise también la carpeta de correo no deseado.";
const ENLACE_INVALIDO = "El enlace no es válido o ya venció. Pida uno nuevo desde la pantalla de ingreso.";

// GET /api/auth/opciones (publica): que funciones dependen del correo y estan disponibles. Solo dice si el correo esta configurado.
function opciones(req, res) {
  return res.json({ correo: correoHabilitado() });
}

// POST /api/auth/recuperar   { correo }   (publica)
// Responde SIEMPRE lo mismo (exista o no el correo, este el usuario activo o inactivo, o ya se haya pedido hace poco): asi no sirve
// para averiguar quien tiene cuenta. El correo se envia en segundo plano para que el tiempo de respuesta tampoco lo delate.
async function solicitar(req, res) {
  if (!correoHabilitado()) {
    return res.status(503).json({
      mensaje: "La recuperación por correo no está habilitada. Pida a un administrador que restablezca su contraseña.",
      codigo: "CORREO_NO_CONFIGURADO",
    });
  }
  const { correo } = req.body;
  if (typeof correo !== "string" || correo.trim() === "" || correo.length > 120 || !esCorreoValido(correo.trim())) {
    return res.status(400).json({ mensaje: "Escriba el correo electrónico de su usuario" });
  }
  try {
    const [filas] = await pool.query(
      "SELECT id_usuario, nombres_apellidos, usuario, correo FROM usuarios WHERE correo = ? AND estado = 'Activo' LIMIT 1",
      [correo.trim()]
    );
    const persona = filas[0];
    if (persona) {
      const [recientes] = await pool.query(
        "SELECT 1 FROM recuperaciones_password WHERE id_usuario = ? AND creada_en > DATE_SUB(NOW(), INTERVAL ? SECOND) LIMIT 1",
        [persona.id_usuario, ESPERA_ENTRE_SOLICITUDES_SEG]
      );
      if (recientes.length === 0) {
        const { token, hash } = nuevoToken();
        const minutos = minutosDeRecuperacion();
        // El enlace nuevo reemplaza a los anteriores que siguieran sin usar.
        await pool.query("UPDATE recuperaciones_password SET usada = 1 WHERE id_usuario = ? AND usada = 0", [persona.id_usuario]);
        await pool.query(
          "INSERT INTO recuperaciones_password (id_usuario, token_hash, expira_en) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? MINUTE))",
          [persona.id_usuario, hash, minutos]
        );
        // Limpieza barata de lo que ya no sirve (vencido hace mas de una semana).
        await pool.query("DELETE FROM recuperaciones_password WHERE expira_en < DATE_SUB(NOW(), INTERVAL 7 DAY)");
        const { firma } = configuracionCorreo();
        // El codigo va en el fragmento (#): el navegador no lo envia al servidor, asi que no queda en registros de acceso ni en Referer.
        const enlace = `${urlDeLaApp()}/pages/recuperar.html#codigo=${token}`;
        enviarEnSegundoPlano({
          para: persona.correo,
          asunto: "Elija una nueva contraseña",
          texto:
            `Hola ${persona.nombres_apellidos}:\n\n` +
            `Recibimos una solicitud para elegir una nueva contraseña de su usuario "${persona.usuario}" en el sistema de ${firma}.\n\n` +
            `Para elegirla, abra este enlace. Vale ${minutos} minutos y solo se puede usar una vez:\n${enlace}\n\n` +
            `Si usted no lo pidió, ignore este mensaje: su contraseña actual no cambia.\n\n${firma}\n`,
        });
        registrarAccion(persona.id_usuario, "Solicitud de recuperacion de contrasena por correo", `usuario:${persona.usuario}`);
      }
    }
    return res.json({ mensaje: RESPUESTA_GENERICA });
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "No se pudo procesar la solicitud. Intente de nuevo en unos minutos." });
  }
}

// POST /api/auth/restablecer   { codigo, password_nueva }   (publica; el codigo es el del enlace del correo)
// Un enlace sirve una sola vez. Elegir la contrasena por esta via cierra TODAS las sesiones abiertas, levanta cualquier bloqueo por
// intentos fallidos (quien lee ese correo es quien debe poder entrar) y no inicia sesion: la persona ingresa con la clave nueva.
async function restablecer(req, res) {
  const { codigo, password_nueva } = req.body;
  if (typeof codigo !== "string" || !REGEX_TOKEN.test(codigo)) return res.status(400).json({ mensaje: ENLACE_INVALIDO });
  if (typeof password_nueva !== "string" || password_nueva === "") {
    return res.status(400).json({ mensaje: "Escriba la nueva contraseña" });
  }
  try {
    const hash = hashDeToken(codigo);
    const [filas] = await pool.query(
      `SELECT r.id_recuperacion, u.id_usuario, u.usuario, u.nombres_apellidos, u.correo
       FROM recuperaciones_password r
       JOIN usuarios u ON u.id_usuario = r.id_usuario
       WHERE r.token_hash = ? AND r.usada = 0 AND r.expira_en > NOW() AND u.estado = 'Activo'
       LIMIT 1`,
      [hash]
    );
    const fila = filas[0];
    if (!fila) return res.status(400).json({ mensaje: ENLACE_INVALIDO });

    // La clave se valida ANTES de gastar el enlace: un error de escritura no obliga a pedir otro.
    const errorPassword = errorDePassword(password_nueva, { usuario: fila.usuario });
    if (errorPassword) return res.status(400).json({ mensaje: errorPassword });

    // Se "gasta" el enlace de forma atomica: si dos peticiones llegan a la vez, solo una lo consigue.
    const [gastado] = await pool.query("UPDATE recuperaciones_password SET usada = 1 WHERE id_recuperacion = ? AND usada = 0", [fila.id_recuperacion]);
    if (!gastado || gastado.affectedRows !== 1) return res.status(400).json({ mensaje: ENLACE_INVALIDO });

    const nuevoHash = await bcrypt.hash(password_nueva, costoBcrypt());
    await pool.query(
      `UPDATE usuarios
       SET password_hash = ?, debe_cambiar_password = 0, password_cambiada_en = NOW(), version_sesion = version_sesion + 1,
           intentos_fallidos = 0, bloqueado_hasta = NULL
       WHERE id_usuario = ?`,
      [nuevoHash, fila.id_usuario]
    );
    await pool.query("DELETE FROM intentos_login WHERE id_usuario = ?", [fila.id_usuario]);
    await pool.query("UPDATE recuperaciones_password SET usada = 1 WHERE id_usuario = ? AND usada = 0", [fila.id_usuario]);
    registrarAccion(fila.id_usuario, "Contrasena restablecida por correo", `usuario:${fila.usuario}`);

    const { firma } = configuracionCorreo();
    enviarEnSegundoPlano({
      para: fila.correo,
      asunto: "Su contraseña fue cambiada",
      texto:
        `Hola ${fila.nombres_apellidos}:\n\n` +
        `La contraseña de su usuario "${fila.usuario}" se cambió hace un momento y se cerraron las sesiones abiertas.\n\n` +
        `Si no fue usted, avise de inmediato al administrador del sistema.\n\n${firma}\n`,
    });
    return res.json({ mensaje: "Contraseña actualizada. Ya puede iniciar sesión con la nueva." });
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "No se pudo cambiar la contraseña. Intente de nuevo." });
  }
}

module.exports = { opciones, solicitar, restablecer, RESPUESTA_GENERICA, ENLACE_INVALIDO };
