const pool = require("../config/db");
const { validarTexto, validarEnum, validarEntero, validarFecha, aEntero, primerError } = require("../utils/validaciones");
const { LIMITE_POR_DEFECTO, leerPaginacion, respuestaPaginada, leerOrden } = require("../utils/paginacion");

// Tipos de registro que se pueden filtrar (?entidad=): coinciden con el prefijo de entidad_afectada ("cliente:12").
const ENTIDADES = ["cliente", "vencimiento", "alerta", "cronograma", "usuario"];

// Ordenes permitidos (?orden=). Terminan en id_bitacora para que la paginacion sea estable.
const ORDENES_BITACORA = {
  "fecha-desc": "b.fecha_hora DESC, b.id_bitacora DESC",
  "fecha-asc": "b.fecha_hora ASC, b.id_bitacora ASC",
};

// "detalle" es JSON ({ antes, despues }) o NULL. MySQL lo entrega ya convertido; MariaDB lo guarda como texto: se convierte aqui.
function conDetalle(fila) {
  let detalle = fila.detalle === undefined ? null : fila.detalle;
  if (typeof detalle === "string") {
    try {
      detalle = JSON.parse(detalle);
    } catch {
      detalle = null;
    }
  }
  return { ...fila, detalle };
}

// GET /api/bitacora?buscar=&id_usuario=&entidad=&desde=&hasta=&orden=&pagina=&limite=   (solo Administrador)
// A diferencia de otros listados, SIEMPRE responde paginado ({ datos, total, pagina, limite, paginas }): la bitacora
// solo crece y devolverla entera seria un arreglo sin tope. Sin pagina ni limite se entrega la primera pagina.
// detalle: lo que cambio ({ antes: {campo: valor}, despues: {campo: valor} }) o null si la accion no cambia datos o es anterior a esta columna.
// fecha_hora sale como texto "AAAA-MM-DD HH:MM:SS" en la hora de la base de datos, sin conversion de zona horaria.
async function listarBitacora(req, res) {
  const { buscar, id_usuario, entidad, desde, hasta, orden } = req.query;
  const leida = leerPaginacion(req.query);
  const ordenLeido = leerOrden(orden, ORDENES_BITACORA, { porDefecto: "fecha-desc" });
  const error = primerError(
    validarTexto(buscar, "buscar", { max: 100 }),
    validarEntero(id_usuario, "id_usuario", { obligatorio: false }),
    validarEnum(entidad, "entidad", ENTIDADES, { obligatorio: false }),
    validarFecha(desde, "desde", { obligatorio: false }),
    validarFecha(hasta, "hasta", { obligatorio: false }),
    desde && hasta && desde > hasta ? "desde no puede ser posterior a hasta" : null,
    leida.error,
    ordenLeido.error
  );
  if (error) return res.status(400).json({ mensaje: error });
  const paginacion = leida.paginar ? leida : { pagina: 1, limite: LIMITE_POR_DEFECTO, desplazamiento: 0 };
  try {
    const condiciones = [];
    const params = [];
    if (buscar && buscar.trim()) {
      const texto = `%${buscar.trim()}%`;
      condiciones.push("(b.accion LIKE ? OR b.entidad_afectada LIKE ? OR u.nombres_apellidos LIKE ? OR u.usuario LIKE ?)");
      params.push(texto, texto, texto, texto);
    }
    if (id_usuario !== undefined && id_usuario !== "") {
      condiciones.push("b.id_usuario = ?");
      params.push(aEntero(id_usuario));
    }
    if (entidad) {
      condiciones.push("b.entidad_afectada LIKE ?");
      params.push(`${entidad}:%`);
    }
    if (desde) {
      condiciones.push("b.fecha_hora >= ?");
      params.push(desde);
    }
    if (hasta) {
      // "hasta" incluye todo ese dia
      condiciones.push("b.fecha_hora < DATE_ADD(?, INTERVAL 1 DAY)");
      params.push(hasta);
    }
    const desdeSql = ` FROM bitacora b JOIN usuarios u ON u.id_usuario = b.id_usuario${condiciones.length ? " WHERE " + condiciones.join(" AND ") : ""}`;
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total${desdeSql}`, params);
    const [rows] = await pool.query(
      `SELECT b.id_bitacora, DATE_FORMAT(b.fecha_hora, '%Y-%m-%d %H:%i:%s') AS fecha_hora, b.accion, b.entidad_afectada, b.detalle,
              b.id_usuario, u.usuario, u.nombres_apellidos${desdeSql} ORDER BY ${ordenLeido.clausula} LIMIT ? OFFSET ?`,
      [...params, paginacion.limite, paginacion.desplazamiento]
    );
    return res.json(respuestaPaginada(rows.map(conDetalle), total, paginacion));
  } catch (err) {
    console.error(err);
    return res.status(500).json({ mensaje: "Error al listar la bitacora" });
  }
}

module.exports = { listarBitacora, ENTIDADES };
