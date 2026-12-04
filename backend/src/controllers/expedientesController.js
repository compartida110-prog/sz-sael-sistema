const pool = require("../config/db");
const { registrarAccion } = require("../utils/bitacora");
const { validarTexto, validarEnum, leerIdParam, primerError } = require("../utils/validaciones");
const log = require("../utils/log");

// Largos maximos y valores permitidos = docs/modelo_base_datos.sql (tablas expedientes y documentos)
const MAX = { nombre: 150, descripcion: 255, nombre_archivo: 200, ruta_archivo: 255 };
const TIPOS_DOCUMENTO = ["Declaracion", "Comprobante", "Contrato", "Otro"];

// GET /api/clientes/:idCliente/expedientes
async function listarPorCliente(req, res) {
  const { id, error } = leerIdParam(req.params.idCliente, "idCliente");
  if (error) return res.status(400).json({ mensaje: error });
  try {
    const [rows] = await pool.query(
      "SELECT * FROM expedientes WHERE id_cliente = ? ORDER BY fecha_creacion DESC",
      [id]
    );
    return res.json(rows);
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al listar expedientes" });
  }
}

// POST /api/clientes/:idCliente/expedientes
async function crearExpediente(req, res) {
  const { id, error: errorId } = leerIdParam(req.params.idCliente, "idCliente");
  if (errorId) return res.status(400).json({ mensaje: errorId });

  const { nombre, descripcion } = req.body;
  if (!nombre) {
    return res.status(400).json({ mensaje: "El nombre del expediente es obligatorio" });
  }
  const error = primerError(
    validarTexto(nombre, "nombre", { max: MAX.nombre, obligatorio: true }),
    validarTexto(descripcion, "descripcion", { max: MAX.descripcion })
  );
  if (error) return res.status(400).json({ mensaje: error });

  try {
    const [result] = await pool.query(
      "INSERT INTO expedientes (id_cliente, nombre, descripcion) VALUES (?, ?, ?)",
      [id, nombre.trim(), descripcion && descripcion.trim() ? descripcion.trim() : null]
    );
    registrarAccion(req.usuario.id_usuario, "Registro de expediente", `expediente:${result.insertId}`, {
      datos: { id_cliente: id, nombre: nombre.trim() },
    });
    return res.status(201).json({ id_expediente: result.insertId });
  } catch (err) {
    if (err.code === "ER_NO_REFERENCED_ROW_2") {
      return res.status(404).json({ mensaje: "El cliente no existe" });
    }
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al crear el expediente" });
  }
}

// GET /api/expedientes/:id/documentos
async function listarDocumentos(req, res) {
  const { id, error } = leerIdParam(req.params.id);
  if (error) return res.status(400).json({ mensaje: error });
  try {
    const [rows] = await pool.query(
      "SELECT * FROM documentos WHERE id_expediente = ? ORDER BY fecha_subida DESC",
      [id]
    );
    // Consulta sensible: los documentos de un cliente. Queda anotado quien los abrio y cuantos habia.
    registrarAccion(req.usuario.id_usuario, "Consulta de documentos del expediente", `expediente:${id}`, { datos: { documentos: rows.length } });
    return res.json(rows);
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al listar documentos" });
  }
}

// POST /api/expedientes/:id/documentos  (metadata; la carga real de archivos se implementara con almacenamiento en la siguiente etapa)
async function registrarDocumento(req, res) {
  const { id, error: errorId } = leerIdParam(req.params.id);
  if (errorId) return res.status(400).json({ mensaje: errorId });

  const { nombre_archivo, tipo_documento, ruta_archivo } = req.body;
  if (!nombre_archivo || !tipo_documento || !ruta_archivo) {
    return res.status(400).json({ mensaje: "nombre_archivo, tipo_documento y ruta_archivo son obligatorios" });
  }
  const error = primerError(
    validarTexto(nombre_archivo, "nombre_archivo", { max: MAX.nombre_archivo, obligatorio: true }),
    validarEnum(tipo_documento, "tipo_documento", TIPOS_DOCUMENTO),
    validarTexto(ruta_archivo, "ruta_archivo", { max: MAX.ruta_archivo, obligatorio: true })
  );
  if (error) return res.status(400).json({ mensaje: error });

  try {
    const [result] = await pool.query(
      "INSERT INTO documentos (id_expediente, nombre_archivo, tipo_documento, ruta_archivo, id_usuario_subio) VALUES (?, ?, ?, ?, ?)",
      [id, nombre_archivo.trim(), tipo_documento, ruta_archivo.trim(), req.usuario.id_usuario]
    );
    registrarAccion(req.usuario.id_usuario, "Registro de documento", `expediente:${id}`, {
      datos: { nombre_archivo: nombre_archivo.trim(), tipo_documento },
    });
    return res.status(201).json({ id_documento: result.insertId });
  } catch (err) {
    if (err.code === "ER_NO_REFERENCED_ROW_2") {
      return res.status(404).json({ mensaje: "El expediente no existe" });
    }
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al registrar el documento" });
  }
}

module.exports = { listarPorCliente, crearExpediente, listarDocumentos, registrarDocumento };
