const pool = require("../config/db");
const { esFechaValida } = require("../utils/validadores");
const { registrarAccion } = require("../utils/bitacora");

// GET /api/vencimientos?desde=YYYY-MM-DD&hasta=YYYY-MM-DD
async function listarVencimientos(req, res) {
  const { desde, hasta } = req.query;
  try {
    let sql = `SELECT v.*, c.razon_social_nombres
               FROM vencimientos_tributarios v
               JOIN clientes c ON c.id_cliente = v.id_cliente`;
    const params = [];
    const condiciones = [];

    if (desde) { condiciones.push("v.fecha_vencimiento >= ?"); params.push(desde); }
    if (hasta) { condiciones.push("v.fecha_vencimiento <= ?"); params.push(hasta); }
    if (condiciones.length) sql += " WHERE " + condiciones.join(" AND ");
    sql += " ORDER BY v.fecha_vencimiento ASC";

    const [rows] = await pool.query(sql, params);
    return res.json(rows);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ mensaje: "Error al listar vencimientos" });
  }
}

// POST /api/vencimientos
async function crearVencimiento(req, res) {
  const { id_cliente, tipo_obligacion, fecha_vencimiento, observaciones, dias_anticipacion_alerta } = req.body;
  if (!id_cliente || !tipo_obligacion || !fecha_vencimiento) {
    return res.status(400).json({ mensaje: "id_cliente, tipo_obligacion y fecha_vencimiento son obligatorios" });
  }

  if (!esFechaValida(fecha_vencimiento)) {
    return res.status(400).json({ mensaje: "fecha_vencimiento debe tener el formato YYYY-MM-DD" });
  }

  if (
    dias_anticipacion_alerta !== undefined &&
    dias_anticipacion_alerta !== null &&
    (Number.isNaN(Number(dias_anticipacion_alerta)) || Number(dias_anticipacion_alerta) < 0)
  ) {
    return res.status(400).json({ mensaje: "dias_anticipacion_alerta debe ser un numero mayor o igual a 0" });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.query(
      "INSERT INTO vencimientos_tributarios (id_cliente, tipo_obligacion, fecha_vencimiento, observaciones) VALUES (?, ?, ?, ?)",
      [id_cliente, tipo_obligacion, fecha_vencimiento, observaciones || null]
    );
    await conn.query(
      "INSERT INTO alertas (id_vencimiento, dias_anticipacion) VALUES (?, ?)",
      [result.insertId, dias_anticipacion_alerta || 5]
    );
    await conn.commit();
    registrarAccion(req.usuario.id_usuario, "Registro de vencimiento", `vencimiento:${result.insertId}`);
    return res.status(201).json({ id_vencimiento: result.insertId });
  } catch (err) {
    await conn.rollback();
    if (err.code === "ER_NO_REFERENCED_ROW_2") {
      return res.status(400).json({ mensaje: "El cliente indicado no existe" });
    }
    console.error(err);
    return res.status(500).json({ mensaje: "Error al crear el vencimiento" });
  } finally {
    conn.release();
  }
}

// PATCH /api/vencimientos/:id/estado
async function actualizarEstado(req, res) {
  const { estado } = req.body;
  if (!["Pendiente", "Cumplido", "Vencido"].includes(estado)) {
    return res.status(400).json({ mensaje: "Estado invalido" });
  }
  try {
    const [result] = await pool.query(
      "UPDATE vencimientos_tributarios SET estado = ? WHERE id_vencimiento = ?",
      [estado, req.params.id]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ mensaje: "Vencimiento no encontrado" });
    }
    registrarAccion(req.usuario.id_usuario, `Vencimiento marcado como ${estado}`, `vencimiento:${req.params.id}`);
    return res.json({ mensaje: "Estado actualizado" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ mensaje: "Error al actualizar el estado" });
  }
}

module.exports = { listarVencimientos, crearVencimiento, actualizarEstado };
