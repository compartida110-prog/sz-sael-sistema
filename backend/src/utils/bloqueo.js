// Bloqueo temporal por usuario tras varias contrasenas incorrectas seguidas (ademas del limite por IP de limiteLogin.js).
//   LOGIN_USUARIO_MAX_INTENTOS  intentos fallidos seguidos antes de bloquear (por defecto 5)
//   LOGIN_USUARIO_BLOQUEO_MIN   minutos que dura el bloqueo (por defecto 15)
// Se leen en cada uso para que una prueba o un cambio del .env (tras reiniciar) los tome sin tocar el codigo.
function maxIntentosPorUsuario() {
  return Number(process.env.LOGIN_USUARIO_MAX_INTENTOS) || 5;
}
function minutosDeBloqueo() {
  return Number(process.env.LOGIN_USUARIO_BLOQUEO_MIN) || 15;
}

module.exports = { maxIntentosPorUsuario, minutosDeBloqueo };
