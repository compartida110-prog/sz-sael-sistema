const pool = require("../config/db");
const { validarEnum, leerIdParam, primerError } = require("../utils/validaciones");
const { estadoCalculadoSql } = require("../utils/estadosVencimiento");
const { registrarAccion } = require("../utils/bitacora");

// GET /api/alertas?estado=Programada&activas=true
async function listarAlertas(req, res) {
  const { estado, activas } = req.query;
  const error = primerError(
    validarEnum(estado, "estado", ["Programada", "Enviada"], { obligatorio: false }),
    validarEnum(activas, "activas", ["true", "false"], { obligatorio: false })
  );
  if (error) return res.status(400).json({ mensaje: error });
  try {
    let sql = `SELECT a.id_alerta, a.dias_anticipacion, a.fecha_envio, a.estado,
                      v.id_vencimiento, v.tipo_obligacion, v.fecha_vencimiento, ${estadoCalculadoSql("v")} AS estado_vencimiento,
                      c.id_cliente, c.razon_social_nombres,
                      DATEDIFF(v.fecha_vencimiento, CURDATE()) AS dias_restantes
               FROM alertas a
               JOIN vencimientos_tributarios v ON v.id_vencimiento = a.id_vencimiento
               JOIN clientes c ON c.id_cliente = v.id_cliente`;
    const condiciones = [];
    const params = [];

    if (estado) { condiciones.push("a.estado = ?"); params.push(estado); }
    if (condiciones.length) sql += " WHERE " + condiciones.join(" AND ");
    sql += " ORDER BY v.fecha_vencimiento ASC";

    const [rows] = await pool.query(sql, params);

    const resultado = rows.map((r) => ({
      ...r,
      // Activa = pendiente de avisar: aun no se marco como enviada, el vencimiento no esta cumplido (no necesita aviso)
      // y ya entro en su ventana de anticipacion. Marcar una alerta como enviada la saca de las activas.
      alerta_activa: r.estado === "Programada" && r.estado_vencimiento !== "Cumplido" && r.dias_restantes <= r.dias_anticipacion,
    }));

    const filtrado = activas === "true" ? resultado.filter((r) => r.alerta_activa) : resultado;
    return res.json(filtrado);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ mensaje: "Error al listar alertas" });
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
    console.error(err);
    return res.status(500).json({ mensaje: "Error al actualizar la alerta" });
  }
}

module.exports = { listarAlertas, marcarEnviada };
