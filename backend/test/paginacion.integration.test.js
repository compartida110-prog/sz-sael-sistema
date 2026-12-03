// Paginacion y orden de GET /api/clientes y GET /api/vencimientos: sin ?pagina/?limite todo sigue igual (arreglo);
// con alguno responde { datos, total, pagina, limite, paginas }. La base se simula: se revisa el SQL y los parametros.
const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = process.env.JWT_SECRET || "clave_de_prueba";

const pool = require("../src/config/db");
const app = require("../src/app");
const { iniciarServidor } = require("./helpers");
const { leerPaginacion, leerOrden } = require("../src/utils/paginacion");

const cabecera = () => ({ Authorization: `Bearer ${jwt.sign({ id_usuario: 1, usuario: "prueba", rol: "Asistente" }, process.env.JWT_SECRET)}` });

// Responde 42 al COUNT y las filas dadas al resto; devuelve el espia para revisar SQL y parametros.
function simularBase(t, filas = []) {
  return t.mock.method(pool, "query", async (sql) => (/COUNT\(\*\) AS total/.test(sql) ? [[{ total: 42 }]] : [filas]));
}
const llamadas = (espia) => espia.mock.calls.map((c) => ({ sql: c.arguments[0].replace(/\s+/g, " "), params: c.arguments[1] }));

test("leerPaginacion", async (t) => {
  await t.test("sin pagina ni limite no pagina", () => {
    assert.deepEqual(leerPaginacion({}), { paginar: false });
    assert.deepEqual(leerPaginacion({ pagina: "", limite: "" }), { paginar: false });
  });
  await t.test("pagina y limite se convierten en desplazamiento", () => {
    assert.deepEqual(leerPaginacion({ pagina: "3", limite: "10" }), { paginar: true, pagina: 3, limite: 10, desplazamiento: 20 });
  });
  await t.test("solo limite -> pagina 1; solo pagina -> limite por defecto de 25", () => {
    assert.deepEqual(leerPaginacion({ limite: "50" }), { paginar: true, pagina: 1, limite: 50, desplazamiento: 0 });
    assert.deepEqual(leerPaginacion({ pagina: "2" }), { paginar: true, pagina: 2, limite: 25, desplazamiento: 25 });
  });
  await t.test("rechaza lo que no es un entero dentro de rango", () => {
    for (const q of [{ pagina: "0" }, { pagina: "-1" }, { pagina: "abc" }, { pagina: "1.5" }, { limite: "0" }, { limite: "101" }, { limite: "x" }, { pagina: "1000001" }]) {
      assert.ok(leerPaginacion(q).error, JSON.stringify(q));
    }
  });
});

test("leerOrden solo acepta identificadores de la lista", () => {
  const opciones = { a: "x ASC", b: "x DESC" };
  assert.deepEqual(leerOrden(undefined, opciones, { porDefecto: "a" }), { clausula: "x ASC" });
  assert.deepEqual(leerOrden("b", opciones, { porDefecto: "a" }), { clausula: "x DESC" });
  for (const malo of ["c", "a; DROP TABLE clientes", "toString", "__proto__", ["a"], { a: 1 }]) {
    assert.ok(leerOrden(malo, opciones, { porDefecto: "a" }).error, String(malo));
  }
});

test("GET /api/clientes", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  await t.test("sin paginar devuelve un arreglo, con el orden de siempre y sin LIMIT", async (t) => {
    const espia = simularBase(t, [{ id_cliente: 1 }]);
    const r = await fetch(`${baseUrl}/api/clientes`, { headers: cabecera() });
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), [{ id_cliente: 1 }]);
    const [consulta] = llamadas(espia);
    assert.match(consulta.sql, /ORDER BY fecha_registro DESC, id_cliente DESC$/);
    assert.doesNotMatch(consulta.sql, /LIMIT/);
    assert.equal(espia.mock.callCount(), 1);
  });

  await t.test("paginado: cuenta, pide solo la pagina y responde con total y paginas", async (t) => {
    const espia = simularBase(t, [{ id_cliente: 11 }, { id_cliente: 12 }]);
    const r = await fetch(`${baseUrl}/api/clientes?pagina=2&limite=10&buscar=ana&estado=Activo&orden=nombre-asc`, { headers: cabecera() });
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { datos: [{ id_cliente: 11 }, { id_cliente: 12 }], total: 42, pagina: 2, limite: 10, paginas: 5 });
    const [conteo, datos] = llamadas(espia);
    assert.match(conteo.sql, /^SELECT COUNT\(\*\) AS total FROM clientes WHERE \(razon_social_nombres LIKE \? OR numero_documento LIKE \?\) AND estado = \?$/);
    assert.deepEqual(conteo.params, ["%ana%", "%ana%", "Activo"]);
    assert.match(datos.sql, /ORDER BY razon_social_nombres ASC, id_cliente ASC LIMIT \? OFFSET \?$/);
    assert.deepEqual(datos.params, ["%ana%", "%ana%", "Activo", 10, 10]);
  });

  await t.test("solo ?limite= pide la primera pagina", async (t) => {
    const espia = simularBase(t);
    const r = await fetch(`${baseUrl}/api/clientes?limite=50`, { headers: cabecera() });
    assert.equal((await r.json()).pagina, 1);
    assert.deepEqual(llamadas(espia)[1].params, [50, 0]);
  });

  await t.test("el filtro de estado tambien funciona sin paginar", async (t) => {
    const espia = simularBase(t);
    await fetch(`${baseUrl}/api/clientes?estado=Inactivo`, { headers: cabecera() });
    assert.match(llamadas(espia)[0].sql, /WHERE estado = \?/);
    assert.deepEqual(llamadas(espia)[0].params, ["Inactivo"]);
  });

  await t.test("valores invalidos -> 400 y no se consulta la base", async (t) => {
    const espia = simularBase(t);
    for (const q of ["pagina=0", "pagina=abc", "limite=101", "limite=0", "estado=Otro", "orden=nombre", "orden=reciente;DROP%20TABLE%20clientes", "orden[x]=1"]) {
      const r = await fetch(`${baseUrl}/api/clientes?${q}`, { headers: cabecera() });
      assert.equal(r.status, 400, q);
    }
    assert.equal(espia.mock.callCount(), 0);
  });

  await t.test("una pagina mas alla del final devuelve datos vacios con el total real", async (t) => {
    t.mock.method(pool, "query", async (sql) => (/COUNT/.test(sql) ? [[{ total: 3 }]] : [[]]));
    const r = await (await fetch(`${baseUrl}/api/clientes?pagina=9&limite=25`, { headers: cabecera() })).json();
    assert.deepEqual(r, { datos: [], total: 3, pagina: 9, limite: 25, paginas: 1 });
  });
});

test("GET /api/vencimientos", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  await t.test("sin paginar devuelve un arreglo ordenado por fecha como siempre", async (t) => {
    const espia = simularBase(t, [{ id_vencimiento: 1 }]);
    const r = await fetch(`${baseUrl}/api/vencimientos`, { headers: cabecera() });
    assert.deepEqual(await r.json(), [{ id_vencimiento: 1 }]);
    assert.match(llamadas(espia)[0].sql, /ORDER BY v\.fecha_vencimiento ASC, v\.id_vencimiento ASC$/);
  });

  await t.test("paginado con filtros: los parametros salen en orden y al final van limite y desplazamiento", async (t) => {
    const espia = simularBase(t, [{ id_vencimiento: 5 }]);
    const r = await fetch(
      `${baseUrl}/api/vencimientos?desde=2026-12-01&hasta=2026-12-31&estado=Pendiente&id_cliente=7&orden=cliente-desc&pagina=3&limite=5`,
      { headers: cabecera() },
    );
    assert.deepEqual(await r.json(), { datos: [{ id_vencimiento: 5 }], total: 42, pagina: 3, limite: 5, paginas: 9 });
    const [conteo, datos] = llamadas(espia);
    assert.match(conteo.sql, /^SELECT COUNT\(\*\) AS total FROM vencimientos_tributarios v JOIN clientes c ON c\.id_cliente = v\.id_cliente WHERE /);
    assert.deepEqual(conteo.params, ["2026-12-01", "2026-12-31", "Pendiente", 7]);
    assert.match(datos.sql, /ORDER BY c\.razon_social_nombres DESC, v\.fecha_vencimiento ASC, v\.id_vencimiento ASC LIMIT \? OFFSET \?$/);
    assert.deepEqual(datos.params, ["2026-12-01", "2026-12-31", "Pendiente", 7, 5, 10]);
  });

  await t.test("el orden por urgencia pone vencidos, luego pendientes y al final cumplidos (con el estado calculado)", async (t) => {
    const espia = simularBase(t);
    await fetch(`${baseUrl}/api/vencimientos?orden=urgencia&pagina=1&limite=25`, { headers: cabecera() });
    const { sql } = llamadas(espia)[1];
    assert.match(sql, /ORDER BY CASE WHEN CASE WHEN v\.estado = 'Pendiente' AND v\.fecha_vencimiento < CURDATE\(\) THEN 'Vencido' ELSE v\.estado END = 'Cumplido' THEN 2 WHEN/);
    assert.match(sql, /THEN -TO_DAYS\(v\.fecha_vencimiento\) ELSE TO_DAYS\(v\.fecha_vencimiento\) END, v\.id_vencimiento ASC LIMIT/);
  });

  await t.test("valores invalidos -> 400 y no se consulta la base", async (t) => {
    const espia = simularBase(t);
    for (const q of ["pagina=0", "limite=500", "orden=fecha", "orden=urgencia;--", "pagina=1&limite=abc"]) {
      const r = await fetch(`${baseUrl}/api/vencimientos?${q}`, { headers: cabecera() });
      assert.equal(r.status, 400, q);
    }
    assert.equal(espia.mock.callCount(), 0);
  });

  await t.test("sin sesion -> 401", async () => {
    assert.equal((await fetch(`${baseUrl}/api/vencimientos?pagina=1`)).status, 401);
  });
});
