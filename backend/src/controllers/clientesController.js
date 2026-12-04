const pool = require("../config/db");
const { esCorreoValido, esNumeroDocumentoValido } = require("../utils/validadores");
const { validarTexto, validarEnum, leerIdParam, primerError } = require("../utils/validaciones");
const { registrarAccion, diferencias } = require("../utils/bitacora");
const { leerPaginacion, respuestaPaginada, leerOrden } = require("../utils/paginacion");
const log = require("../utils/log");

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

// Ordenes permitidos (?orden=). Todos terminan en id_cliente para que la paginacion sea estable.
const ORDENES_CLIENTES = {
  reciente: "fecha_registro DESC, id_cliente DESC",
  "nombre-asc": "razon_social_nombres ASC, id_cliente ASC",
  "nombre-desc": "razon_social_nombres DESC, id_cliente DESC",
  "documento-asc": "numero_documento ASC, id_cliente ASC",
  "documento-desc": "numero_documento DESC, id_cliente DESC",
};

// GET /api/clientes?buscar=texto&estado=Activo|Inactivo&orden=reciente|nombre-asc|...&pagina=1&limite=25
// Sin pagina ni limite devuelve un arreglo con todo; con alguno, { datos, total, pagina, limite, paginas }.
async function listarClientes(req, res) {
  const { buscar, estado, orden } = req.query;
  const paginacion = leerPaginacion(req.query);
  const ordenLeido = leerOrden(orden, ORDENES_CLIENTES, { porDefecto: "reciente" });
  const error = primerError(
    validarTexto(buscar, "buscar", { max: 100 }),
    validarEnum(estado, "estado", ESTADOS_CLIENTE, { obligatorio: false }),
    paginacion.error,
    ordenLeido.error
  );
  if (error) return res.status(400).json({ mensaje: error });
  try {
    let desde = ` FROM clientes`;
    const condiciones = [];
    const params = [];

    if (buscar && buscar.trim()) {
      condiciones.push("(razon_social_nombres LIKE ? OR numero_documento LIKE ?)");
      params.push(`%${buscar.trim()}%`, `%${buscar.trim()}%`);
    }
    if (estado) {
      condiciones.push("estado = ?");
      params.push(estado);
    }
    if (condiciones.length) desde += " WHERE " + condiciones.join(" AND ");

    const columnas = `SELECT id_cliente, tipo_cliente, razon_social_nombres, numero_documento,
                      telefono, correo, direccion, estado, fecha_registro`;
    const ordenar = ` ORDER BY ${ordenLeido.clausula}`;

    if (!paginacion.paginar) {
      const [rows] = await pool.query(columnas + desde + ordenar, params);
      return res.json(rows);
    }
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total${desde}`, params);
    const [rows] = await pool.query(`${columnas}${desde}${ordenar} LIMIT ? OFFSET ?`, [...params, paginacion.limite, paginacion.desplazamiento]);
    return res.json(respuestaPaginada(rows, total, paginacion));
  } catch (err) {
    log.error("Error al atender la peticion", err);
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
    // Consulta sensible: abrir la ficha (RUC/DNI, telefono, correo, direccion). Queda anotado quien la abrio.
    registrarAccion(req.usuario.id_usuario, "Consulta de ficha de cliente", `cliente:${id}`);
    return res.json(rows[0]);
  } catch (err) {
    log.error("Error al atender la peticion", err);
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
    registrarAccion(req.usuario.id_usuario, "Registro de cliente", `cliente:${result.insertId}`, {
      datos: { tipo_cliente, razon_social_nombres: razon_social_nombres.trim(), numero_documento: numero_documento.trim() },
    });
    return res.status(201).json({ id_cliente: result.insertId });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ mensaje: "Ya existe un cliente con ese numero de documento" });
    }
    log.error("Error al atender la peticion", err);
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
  const nuevos = {}; // los valores ya normalizados, para anotar en la bitacora que cambio
  if (razon_social_nombres !== undefined) { cambios.push("razon_social_nombres = ?"); nuevos.razon_social_nombres = razon_social_nombres.trim(); params.push(nuevos.razon_social_nombres); }
  if (telefono !== undefined) { cambios.push("telefono = ?"); nuevos.telefono = opcional(telefono); params.push(nuevos.telefono); }
  if (correo !== undefined) { cambios.push("correo = ?"); nuevos.correo = opcional(correo); params.push(nuevos.correo); }
  if (direccion !== undefined) { cambios.push("direccion = ?"); nuevos.direccion = opcional(direccion); params.push(nuevos.direccion); }
  if (estado !== undefined) { cambios.push("estado = ?"); nuevos.estado = estado; params.push(estado); }

  if (cambios.length === 0) {
    return res.status(400).json({ mensaje: "No se envio ningun campo para actualizar" });
  }

  try {
    // Lo de antes se lee para anotar en la bitacora que valores cambiaron
    const [previos] = await pool.query(
      "SELECT razon_social_nombres, telefono, correo, direccion, estado FROM clientes WHERE id_cliente = ?",
      [id]
    );
    if (previos.length === 0) {
      return res.status(404).json({ mensaje: "Cliente no encontrado" });
    }
    const [result] = await pool.query(
      `UPDATE clientes SET ${cambios.join(", ")} WHERE id_cliente = ?`,
      [...params, id]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ mensaje: "Cliente no encontrado" });
    }
    registrarAccion(
      req.usuario.id_usuario,
      "Actualizacion de cliente",
      `cliente:${id}`,
      diferencias(previos[0], nuevos, ["razon_social_nombres", "telefono", "correo", "direccion", "estado"])
    );
    return res.json({ mensaje: "Cliente actualizado" });
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al actualizar el cliente" });
  }
}

// DELETE /api/clientes/:id (baja logica)
async function eliminarCliente(req, res) {
  const { id, error } = leerIdParam(req.params.id);
  if (error) return res.status(400).json({ mensaje: error });
  try {
    const [previo] = await pool.query("SELECT estado FROM clientes WHERE id_cliente = ? LIMIT 1", [id]);
    const [result] = await pool.query("UPDATE clientes SET estado = 'Inactivo' WHERE id_cliente = ?", [id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ mensaje: "Cliente no encontrado" });
    }
    // Sin lectura previa (por ejemplo, en una prueba) el estado de antes se toma como Activo: asi la baja queda con su detalle.
    const estadoAntes = previo && previo[0] && previo[0].estado ? previo[0].estado : "Activo";
    registrarAccion(req.usuario.id_usuario, "Baja de cliente", `cliente:${id}`, diferencias({ estado: estadoAntes }, { estado: "Inactivo" }, ["estado"]));
    return res.json({ mensaje: "Cliente dado de baja" });
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al dar de baja al cliente" });
  }
}

module.exports = { listarClientes, obtenerCliente, crearCliente, actualizarCliente, eliminarCliente };
