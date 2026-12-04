const pool = require("../config/db");
const { validarTexto, validarEntero, validarEnum, validarFecha, leerIdParam, aEntero, primerError } = require("../utils/validaciones");
const { registrarAccion, diferencias } = require("../utils/bitacora");
const { estadoCalculadoSql } = require("../utils/estadosVencimiento");
const { leerPaginacion, respuestaPaginada, leerOrden } = require("../utils/paginacion");
const log = require("../utils/log");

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

const DESDE_SQL = ` FROM vencimientos_tributarios v
               JOIN clientes c ON c.id_cliente = v.id_cliente`;

// Los filtros ?desde, ?hasta, ?estado (el calculado) e ?id_cliente ya validados -> { donde, params }. Los comparten el listado y el resumen.
function filtrosDeVencimientos({ desde, hasta, estado, id_cliente }) {
  const params = [];
  const condiciones = [];
  if (desde) { condiciones.push("v.fecha_vencimiento >= ?"); params.push(desde); }
  if (hasta) { condiciones.push("v.fecha_vencimiento <= ?"); params.push(hasta); }
  if (estado) { condiciones.push(`${ESTADO_V} = ?`); params.push(estado); }
  if (id_cliente) { condiciones.push("v.id_cliente = ?"); params.push(aEntero(id_cliente)); }
  return { donde: condiciones.length ? " WHERE " + condiciones.join(" AND ") : "", params };
}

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
    const { donde, params } = filtrosDeVencimientos(req.query);
    const columnas = `SELECT v.id_vencimiento, v.id_cliente, v.tipo_obligacion, v.fecha_vencimiento,
                      ${ESTADO_V} AS estado, v.fecha_cumplimiento,
                      v.observaciones, c.razon_social_nombres`;
    const ordenar = ` ORDER BY ${ordenLeido.clausula}`;

    if (!paginacion.paginar) {
      const [rows] = await pool.query(columnas + DESDE_SQL + donde + ordenar, params);
      return res.json(rows);
    }
    const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total${DESDE_SQL}${donde}`, params);
    const [rows] = await pool.query(`${columnas}${DESDE_SQL}${donde}${ordenar} LIMIT ? OFFSET ?`, [
      ...params,
      paginacion.limite,
      paginacion.desplazamiento,
    ]);
    return res.json(respuestaPaginada(rows, total, paginacion));
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al listar vencimientos" });
  }
}

// GET /api/vencimientos/resumen?desde&hasta&estado&id_cliente
//   -> { total, pendientes, cumplidos, vencidos, proximos_7_dias }
// Las cifras de Reportes (con los mismos filtros que el listado) y del Panel, contadas en la base para no traer todos los
// vencimientos. "proximos_7_dias" son los pendientes que vencen entre hoy y dentro de 7 dias.
async function resumenVencimientos(req, res) {
  const { desde, hasta, estado, id_cliente } = req.query;
  const error = primerError(
    validarFecha(desde, "desde", { obligatorio: false }),
    validarFecha(hasta, "hasta", { obligatorio: false }),
    validarEnum(estado, "estado", ESTADOS_VENCIMIENTO, { obligatorio: false }),
    validarEntero(id_cliente, "id_cliente", { obligatorio: false })
  );
  if (error) return res.status(400).json({ mensaje: error });
  try {
    const { donde, params } = filtrosDeVencimientos(req.query);
    const [[fila]] = await pool.query(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(${ESTADO_V} = 'Pendiente'), 0) AS pendientes,
              COALESCE(SUM(${ESTADO_V} = 'Cumplido'), 0) AS cumplidos,
              COALESCE(SUM(${ESTADO_V} = 'Vencido'), 0) AS vencidos,
              COALESCE(SUM(${ESTADO_V} = 'Pendiente'
                           AND v.fecha_vencimiento BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY)), 0) AS proximos_7_dias
       ${DESDE_SQL}${donde}`,
      params
    );
    return res.json({
      total: Number(fila.total),
      pendientes: Number(fila.pendientes),
      cumplidos: Number(fila.cumplidos),
      vencidos: Number(fila.vencidos),
      proximos_7_dias: Number(fila.proximos_7_dias),
    });
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al resumir los vencimientos" });
  }
}

// GET /api/vencimientos/calendario?desde=YYYY-MM-DD&hasta=YYYY-MM-DD[&estado=...][&por_dia=3]
//   -> { dias: [{ fecha, total, pendientes, vencidos, cumplidos, items: [{ id_vencimiento, id_cliente, razon_social_nombres,
//                 tipo_obligacion, estado }] }] }
// Lo que dibujan las vistas Semana y Mes: por cada dia CON vencimientos, sus cifras y los primeros `por_dia` (3 por defecto, hasta
// 10; lo mas urgente primero: vencidos, pendientes y cumplidos), sin traer todos los vencimientos del rango. El detalle completo de
// un dia se pide aparte, paginado (GET /api/vencimientos?desde=D&hasta=D&pagina=...). El rango admite hasta 62 dias (un mes en la
// rejilla son 42).
const MAX_DIAS_CALENDARIO = 62;
const DIA_MS = 86400000;
async function calendarioVencimientos(req, res) {
  const { desde, hasta, estado, por_dia } = req.query;
  const error = primerError(
    validarFecha(desde, "desde"),
    validarFecha(hasta, "hasta"),
    validarEnum(estado, "estado", ESTADOS_VENCIMIENTO, { obligatorio: false }),
    validarEntero(por_dia, "por_dia", { min: 0, max: 10, obligatorio: false })
  );
  if (error) return res.status(400).json({ mensaje: error });
  const dias = (Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / DIA_MS + 1;
  if (dias < 1) return res.status(400).json({ mensaje: "hasta no puede ser anterior a desde" });
  if (dias > MAX_DIAS_CALENDARIO) return res.status(400).json({ mensaje: `El rango no puede pasar de ${MAX_DIAS_CALENDARIO} dias` });
  const porDia = por_dia === undefined || por_dia === "" ? 3 : aEntero(por_dia);
  try {
    const { donde, params } = filtrosDeVencimientos({ desde, hasta, estado });
    const [cifras] = await pool.query(
      `SELECT v.fecha_vencimiento AS fecha, COUNT(*) AS total,
              SUM(${ESTADO_V} = 'Pendiente') AS pendientes,
              SUM(${ESTADO_V} = 'Vencido') AS vencidos,
              SUM(${ESTADO_V} = 'Cumplido') AS cumplidos
       ${DESDE_SQL}${donde}
       GROUP BY v.fecha_vencimiento ORDER BY v.fecha_vencimiento`,
      params
    );
    const porFecha = new Map(
      cifras.map((f) => [
        f.fecha,
        { fecha: f.fecha, total: Number(f.total), pendientes: Number(f.pendientes), vencidos: Number(f.vencidos), cumplidos: Number(f.cumplidos), items: [] },
      ])
    );
    if (porDia > 0 && porFecha.size > 0) {
      const [items] = await pool.query(
        `SELECT * FROM (
           SELECT v.id_vencimiento, v.id_cliente, v.tipo_obligacion, v.fecha_vencimiento AS fecha, ${ESTADO_V} AS estado, c.razon_social_nombres,
                  ROW_NUMBER() OVER (
                    PARTITION BY v.fecha_vencimiento
                    ORDER BY CASE ${ESTADO_V} WHEN 'Vencido' THEN 0 WHEN 'Pendiente' THEN 1 ELSE 2 END, c.razon_social_nombres, v.id_vencimiento
                  ) AS n
           ${DESDE_SQL}${donde}
         ) t WHERE t.n <= ? ORDER BY t.fecha, t.n`,
        [...params, porDia]
      );
      items.forEach(({ fecha, n, ...item }) => {
        const dia = porFecha.get(fecha);
        if (dia) dia.items.push(item);
      });
    }
    return res.json({ dias: [...porFecha.values()] });
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al leer el calendario" });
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
    registrarAccion(req.usuario.id_usuario, "Registro de vencimiento", `vencimiento:${result.insertId}`, {
      datos: { id_cliente: aEntero(id_cliente), tipo_obligacion: tipo_obligacion.trim(), fecha_vencimiento },
    });
    return res.status(201).json({ id_vencimiento: result.insertId });
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    if (err.code === "ER_NO_REFERENCED_ROW_2") {
      return res.status(400).json({ mensaje: "El cliente indicado no existe" });
    }
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al crear el vencimiento" });
  } finally {
    if (conn) conn.release();
  }
}

// PATCH /api/vencimientos/:id/estado   { estado, fecha_cumplimiento? }
// Al marcar Cumplido se guarda fecha_cumplimiento: la que se envie (AAAA-MM-DD, no posterior a hoy), o la que ya tenia si sigue
// Cumplido, o la de hoy. Con cualquier otro estado la fecha se borra, y enviarla es un error.
async function actualizarEstado(req, res) {
  const { id, error: errorId } = leerIdParam(req.params.id);
  if (errorId) return res.status(400).json({ mensaje: errorId });
  const { estado, fecha_cumplimiento: fechaEnviada } = req.body;
  if (validarEnum(estado, "estado", ESTADOS_VENCIMIENTO)) {
    return res.status(400).json({ mensaje: "Estado invalido" });
  }
  const errorFecha = validarFecha(fechaEnviada, "fecha_cumplimiento", { obligatorio: false });
  if (errorFecha) return res.status(400).json({ mensaje: errorFecha });
  const traeFecha = fechaEnviada !== undefined && fechaEnviada !== null && fechaEnviada !== "";
  if (traeFecha && estado !== "Cumplido") {
    return res.status(400).json({ mensaje: "fecha_cumplimiento solo se envia al marcar el vencimiento como Cumplido" });
  }
  try {
    // "hoy" y la comparacion con una fecha futura salen de la base (CURDATE()), la misma hora que usa el resto del sistema
    const [previos] = await pool.query(
      "SELECT estado, fecha_cumplimiento, CURDATE() AS hoy, (? > CURDATE()) AS fecha_futura FROM vencimientos_tributarios WHERE id_vencimiento = ?",
      [traeFecha ? fechaEnviada : null, id]
    );
    if (previos.length === 0) {
      return res.status(404).json({ mensaje: "Vencimiento no encontrado" });
    }
    const previo = previos[0];
    if (Number(previo.fecha_futura) === 1) {
      return res.status(400).json({ mensaje: "La fecha de cumplimiento no puede ser posterior a hoy" });
    }
    let nuevaFecha = null;
    if (estado === "Cumplido") {
      nuevaFecha = traeFecha ? fechaEnviada : previo.estado === "Cumplido" && previo.fecha_cumplimiento ? previo.fecha_cumplimiento : previo.hoy || null;
    }
    const [result] = await pool.query(
      "UPDATE vencimientos_tributarios SET estado = ?, fecha_cumplimiento = ? WHERE id_vencimiento = ?",
      [estado, nuevaFecha, id]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ mensaje: "Vencimiento no encontrado" });
    }
    // Lo guardado (Pendiente, Cumplido o Vencido), no el estado calculado que se muestra en pantalla
    registrarAccion(
      req.usuario.id_usuario,
      `Vencimiento marcado como ${estado}`,
      `vencimiento:${id}`,
      diferencias(previo, { estado, fecha_cumplimiento: nuevaFecha }, ["estado", "fecha_cumplimiento"])
    );
    return res.json({ mensaje: "Estado actualizado" });
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al actualizar el estado" });
  }
}

module.exports = { listarVencimientos, resumenVencimientos, calendarioVencimientos, crearVencimiento, actualizarEstado };
