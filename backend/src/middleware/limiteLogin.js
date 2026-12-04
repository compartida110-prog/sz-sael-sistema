const rateLimit = require("express-rate-limit");

// Limite de intentos de login por direccion IP.
//   LOGIN_MAX_INTENTOS  intentos fallidos permitidos por ventana (por defecto 10)
//   LOGIN_VENTANA_MIN   duracion de la ventana en minutos (por defecto 15)
// Solo cuentan los intentos fallidos: un login correcto no consume el cupo. Pasado el limite responde 429.
// Con NODE_ENV=test no se aplica, para no estorbar a las pruebas. Detras de nginx hay que definir TRUST_PROXY
// (ver app.js), si no todos los usuarios compartirian la misma IP (la del proxy) y el mismo cupo.
// contarTodo: cuenta tambien las respuestas correctas (para rutas que siempre responden 200, como pedir un enlace de recuperacion).
function crearLimitadorLogin({ max, ventanaMin, omitir, contarTodo = false } = {}) {
  const maxIntentos = max ?? (Number(process.env.LOGIN_MAX_INTENTOS) || 10);
  const ventana = ventanaMin ?? (Number(process.env.LOGIN_VENTANA_MIN) || 15);
  return rateLimit({
    windowMs: ventana * 60 * 1000,
    limit: maxIntentos,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skipSuccessfulRequests: !contarTodo,
    skip: omitir ?? (() => process.env.NODE_ENV === "test"),
    message: { mensaje: "Demasiados intentos, intente mas tarde" },
  });
}

module.exports = { crearLimitadorLogin };
