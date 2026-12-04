// GET /api/vencimientos/calendario (cifras por dia + primeros vencimientos) y GET /api/clientes/:id/documentos (paginado).
// La base se simula; el SQL de verdad (ROW_NUMBER, estado calculado) lo ejercita test/bd_real.test.js.
const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = process.env.JWT_SECRET || "clave_de_prueba";

const pool = require("../src/config/db");
const app = require("../src/app");
const { iniciarServidor } = require("./helpers");

const cabecera = () => ({ Authorization: `Bearer ${jwt.sign({ id_usuario: 1, usuario: "prueba", rol: "Asistente" }, process.env.JWT_SECRET)}` });
const compacto = (sql) => sql.replace(/\s+/g, " ");
const siguienteTurno = () => new Promise((ok) => setImmediate(ok));

test("GET /api/vencimientos/calendario", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const pedir = (consulta = "") => fetch(`${baseUrl}/api/vencimientos/calendario${consulta}`, { headers: cabecera() });

  await t.test("rechaza peticiones sin token (401)", async () => {
    assert.equal((await fetch(`${baseUrl}/api/vencimientos/calendario?desde=2026-12-01&hasta=2026-12-31`)).status, 401);
  });

  await t.test("junta las cifras de cada dia con sus primeros vencimientos y entrega numeros", async (t) => {
    const espia = t.mock.method(pool, "query", async (sql) => {
      if (/GROUP BY/.test(sql)) {
        return [[
          { fecha: "2026-12-04", total: "4", pendientes: "1", vencidos: "2", cumplidos: "1" },
          { fecha: "2026-12-10", total: "1", pendientes: "1", vencidos: "0", cumplidos: "0" },
        ]];
      }
      return [[
        { id_vencimiento: 1, id_cliente: 7, tipo_obligacion: "PDT 621", fecha: "2026-12-04", estado: "Vencido", razon_social_nombres: "Alfa SAC", n: 1 },
        { id_vencimiento: 2, id_cliente: 8, tipo_obligacion: "PDT 621", fecha: "2026-12-04", estado: "Vencido", razon_social_nombres: "Beta SAC", n: 2 },
        { id_vencimiento: 3, id_cliente: 7, tipo_obligacion: "AFP", fecha: "2026-12-10", estado: "Pendiente", razon_social_nombres: "Alfa SAC", n: 1 },
        { id_vencimiento: 9, id_cliente: 7, tipo_obligacion: "Fuera de rango", fecha: "2026-12-25", estado: "Pendiente", razon_social_nombres: "Alfa SAC", n: 1 },
      ]];
    });
    const r = await pedir("?desde=2026-11-30&hasta=2027-01-10");
    assert.equal(r.status, 200);
    const { dias } = await r.json();
    assert.deepEqual(dias.map((d) => [d.fecha, d.total, d.pendientes, d.vencidos, d.cumplidos, d.items.length]), [
      ["2026-12-04", 4, 1, 2, 1, 2],
      ["2026-12-10", 1, 1, 0, 0, 1],
    ]);
    assert.deepEqual(dias[0].items[0], { id_vencimiento: 1, id_cliente: 7, tipo_obligacion: "PDT 621", estado: "Vencido", razon_social_nombres: "Alfa SAC" });
    assert.equal(espia.mock.callCount(), 2, "una consulta de cifras y una de los primeros vencimientos");
    const sql = compacto(espia.mock.calls[1].arguments[0]);
    assert.match(sql, /ROW_NUMBER\(\) OVER \( PARTITION BY v\.fecha_vencimiento ORDER BY CASE/);
    assert.match(sql, /WHERE t\.n <= \?/);
    assert.deepEqual(espia.mock.calls[1].arguments[1], ["2026-11-30", "2027-01-10", 3], "por_dia vale 3 por defecto y todo va como parametro");
  });

  await t.test("el filtro de estado y por_dia se aplican; con por_dia=0 no se piden los vencimientos", async (t) => {
    const espia = t.mock.method(pool, "query", async () => [[{ fecha: "2026-12-04", total: 1, pendientes: 0, vencidos: 1, cumplidos: 0 }]]);
    const r = await pedir("?desde=2026-12-01&hasta=2026-12-31&estado=Vencido&por_dia=0");
    assert.equal(r.status, 200);
    assert.equal(espia.mock.callCount(), 1);
    assert.match(compacto(espia.mock.calls[0].arguments[0]), /WHERE v\.fecha_vencimiento >= \? AND v\.fecha_vencimiento <= \? AND .* = \? GROUP BY/);
    assert.deepEqual(espia.mock.calls[0].arguments[1], ["2026-12-01", "2026-12-31", "Vencido"]);
    assert.deepEqual((await r.json()).dias[0].items, []);
  });

  await t.test("un rango sin vencimientos responde una lista vacia y no pide los primeros", async (t) => {
    const espia = t.mock.method(pool, "query", async () => [[]]);
    const r = await pedir("?desde=2026-12-01&hasta=2026-12-31");
    assert.deepEqual(await r.json(), { dias: [] });
    assert.equal(espia.mock.callCount(), 1);
  });

  await t.test("rechaza (400) parametros invalidos y rangos demasiado largos sin llegar a la base", async (t) => {
    const espia = t.mock.method(pool, "query", async () => [[]]);
    for (const q of [
      "",
      "?desde=2026-12-01",
      "?hasta=2026-12-31",
      "?desde=ayer&hasta=2026-12-31",
      "?desde=2026-12-31&hasta=2026-12-01",
      "?desde=2026-01-01&hasta=2026-12-31",
      "?desde=2026-12-01&hasta=2026-12-31&estado=Cancelado",
      "?desde=2026-12-01&hasta=2026-12-31&por_dia=11",
      "?desde=2026-12-01&hasta=2026-12-31&por_dia=-1",
      "?desde=2026-12-01&hasta=2026-12-31&por_dia=x",
      "?desde[x]=1&hasta=2026-12-31",
    ]) {
      assert.equal((await pedir(q)).status, 400, q);
    }
    assert.equal((await pedir("?desde=2026-11-01&hasta=2026-12-31")).status, 200, "62 dias (dos meses) si entran");
    assert.equal(espia.mock.callCount(), 1);
  });

  await t.test("un fallo de la base responde 500 sin detalles tecnicos", async (t) => {
    t.mock.method(pool, "query", async () => {
      throw new Error("secreto interno");
    });
    const r = await pedir("?desde=2026-12-01&hasta=2026-12-31");
    assert.equal(r.status, 500);
    assert.doesNotMatch(JSON.stringify(await r.json()), /secreto/);
  });
});

test("GET /api/clientes/:id/documentos y total_documentos de los expedientes", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const pedir = (ruta) => fetch(`${baseUrl}/api/clientes${ruta}`, { headers: cabecera() });

  await t.test("rechaza peticiones sin token (401) y ids invalidos (400)", async () => {
    assert.equal((await fetch(`${baseUrl}/api/clientes/7/documentos`)).status, 401);
    assert.equal((await pedir("/abc/documentos")).status, 400);
    assert.equal((await pedir("/7/documentos?limite=500")).status, 400);
    assert.equal((await pedir("/7/documentos?pagina=0")).status, 400);
  });

  await t.test("entrega una pagina con el nombre del expediente, sin la ruta interna, y anota la consulta una sola vez", async (t) => {
    const consultas = [];
    t.mock.method(pool, "query", async (sql, params = []) => {
      consultas.push({ sql: compacto(sql), params });
      if (sql.startsWith("SELECT COUNT(*)")) return [[{ total: "7" }]];
      if (sql.includes("FROM documentos d")) return [[{ id_documento: 5, id_expediente: 2, nombre_archivo: "a.pdf", tipo_documento: "Otro", fecha_subida: "2026-12-01T10:00:00", expediente: "IGV 2026" }]];
      return [{ affectedRows: 1 }];
    });
    let r = await pedir("/7/documentos?pagina=1&limite=5");
    assert.equal(r.status, 200);
    const cuerpo = await r.json();
    assert.deepEqual([cuerpo.total, cuerpo.paginas, cuerpo.pagina, cuerpo.limite], [7, 2, 1, 5]);
    assert.equal(cuerpo.datos[0].expediente, "IGV 2026");
    const lista = consultas.find((c) => c.sql.includes("FROM documentos d") && !c.sql.startsWith("SELECT COUNT"));
    assert.doesNotMatch(lista.sql, /ruta_archivo/);
    assert.match(lista.sql, /WHERE e\.id_cliente = \? ORDER BY d\.fecha_subida DESC, d\.id_documento DESC LIMIT \? OFFSET \?/);
    assert.deepEqual(lista.params, [7, 5, 0]);
    await siguienteTurno();
    const anotadas = consultas.filter((c) => c.sql.startsWith("INSERT INTO bitacora"));
    assert.equal(anotadas.length, 1);
    assert.deepEqual([anotadas[0].params[1], anotadas[0].params[2]], ["Consulta de documentos del cliente", "cliente:7"]);

    consultas.length = 0;
    r = await pedir("/7/documentos?pagina=2&limite=5");
    assert.equal(r.status, 200);
    assert.deepEqual(consultas.find((c) => c.sql.includes("LIMIT ? OFFSET ?")).params, [7, 5, 5]);
    await siguienteTurno();
    assert.equal(consultas.filter((c) => c.sql.startsWith("INSERT INTO bitacora")).length, 0, "pasar de pagina no vuelve a anotar");
  });

  await t.test("sin pagina ni limite entrega la primera de 25", async (t) => {
    const espia = t.mock.method(pool, "query", async (sql) => (sql.startsWith("SELECT COUNT(*)") ? [[{ total: 0 }]] : [[]]));
    const r = await pedir("/7/documentos");
    assert.deepEqual(await r.json(), { datos: [], total: 0, pagina: 1, limite: 25, paginas: 1 });
    assert.deepEqual(espia.mock.calls[1].arguments[1], [7, 25, 0]);
  });

  await t.test("los expedientes de un cliente traen total_documentos como numero", async (t) => {
    const espia = t.mock.method(pool, "query", async () => [[{ id_expediente: 1, nombre: "IGV", total_documentos: "3" }, { id_expediente: 2, nombre: "Renta", total_documentos: 0 }]]);
    const r = await pedir("/7/expedientes");
    assert.deepEqual((await r.json()).map((e) => e.total_documentos), [3, 0]);
    assert.match(compacto(espia.mock.calls[0].arguments[0]), /\(SELECT COUNT\(\*\) FROM documentos d WHERE d\.id_expediente = e\.id_expediente\) AS total_documentos/);
  });
});
