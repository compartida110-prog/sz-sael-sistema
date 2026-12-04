const crypto = require("node:crypto");
const log = require("../utils/log");

// Da a cada peticion un id (cabecera X-Request-Id en la respuesta) y lo deja disponible para el log: los errores que se anoten
// mientras se atiende la peticion llevan ese id. Con LOG_PETICIONES=true ademas escribe UNA linea por peticion al terminar
// (metodo, ruta sin parametros, estado, milisegundos y usuario si habia sesion). No escribe cuerpos, cabeceras, tokens ni query string.
// El id lo genera el servidor: uno que mande el cliente no se usa (no se puede falsificar para confundir al log).
function registroPeticiones(req, res, next) {
  const id = crypto.randomUUID();
  req.id = id;
  res.setHeader("X-Request-Id", id);
  const ruta = String(req.originalUrl || req.url || "").split("?")[0];
  const inicio = process.hrtime.bigint();

  res.on("finish", () => {
    if (process.env.LOG_PETICIONES !== "true") return;
    const ms = Math.round(Number(process.hrtime.bigint() - inicio) / 1e5) / 10;
    const estado = res.statusCode;
    const campos = { evento: "peticion", metodo: req.method, estado, ms, ...(req.usuario ? { usuario: req.usuario.id_usuario } : {}), ip: req.ip };
    // Dentro del contexto: la linea lleva el mismo id que los errores de esta peticion
    log.contexto.run({ id, ruta }, () => {
      const texto = `${req.method} ${ruta} ${estado} ${ms}ms${campos.usuario ? ` usuario=${campos.usuario}` : ""}`;
      if (estado >= 500) log.error(texto, undefined, campos);
      else if (estado >= 400) log.warn(texto, undefined, campos);
      else log.info(texto, campos);
    });
  });

  // El resto de la cadena corre dentro del contexto para que cualquier log de la peticion traiga su id y su ruta
  log.contexto.run({ id, ruta }, next);
}

module.exports = { registroPeticiones };
