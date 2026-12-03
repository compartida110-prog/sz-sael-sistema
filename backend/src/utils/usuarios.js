const bcrypt = require("bcryptjs");
const { esCorreoValido } = require("./validadores");

const ROLES_VALIDOS = ["Administrador", "Contador", "Asistente"];

// Costo de bcrypt: 12 en uso real (los hashes anteriores, de costo 10, siguen validandose igual porque el costo
// va dentro del propio hash). En NODE_ENV=test se usa 4 para que las pruebas no tarden. Se lee al usarse, no al cargar.
function costoBcrypt() {
  return process.env.NODE_ENV === "test" ? 4 : 12;
}

// Crea un usuario del sistema. Recibe el pool para poder probarse sin MySQL.
// La contrasena se guarda solo como hash (bcrypt), nunca en texto plano.
async function crearUsuario(pool, { nombres_apellidos, correo, usuario, password, rol }) {
  if (!nombres_apellidos || !correo || !usuario || !password || !rol) {
    throw new Error("nombres_apellidos, correo, usuario, password y rol son obligatorios");
  }
  if (!ROLES_VALIDOS.includes(rol)) {
    throw new Error(`Rol invalido. Opciones: ${ROLES_VALIDOS.join(", ")}`);
  }
  if (!esCorreoValido(correo)) {
    throw new Error("El correo no tiene un formato valido");
  }
  if (password.length < 8) {
    throw new Error("La contrasena debe tener al menos 8 caracteres");
  }

  const [roles] = await pool.query("SELECT id_rol FROM roles WHERE nombre_rol = ?", [rol]);
  if (roles.length === 0) {
    throw new Error(`El rol "${rol}" no existe en la base de datos (¿se ejecuto modelo_base_datos.sql?)`);
  }

  const password_hash = await bcrypt.hash(password, costoBcrypt());
  try {
    const [result] = await pool.query(
      "INSERT INTO usuarios (nombres_apellidos, correo, usuario, password_hash, id_rol) VALUES (?, ?, ?, ?, ?)",
      [nombres_apellidos, correo, usuario, password_hash, roles[0].id_rol]
    );
    return { id_usuario: result.insertId };
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") {
      throw new Error("Ya existe un usuario con ese nombre de usuario o correo");
    }
    throw err;
  }
}

module.exports = { crearUsuario, ROLES_VALIDOS, costoBcrypt };
