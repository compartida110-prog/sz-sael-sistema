const pool = require("../config/db");
const { validarTexto, validarEntero, validarFecha, aEntero, primerError } = require("../utils/validaciones");
const { registrarAccion } = require("../utils/bitacora");
const { leerPeriodo, validarPeriodo, normalizarFechas, observacionGenerada } = require("../utils/cronograma");
const log = require("../utils/log");

const MAX_OBLIGACION = 100; // = vencimientos_tributarios.tipo_obligacion (la generacion copia este texto)

// GET /api/cronograma?periodo=AAAA-MM
// Fechas cargadas, ordenadas por periodo, obligacion y ultimo digito. Sin ?periodo devuelve todo.
async function listarCronograma(req, res) {
  const { periodo } = req.query;
  const error = validarPeriodo(periodo, "periodo", { obligatorio: false });
  if (error) return res.status(400).json({ mensaje: error });
  try {
    const params = [];
    let sql = `SELECT id_cronograma, obligacion, DATE_FORMAT(periodo, '%Y-%m') AS periodo, ultimo_digito, fecha_vencimiento
               FROM cronograma_obligaciones`;
    if (periodo) {
      sql += " WHERE periodo = ?";
      params.push(leerPeriodo(periodo).inicio);
    }
    sql += " ORDER BY periodo, obligacion, ultimo_digito";
    const [rows] = await pool.query(sql, params);
    return res.json(rows);
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al listar el cronograma" });
  }
}

// POST /api/cronograma   { obligacion, periodo: "AAAA-MM", fechas: { "0": "AAAA-MM-DD", ... } }
// Carga (o corrige) las fechas de una obligacion para un periodo. Si un digito ya tenia fecha, se reemplaza.
// Los vencimientos que ya se hubieran generado con la fecha anterior no cambian.
async function guardarCronograma(req, res) {
  const { obligacion, periodo, fechas } = req.body;
  const error = primerError(
    validarTexto(obligacion, "obligacion", { max: MAX_OBLIGACION, obligatorio: true }),
    validarPeriodo(periodo)
  );
  if (error) return res.status(400).json({ mensaje: error });
  const p = leerPeriodo(periodo);
  const { error: errorFechas, filas } = normalizarFechas(fechas, p.inicio);
  if (errorFechas) return res.status(400).json({ mensaje: errorFechas });

  try {
    const valores = filas.map(([digito, fecha]) => [obligacion.trim(), p.inicio, digito, fecha]);
    await pool.query(
      `INSERT INTO cronograma_obligaciones (obligacion, periodo, ultimo_digito, fecha_vencimiento) VALUES ?
       ON DUPLICATE KEY UPDATE fecha_vencimiento = VALUES(fecha_vencimiento)`,
      [valores]
    );
    registrarAccion(req.usuario.id_usuario, "Carga de cronograma", `cronograma:${periodo}`, {
      datos: { obligacion: obligacion.trim(), fechas_cargadas: filas.length },
    });
    return res.status(201).json({ guardadas: filas.length });
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al guardar el cronograma" });
  }
}

// DELETE /api/cronograma?obligacion=...&periodo=AAAA-MM&fecha=AAAA-MM-DD
// Quita del cronograma los digitos de esa obligacion y periodo que tienen esa fecha (una fila de la tabla en pantalla).
// No toca los vencimientos ya generados.
async function quitarCronograma(req, res) {
  const { obligacion, periodo, fecha } = req.query;
  const error = primerError(
    validarTexto(obligacion, "obligacion", { max: MAX_OBLIGACION, obligatorio: true }),
    validarPeriodo(periodo),
    validarFecha(fecha, "fecha")
  );
  if (error) return res.status(400).json({ mensaje: error });
  try {
    const [result] = await pool.query(
      "DELETE FROM cronograma_obligaciones WHERE obligacion = ? AND periodo = ? AND fecha_vencimiento = ?",
      [obligacion.trim(), leerPeriodo(periodo).inicio, fecha]
    );
    if (result.affectedRows === 0) return res.status(404).json({ mensaje: "No hay fechas del cronograma con esos datos" });
    registrarAccion(req.usuario.id_usuario, "Quitar fechas del cronograma", `cronograma:${periodo}`, {
      datos: { obligacion: obligacion.trim(), fecha, digitos_quitados: result.affectedRows },
    });
    return res.json({ eliminadas: result.affectedRows });
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al quitar las fechas del cronograma" });
  }
}

// Clientes que recibiran un vencimiento: juridicos activos con RUC de 11 digitos cuyo ultimo digito tiene fecha en el periodo.
// ya_existe = el cliente ya tiene un vencimiento con esa obligacion y esa fecha (cargado a mano o en una generacion anterior).
const SQL_CANDIDATOS = `
  SELECT cr.id_cronograma, cr.obligacion, cr.ultimo_digito, cr.fecha_vencimiento,
         c.id_cliente, c.razon_social_nombres,
         EXISTS (SELECT 1 FROM vencimientos_tributarios v
                 WHERE v.id_cliente = c.id_cliente AND v.tipo_obligacion = cr.obligacion
                   AND v.fecha_vencimiento = cr.fecha_vencimiento) AS ya_existe
  FROM cronograma_obligaciones cr
  JOIN clientes c ON c.tipo_cliente = 'Juridica' AND c.estado = 'Activo'
                 AND c.numero_documento REGEXP '^[0-9]{11}$'
                 AND CAST(RIGHT(c.numero_documento, 1) AS UNSIGNED) = cr.ultimo_digito
  WHERE cr.periodo = ?
  ORDER BY cr.obligacion, c.razon_social_nombres`;

// Clientes juridicos activos que NO reciben nada porque su ultimo digito no tiene fecha en ninguna obligacion del periodo.
const SQL_SIN_FECHA = `
  SELECT c.id_cliente, c.razon_social_nombres, CAST(RIGHT(c.numero_documento, 1) AS UNSIGNED) AS ultimo_digito
  FROM clientes c
  WHERE c.tipo_cliente = 'Juridica' AND c.estado = 'Activo' AND c.numero_documento REGEXP '^[0-9]{11}$'
    AND NOT EXISTS (SELECT 1 FROM cronograma_obligaciones cr
                    WHERE cr.periodo = ? AND cr.ultimo_digito = CAST(RIGHT(c.numero_documento, 1) AS UNSIGNED))
  ORDER BY c.razon_social_nombres`;

function resumir(candidatos, sinFecha) {
  const nuevos = candidatos.filter((c) => !c.ya_existe);
  return {
    por_crear: nuevos.length,
    ya_existian: candidatos.length - nuevos.length,
    clientes: new Set(nuevos.map((c) => c.id_cliente)).size,
    obligaciones: new Set(nuevos.map((c) => c.obligacion)).size,
    sin_fecha: sinFecha.map((c) => ({ id_cliente: c.id_cliente, razon_social_nombres: c.razon_social_nombres, ultimo_digito: c.ultimo_digito })),
  };
}

// POST /api/cronograma/generar   { periodo: "AAAA-MM", dias_anticipacion?: 0-365, simular?: true }
// Crea (con su alerta) el vencimiento de cada cliente juridico activo para cada obligacion del periodo, con la fecha que
// corresponde al ultimo digito de su RUC. No duplica: si el cliente ya tiene esa obligacion con esa fecha, se omite.
// Con simular=true solo cuenta lo que se crearia, sin escribir nada (la pantalla lo usa para pedir confirmacion).
async function generarVencimientos(req, res) {
  const { periodo, dias_anticipacion, simular } = req.body;
  const error = primerError(
    validarPeriodo(periodo),
    validarEntero(dias_anticipacion, "dias_anticipacion", { min: 0, max: 365, obligatorio: false }),
    simular !== undefined && typeof simular !== "boolean" ? "simular debe ser verdadero o falso" : null
  );
  if (error) return res.status(400).json({ mensaje: error });
  const p = leerPeriodo(periodo);
  const dias = aEntero(dias_anticipacion) ?? 5; // 0 es valido (avisar el mismo dia)

  let conn;
  try {
    if (simular) {
      const [candidatos] = await pool.query(SQL_CANDIDATOS, [p.inicio]);
      const [sinFecha] = await pool.query(SQL_SIN_FECHA, [p.inicio]);
      return res.json({ simulado: true, ...resumir(candidatos, sinFecha) });
    }

    conn = await pool.getConnection();
    await conn.beginTransaction();
    const [candidatos] = await conn.query(SQL_CANDIDATOS, [p.inicio]);
    const [sinFecha] = await conn.query(SQL_SIN_FECHA, [p.inicio]);
    let creados = 0;
    for (const c of candidatos) {
      if (c.ya_existe) continue;
      // Se vuelve a comprobar al insertar: si otra persona lo cargo un instante antes, no se duplica.
      const [r] = await conn.query(
        `INSERT INTO vencimientos_tributarios (id_cliente, tipo_obligacion, fecha_vencimiento, observaciones)
         SELECT ?, ?, ?, ? FROM DUAL
         WHERE NOT EXISTS (SELECT 1 FROM vencimientos_tributarios
                           WHERE id_cliente = ? AND tipo_obligacion = ? AND fecha_vencimiento = ?)`,
        [c.id_cliente, c.obligacion, c.fecha_vencimiento, observacionGenerada(p, c.ultimo_digito), c.id_cliente, c.obligacion, c.fecha_vencimiento]
      );
      if (r.affectedRows === 1) {
        await conn.query("INSERT INTO alertas (id_vencimiento, dias_anticipacion) VALUES (?, ?)", [r.insertId, dias]);
        creados++;
      }
    }
    await conn.commit();
    registrarAccion(req.usuario.id_usuario, `Generacion de ${creados} vencimientos del cronograma`, `cronograma:${periodo}`, {
      datos: { creados, ya_existian: candidatos.length - creados, clientes_sin_fecha: sinFecha.length },
    });
    const resumen = resumir(candidatos, sinFecha);
    return res.status(201).json({ simulado: false, creados, ...resumen, por_crear: 0, ya_existian: candidatos.length - creados });
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al generar los vencimientos del cronograma" });
  } finally {
    if (conn) conn.release();
  }
}

module.exports = { listarCronograma, guardarCronograma, quitarCronograma, generarVencimientos };
