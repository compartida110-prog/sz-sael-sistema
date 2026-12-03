const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const pool = require("../config/db");
const { registrarAccion } = require("../utils/bitacora");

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
      `SELECT u.id_usuario, u.nombres_apellidos, u.usuario, u.password_hash, u.estado, r.nombre_rol
       FROM usuarios u
       JOIN roles r ON r.id_rol = u.id_rol
       WHERE u.usuario = ? LIMIT 1`,
      [usuario]
    );

    if (rows.length === 0) {
      return res.status(401).json({ mensaje: "Credenciales invalidas" });
    }

    const user = rows[0];

    if (user.estado !== "Activo") {
      return res.status(403).json({ mensaje: "Usuario inactivo" });
    }

    const passwordValida = await bcrypt.compare(password, user.password_hash);
    if (!passwordValida) {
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
      },
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ mensaje: "Error al iniciar sesion" });
  }
}

module.exports = { login };
