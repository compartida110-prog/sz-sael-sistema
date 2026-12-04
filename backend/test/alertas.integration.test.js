// Pruebas de integracion de /api/alertas: listado (alerta_activa y filtro ?activas=true calculados en la base, paginacion y orden),
// resumen y marcar una alerta como enviada.
const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = process.env.JWT_SECRET || "clave_de_prueba";

const pool = require("../src/config/db");
const app = require("../src/app");
const { iniciarServidor } = require("./helpers");

function tokenPara(rol) {
  return jwt.sign({ id_usuario: 1, usuario: "prueba", rol }, process.env.JWT_SECRET);
}

function filaAlerta(overrides = {}) {
  return {
    id_alerta: 1,
    dias_anticipacion: 5,
    fecha_envio: null,
    estado: "Programada",
    id_vencimiento: 10,
    tipo_obligacion: "IGV",
    fecha_vencimiento: "2026-12-10",
    estado_vencimiento: "Pendiente",
    id_cliente: 1,
    razon_social_nombres: "Juan Perez",
    dias_restantes: 3,
    ...overrides,
  };
}

test("GET /api/alertas", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  await t.test("rechaza peticiones sin token (401)", async () => {
    const resp = await fetch(`${baseUrl}/api/alertas`);
    assert.equal(resp.status, 401);
  });

  const pedir = (ruta, rol = "Asistente") => fetch(`${baseUrl}/api/alertas${ruta}`, { headers: { Authorization: `Bearer ${tokenPara(rol)}` } });
  const sqlDe = (espia, i) => espia.mock.calls[i].arguments[0].replace(/\s+/g, " ");

  await t.test("devuelve alerta_activa como booleano, tal como la calcula la base", async (t) => {
    t.mock.method(pool, "query", async () => [[filaAlerta({ id_alerta: 1, alerta_activa: 1 }), filaAlerta({ id_alerta: 2, alerta_activa: 0 })]]);
    const resp = await pedir("");
    assert.equal(resp.status, 200);
    assert.deepEqual((await resp.json()).map((a) => a.alerta_activa), [true, false]);
  });

  await t.test("la definicion de activa vive en el SQL: programada, no cumplida y dentro de la ventana de anticipacion", async (t) => {
    const espia = t.mock.method(pool, "query", async () => [[]]);
    await pedir("?activas=true");
    const sql = sqlDe(espia, 0);
    assert.match(sql, /WHERE \(a\.estado = 'Programada' AND .* <> 'Cumplido' AND DATEDIFF\(v\.fecha_vencimiento, CURDATE\(\)\) <= a\.dias_anticipacion\)/);
    assert.match(sql, /\) AS alerta_activa/);
  });

  await t.test("sin ?activas el listado no filtra; ?activas=false tampoco", async (t) => {
    const espia = t.mock.method(pool, "query", async () => [[]]);
    await pedir("");
    await pedir("?activas=false");
    for (const i of [0, 1]) assert.doesNotMatch(sqlDe(espia, i), /WHERE/);
  });

  await t.test("?estado=Enviada se pasa como parametro, junto con ?activas", async (t) => {
    const espia = t.mock.method(pool, "query", async () => [[]]);
    await pedir("?estado=Enviada&activas=true");
    assert.deepEqual(espia.mock.calls[0].arguments[1], ["Enviada"]);
    assert.match(sqlDe(espia, 0), /WHERE a\.estado = \? AND \(a\.estado = 'Programada'/);
  });

  await t.test("sin paginar: arreglo, mas proximo primero, sin LIMIT", async (t) => {
    const espia = t.mock.method(pool, "query", async () => [[filaAlerta()]]);
    const resp = await pedir("");
    assert.ok(Array.isArray(await resp.json()));
    assert.match(sqlDe(espia, 0), /ORDER BY v\.fecha_vencimiento ASC, a\.id_alerta ASC$/);
    assert.equal(espia.mock.callCount(), 1);
  });

  await t.test("paginado: cuenta, pide solo la pagina y responde con total y paginas", async (t) => {
    const espia = t.mock.method(pool, "query", async (sql) => (/COUNT\(\*\) AS total/.test(sql) ? [[{ total: 42 }]] : [[filaAlerta({ id_alerta: 11 })]]));
    const resp = await pedir("?activas=true&pagina=2&limite=10&orden=cliente-desc");
    assert.equal(resp.status, 200);
    const cuerpo = await resp.json();
    assert.deepEqual({ ...cuerpo, datos: cuerpo.datos.map((a) => a.id_alerta) }, { datos: [11], total: 42, pagina: 2, limite: 10, paginas: 5 });
    assert.match(sqlDe(espia, 0), /^SELECT COUNT\(\*\) AS total FROM alertas a JOIN .* WHERE \(a\.estado = 'Programada'/);
    assert.match(sqlDe(espia, 1), /ORDER BY c\.razon_social_nombres DESC, v\.fecha_vencimiento ASC, a\.id_alerta ASC LIMIT \? OFFSET \?$/);
    assert.deepEqual(espia.mock.calls[1].arguments[1], [10, 10]);
  });

  await t.test("rechaza (400) pagina, limite, orden o activas invalidos sin llegar a la base", async (t) => {
    const espia = t.mock.method(pool, "query", async () => [[]]);
    for (const q of ["?pagina=0", "?limite=101", "?limite=x", "?orden=otro", "?orden=vence-asc;DROP", "?activas=si"]) {
      assert.equal((await pedir(q)).status, 400, q);
    }
    assert.equal(espia.mock.callCount(), 0);
  });

  await t.test("un fallo de la base responde 500 sin detalles", async (t) => {
    t.mock.method(pool, "query", async () => { throw new Error("detalle interno"); });
    t.mock.method(console, "error", () => {});
    const resp = await pedir("?pagina=1");
    assert.equal(resp.status, 500);
    assert.deepEqual(await resp.json(), { mensaje: "Error al listar alertas" });
  });
});

test("GET /api/alertas/resumen", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const pedir = (rol = "Asistente") => fetch(`${baseUrl}/api/alertas/resumen`, { headers: { Authorization: `Bearer ${tokenPara(rol)}` } });

  await t.test("rechaza peticiones sin token (401)", async () => {
    assert.equal((await fetch(`${baseUrl}/api/alertas/resumen`)).status, 401);
  });

  await t.test("cuenta en la base: activas, por vencer y ya vencidas (cualquier rol puede verlo)", async (t) => {
    const espia = t.mock.method(pool, "query", async () => [[{ activas: "5", vencidas: "2" }]]);
    const resp = await pedir();
    assert.equal(resp.status, 200);
    assert.deepEqual(await resp.json(), { activas: 5, por_vencer: 3, vencidas: 2 });
    const sql = espia.mock.calls[0].arguments[0].replace(/\s+/g, " ");
    assert.match(sql, /COUNT\(\*\) AS activas, COALESCE\(SUM\(v\.fecha_vencimiento < CURDATE\(\)\), 0\) AS vencidas FROM alertas a JOIN .* WHERE \(a\.estado = 'Programada'/);
  });

  await t.test("sin alertas devuelve ceros", async (t) => {
    t.mock.method(pool, "query", async () => [[{ activas: 0, vencidas: null }]]);
    assert.deepEqual(await (await pedir()).json(), { activas: 0, por_vencer: 0, vencidas: 0 });
  });

  await t.test("un fallo de la base responde 500 sin detalles", async (t) => {
    t.mock.method(pool, "query", async () => { throw new Error("detalle interno"); });
    t.mock.method(console, "error", () => {});
    const resp = await pedir();
    assert.equal(resp.status, 500);
    assert.deepEqual(await resp.json(), { mensaje: "Error al resumir las alertas" });
  });
});

test("PATCH /api/alertas/:id/enviar", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  await t.test("bloquea a un rol sin permiso (Asistente) con 403", async () => {
    const resp = await fetch(`${baseUrl}/api/alertas/1/enviar`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${tokenPara("Asistente")}` },
    });
    assert.equal(resp.status, 403);
  });

  await t.test("responde 404 si la alerta no existe", async (t) => {
    t.mock.method(pool, "query", async () => [{ affectedRows: 0 }]);
    const resp = await fetch(`${baseUrl}/api/alertas/999/enviar`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${tokenPara("Administrador")}` },
    });
    assert.equal(resp.status, 404);
  });

  await t.test("marca la alerta como enviada (200)", async (t) => {
    t.mock.method(pool, "query", async () => [{ affectedRows: 1 }]);
    const resp = await fetch(`${baseUrl}/api/alertas/1/enviar`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${tokenPara("Contador")}` },
    });
    assert.equal(resp.status, 200);
  });
});
