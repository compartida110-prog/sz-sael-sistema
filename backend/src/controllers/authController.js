const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const pool = require("../config/db");
const { registrarAccion } = require("../utils/bitacora");
const { costoBcrypt } = require("../utils/usuarios");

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
      `SELECT u.id_usuario, u.nombres_apellidos, u.usuario, u.password_hash, u.estado, u.debe_cambiar_password, r.nombre_rol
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
    if (!activo || !passwordValida) {
      return res.status(401).json({ mensaje: "Credenciales invalidas" });
    }

    const token = jwt.sign(
      { id_usuario: user.id_usuario, usuario: user.usuario, rol: user.nombre_rol },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || "8h" }
    );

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

module.exports = { login };
