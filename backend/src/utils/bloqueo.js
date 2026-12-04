// Bloqueo temporal tras varias contrasenas incorrectas seguidas (ademas del limite por IP de limiteLogin.js). Son dos niveles:
//   - Por usuario Y equipo (tabla intentos_login): quien se equivoca desde una direccion queda bloqueado solo desde ella, de modo
//     que nadie puede dejar fuera a otra persona repitiendo su usuario; la persona sigue pudiendo ingresar desde otro equipo.
//   - Por usuario (columnas de usuarios): un tope mas alto que cuenta los intentos desde cualquier direccion y frena un ataque
//     repartido entre muchas direcciones. Si se alcanza, el usuario queda bloqueado desde todas.
//   LOGIN_USUARIO_MAX_INTENTOS         intentos fallidos seguidos de un usuario desde una misma direccion (por defecto 5)
//   LOGIN_USUARIO_MAX_INTENTOS_TOTAL   intentos fallidos seguidos de un usuario desde cualquier direccion (por defecto 25)
//   LOGIN_USUARIO_BLOQUEO_MIN          minutos que dura cualquiera de los dos bloqueos (por defecto 15)
// Se leen en cada uso para que una prueba o un cambio del .env (tras reiniciar) los tome sin tocar el codigo.
function maxIntentosPorUsuario() {
  return Number(process.env.LOGIN_USUARIO_MAX_INTENTOS) || 5;
}
function maxIntentosTotales() {
  return Number(process.env.LOGIN_USUARIO_MAX_INTENTOS_TOTAL) || 25;
}
function minutosDeBloqueo() {
  return Number(process.env.LOGIN_USUARIO_BLOQUEO_MIN) || 15;
}

module.exports = { maxIntentosPorUsuario, maxIntentosTotales, minutosDeBloqueo };
