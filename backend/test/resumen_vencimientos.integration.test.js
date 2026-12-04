// GET /api/vencimientos/resumen: las cifras de Reportes y del Panel, contadas en la base con los mismos filtros del listado.
const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = process.env.JWT_SECRET || "clave_de_prueba";

const pool = require("../src/config/db");
const app = require("../src/app");
const { iniciarServidor } = require("./helpers");

const cabecera = () => ({ Authorization: `Bearer ${jwt.sign({ id_usuario: 1, usuario: "prueba", rol: "Asistente" }, process.env.JWT_SECRET)}` });
const compacto = (sql) => sql.replace(/\s+/g, " ");

test("GET /api/vencimientos/resumen", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const pedir = (consulta = "") => fetch(`${baseUrl}/api/vencimientos/resumen${consulta}`, { headers: cabecera() });

  await t.test("rechaza peticiones sin token (401)", async () => {
    assert.equal((await fetch(`${baseUrl}/api/vencimientos/resumen`)).status, 401);
  });

  await t.test("devuelve las cifras como numeros, contadas con el estado calculado", async (t) => {
    const espia = t.mock.method(pool, "query", async () => [[{ total: "6", pendientes: "3", cumplidos: "1", vencidos: "2", proximos_7_dias: "1" }]]);
    const r = await pedir();
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { total: 6, pendientes: 3, cumplidos: 1, vencidos: 2, proximos_7_dias: 1 });
    const sql = compacto(espia.mock.calls[0].arguments[0]);
    assert.match(sql, /SUM\(CASE WHEN v\.estado = 'Pendiente' AND v\.fecha_vencimiento < CURDATE\(\) THEN 'Vencido' ELSE v\.estado END = 'Vencido'\)/);
    assert.match(sql, /BETWEEN CURDATE\(\) AND DATE_ADD\(CURDATE\(\), INTERVAL 7 DAY\)/);
    assert.doesNotMatch(sql, /WHERE/);
    assert.equal(espia.mock.callCount(), 1);
  });

  await t.test("aplica los mismos filtros del listado, siempre como parametros", async (t) => {
    const espia = t.mock.method(pool, "query", async () => [[{ total: 0, pendientes: 0, cumplidos: 0, vencidos: 0, proximos_7_dias: 0 }]]);
    const r = await pedir("?desde=2026-11-01&hasta=2026-11-30&estado=Vencido&id_cliente=7");
    assert.equal(r.status, 200);
    assert.match(compacto(espia.mock.calls[0].arguments[0]), /WHERE v\.fecha_vencimiento >= \? AND v\.fecha_vencimiento <= \? AND .* = \? AND v\.id_cliente = \?$/);
    assert.deepEqual(espia.mock.calls[0].arguments[1], ["2026-11-01", "2026-11-30", "Vencido", 7]);
  });

  await t.test("rechaza (400) filtros invalidos sin llegar a la base", async (t) => {
    const espia = t.mock.method(pool, "query", async () => [[{}]]);
    for (const q of ["?desde=ayer", "?hasta=2026-13-45", "?estado=Cancelado", "?id_cliente=abc", "?estado[x]=1"]) {
      assert.equal((await pedir(q)).status, 400, q);
    }
    assert.equal(espia.mock.callCount(), 0);
  });

  await t.test("un fallo de la base responde 500 sin detalles", async (t) => {
    t.mock.method(pool, "query", async () => {
      throw new Error("detalle interno");
    });
    t.mock.method(console, "error", () => {});
    const r = await pedir();
    assert.equal(r.status, 500);
    assert.deepEqual(await r.json(), { mensaje: "Error al resumir los vencimientos" });
  });
});
