const pool = require("../config/db");
const { validarTexto, validarEntero, validarEnum, validarFecha, leerIdParam, aEntero, primerError } = require("../utils/validaciones");
const { registrarAccion } = require("../utils/bitacora");
const { estadoCalculadoSql } = require("../utils/estadosVencimiento");
const { leerPaginacion, respuestaPaginada, leerOrden } = require("../utils/paginacion");

// Largos maximos y valores permitidos = docs/modelo_base_datos.sql (tabla vencimientos_tributarios)
const MAX = { tipo_obligacion: 100, observaciones: 255 };
const ESTADOS_VENCIMIENTO = ["Pendiente", "Cumplido", "Vencido"];

// Ordenes permitidos (?orden=). "urgencia": primero lo vencido (lo mas atrasado arriba), luego lo pendiente (lo mas
// cercano arriba) y al final lo cumplido (lo mas reciente arriba), igual que las pantallas. Todos terminan en
// id_vencimiento para que la paginacion sea estable.
const ESTADO_V = estadoCalculadoSql("v");
const ORDENES_VENCIMIENTOS = {
  "vence-asc": "v.fecha_vencimiento ASC, v.id_vencimiento ASC",
  "vence-desc": "v.fecha_vencimiento DESC, v.id_vencimiento DESC",
  urgencia: `CASE WHEN ${ESTADO_V} = 'Cumplido' THEN 2 WHEN ${ESTADO_V} = 'Vencido' THEN 0 ELSE 1 END,
             CASE WHEN ${ESTADO_V} = 'Cumplido' THEN -TO_DAYS(v.fecha_vencimiento) ELSE TO_DAYS(v.fecha_vencimiento) END,
             v.id_vencimiento ASC`,
  "cliente-asc": "c.razon_social_nombres ASC, v.fecha_vencimiento ASC, v.id_vencimiento ASC",
  "cliente-desc": "c.razon_social_nombres DESC, v.fecha_vencimiento ASC, v.id_vencimiento ASC",
  "obligacion-asc": "v.tipo_obligacion ASC, v.fecha_vencimiento ASC, v.id_vencimiento ASC",
  "obligacion-desc": "v.tipo_obligacion DESC, v.fecha_vencimiento ASC, v.id_vencimiento ASC",
};

// GET /api/vencimientos?desde=YYYY-MM-DD&hasta=YYYY-MM-DD&estado=Pendiente|Cumplido|Vencido&id_cliente=N
//                      &orden=vence-asc|vence-desc|urgencia|cliente-asc|...&pagina=1&limite=25
// El campo "estado" de la respuesta es el calculado: un Pendiente con fecha anterior a hoy se muestra "Vencido"
// (ver utils/estadosVencimiento.js). El filtro ?estado usa ese mismo estado calculado.
// Sin pagina ni limite devuelve un arreglo con todo; con alguno, { datos, total, pagina, limite, paginas }.
async function listarVencimientos(req, res) {
  const { desde, hasta, estado, id_cliente, orden } = req.query;
  const paginacion = leerPaginacion(req.query);
  const ordenLeido = leerOrden(orden, ORDENES_VENCIMIENTOS, { porDefecto: "vence-asc" });
  const error = primerError(
    validarFecha(desde, "desde", { obligatorio: false }),
    validarFecha(hasta, "hasta", { obligatorio: false }),
    validarEnum(estado, "estado", ESTADOS_VENCIMIENTO, { obligatorio: false }),
    validarEntero(id_cliente, "id_cliente", { obligatorio: false }),
    paginacion.error,
    ordenLeido.error
  );
  if (error) return res.status(400).json({ mensaje: error });
  try {
    const desdeSql = ` FROM vencimientos_tributarios v
               JOIN clientes c ON c.id_cliente = v.id_cliente`;
    const params = [];
    const condiciones = [];

    if (desde) { condiciones.push("v.fecha_vencimiento >= ?"); params.push(desde); }
    if (hasta) { condiciones.push("v.fecha_vencimiento <= ?"); params.push(hasta); }
    if (estado) { condiciones.push(`${estadoCalculadoSql("v")} = ?`); params.push(estado); }
    if (id_cliente) { condiciones.push("v.id_cliente = ?"); params.push(aEntero(id_cliente)); }
    const donde = condiciones.length ? " WHERE " + condiciones.join(" AND ") : "";
    const columnas = `SELECT v.id_vencimiento, v.id_cliente, v.tipo_obligacion, v.fecha_vencimiento,
                      ${ESTADO_V} AS estado,
                      v.observaciones, c.razon_social_nombres`;
    const ordenar = ` ORDER BY ${ordenLeido.clausula}`;

    if (!paginacion.paginar) {
      const [rows] = await pool.query(columnas + desdeSql + donde + ordenar, params);
      return res.json(rows);
    }
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total${desdeSql}${donde}`, params);
    const [rows] = await pool.query(`${columnas}${desdeSql}${donde}${ordenar} LIMIT ? OFFSET ?`, [
      ...params,
      paginacion.limite,
      paginacion.desplazamiento,
    ]);
    return res.json(respuestaPaginada(rows, total, paginacion));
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

  const error = primerError(
    validarEntero(id_cliente, "id_cliente"),
    validarTexto(tipo_obligacion, "tipo_obligacion", { max: MAX.tipo_obligacion, obligatorio: true }),
    validarFecha(fecha_vencimiento, "fecha_vencimiento"),
    validarTexto(observaciones, "observaciones", { max: MAX.observaciones }),
    validarEntero(dias_anticipacion_alerta, "dias_anticipacion_alerta", { min: 0, max: 365, obligatorio: false })
  );
  if (error) return res.status(400).json({ mensaje: error });

  // 0 es un valor valido (avisar el mismo dia): antes "|| 5" lo convertia en 5. Solo si no viene (o viene vacio) se usa 5.
  const dias = aEntero(dias_anticipacion_alerta) ?? 5;

  // getConnection va dentro del try: si la base esta caida debe responder 500, no dejar una promesa rechazada.
  let conn;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();
    const [result] = await conn.query(
      "INSERT INTO vencimientos_tributarios (id_cliente, tipo_obligacion, fecha_vencimiento, observaciones) VALUES (?, ?, ?, ?)",
      [aEntero(id_cliente), tipo_obligacion.trim(), fecha_vencimiento, observaciones && observaciones.trim() ? observaciones.trim() : null]
    );
    await conn.query(
      "INSERT INTO alertas (id_vencimiento, dias_anticipacion) VALUES (?, ?)",
      [result.insertId, dias]
    );
    await conn.commit();
    registrarAccion(req.usuario.id_usuario, "Registro de vencimiento", `vencimiento:${result.insertId}`);
    return res.status(201).json({ id_vencimiento: result.insertId });
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    if (err.code === "ER_NO_REFERENCED_ROW_2") {
      return res.status(400).json({ mensaje: "El cliente indicado no existe" });
    }
    console.error(err);
    return res.status(500).json({ mensaje: "Error al crear el vencimiento" });
  } finally {
    if (conn) conn.release();
  }
}

// PATCH /api/vencimientos/:id/estado
async function actualizarEstado(req, res) {
  const { id, error: errorId } = leerIdParam(req.params.id);
  if (errorId) return res.status(400).json({ mensaje: errorId });
  const { estado } = req.body;
  if (validarEnum(estado, "estado", ESTADOS_VENCIMIENTO)) {
    return res.status(400).json({ mensaje: "Estado invalido" });
  }
  try {
    const [result] = await pool.query(
      "UPDATE vencimientos_tributarios SET estado = ? WHERE id_vencimiento = ?",
      [estado, id]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ mensaje: "Vencimiento no encontrado" });
    }
    registrarAccion(req.usuario.id_usuario, `Vencimiento marcado como ${estado}`, `vencimiento:${id}`);
    return res.json({ mensaje: "Estado actualizado" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ mensaje: "Error al actualizar el estado" });
  }
}

module.exports = { listarVencimientos, crearVencimiento, actualizarEstado };
