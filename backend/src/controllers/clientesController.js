const pool = require("../config/db");
const { esCorreoValido, esNumeroDocumentoValido } = require("../utils/validadores");
const { validarTexto, validarEnum, leerIdParam, primerError } = require("../utils/validaciones");
const { registrarAccion } = require("../utils/bitacora");

// Largos maximos = columnas de docs/modelo_base_datos.sql (tabla clientes)
const TIPOS_CLIENTE = ["Natural", "Juridica"];
const ESTADOS_CLIENTE = ["Activo", "Inactivo"];
const MAX = { razon_social_nombres: 200, numero_documento: 20, telefono: 20, correo: 120, direccion: 200 };

// Convierte un campo opcional de texto: vacio o null -> null (se guarda como NULL), si no, el texto sin espacios.
const opcional = (v) => (v === undefined || v === null || String(v).trim() === "" ? null : String(v).trim());

function errorCorreo(correo) {
  if (correo === undefined || correo === null || correo === "") return null;
  return esCorreoValido(correo) ? null : "El correo no tiene un formato valido";
}

// GET /api/clientes?buscar=texto
async function listarClientes(req, res) {
  const { buscar } = req.query;
  const error = validarTexto(buscar, "buscar", { max: 100 });
  if (error) return res.status(400).json({ mensaje: error });
  try {
    let sql = `SELECT id_cliente, tipo_cliente, razon_social_nombres, numero_documento,
                      telefono, correo, direccion, estado, fecha_registro
               FROM clientes`;
    const params = [];

    if (buscar && buscar.trim()) {
      sql += ` WHERE razon_social_nombres LIKE ? OR numero_documento LIKE ?`;
      params.push(`%${buscar.trim()}%`, `%${buscar.trim()}%`);
    }
    sql += " ORDER BY fecha_registro DESC";

    const [rows] = await pool.query(sql, params);
    return res.json(rows);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ mensaje: "Error al listar clientes" });
  }
}

// GET /api/clientes/:id
async function obtenerCliente(req, res) {
  const { id, error } = leerIdParam(req.params.id);
  if (error) return res.status(400).json({ mensaje: error });
  try {
    const [rows] = await pool.query(
      "SELECT * FROM clientes WHERE id_cliente = ?",
      [id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ mensaje: "Cliente no encontrado" });
    }
    return res.json(rows[0]);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ mensaje: "Error al obtener el cliente" });
  }
}

// POST /api/clientes
async function crearCliente(req, res) {
  const { tipo_cliente, razon_social_nombres, numero_documento, telefono, correo, direccion } = req.body;

  if (!tipo_cliente || !razon_social_nombres || !numero_documento) {
    return res.status(400).json({ mensaje: "tipo_cliente, razon_social_nombres y numero_documento son obligatorios" });
  }

  const error = primerError(
    validarEnum(tipo_cliente, "tipo_cliente", TIPOS_CLIENTE),
    validarTexto(razon_social_nombres, "razon_social_nombres", { max: MAX.razon_social_nombres, obligatorio: true }),
    validarTexto(numero_documento, "numero_documento", { max: MAX.numero_documento, obligatorio: true }),
    validarTexto(telefono, "telefono", { max: MAX.telefono }),
    validarTexto(correo, "correo", { max: MAX.correo }),
    validarTexto(direccion, "direccion", { max: MAX.direccion })
  );
  if (error) return res.status(400).json({ mensaje: error });

  if (!esNumeroDocumentoValido(tipo_cliente, numero_documento)) {
    return res.status(400).json({
      mensaje: tipo_cliente === "Natural"
        ? "El DNI debe tener 8 digitos"
        : "El RUC debe tener 11 digitos",
    });
  }

  const errCorreo = errorCorreo(correo);
  if (errCorreo) return res.status(400).json({ mensaje: errCorreo });

  try {
    const [result] = await pool.query(
      `INSERT INTO clientes (tipo_cliente, razon_social_nombres, numero_documento, telefono, correo, direccion)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [tipo_cliente, razon_social_nombres.trim(), numero_documento.trim(), opcional(telefono), opcional(correo), opcional(direccion)]
    );
    registrarAccion(req.usuario.id_usuario, "Registro de cliente", `cliente:${result.insertId}`);
    return res.status(201).json({ id_cliente: result.insertId });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ mensaje: "Ya existe un cliente con ese numero de documento" });
    }
    console.error(err);
    return res.status(500).json({ mensaje: "Error al crear el cliente" });
  }
}

// PUT /api/clientes/:id
// Solo se actualizan los campos que vienen en el cuerpo. telefono, correo y direccion enviados vacios o null
// se guardan como NULL (antes el COALESCE lo impedia: no habia forma de borrar un telefono).
async function actualizarCliente(req, res) {
  const { id, error: errorId } = leerIdParam(req.params.id);
  if (errorId) return res.status(400).json({ mensaje: errorId });

  const { razon_social_nombres, telefono, correo, direccion, estado } = req.body;

  const error = primerError(
    razon_social_nombres !== undefined
      ? validarTexto(razon_social_nombres, "razon_social_nombres", { max: MAX.razon_social_nombres, obligatorio: true })
      : null,
    validarTexto(telefono, "telefono", { max: MAX.telefono }),
    validarTexto(correo, "correo", { max: MAX.correo }),
    validarTexto(direccion, "direccion", { max: MAX.direccion }),
    estado !== undefined ? validarEnum(estado, "estado", ESTADOS_CLIENTE) : null,
    errorCorreo(correo)
  );
  if (error) return res.status(400).json({ mensaje: error });

  const cambios = [];
  const params = [];
  if (razon_social_nombres !== undefined) { cambios.push("razon_social_nombres = ?"); params.push(razon_social_nombres.trim()); }
  if (telefono !== undefined) { cambios.push("telefono = ?"); params.push(opcional(telefono)); }
  if (correo !== undefined) { cambios.push("correo = ?"); params.push(opcional(correo)); }
  if (direccion !== undefined) { cambios.push("direccion = ?"); params.push(opcional(direccion)); }
  if (estado !== undefined) { cambios.push("estado = ?"); params.push(estado); }

  if (cambios.length === 0) {
    return res.status(400).json({ mensaje: "No se envio ningun campo para actualizar" });
  }

  try {
    const [result] = await pool.query(
      `UPDATE clientes SET ${cambios.join(", ")} WHERE id_cliente = ?`,
      [...params, id]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ mensaje: "Cliente no encontrado" });
    }
    registrarAccion(req.usuario.id_usuario, "Actualizacion de cliente", `cliente:${id}`);
    return res.json({ mensaje: "Cliente actualizado" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ mensaje: "Error al actualizar el cliente" });
  }
}

// DELETE /api/clientes/:id (baja logica)
async function eliminarCliente(req, res) {
  const { id, error } = leerIdParam(req.params.id);
  if (error) return res.status(400).json({ mensaje: error });
  try {
    const [result] = await pool.query("UPDATE clientes SET estado = 'Inactivo' WHERE id_cliente = ?", [id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ mensaje: "Cliente no encontrado" });
    }
    registrarAccion(req.usuario.id_usuario, "Baja de cliente", `cliente:${id}`);
    return res.json({ mensaje: "Cliente dado de baja" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ mensaje: "Error al dar de baja al cliente" });
  }
}

module.exports = { listarClientes, obtenerCliente, crearCliente, actualizarCliente, eliminarCliente };
