const pool = require("../config/db");
const { esCorreoValido, esNumeroDocumentoValido } = require("../utils/validadores");
const { registrarAccion } = require("../utils/bitacora");

// GET /api/clientes?buscar=texto
async function listarClientes(req, res) {
  const { buscar } = req.query;
  try {
    let sql = `SELECT id_cliente, tipo_cliente, razon_social_nombres, numero_documento,
                      telefono, correo, direccion, estado, fecha_registro
               FROM clientes`;
    const params = [];

    if (buscar) {
      sql += ` WHERE razon_social_nombres LIKE ? OR numero_documento LIKE ?`;
      params.push(`%${buscar}%`, `%${buscar}%`);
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
  try {
    const [rows] = await pool.query(
      "SELECT * FROM clientes WHERE id_cliente = ?",
      [req.params.id]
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

  if (!esNumeroDocumentoValido(tipo_cliente, numero_documento)) {
    return res.status(400).json({
      mensaje: tipo_cliente === "Natural"
        ? "El DNI debe tener 8 digitos"
        : "El RUC debe tener 11 digitos",
    });
  }

  if (!esCorreoValido(correo)) {
    return res.status(400).json({ mensaje: "El correo no tiene un formato valido" });
  }

  try {
    const [result] = await pool.query(
      `INSERT INTO clientes (tipo_cliente, razon_social_nombres, numero_documento, telefono, correo, direccion)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [tipo_cliente, razon_social_nombres, numero_documento, telefono || null, correo || null, direccion || null]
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
async function actualizarCliente(req, res) {
  const { razon_social_nombres, telefono, correo, direccion, estado } = req.body;

  if (correo !== undefined && correo !== null && correo !== "" && !esCorreoValido(correo)) {
    return res.status(400).json({ mensaje: "El correo no tiene un formato valido" });
  }

  try {
    const [result] = await pool.query(
      `UPDATE clientes SET
         razon_social_nombres = COALESCE(?, razon_social_nombres),
         telefono = COALESCE(?, telefono),
         correo = COALESCE(?, correo),
         direccion = COALESCE(?, direccion),
         estado = COALESCE(?, estado)
       WHERE id_cliente = ?`,
      [razon_social_nombres, telefono, correo, direccion, estado, req.params.id]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ mensaje: "Cliente no encontrado" });
    }
    registrarAccion(req.usuario.id_usuario, "Actualizacion de cliente", `cliente:${req.params.id}`);
    return res.json({ mensaje: "Cliente actualizado" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ mensaje: "Error al actualizar el cliente" });
  }
}

// DELETE /api/clientes/:id (baja logica)
async function eliminarCliente(req, res) {
  try {
    const [result] = await pool.query("UPDATE clientes SET estado = 'Inactivo' WHERE id_cliente = ?", [req.params.id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ mensaje: "Cliente no encontrado" });
    }
    registrarAccion(req.usuario.id_usuario, "Baja de cliente", `cliente:${req.params.id}`);
    return res.json({ mensaje: "Cliente dado de baja" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ mensaje: "Error al dar de baja al cliente" });
  }
}

module.exports = { listarClientes, obtenerCliente, crearCliente, actualizarCliente, eliminarCliente };
