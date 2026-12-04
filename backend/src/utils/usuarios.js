const bcrypt = require("bcryptjs");
const { esCorreoValido } = require("./validadores");
const { esClaveComun, esClaveSimple } = require("./clavesComunes");

const ROLES_VALIDOS = ["Administrador", "Contador", "Asistente"];

// Costo de bcrypt: 12 en uso real (los hashes anteriores, de costo 10, siguen validandose igual porque el costo
// va dentro del propio hash). En NODE_ENV=test se usa 4 para que las pruebas no tarden. Se lee al usarse, no al cargar.
function costoBcrypt() {
  return process.env.NODE_ENV === "test" ? 4 : 12;
}

const MIN_PASSWORD = 8;
const MAX_PASSWORD_BYTES = 72; // bcrypt solo lee los primeros 72 bytes: una clave mas larga parecera protegida y no lo estaria

// Reglas de una contrasena NUEVA (alta de usuario, restablecimiento y cambio propio): de 8 a 72 caracteres, distinta del usuario y
// sin contenerlo, no demasiado simple y no una clave comun (utils/clavesComunes.js). Devuelve el mensaje de error o null.
// El login no la usa: alli solo se compara con el hash, para no impedir entrar a quien tiene una clave anterior.
function errorDePassword(password, { usuario } = {}) {
  if (typeof password !== "string" || password === "") return "La contrasena es obligatoria";
  if (password.length < MIN_PASSWORD) return `La contrasena debe tener al menos ${MIN_PASSWORD} caracteres`;
  if (Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES) return `La contrasena no puede superar ${MAX_PASSWORD_BYTES} caracteres`;
  if (usuario && password.toLowerCase() === String(usuario).toLowerCase()) return "La contrasena no puede ser igual al nombre de usuario";
  // Un usuario muy corto ("ana") aparece por casualidad dentro de claves buenas: solo cuenta desde 4 letras.
  if (usuario && String(usuario).length >= 4 && password.toLowerCase().includes(String(usuario).toLowerCase())) {
    return "La contrasena no puede contener el nombre de usuario";
  }
  if (esClaveSimple(password)) return "La contrasena es demasiado simple (caracteres repetidos o en secuencia, como 12345678 o qwertyui)";
  if (esClaveComun(password)) return "La contrasena es demasiado comun: elija otra que no sea una clave conocida";
  return null;
}

// Crea un usuario del sistema. Recibe el pool para poder probarse sin MySQL.
// La contrasena se guarda solo como hash (bcrypt), nunca en texto plano.
// debeCambiarPassword: la contrasena es provisional y el usuario tendra que elegir la suya al primer ingreso.
async function crearUsuario(pool, { nombres_apellidos, correo, usuario, password, rol, debeCambiarPassword = false }) {
  if (!nombres_apellidos || !correo || !usuario || !password || !rol) {
    throw new Error("nombres_apellidos, correo, usuario, password y rol son obligatorios");
  }
  if (!ROLES_VALIDOS.includes(rol)) {
    throw new Error(`Rol invalido. Opciones: ${ROLES_VALIDOS.join(", ")}`);
  }
  if (!esCorreoValido(correo)) {
    throw new Error("El correo no tiene un formato valido");
  }
  const errorPassword = errorDePassword(password, { usuario });
  if (errorPassword) {
    throw new Error(errorPassword);
  }

  const [roles] = await pool.query("SELECT id_rol FROM roles WHERE nombre_rol = ?", [rol]);
  if (roles.length === 0) {
    throw new Error(`El rol "${rol}" no existe en la base de datos (¿se ejecuto modelo_base_datos.sql?)`);
  }

  const password_hash = await bcrypt.hash(password, costoBcrypt());
  try {
    const [result] = await pool.query(
      "INSERT INTO usuarios (nombres_apellidos, correo, usuario, password_hash, id_rol, debe_cambiar_password) VALUES (?, ?, ?, ?, ?, ?)",
      [nombres_apellidos, correo, usuario, password_hash, roles[0].id_rol, debeCambiarPassword ? 1 : 0]
    );
    return { id_usuario: result.insertId };
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") {
      const duplicado = new Error("Ya existe un usuario con ese nombre de usuario o correo");
      duplicado.duplicado = true;
      throw duplicado;
    }
    throw err;
  }
}

module.exports = { crearUsuario, errorDePassword, ROLES_VALIDOS, costoBcrypt, MIN_PASSWORD };
