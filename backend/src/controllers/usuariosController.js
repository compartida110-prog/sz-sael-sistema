const bcrypt = require("bcryptjs");
const pool = require("../config/db");
const { esCorreoValido } = require("../utils/validadores");
const { validarTexto, validarEnum, leerIdParam, primerError } = require("../utils/validaciones");
const { registrarAccion, diferencias } = require("../utils/bitacora");
const { leerPaginacion, respuestaPaginada, leerOrden } = require("../utils/paginacion");
const { crearUsuario, errorDePassword, ROLES_VALIDOS, costoBcrypt } = require("../utils/usuarios");
const { firmarToken } = require("../utils/token");
const { entregarSesion } = require("../utils/cookieSesion");
const { crearSesion } = require("../utils/sesiones");
const log = require("../utils/log");

// Largos maximos = columnas de docs/modelo_base_datos.sql (tabla usuarios)
const MAX = { nombres_apellidos: 150, correo: 120, usuario: 50 };
const ESTADOS_USUARIO = ["Activo", "Inactivo"];
// Nombre de usuario: letras, numeros, punto, guion y guion bajo (sin espacios), de 3 a 50 caracteres.
const REGEX_USUARIO = /^[A-Za-z0-9._-]{3,50}$/;

// Ordenes permitidos (?orden=). Todos terminan en id_usuario para que la paginacion sea estable.
const ORDENES_USUARIOS = {
  "nombre-asc": "u.nombres_apellidos ASC, u.id_usuario ASC",
  "nombre-desc": "u.nombres_apellidos DESC, u.id_usuario DESC",
  "usuario-asc": "u.usuario ASC, u.id_usuario ASC",
  "usuario-desc": "u.usuario DESC, u.id_usuario DESC",
  reciente: "u.fecha_creacion DESC, u.id_usuario DESC",
};

const aPublico = (u) => ({ ...u, debe_cambiar_password: Boolean(u.debe_cambiar_password), bloqueado: Boolean(u.bloqueado) });

// GET /api/usuarios?buscar=&estado=&rol=&orden=&pagina=&limite=   (solo Administrador)
// Nunca devuelve password_hash.
async function listarUsuarios(req, res) {
  const { buscar, estado, rol, orden } = req.query;
  const paginacion = leerPaginacion(req.query);
  const ordenLeido = leerOrden(orden, ORDENES_USUARIOS, { porDefecto: "nombre-asc" });
  const error = primerError(
    validarTexto(buscar, "buscar", { max: 100 }),
    validarEnum(estado, "estado", ESTADOS_USUARIO, { obligatorio: false }),
    validarEnum(rol, "rol", ROLES_VALIDOS, { obligatorio: false }),
    paginacion.error,
    ordenLeido.error
  );
  if (error) return res.status(400).json({ mensaje: error });
  try {
    const condiciones = [];
    const params = [];
    if (buscar && buscar.trim()) {
      condiciones.push("(u.nombres_apellidos LIKE ? OR u.usuario LIKE ? OR u.correo LIKE ?)");
      params.push(`%${buscar.trim()}%`, `%${buscar.trim()}%`, `%${buscar.trim()}%`);
    }
    if (estado) {
      condiciones.push("u.estado = ?");
      params.push(estado);
    }
    if (rol) {
      condiciones.push("r.nombre_rol = ?");
      params.push(rol);
    }
    const desde = ` FROM usuarios u JOIN roles r ON r.id_rol = u.id_rol${condiciones.length ? " WHERE " + condiciones.join(" AND ") : ""}`;
    const columnas = `SELECT u.id_usuario, u.nombres_apellidos, u.correo, u.usuario, r.nombre_rol AS rol, u.estado,
                      u.debe_cambiar_password, (u.bloqueado_hasta IS NOT NULL AND u.bloqueado_hasta > NOW()) AS bloqueado, u.fecha_creacion`;
    const ordenar = ` ORDER BY ${ordenLeido.clausula}`;

    if (!paginacion.paginar) {
      const [rows] = await pool.query(columnas + desde + ordenar, params);
      return res.json(rows.map(aPublico));
    }
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total${desde}`, params);
    const [rows] = await pool.query(`${columnas}${desde}${ordenar} LIMIT ? OFFSET ?`, [...params, paginacion.limite, paginacion.desplazamiento]);
    return res.json(respuestaPaginada(rows.map(aPublico), total, paginacion));
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al listar usuarios" });
  }
}

// POST /api/usuarios   { nombres_apellidos, correo, usuario, rol, password }   (solo Administrador)
// La contrasena es provisional: el usuario debera elegir la suya al primer ingreso.
async function crearUsuarioNuevo(req, res) {
  const { nombres_apellidos, correo, usuario, rol, password } = req.body;
  const error = primerError(
    validarTexto(nombres_apellidos, "nombres_apellidos", { max: MAX.nombres_apellidos, obligatorio: true }),
    validarTexto(correo, "correo", { max: MAX.correo, obligatorio: true }),
    validarTexto(usuario, "usuario", { max: MAX.usuario, obligatorio: true }),
    validarEnum(rol, "rol", ROLES_VALIDOS),
    typeof password === "string" || password === undefined || password === null ? null : "password debe ser texto"
  );
  if (error) return res.status(400).json({ mensaje: error });
  const nombre = nombres_apellidos.trim();
  const correoLimpio = correo.trim();
  const usuarioLimpio = usuario.trim();
  if (!esCorreoValido(correoLimpio)) return res.status(400).json({ mensaje: "El correo no tiene un formato valido" });
  if (!REGEX_USUARIO.test(usuarioLimpio)) {
    return res.status(400).json({ mensaje: "El usuario debe tener de 3 a 50 caracteres: letras, numeros, punto, guion o guion bajo" });
  }
  const errorPassword = errorDePassword(password, { usuario: usuarioLimpio });
  if (errorPassword) return res.status(400).json({ mensaje: errorPassword });

  try {
    const { id_usuario } = await crearUsuario(pool, {
      nombres_apellidos: nombre,
      correo: correoLimpio,
      usuario: usuarioLimpio,
      password,
      rol,
      debeCambiarPassword: true,
    });
    registrarAccion(req.usuario.id_usuario, "Usuario creado", `usuario:${usuarioLimpio} rol:${rol}`, {
      datos: { nombres_apellidos: nombre, correo: correoLimpio, rol },
    });
    return res.status(201).json({ id_usuario, mensaje: "Usuario creado. Debera elegir su propia contrasena al ingresar." });
  } catch (err) {
    if (err.duplicado) return res.status(409).json({ mensaje: err.message });
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al crear el usuario" });
  }
}

async function buscarUsuario(id) {
  const [rows] = await pool.query(
    `SELECT u.id_usuario, u.usuario, u.nombres_apellidos, u.correo, u.estado, r.nombre_rol AS rol
     FROM usuarios u JOIN roles r ON r.id_rol = u.id_rol
     WHERE u.id_usuario = ? LIMIT 1`,
    [id]
  );
  return rows[0] || null;
}

// PATCH /api/usuarios/:id   { nombres_apellidos?, correo?, rol?, estado? }   (solo Administrador)
// Un administrador no puede quitarse a si mismo el rol ni darse de baja: como el sistema siempre exige un
// administrador activo para entrar a esta pantalla, esa regla basta para que nunca quede el sistema sin uno.
async function actualizarUsuario(req, res) {
  const { id, error: errorId } = leerIdParam(req.params.id);
  if (errorId) return res.status(400).json({ mensaje: errorId });
  const { nombres_apellidos, correo, rol, estado } = req.body;
  const error = primerError(
    validarTexto(nombres_apellidos, "nombres_apellidos", { max: MAX.nombres_apellidos }),
    validarTexto(correo, "correo", { max: MAX.correo }),
    validarEnum(rol, "rol", ROLES_VALIDOS, { obligatorio: false }),
    validarEnum(estado, "estado", ESTADOS_USUARIO, { obligatorio: false })
  );
  if (error) return res.status(400).json({ mensaje: error });
  const hayNombre = nombres_apellidos !== undefined && nombres_apellidos !== null && String(nombres_apellidos).trim() !== "";
  const hayCorreo = correo !== undefined && correo !== null && String(correo).trim() !== "";
  const hayRol = rol !== undefined && rol !== null && rol !== "";
  const hayEstado = estado !== undefined && estado !== null && estado !== "";
  if (!hayNombre && !hayCorreo && !hayRol && !hayEstado) {
    return res.status(400).json({ mensaje: "Indique al menos un dato por cambiar: nombres_apellidos, correo, rol o estado" });
  }
  if (hayCorreo && !esCorreoValido(correo.trim())) return res.status(400).json({ mensaje: "El correo no tiene un formato valido" });

  const esYoMismo = id === req.usuario.id_usuario;
  if (esYoMismo && ((hayRol && rol !== "Administrador") || (hayEstado && estado === "Inactivo"))) {
    return res.status(400).json({ mensaje: "No puede quitarse su propio rol de Administrador ni darse de baja. Pidalo a otro administrador." });
  }

  try {
    const actual = await buscarUsuario(id);
    if (!actual) return res.status(404).json({ mensaje: "Usuario no encontrado" });

    const sets = [];
    const params = [];
    if (hayNombre) { sets.push("nombres_apellidos = ?"); params.push(nombres_apellidos.trim()); }
    if (hayCorreo) { sets.push("correo = ?"); params.push(correo.trim()); }
    if (hayRol) { sets.push("id_rol = (SELECT id_rol FROM roles WHERE nombre_rol = ?)"); params.push(rol); }
    if (hayEstado) { sets.push("estado = ?"); params.push(estado); }
    // Una baja tambien revoca las sesiones abiertas: si no, al reactivar al usuario volverian a valer los tokens de antes.
    if (hayEstado && estado === "Inactivo" && actual.estado !== "Inactivo") sets.push("version_sesion = version_sesion + 1");
    await pool.query(`UPDATE usuarios SET ${sets.join(", ")} WHERE id_usuario = ?`, [...params, id]);

    const detalle = `usuario:${actual.usuario}`;
    if (hayRol && rol !== actual.rol) {
      registrarAccion(req.usuario.id_usuario, "Rol de usuario cambiado", `${detalle} ${actual.rol}->${rol}`, diferencias(actual, { rol }, ["rol"]));
    }
    if (hayEstado && estado !== actual.estado) {
      registrarAccion(req.usuario.id_usuario, estado === "Inactivo" ? "Usuario dado de baja" : "Usuario reactivado", detalle, diferencias(actual, { estado }, ["estado"]));
    }
    if (hayNombre || hayCorreo) {
      const nuevos = {};
      if (hayNombre) nuevos.nombres_apellidos = nombres_apellidos.trim();
      if (hayCorreo) nuevos.correo = correo.trim();
      registrarAccion(req.usuario.id_usuario, "Datos de usuario actualizados", detalle, diferencias(actual, nuevos, ["nombres_apellidos", "correo"]));
    }
    return res.json({ mensaje: "Usuario actualizado" });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return res.status(409).json({ mensaje: "Ya existe un usuario con ese correo" });
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al actualizar el usuario" });
  }
}

// POST /api/usuarios/:id/restablecer-password   { password }   (solo Administrador)
// Para quien olvido su clave: el administrador fija una provisional y el usuario debe cambiarla al ingresar.
async function restablecerPassword(req, res) {
  const { id, error: errorId } = leerIdParam(req.params.id);
  if (errorId) return res.status(400).json({ mensaje: errorId });
  if (id === req.usuario.id_usuario) {
    return res.status(400).json({ mensaje: "Para cambiar su propia contrasena use la opcion Mi cuenta" });
  }
  const { password } = req.body;
  try {
    const actual = await buscarUsuario(id);
    if (!actual) return res.status(404).json({ mensaje: "Usuario no encontrado" });
    const errorPassword = errorDePassword(password, { usuario: actual.usuario });
    if (errorPassword) return res.status(400).json({ mensaje: errorPassword });
    const hash = await bcrypt.hash(password, costoBcrypt());
    // Ademas de fijar la clave provisional: cierra las sesiones abiertas de esa persona y levanta un bloqueo por intentos.
    await pool.query(
      `UPDATE usuarios SET password_hash = ?, debe_cambiar_password = 1, password_cambiada_en = NOW(), version_sesion = version_sesion + 1,
       intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id_usuario = ?`,
      [hash, id]
    );
    await pool.query("DELETE FROM intentos_login WHERE id_usuario = ?", [id]);
    registrarAccion(req.usuario.id_usuario, "Contrasena de usuario restablecida", `usuario:${actual.usuario}`);
    return res.json({ mensaje: "Contrasena restablecida. El usuario debera elegir una nueva al ingresar." });
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al restablecer la contrasena" });
  }
}

// POST /api/usuarios/:id/desbloquear   (solo Administrador)
// Levanta el bloqueo temporal por intentos fallidos sin tocar la contrasena (quien solo se equivoco al escribirla).
async function desbloquearUsuario(req, res) {
  const { id, error: errorId } = leerIdParam(req.params.id);
  if (errorId) return res.status(400).json({ mensaje: errorId });
  try {
    const actual = await buscarUsuario(id);
    if (!actual) return res.status(404).json({ mensaje: "Usuario no encontrado" });
    await pool.query("UPDATE usuarios SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id_usuario = ?", [id]);
    await pool.query("DELETE FROM intentos_login WHERE id_usuario = ?", [id]);
    registrarAccion(req.usuario.id_usuario, "Usuario desbloqueado", `usuario:${actual.usuario}`);
    return res.json({ mensaje: "Usuario desbloqueado" });
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al desbloquear el usuario" });
  }
}

// PATCH /api/usuarios/yo/password   { password_actual, password_nueva }   (cualquier usuario, tambien con la clave inicial)
async function cambiarMiPassword(req, res) {
  const { password_actual, password_nueva } = req.body;
  if (typeof password_actual !== "string" || password_actual === "" || typeof password_nueva !== "string") {
    return res.status(400).json({ mensaje: "password_actual y password_nueva son obligatorias y deben ser texto" });
  }
  if (password_actual.length > 200) return res.status(400).json({ mensaje: "La contrasena actual es demasiado larga" });
  try {
    const [rows] = await pool.query("SELECT usuario, password_hash FROM usuarios WHERE id_usuario = ? LIMIT 1", [req.usuario.id_usuario]);
    const fila = rows[0];
    if (!fila) return res.status(404).json({ mensaje: "Usuario no encontrado" });
    // 400 y no 401: un 401 le haria creer al navegador que la sesion expiro y cerraria la sesion.
    if (!(await bcrypt.compare(password_actual, fila.password_hash))) {
      return res.status(400).json({ mensaje: "La contrasena actual no es correcta" });
    }
    const errorPassword = errorDePassword(password_nueva, { usuario: fila.usuario });
    if (errorPassword) return res.status(400).json({ mensaje: errorPassword });
    if (password_nueva === password_actual) {
      return res.status(400).json({ mensaje: "La contrasena nueva debe ser distinta de la actual" });
    }
    const hash = await bcrypt.hash(password_nueva, costoBcrypt());
    // Sube la version de sesion: cierra las demas sesiones abiertas (por ejemplo, la de quien conociera la clave anterior).
    // La de esta persona sigue abierta con un token nuevo que se entrega en la respuesta.
    await pool.query(
      "UPDATE usuarios SET password_hash = ?, debe_cambiar_password = 0, password_cambiada_en = NOW(), version_sesion = version_sesion + 1 WHERE id_usuario = ?",
      [hash, req.usuario.id_usuario]
    );
    const [vigente] = await pool.query("SELECT version_sesion FROM usuarios WHERE id_usuario = ? LIMIT 1", [req.usuario.id_usuario]);
    registrarAccion(req.usuario.id_usuario, "Cambio de contrasena propio", `usuario:${fila.usuario}`);
    // La sesion de antes ya no vale (cambio la version): esta persona sigue con una sesion nueva y su token.
    const version = vigente[0] ? vigente[0].version_sesion : 0;
    const sid = await crearSesion(req, req.usuario.id_usuario, version);
    const token = firmarToken({
      id_usuario: req.usuario.id_usuario,
      usuario: req.usuario.usuario,
      rol: req.usuario.rol,
      version_sesion: version,
      sid,
    });
    return res.json(entregarSesion(req, res, token, { mensaje: "Contrasena actualizada" }, req.autenticadoPorCookie));
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al cambiar la contrasena" });
  }
}

module.exports = { listarUsuarios, crearUsuarioNuevo, actualizarUsuario, restablecerPassword, desbloquearUsuario, cambiarMiPassword };
