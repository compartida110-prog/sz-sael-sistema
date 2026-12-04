const bcrypt = require("bcryptjs");
const pool = require("../config/db");
const { registrarAccion } = require("../utils/bitacora");
const { costoBcrypt } = require("../utils/usuarios");
const { firmarToken } = require("../utils/token");
const { entregarSesion, esClienteWeb, limpiarCookie } = require("../utils/cookieSesion");
const { crearSesion, ID_VALIDO } = require("../utils/sesiones");
const { sqlPasswordVencida } = require("../utils/caducidad");
const { maxIntentosPorUsuario, maxIntentosTotales, minutosDeBloqueo } = require("../utils/bloqueo");
const { correoHabilitado, configuracionCorreo, enviarEnSegundoPlano } = require("../utils/correo");
const log = require("../utils/log");

// Hash de una clave que nadie conoce. Cuando el usuario no existe o esta inactivo se compara contra este hash,
// para que la respuesta tarde lo mismo que con un usuario real y no se pueda saber por el tiempo cuales existen.
// (Si hay usuarios con hashes de costo 10 de antes, su comparacion es algo mas rapida que esta; los usuarios nuevos usan 12.)
const HASH_FALSO = bcrypt.hashSync("clave-falsa-para-igualar-tiempos", costoBcrypt());

// Si el correo esta configurado, avisa a la persona que su usuario se bloqueo (quien lo ataca desde muchas direcciones no podria
// dejarla fuera sin que se entere) y le dice como desbloquearlo sin esperar: elegir una contrasena nueva desde el enlace del correo.
function avisarBloqueo(user) {
  if (!user.correo || !correoHabilitado()) return;
  const { firma } = configuracionCorreo();
  enviarEnSegundoPlano({
    para: user.correo,
    asunto: "Su usuario fue bloqueado temporalmente",
    texto:
      `Hola ${user.nombres_apellidos}:

` +
      `Su usuario "${user.usuario}" se bloqueó ${minutosDeBloqueo()} minutos porque se escribió una contraseña incorrecta muchas veces seguidas.

` +
      `Si fue usted, espere y vuelva a intentarlo. Si no fue usted, alguien está probando contraseñas de su usuario: en la pantalla de ingreso ` +
      `pulse "¿Olvidó su contraseña?" para elegir una nueva y desbloquearlo, y avise al administrador.

${firma}
`,
  });
}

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
    // Las contrasenas incorrectas se cuentan por usuario y por equipo (direccion IP): el bloqueo de una pareja no afecta al mismo
    // usuario desde otra direccion. Un intento de mas de un dia atras ya no cuenta.
    const ip = String(req.ip || "desconocida").slice(0, 45);
    const [rows] = await pool.query(
      `SELECT u.id_usuario, u.nombres_apellidos, u.correo, u.usuario, u.password_hash, u.estado, u.debe_cambiar_password, ${sqlPasswordVencida("u")} AS password_vencida,
              u.version_sesion, u.intentos_fallidos,
              (u.bloqueado_hasta IS NOT NULL AND u.bloqueado_hasta > NOW()) AS bloqueado,
              GREATEST(0, TIMESTAMPDIFF(SECOND, NOW(), u.bloqueado_hasta)) AS segundos_de_bloqueo,
              (il.id_usuario IS NOT NULL) AS ip_registrada,
              IF(il.ultimo_intento > DATE_SUB(NOW(), INTERVAL 1 DAY), il.intentos, 0) AS ip_intentos,
              (il.bloqueado_hasta IS NOT NULL AND il.bloqueado_hasta > NOW()) AS ip_bloqueado,
              GREATEST(0, TIMESTAMPDIFF(SECOND, NOW(), il.bloqueado_hasta)) AS ip_segundos_de_bloqueo,
              r.nombre_rol
       FROM usuarios u
       JOIN roles r ON r.id_rol = u.id_rol
       LEFT JOIN intentos_login il ON il.id_usuario = u.id_usuario AND il.ip = ?
       WHERE u.usuario = ? LIMIT 1`,
      [ip, usuario]
    );

    // Misma respuesta (401) y mismo tiempo para: usuario inexistente, usuario inactivo y clave incorrecta.
    // Antes el inactivo respondia 403 "Usuario inactivo" sin pedir clave, lo que delataba que ese usuario existia.
    const user = rows[0];
    const activo = Boolean(user) && user.estado === "Activo";
    const passwordValida = await bcrypt.compare(password, activo ? user.password_hash : HASH_FALSO);

    // Bloqueo temporal: mientras dure, ni la contrasena correcta entra. Se comprueba despues de la clave para que tarde igual y
    // no se cuente como un intento mas (el bloqueo ya esta puesto). Puede ser de todo el usuario (tope contra ataques repartidos)
    // o solo de esta direccion; en el segundo caso el mensaje lo dice, porque desde otro equipo si podria ingresar.
    if (activo && (user.bloqueado || user.ip_bloqueado)) {
      const segundos = user.bloqueado ? Number(user.segundos_de_bloqueo) : Number(user.ip_segundos_de_bloqueo);
      const minutos = Math.max(1, Math.ceil(segundos / 60));
      const espera = `en ${minutos} minuto${minutos === 1 ? "" : "s"}`;
      return res.status(429).json({
        mensaje: user.bloqueado
          ? `Usuario bloqueado por demasiados intentos fallidos. Intente de nuevo ${espera} o pida a un administrador que restablezca su contrasena.`
          : `Demasiados intentos fallidos desde este equipo. Intente de nuevo ${espera}.`,
        codigo: "USUARIO_BLOQUEADO",
      });
    }

    if (!activo || !passwordValida) {
      // Solo un usuario real y activo acumula intentos. Al llegar al maximo se bloquea y el contador vuelve a 0.
      if (activo) {
        // Contador de todo el usuario (desde cualquier direccion): el tope alto.
        const bloquea = Number(user.intentos_fallidos) + 1 >= maxIntentosTotales();
        await pool.query(
          `UPDATE usuarios
           SET bloqueado_hasta = IF(? , DATE_ADD(NOW(), INTERVAL ? MINUTE), bloqueado_hasta),
               intentos_fallidos = IF(?, 0, intentos_fallidos + 1)
           WHERE id_usuario = ?`,
          [bloquea, minutosDeBloqueo(), bloquea, user.id_usuario]
        );
        if (bloquea) {
          registrarAccion(user.id_usuario, "Usuario bloqueado por intentos fallidos", `usuario:${user.usuario}`);
          avisarBloqueo(user);
        }

        // Contador de esta pareja usuario + direccion: el que se alcanza primero.
        const bloqueaIp = Number(user.ip_intentos || 0) + 1 >= maxIntentosPorUsuario();
        await pool.query(
          `INSERT INTO intentos_login (id_usuario, ip, intentos, bloqueado_hasta)
           VALUES (?, ?, ?, IF(?, DATE_ADD(NOW(), INTERVAL ? MINUTE), NULL))
           ON DUPLICATE KEY UPDATE
             bloqueado_hasta = IF(?, DATE_ADD(NOW(), INTERVAL ? MINUTE), bloqueado_hasta),
             intentos = IF(?, 0, IF(ultimo_intento > DATE_SUB(NOW(), INTERVAL 1 DAY), intentos, 0) + 1),
             ultimo_intento = NOW()`,
          [user.id_usuario, ip, bloqueaIp ? 0 : 1, bloqueaIp, minutosDeBloqueo(), bloqueaIp, minutosDeBloqueo(), bloqueaIp]
        );
        if (bloqueaIp) registrarAccion(user.id_usuario, "Usuario bloqueado desde un equipo por intentos fallidos", `usuario:${user.usuario}`);
        // Limpieza barata: al aparecer una direccion nueva se borran los registros de hace mas de una semana.
        if (!user.ip_registrada) {
          await pool.query("DELETE FROM intentos_login WHERE ultimo_intento < DATE_SUB(NOW(), INTERVAL 7 DAY) AND (bloqueado_hasta IS NULL OR bloqueado_hasta < NOW())");
        }
      }
      return res.status(401).json({ mensaje: "Credenciales invalidas" });
    }

    // Ingreso correcto: se limpian los contadores de intentos (el del usuario y el de esta direccion)
    if (Number(user.intentos_fallidos) > 0) {
      await pool.query("UPDATE usuarios SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id_usuario = ?", [user.id_usuario]);
    }
    if (user.ip_registrada) {
      await pool.query("DELETE FROM intentos_login WHERE id_usuario = ? AND ip = ?", [user.id_usuario, ip]);
    }

    const sid = await crearSesion(req, user.id_usuario, user.version_sesion);
    const token = firmarToken({
      id_usuario: user.id_usuario,
      usuario: user.usuario,
      rol: user.nombre_rol,
      version_sesion: user.version_sesion,
      sid,
    });

    registrarAccion(user.id_usuario, "Inicio de sesion", `usuario:${user.usuario}`);

    // El navegador (X-Cliente: web) recibe la sesion en una cookie HttpOnly y no el token; los demas clientes, el token en el cuerpo.
    return res.json(
      entregarSesion(
        req,
        res,
        token,
        {
          usuario: {
            id_usuario: user.id_usuario,
            nombres_apellidos: user.nombres_apellidos,
            usuario: user.usuario,
            rol: user.nombre_rol,
            // Una contrasena vencida se trata como la provisional: lo primero es elegir otra.
            debe_cambiar_password: Boolean(user.debe_cambiar_password) || Boolean(user.password_vencida),
            password_vencida: Boolean(user.password_vencida) && !user.debe_cambiar_password,
          },
        },
        esClienteWeb(req)
      )
    );
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al iniciar sesion" });
  }
}

// POST /api/auth/logout (con sesion, incluso con la contrasena inicial pendiente)
// Cierra la sesion de verdad en el servidor, no solo en el navegador: marca la sesion como cerrada y su token deja de valer.
// Efecto: cierra SOLO esta sesion; las de otros equipos siguen abiertas (se cierran desde Mi cuenta, o cambiando la contrasena).
// Un token de antes de existir las sesiones (sin `sid`) no tiene fila propia: se cierran todas las de la persona, como antes.
async function logout(req, res) {
  try {
    if (req.sesion && req.sesion.sid) {
      await pool.query("UPDATE sesiones SET revocada = 1 WHERE id_sesion = ? AND id_usuario = ?", [req.sesion.sid, req.usuario.id_usuario]);
    } else {
      await pool.query("UPDATE usuarios SET version_sesion = version_sesion + 1 WHERE id_usuario = ?", [req.usuario.id_usuario]);
    }
    registrarAccion(req.usuario.id_usuario, "Cierre de sesion", `usuario:${req.usuario.usuario}`);
    limpiarCookie(req, res);
    return res.json({ mensaje: "Sesion cerrada" });
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al cerrar la sesion" });
  }
}

// POST /api/auth/renovar (con sesion, incluso con la contrasena inicial pendiente)
// Entrega un token nuevo para la MISMA sesion sin pedir la contrasena. La sesion tiene un limite absoluto (SESION_MAX_HORAS desde
// el ingreso): pasado ese limite la peticion ya no llega aqui (401 SESION_VENCIDA) y hay que volver a ingresar.
// Un token de antes de existir las sesiones (sin `sid`) se cambia por uno con sesion propia.
async function renovar(req, res) {
  try {
    let sid = req.sesion.sid;
    if (sid) {
      await pool.query("UPDATE sesiones SET ultima_actividad = NOW() WHERE id_sesion = ? AND id_usuario = ?", [sid, req.usuario.id_usuario]);
    } else {
      sid = await crearSesion(req, req.usuario.id_usuario, req.sesion.version_sesion);
    }
    const token = firmarToken({
      id_usuario: req.usuario.id_usuario,
      usuario: req.usuario.usuario,
      rol: req.usuario.rol,
      version_sesion: req.sesion.version_sesion,
      sid,
    });
    // Una sesion que llego por cookie se renueva por cookie: el token nunca pasa por el JavaScript de la pagina.
    return res.json(entregarSesion(req, res, token, {}, req.autenticadoPorCookie));
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al renovar la sesion" });
  }
}

// GET /api/auth/sesiones: las sesiones abiertas de quien pregunta (nunca las de otra persona), la mas reciente primero.
async function listarSesiones(req, res) {
  try {
    const [filas] = await pool.query(
      `SELECT s.id_sesion, s.creada_en, s.ultima_actividad, s.expira_en, s.ip, s.equipo
       FROM sesiones s
       JOIN usuarios u ON u.id_usuario = s.id_usuario AND u.version_sesion = s.version_sesion
       WHERE s.id_usuario = ? AND s.revocada = 0 AND s.expira_en > NOW()
       ORDER BY s.ultima_actividad DESC
       LIMIT 50`,
      [req.usuario.id_usuario]
    );
    return res.json(filas.map((f) => ({ ...f, actual: f.id_sesion === req.sesion.sid })));
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al listar las sesiones" });
  }
}

// DELETE /api/auth/sesiones/:id: cierra UNA sesion de quien pregunta (por ejemplo, la de un equipo que dejo abierto).
// Solo las propias: una sesion ajena responde 404 igual que una que no existe.
async function cerrarSesion(req, res) {
  const id = String(req.params.id || "");
  if (!ID_VALIDO.test(id)) return res.status(400).json({ mensaje: "Identificador de sesion invalido" });
  try {
    const [r] = await pool.query("UPDATE sesiones SET revocada = 1 WHERE id_sesion = ? AND id_usuario = ? AND revocada = 0", [id, req.usuario.id_usuario]);
    if (!r.affectedRows) return res.status(404).json({ mensaje: "Sesion no encontrada" });
    registrarAccion(req.usuario.id_usuario, "Cierre de una sesion", `usuario:${req.usuario.usuario}`);
    return res.json({ mensaje: "Sesion cerrada" });
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al cerrar la sesion" });
  }
}

// DELETE /api/auth/sesiones: cierra todas las sesiones de quien pregunta MENOS la actual (por ejemplo, si no recuerda donde ingreso).
async function cerrarOtrasSesiones(req, res) {
  try {
    const [r] = await pool.query("UPDATE sesiones SET revocada = 1 WHERE id_usuario = ? AND revocada = 0 AND id_sesion <> ?", [
      req.usuario.id_usuario,
      req.sesion.sid || "",
    ]);
    registrarAccion(req.usuario.id_usuario, "Cierre de las demas sesiones", `usuario:${req.usuario.usuario}`);
    return res.json({ mensaje: "Sesiones cerradas", cerradas: r.affectedRows || 0 });
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al cerrar las sesiones" });
  }
}

module.exports = { login, logout, renovar, listarSesiones, cerrarSesion, cerrarOtrasSesiones };
