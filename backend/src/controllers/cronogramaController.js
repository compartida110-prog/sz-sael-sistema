const pool = require("../config/db");
const { validarTexto, validarEntero, validarFecha, aEntero, primerError } = require("../utils/validaciones");
const { registrarAccion } = require("../utils/bitacora");
const { leerPeriodo, validarPeriodo, normalizarFechas } = require("../utils/cronograma");
const generacion = require("../utils/generacionCronograma");
const log = require("../utils/log");

const TIPOS = ["Juridica", "Natural"]; // a quien se aplica cada fecha (clientes.tipo_cliente); sin indicarlo, Juridica
const MAX_OBLIGACION = 100; // = vencimientos_tributarios.tipo_obligacion (la generacion copia este texto)

// GET /api/cronograma?periodo=AAAA-MM
// Fechas cargadas, ordenadas por periodo, obligacion y ultimo digito. Sin ?periodo devuelve todo.
async function listarCronograma(req, res) {
  const { periodo } = req.query;
  const error = validarPeriodo(periodo, "periodo", { obligatorio: false });
  if (error) return res.status(400).json({ mensaje: error });
  try {
    const params = [];
    let sql = `SELECT id_cronograma, obligacion, DATE_FORMAT(periodo, '%Y-%m') AS periodo, aplica_a, ultimo_digito, fecha_vencimiento
               FROM cronograma_obligaciones`;
    if (periodo) {
      sql += " WHERE periodo = ?";
      params.push(leerPeriodo(periodo).inicio);
    }
    sql += " ORDER BY periodo, aplica_a, obligacion, ultimo_digito";
    const [rows] = await pool.query(sql, params);
    return res.json(rows);
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al listar el cronograma" });
  }
}

// POST /api/cronograma   { obligacion, periodo: "AAAA-MM", aplica_a?: "Juridica" | "Natural", fechas: { "0": "AAAA-MM-DD", ... } }
// Carga (o corrige) las fechas de una obligacion para un periodo. Si un digito ya tenia fecha, se reemplaza.
// Los vencimientos ya generados con la fecha anterior que sigan abiertos y sin editar a mano pasan a la fecha nueva.
async function guardarCronograma(req, res) {
  const { obligacion, periodo, fechas } = req.body;
  const aplicaA = req.body.aplica_a ?? "Juridica";
  const error = primerError(
    validarTexto(obligacion, "obligacion", { max: MAX_OBLIGACION, obligatorio: true }),
    validarPeriodo(periodo),
    TIPOS.includes(aplicaA) ? null : "aplica_a debe ser Juridica o Natural"
  );
  if (error) return res.status(400).json({ mensaje: error });
  const p = leerPeriodo(periodo);
  const { error: errorFechas, filas } = normalizarFechas(fechas, p.inicio);
  if (errorFechas) return res.status(400).json({ mensaje: errorFechas });

  let conn;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();
    const [anteriores] = await conn.query(
      "SELECT ultimo_digito, fecha_vencimiento FROM cronograma_obligaciones WHERE obligacion = ? AND periodo = ? AND aplica_a = ? FOR UPDATE",
      [obligacion.trim(), p.inicio, aplicaA]
    );
    const fechaAnterior = new Map(anteriores.map((a) => [Number(a.ultimo_digito), String(a.fecha_vencimiento).slice(0, 10)]));
    const valores = filas.map(([digito, fecha]) => [obligacion.trim(), p.inicio, aplicaA, digito, fecha]);
    await conn.query(
      `INSERT INTO cronograma_obligaciones (obligacion, periodo, aplica_a, ultimo_digito, fecha_vencimiento) VALUES ?
       ON DUPLICATE KEY UPDATE fecha_vencimiento = VALUES(fecha_vencimiento)`,
      [valores]
    );
    // Los vencimientos ya generados con una fecha que acaba de corregirse se mueven a la nueva (ver generacionCronograma.js).
    const cambios = filas.filter(([digito, fecha]) => fechaAnterior.has(digito) && fechaAnterior.get(digito) !== fecha).map(([digito, fecha]) => ({ digito, antes: fechaAnterior.get(digito), despues: fecha }));
    const actualizados = await generacion.actualizarVencimientosGenerados(conn, { obligacion: obligacion.trim(), periodo, aplicaA, cambios });
    await conn.commit();
    registrarAccion(req.usuario.id_usuario, "Carga de cronograma", `cronograma:${periodo}`, {
      datos: { obligacion: obligacion.trim(), aplica_a: aplicaA, fechas_cargadas: filas.length, fechas_corregidas: cambios.length, vencimientos_actualizados: actualizados },
    });
    return res.status(201).json({ guardadas: filas.length, vencimientos_actualizados: actualizados });
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al guardar el cronograma" });
  } finally {
    if (conn) conn.release();
  }
}

// DELETE /api/cronograma?obligacion=...&periodo=AAAA-MM&fecha=AAAA-MM-DD[&aplica_a=Juridica|Natural]
// Quita del cronograma los digitos de esa obligacion y periodo que tienen esa fecha (una fila de la tabla en pantalla).
// No toca los vencimientos ya generados.
async function quitarCronograma(req, res) {
  const { obligacion, periodo, fecha } = req.query;
  const aplicaA = req.query.aplica_a ?? "Juridica";
  const error = primerError(
    validarTexto(obligacion, "obligacion", { max: MAX_OBLIGACION, obligatorio: true }),
    validarPeriodo(periodo),
    validarFecha(fecha, "fecha"),
    TIPOS.includes(aplicaA) ? null : "aplica_a debe ser Juridica o Natural"
  );
  if (error) return res.status(400).json({ mensaje: error });
  try {
    const [result] = await pool.query(
      "DELETE FROM cronograma_obligaciones WHERE obligacion = ? AND periodo = ? AND fecha_vencimiento = ? AND aplica_a = ?",
      [obligacion.trim(), leerPeriodo(periodo).inicio, fecha, aplicaA]
    );
    if (result.affectedRows === 0) return res.status(404).json({ mensaje: "No hay fechas del cronograma con esos datos" });
    registrarAccion(req.usuario.id_usuario, "Quitar fechas del cronograma", `cronograma:${periodo}`, {
      datos: { obligacion: obligacion.trim(), aplica_a: aplicaA, fecha, digitos_quitados: result.affectedRows },
    });
    return res.json({ eliminadas: result.affectedRows });
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al quitar las fechas del cronograma" });
  }
}

// POST /api/cronograma/generar   { periodo: "AAAA-MM", dias_anticipacion?: 0-365, simular?: true }
// Crea (con su alerta) el vencimiento de cada cliente activo (juridico o natural, segun a quien aplique la fecha) para cada
// obligacion del periodo, con la fecha que corresponde al ultimo digito de su RUC. No duplica: si el cliente ya tiene esa obligacion con esa fecha, se omite.
// Con simular=true solo cuenta lo que se crearia, sin escribir nada (la pantalla lo usa para pedir confirmacion).
async function generarVencimientos(req, res) {
  const { periodo, dias_anticipacion, simular } = req.body;
  const error = primerError(
    validarPeriodo(periodo),
    validarEntero(dias_anticipacion, "dias_anticipacion", { min: 0, max: 365, obligatorio: false }),
    simular !== undefined && typeof simular !== "boolean" ? "simular debe ser verdadero o falso" : null
  );
  if (error) return res.status(400).json({ mensaje: error });
  const dias = aEntero(dias_anticipacion) ?? 5; // 0 es valido (avisar el mismo dia)

  try {
    if (simular) return res.json(await generacion.simularGeneracion(pool, periodo));
    const r = await generacion.generarVencimientos(pool, periodo, dias);
    registrarAccion(req.usuario.id_usuario, `Generacion de ${r.creados} vencimientos del cronograma`, `cronograma:${periodo}`, {
      datos: { creados: r.creados, ya_existian: r.ya_existian, clientes_sin_fecha: r.sin_fecha.length },
    });
    return res.status(201).json(r);
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al generar los vencimientos del cronograma" });
  }
}

module.exports = { listarCronograma, guardarCronograma, quitarCronograma, generarVencimientos };
