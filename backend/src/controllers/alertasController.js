const pool = require("../config/db");
const { validarEnum, leerIdParam, primerError } = require("../utils/validaciones");
const { estadoCalculadoSql } = require("../utils/estadosVencimiento");
const { registrarAccion } = require("../utils/bitacora");
const { leerPaginacion, respuestaPaginada, leerOrden } = require("../utils/paginacion");
const log = require("../utils/log");

// Activa = pendiente de avisar: aun no se marco como enviada, el vencimiento no esta cumplido (no necesita aviso)
// y ya entro en su ventana de anticipacion. Marcar una alerta como enviada la saca de las activas.
// Es una sola definicion: la usan el listado (columna alerta_activa y filtro ?activas=true) y el resumen.
const ACTIVA_SQL = `(a.estado = 'Programada' AND ${estadoCalculadoSql("v")} <> 'Cumplido'
                     AND DATEDIFF(v.fecha_vencimiento, CURDATE()) <= a.dias_anticipacion)`;

const DESDE_SQL = ` FROM alertas a
               JOIN vencimientos_tributarios v ON v.id_vencimiento = a.id_vencimiento
               JOIN clientes c ON c.id_cliente = v.id_cliente`;

// Ordenes permitidos (?orden=). Todos terminan en id_alerta para que la paginacion sea estable.
const ORDENES_ALERTAS = {
  "vence-asc": "v.fecha_vencimiento ASC, a.id_alerta ASC",
  "vence-desc": "v.fecha_vencimiento DESC, a.id_alerta ASC",
  "cliente-asc": "c.razon_social_nombres ASC, v.fecha_vencimiento ASC, a.id_alerta ASC",
  "cliente-desc": "c.razon_social_nombres DESC, v.fecha_vencimiento ASC, a.id_alerta ASC",
};

// GET /api/alertas?estado=Programada&activas=true&orden=vence-asc|vence-desc|cliente-asc|cliente-desc&pagina=1&limite=25
// Sin pagina ni limite devuelve un arreglo con todo; con alguno, { datos, total, pagina, limite, paginas }.
async function listarAlertas(req, res) {
  const { estado, activas, orden } = req.query;
  const paginacion = leerPaginacion(req.query);
  const ordenLeido = leerOrden(orden, ORDENES_ALERTAS, { porDefecto: "vence-asc" });
  const error = primerError(
    validarEnum(estado, "estado", ["Programada", "Enviada"], { obligatorio: false }),
    validarEnum(activas, "activas", ["true", "false"], { obligatorio: false }),
    paginacion.error,
    ordenLeido.error
  );
  if (error) return res.status(400).json({ mensaje: error });
  try {
    const condiciones = [];
    const params = [];
    if (estado) { condiciones.push("a.estado = ?"); params.push(estado); }
    if (activas === "true") condiciones.push(ACTIVA_SQL);
    const donde = condiciones.length ? " WHERE " + condiciones.join(" AND ") : "";
    const columnas = `SELECT a.id_alerta, a.dias_anticipacion, a.fecha_envio, a.estado,
                      v.id_vencimiento, v.tipo_obligacion, v.fecha_vencimiento, ${estadoCalculadoSql("v")} AS estado_vencimiento,
                      c.id_cliente, c.razon_social_nombres,
                      DATEDIFF(v.fecha_vencimiento, CURDATE()) AS dias_restantes,
                      ${ACTIVA_SQL} AS alerta_activa`;
    const ordenar = ` ORDER BY ${ordenLeido.clausula}`;
    const aRespuesta = (r) => ({ ...r, alerta_activa: Boolean(r.alerta_activa) });

    if (!paginacion.paginar) {
      const [rows] = await pool.query(columnas + DESDE_SQL + donde + ordenar, params);
      return res.json(rows.map(aRespuesta));
    }
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total${DESDE_SQL}${donde}`, params);
    const [rows] = await pool.query(`${columnas}${DESDE_SQL}${donde}${ordenar} LIMIT ? OFFSET ?`, [
      ...params,
      paginacion.limite,
      paginacion.desplazamiento,
    ]);
    return res.json(respuestaPaginada(rows.map(aRespuesta), total, paginacion));
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al listar alertas" });
  }
}

// GET /api/alertas/resumen -> { activas, por_vencer, vencidas }
// Las cifras del Panel: cuantas alertas activas hay y cuantas de ellas ya pasaron su fecha. Se cuentan en la base, para que
// el Panel no tenga que traer todas las alertas.
async function resumenAlertas(req, res) {
  try {
    const [[fila]] = await pool.query(
      `SELECT COUNT(*) AS activas, COALESCE(SUM(v.fecha_vencimiento < CURDATE()), 0) AS vencidas${DESDE_SQL} WHERE ${ACTIVA_SQL}`
    );
    const activasTotal = Number(fila.activas);
    const vencidas = Number(fila.vencidas);
    return res.json({ activas: activasTotal, por_vencer: activasTotal - vencidas, vencidas });
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al resumir las alertas" });
  }
}

// PATCH /api/alertas/:id/enviar
async function marcarEnviada(req, res) {
  const { id, error } = leerIdParam(req.params.id);
  if (error) return res.status(400).json({ mensaje: error });
  try {
    const [result] = await pool.query(
      "UPDATE alertas SET estado = 'Enviada', fecha_envio = NOW() WHERE id_alerta = ?",
      [id]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ mensaje: "Alerta no encontrada" });
    }
    registrarAccion(req.usuario.id_usuario, "Alerta marcada como enviada", `alerta:${id}`);
    return res.json({ mensaje: "Alerta marcada como enviada" });
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al actualizar la alerta" });
  }
}

module.exports = { listarAlertas, resumenAlertas, marcarEnviada };
