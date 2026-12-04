const crypto = require("node:crypto");

// Recuperacion de la contrasena por correo. El enlace lleva un codigo aleatorio de 256 bits; en la base solo se guarda su SHA-256
// (tabla recuperaciones_password, migracion 011), asi que quien lea la base no puede armar un enlace valido.
const LARGO_TOKEN_HEX = 64;
const REGEX_TOKEN = /^[0-9a-f]{64}$/;

// Minutos que vale un enlace (RECUPERACION_MINUTOS; por defecto 30, de 1 a 1440).
function minutosDeRecuperacion(env = process.env) {
  const n = Number(env.RECUPERACION_MINUTOS);
  return Number.isInteger(n) && n >= 1 && n <= 1440 ? n : 30;
}

// Entre dos solicitudes de la misma persona deben pasar al menos estos segundos (evita llenar su buzon pidiendo enlaces sin parar).
const ESPERA_ENTRE_SOLICITUDES_SEG = 120;

const hashDeToken = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");

function nuevoToken() {
  const token = crypto.randomBytes(LARGO_TOKEN_HEX / 2).toString("hex");
  return { token, hash: hashDeToken(token) };
}

module.exports = { minutosDeRecuperacion, ESPERA_ENTRE_SOLICITUDES_SEG, hashDeToken, nuevoToken, REGEX_TOKEN };
