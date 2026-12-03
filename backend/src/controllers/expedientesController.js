const pool = require("../config/db");

// GET /api/clientes/:idCliente/expedientes
async function listarPorCliente(req, res) {
  try {
    const [rows] = await pool.query(
      "SELECT * FROM expedientes WHERE id_cliente = ? ORDER BY fecha_creacion DESC",
      [req.params.idCliente]
    );
    return res.json(rows);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ mensaje: "Error al listar expedientes" });
  }
}

// POST /api/clientes/:idCliente/expedientes
async function crearExpediente(req, res) {
  const { nombre, descripcion } = req.body;
  if (!nombre) {
    return res.status(400).json({ mensaje: "El nombre del expediente es obligatorio" });
  }
  try {
    const [result] = await pool.query(
      "INSERT INTO expedientes (id_cliente, nombre, descripcion) VALUES (?, ?, ?)",
      [req.params.idCliente, nombre, descripcion || null]
    );
    return res.status(201).json({ id_expediente: result.insertId });
  } catch (err) {
    if (err.code === "ER_NO_REFERENCED_ROW_2") {
      return res.status(404).json({ mensaje: "El cliente no existe" });
    }
    console.error(err);
    return res.status(500).json({ mensaje: "Error al crear el expediente" });
  }
}

// GET /api/expedientes/:id/documentos
async function listarDocumentos(req, res) {
  try {
    const [rows] = await pool.query(
      "SELECT * FROM documentos WHERE id_expediente = ? ORDER BY fecha_subida DESC",
      [req.params.id]
    );
    return res.json(rows);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ mensaje: "Error al listar documentos" });
  }
}

// POST /api/expedientes/:id/documentos  (metadata; la carga real de archivos se implementara con almacenamiento en la siguiente etapa)
async function registrarDocumento(req, res) {
  const { nombre_archivo, tipo_documento, ruta_archivo } = req.body;
  if (!nombre_archivo || !tipo_documento || !ruta_archivo) {
    return res.status(400).json({ mensaje: "nombre_archivo, tipo_documento y ruta_archivo son obligatorios" });
  }
  try {
    const [result] = await pool.query(
      "INSERT INTO documentos (id_expediente, nombre_archivo, tipo_documento, ruta_archivo, id_usuario_subio) VALUES (?, ?, ?, ?, ?)",
      [req.params.id, nombre_archivo, tipo_documento, ruta_archivo, req.usuario.id_usuario]
    );
    return res.status(201).json({ id_documento: result.insertId });
  } catch (err) {
    if (err.code === "ER_NO_REFERENCED_ROW_2") {
      return res.status(404).json({ mensaje: "El expediente no existe" });
    }
    console.error(err);
    return res.status(500).json({ mensaje: "Error al registrar el documento" });
  }
}

module.exports = { listarPorCliente, crearExpediente, listarDocumentos, registrarDocumento };
