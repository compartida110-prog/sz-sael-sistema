// Caducidad de contrasenas. PASSWORD_MAX_DIAS (en el .env) = dias que dura una contrasena; 0 o ausente = nunca caduca.
// La fecha de cada contrasena es usuarios.password_cambiada_en (migracion 009). Con la caducidad apagada no se toca esa columna
// al leer, asi una base sin la migracion sigue funcionando para iniciar sesion.

function diasDeCaducidad(env = process.env) {
  const dias = Number(String(env.PASSWORD_MAX_DIAS ?? "").trim());
  return Number.isInteger(dias) && dias > 0 ? dias : 0;
}

// Fragmento SQL que vale 1 si la contrasena del usuario (alias de la tabla usuarios) ya vencio. Los dias son un entero validado,
// no texto del usuario, asi que se escribe directo en la consulta.
function sqlPasswordVencida(alias = "u", env = process.env) {
  const dias = diasDeCaducidad(env);
  return dias ? `(${alias}.password_cambiada_en < DATE_SUB(NOW(), INTERVAL ${dias} DAY))` : "0";
}

const MENSAJE_VENCIDA = "Su contrasena vencio: debe elegir una nueva antes de continuar";
const MENSAJE_INICIAL = "Debe cambiar su contrasena inicial antes de continuar";

module.exports = { diasDeCaducidad, sqlPasswordVencida, MENSAJE_VENCIDA, MENSAJE_INICIAL };
