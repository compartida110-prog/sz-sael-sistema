const bcrypt = require("bcryptjs");
const pool = require("../config/db");
const { registrarAccion } = require("../utils/bitacora");
const { costoBcrypt } = require("../utils/usuarios");
const { firmarToken } = require("../utils/token");
const { maxIntentosPorUsuario, minutosDeBloqueo } = require("../utils/bloqueo");

// Hash de una clave que nadie conoce. Cuando el usuario no existe o esta inactivo se compara contra este hash,
// para que la respuesta tarde lo mismo que con un usuario real y no se pueda saber por el tiempo cuales existen.
// (Si hay usuarios con hashes de costo 10 de antes, su comparacion es algo mas rapida que esta; los usuarios nuevos usan 12.)
const HASH_FALSO = bcrypt.hashSync("clave-falsa-para-igualar-tiempos", costoBcrypt());

async function login(req, res) {
  const { usuario, password } = req.body;

  if (!usuario || !password) {
    return res.status(400).json({ mensaje: "Usuario y contrasena son obligatorios" });
  }

  // Deben ser texto: un objeto o arreglo en estos campos no puede llegar nunca a la consulta SQL.
  if (typeof usuario !== "string" || typeof password !== "string") {
    return res.status(400).json({ mensaje: "Usuario y contrasena deben ser texto" });
  }
  if (usuario.length > 50 || password.length > 200) {
    return res.status(400).json({ mensaje: "Usuario o contrasena demasiado largos" });
  }

  try {
    const [rows] = await pool.query(
      `SELECT u.id_usuario, u.nombres_apellidos, u.usuario, u.password_hash, u.estado, u.debe_cambiar_password,
              u.version_sesion, u.intentos_fallidos,
              (u.bloqueado_hasta IS NOT NULL AND u.bloqueado_hasta > NOW()) AS bloqueado,
              GREATEST(0, TIMESTAMPDIFF(SECOND, NOW(), u.bloqueado_hasta)) AS segundos_de_bloqueo,
              r.nombre_rol
       FROM usuarios u
       JOIN roles r ON r.id_rol = u.id_rol
       WHERE u.usuario = ? LIMIT 1`,
      [usuario]
    );

    // Misma respuesta (401) y mismo tiempo para: usuario inexistente, usuario inactivo y clave incorrecta.
    // Antes el inactivo respondia 403 "Usuario inactivo" sin pedir clave, lo que delataba que ese usuario existia.
    const user = rows[0];
    const activo = Boolean(user) && user.estado === "Activo";
    const passwordValida = await bcrypt.compare(password, activo ? user.password_hash : HASH_FALSO);

    // Bloqueo temporal de ese usuario: mientras dure, ni la contrasena correcta entra. Se comprueba despues de la clave
    // para que tarde igual y no se cuente como un intento mas (el bloqueo ya esta puesto).
    if (activo && user.bloqueado) {
      const minutos = Math.max(1, Math.ceil(Number(user.segundos_de_bloqueo) / 60));
      return res.status(429).json({
        mensaje: `Usuario bloqueado por demasiados intentos fallidos. Intente de nuevo en ${minutos} minuto${minutos === 1 ? "" : "s"} o pida a un administrador que restablezca su contrasena.`,
        codigo: "USUARIO_BLOQUEADO",
      });
    }

    if (!activo || !passwordValida) {
      // Solo un usuario real y activo acumula intentos. Al llegar al maximo se bloquea y el contador vuelve a 0.
      if (activo) {
        const bloquea = Number(user.intentos_fallidos) + 1 >= maxIntentosPorUsuario();
        await pool.query(
          `UPDATE usuarios
           SET bloqueado_hasta = IF(? , DATE_ADD(NOW(), INTERVAL ? MINUTE), bloqueado_hasta),
               intentos_fallidos = IF(?, 0, intentos_fallidos + 1)
           WHERE id_usuario = ?`,
          [bloquea, minutosDeBloqueo(), bloquea, user.id_usuario]
        );
        if (bloquea) registrarAccion(user.id_usuario, "Usuario bloqueado por intentos fallidos", `usuario:${user.usuario}`);
      }
      return res.status(401).json({ mensaje: "Credenciales invalidas" });
    }

    // Ingreso correcto: se limpia el contador de intentos
    if (Number(user.intentos_fallidos) > 0) {
      await pool.query("UPDATE usuarios SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id_usuario = ?", [user.id_usuario]);
    }

    const token = firmarToken({
      id_usuario: user.id_usuario,
      usuario: user.usuario,
      rol: user.nombre_rol,
      version_sesion: user.version_sesion,
    });

    registrarAccion(user.id_usuario, "Inicio de sesion", `usuario:${user.usuario}`);

    return res.json({
      token,
      usuario: {
        id_usuario: user.id_usuario,
        nombres_apellidos: user.nombres_apellidos,
        usuario: user.usuario,
        rol: user.nombre_rol,
        debe_cambiar_password: Boolean(user.debe_cambiar_password),
      },
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ mensaje: "Error al iniciar sesion" });
  }
}

// POST /api/auth/logout (con sesion, incluso con la contrasena inicial pendiente)
// Cierra la sesion de verdad: sube la version de sesion y el token deja de valer en el servidor, no solo en el navegador.
// Efecto: cierra TODAS las sesiones abiertas de ese usuario (por ejemplo, la de otro equipo).
async function logout(req, res) {
  try {
    await pool.query("UPDATE usuarios SET version_sesion = version_sesion + 1 WHERE id_usuario = ?", [req.usuario.id_usuario]);
    registrarAccion(req.usuario.id_usuario, "Cierre de sesion", `usuario:${req.usuario.usuario}`);
    return res.json({ mensaje: "Sesion cerrada" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ mensaje: "Error al cerrar la sesion" });
  }
}

module.exports = { login, logout };
