const pool = require("../config/db");
const { registrarAccion } = require("../utils/bitacora");
const { validarTexto, validarEnum, leerIdParam, primerError } = require("../utils/validaciones");
const { leerPaginacion, respuestaPaginada } = require("../utils/paginacion");
const log = require("../utils/log");

// Largos maximos y valores permitidos = docs/modelo_base_datos.sql (tablas expedientes y documentos)
const MAX = { nombre: 150, descripcion: 255, nombre_archivo: 200, ruta_archivo: 255 };
const TIPOS_DOCUMENTO = ["Declaracion", "Comprobante", "Contrato", "Otro"];

// GET /api/clientes/:idCliente/expedientes[?pagina=1&limite=25]
// Cada expediente trae `total_documentos` (una sola consulta: la ficha del cliente ya no pide los documentos de uno en uno).
// Sin ?pagina ni ?limite responde un arreglo con todos (como siempre); con alguno de los dos, una pagina { datos, total, pagina, limite, paginas }.
async function listarPorCliente(req, res) {
  const { id, error } = leerIdParam(req.params.idCliente, "idCliente");
  const paginacion = leerPaginacion(req.query);
  const mensaje = error || paginacion.error;
  if (mensaje) return res.status(400).json({ mensaje });
  const base = `SELECT e.*, (SELECT COUNT(*) FROM documentos d WHERE d.id_expediente = e.id_expediente) AS total_documentos
                FROM expedientes e WHERE e.id_cliente = ? ORDER BY e.fecha_creacion DESC, e.id_expediente DESC`;
  const comoNumero = (r) => ({ ...r, total_documentos: Number(r.total_documentos) });
  try {
    if (!paginacion.paginar) {
      const [rows] = await pool.query(base, [id]);
      registrarAccion(req.usuario.id_usuario, "Consulta de expedientes del cliente", `cliente:${id}`, { datos: { expedientes: rows.length } });
      return res.json(rows.map(comoNumero));
    }
    const { pagina, limite, desplazamiento } = paginacion;
    const [[{ total }]] = await pool.query("SELECT COUNT(*) AS total FROM expedientes WHERE id_cliente = ?", [id]);
    const [rows] = await pool.query(`${base} LIMIT ? OFFSET ?`, [id, limite, desplazamiento]);
    if (pagina === 1) registrarAccion(req.usuario.id_usuario, "Consulta de expedientes del cliente", `cliente:${id}`, { datos: { expedientes: Number(total) } });
    return res.json(respuestaPaginada(rows.map(comoNumero), Number(total), { pagina, limite }));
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

// GET /api/clientes/:idCliente/documentos?pagina=1&limite=25
// Los documentos de TODOS los expedientes de un cliente, el mas reciente primero, de a una pagina (siempre paginado: sin pagina ni
// limite entrega la primera de 25). Es lo que muestra la ficha del cliente. Como la consulta del expediente, queda anotada en la
// bitacora (al abrir la primera pagina, no al pasar de pagina).
async function listarDocumentosDelCliente(req, res) {
  const { id, error } = leerIdParam(req.params.idCliente, "idCliente");
  const paginacion = leerPaginacion(req.query);
  const mensaje = error || paginacion.error;
  if (mensaje) return res.status(400).json({ mensaje });
  const { pagina, limite, desplazamiento } = paginacion.paginar ? paginacion : { pagina: 1, limite: 25, desplazamiento: 0 };
  try {
    const [[{ total }]] = await pool.query(
      "SELECT COUNT(*) AS total FROM documentos d JOIN expedientes e ON e.id_expediente = d.id_expediente WHERE e.id_cliente = ?",
      [id]
    );
    const [rows] = await pool.query(
      `SELECT d.id_documento, d.id_expediente, d.nombre_archivo, d.tipo_documento, d.fecha_subida, d.tamano_bytes, e.nombre AS expediente
       FROM documentos d JOIN expedientes e ON e.id_expediente = d.id_expediente
       WHERE e.id_cliente = ? ORDER BY d.fecha_subida DESC, d.id_documento DESC LIMIT ? OFFSET ?`,
      [id, limite, desplazamiento]
    );
    if (pagina === 1) registrarAccion(req.usuario.id_usuario, "Consulta de documentos del cliente", `cliente:${id}`, { datos: { documentos: Number(total) } });
    return res.json(respuestaPaginada(rows, Number(total), { pagina, limite }));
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

module.exports = { listarPorCliente, listarDocumentosDelCliente, crearExpediente, listarDocumentos, registrarDocumento };
