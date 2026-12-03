const { esObjetoPlano } = require("../utils/validaciones");

// Primer filtro para toda la API: los parametros de la URL deben ser texto simple y el cuerpo, un objeto JSON.
// Express convierte `?desde[estado]=x` en un objeto y `?a=1&a=2` en un arreglo; si llegaran a mysql2.query()
// un objeto se expandiria a "`estado` = 'x'" dentro del SQL. Aqui se cortan con 400 antes de llegar a un controlador.
function validarEntrada(req, res, next) {
  for (const [nombre, valor] of Object.entries(req.query || {})) {
    if (typeof valor !== "string") {
      return res.status(400).json({ mensaje: `El parametro ${nombre} debe ser un texto simple` });
    }
  }
  const llevaCuerpo = req.method === "POST" || req.method === "PUT" || req.method === "PATCH";
  if (llevaCuerpo && req.body !== undefined && !esObjetoPlano(req.body)) {
    return res.status(400).json({ mensaje: "El cuerpo de la peticion debe ser un objeto JSON" });
  }
  next();
}

module.exports = { validarEntrada };
