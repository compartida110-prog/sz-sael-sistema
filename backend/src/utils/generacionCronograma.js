// Generacion de los vencimientos del cronograma: la usan la pantalla (POST /api/cronograma/generar) y la tarea programada
// (npm run generar-cronograma). Recibe el pool para poder probarse sin base de datos real.
const { observacionGenerada, leerPeriodo } = require("./cronograma");

// Clientes que recibiran un vencimiento: activos con RUC de 11 digitos, del tipo al que aplica la fecha (aplica_a), cuyo ultimo
// digito tiene fecha en el periodo.
// ya_existe = el cliente ya tiene un vencimiento con esa obligacion y esa fecha (cargado a mano o en una generacion anterior).
const SQL_CANDIDATOS = `
  SELECT cr.id_cronograma, cr.obligacion, cr.ultimo_digito, cr.fecha_vencimiento,
         c.id_cliente, c.razon_social_nombres,
         EXISTS (SELECT 1 FROM vencimientos_tributarios v
                 WHERE v.id_cliente = c.id_cliente AND v.tipo_obligacion = cr.obligacion
                   AND v.fecha_vencimiento = cr.fecha_vencimiento) AS ya_existe
  FROM cronograma_obligaciones cr
  JOIN clientes c ON c.tipo_cliente = cr.aplica_a AND c.estado = 'Activo'
                 AND c.numero_documento REGEXP '^[0-9]{11}$'
                 AND CAST(RIGHT(c.numero_documento, 1) AS UNSIGNED) = cr.ultimo_digito
  WHERE cr.periodo = ?
  ORDER BY cr.obligacion, c.razon_social_nombres`;

// Clientes activos con RUC de 11 digitos que NO reciben nada porque su ultimo digito no tiene fecha en el periodo. Solo cuenta a los
// de un tipo para el que se cargo algun cronograma en el periodo (si no hay fechas de naturales, no se avisa de cada natural).
const SQL_SIN_FECHA = `
  SELECT c.id_cliente, c.razon_social_nombres, CAST(RIGHT(c.numero_documento, 1) AS UNSIGNED) AS ultimo_digito
  FROM clientes c
  WHERE c.estado = 'Activo' AND c.numero_documento REGEXP '^[0-9]{11}$'
    AND EXISTS (SELECT 1 FROM cronograma_obligaciones t WHERE t.periodo = ? AND t.aplica_a = c.tipo_cliente)
    AND NOT EXISTS (SELECT 1 FROM cronograma_obligaciones cr
                    WHERE cr.periodo = ? AND cr.aplica_a = c.tipo_cliente AND cr.ultimo_digito = CAST(RIGHT(c.numero_documento, 1) AS UNSIGNED))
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

// Cuenta lo que se crearia, sin escribir nada.
async function simularGeneracion(pool, periodo) {
  const p = leerPeriodo(periodo);
  const [candidatos] = await pool.query(SQL_CANDIDATOS, [p.inicio]);
  const [sinFecha] = await pool.query(SQL_SIN_FECHA, [p.inicio, p.inicio]);
  return { simulado: true, ...resumir(candidatos, sinFecha) };
}

// Crea (con su alerta) los vencimientos que falten. No duplica: si el cliente ya tiene esa obligacion con esa fecha, se omite.
// Todo en una transaccion: si algo falla no queda nada a medias.
async function generarVencimientos(pool, periodo, dias) {
  const p = leerPeriodo(periodo);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [candidatos] = await conn.query(SQL_CANDIDATOS, [p.inicio]);
    const [sinFecha] = await conn.query(SQL_SIN_FECHA, [p.inicio, p.inicio]);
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
    return { simulado: false, creados, ...resumir(candidatos, sinFecha), por_crear: 0, ya_existian: candidatos.length - creados };
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

// Cuando el contador corrige la fecha de un digito, los vencimientos que YA se generaron con la fecha anterior se mueven a la nueva, pero
// solo los que siguen siendo del cronograma y estan abiertos: se reconocen por su observacion de origen (la que escribe la generacion), su
// obligacion, su fecha anterior y el ultimo digito del RUC del cliente. No se tocan los Cumplidos ni los que el contador edito a mano
// (su observacion o fecha ya no coinciden), y se omite el cliente que ya tendria otro vencimiento de esa obligacion en la fecha nueva.
// `cambios`: [{ digito, antes, despues }]. Devuelve cuantos vencimientos se movieron. Se llama dentro de la transaccion de la carga.
async function actualizarVencimientosGenerados(conn, { obligacion, periodo, aplicaA, cambios }) {
  const p = leerPeriodo(periodo);
  let actualizados = 0;
  for (const { digito, antes, despues } of cambios) {
    const [filas] = await conn.query(
      `SELECT v.id_vencimiento
       FROM vencimientos_tributarios v JOIN clientes c ON c.id_cliente = v.id_cliente
       WHERE v.tipo_obligacion = ? AND v.fecha_vencimiento = ? AND v.observaciones = ? AND v.estado <> 'Cumplido'
         AND c.tipo_cliente = ? AND c.numero_documento REGEXP '^[0-9]{11}$' AND CAST(RIGHT(c.numero_documento, 1) AS UNSIGNED) = ?
         AND NOT EXISTS (SELECT 1 FROM vencimientos_tributarios x
                         WHERE x.id_cliente = v.id_cliente AND x.tipo_obligacion = v.tipo_obligacion AND x.fecha_vencimiento = ?)`,
      [obligacion, antes, observacionGenerada(p, digito), aplicaA, digito, despues]
    );
    if (filas.length === 0) continue;
    const [r] = await conn.query("UPDATE vencimientos_tributarios SET fecha_vencimiento = ? WHERE id_vencimiento IN (?)", [despues, filas.map((f) => f.id_vencimiento)]);
    actualizados += r.affectedRows;
  }
  return actualizados;
}

module.exports = { actualizarVencimientosGenerados, SQL_CANDIDATOS, SQL_SIN_FECHA, resumir, simularGeneracion, generarVencimientos };
