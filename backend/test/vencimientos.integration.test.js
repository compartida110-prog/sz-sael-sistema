// Pruebas de integracion de /api/vencimientos: listado con filtros de fecha,
// creacion (que ademas crea la alerta asociada dentro de una transaccion) y
// cambio de estado.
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

// crearVencimiento usa pool.getConnection() (transaccion), no pool.query directo.
function conexionFalsa(queryImpl) {
  return {
    beginTransaction: async () => {},
    query: queryImpl,
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
  };
}

test("GET /api/vencimientos", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  await t.test("rechaza peticiones sin token (401)", async () => {
    const resp = await fetch(`${baseUrl}/api/vencimientos`);
    assert.equal(resp.status, 401);
  });

  await t.test("devuelve el listado a cualquier usuario autenticado", async (t) => {
    t.mock.method(pool, "query", async () => [[
      { id_vencimiento: 1, tipo_obligacion: "IGV", fecha_vencimiento: "2026-11-12", razon_social_nombres: "Juan Perez" },
    ]]);
    const resp = await fetch(`${baseUrl}/api/vencimientos?desde=2026-11-01&hasta=2026-11-30`, {
      headers: { Authorization: `Bearer ${tokenPara("Asistente")}` },
    });
    assert.equal(resp.status, 200);
    const data = await resp.json();
    assert.equal(data[0].tipo_obligacion, "IGV");
  });

  await t.test("?id_cliente= filtra por cliente con parametro (ficha del cliente)", async (t) => {
    const consulta = t.mock.method(pool, "query", async () => [[]]);
    const resp = await fetch(`${baseUrl}/api/vencimientos?id_cliente=7&estado=Pendiente`, {
      headers: { Authorization: `Bearer ${tokenPara("Asistente")}` },
    });
    assert.equal(resp.status, 200);
    const [sql, params] = consulta.mock.calls[0].arguments;
    assert.match(sql, /v\.id_cliente = \?/);
    assert.deepEqual(params, ["Pendiente", 7]);
  });

  await t.test("?id_cliente= invalido -> 400 y no consulta la base", async (t) => {
    const consulta = t.mock.method(pool, "query", async () => [[]]);
    for (const valor of ["abc", "0", "-3", "1.5"]) {
      const resp = await fetch(`${baseUrl}/api/vencimientos?id_cliente=${valor}`, {
        headers: { Authorization: `Bearer ${tokenPara("Asistente")}` },
      });
      assert.equal(resp.status, 400, `id_cliente=${valor}`);
    }
    assert.equal(consulta.mock.callCount(), 0);
  });
});

test("POST /api/vencimientos", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  await t.test("bloquea a un rol sin permiso (Asistente) con 403", async () => {
    const resp = await fetch(`${baseUrl}/api/vencimientos`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenPara("Asistente")}` },
      body: JSON.stringify({ id_cliente: 1, tipo_obligacion: "IGV", fecha_vencimiento: "2026-11-12" }),
    });
    assert.equal(resp.status, 403);
  });

  await t.test("rechaza si faltan campos obligatorios (400)", async () => {
    const resp = await fetch(`${baseUrl}/api/vencimientos`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenPara("Contador")}` },
      body: JSON.stringify({ id_cliente: 1, tipo_obligacion: "IGV" }),
    });
    assert.equal(resp.status, 400);
  });

  await t.test("rechaza una fecha con formato invalido (400)", async () => {
    const resp = await fetch(`${baseUrl}/api/vencimientos`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenPara("Contador")}` },
      body: JSON.stringify({ id_cliente: 1, tipo_obligacion: "IGV", fecha_vencimiento: "12/11/2026" }),
    });
    assert.equal(resp.status, 400);
  });

  await t.test("crea el vencimiento y su alerta en una sola transaccion (201)", async (t) => {
    t.mock.method(pool, "getConnection", async () =>
      conexionFalsa(async (sql) => {
        if (sql.startsWith("INSERT INTO vencimientos_tributarios")) return [{ insertId: 9 }];
        if (sql.startsWith("INSERT INTO alertas")) return [{ insertId: 1 }];
        return [[]];
      })
    );
    const resp = await fetch(`${baseUrl}/api/vencimientos`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenPara("Contador")}` },
      body: JSON.stringify({ id_cliente: 1, tipo_obligacion: "IGV", fecha_vencimiento: "2026-11-12" }),
    });
    assert.equal(resp.status, 201);
    const data = await resp.json();
    assert.equal(data.id_vencimiento, 9);
  });

  await t.test("revierte la transaccion y responde 500 si falla la insercion", async (t) => {
    t.mock.method(pool, "getConnection", async () =>
      conexionFalsa(async () => { throw new Error("fallo simulado de base de datos"); })
    );
    const resp = await fetch(`${baseUrl}/api/vencimientos`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenPara("Contador")}` },
      body: JSON.stringify({ id_cliente: 1, tipo_obligacion: "IGV", fecha_vencimiento: "2026-11-12" }),
    });
    assert.equal(resp.status, 500);
  });
});

test("PATCH /api/vencimientos/:id/estado", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  await t.test("bloquea a un rol sin permiso (Asistente) con 403", async () => {
    const resp = await fetch(`${baseUrl}/api/vencimientos/1/estado`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenPara("Asistente")}` },
      body: JSON.stringify({ estado: "Cumplido" }),
    });
    assert.equal(resp.status, 403);
  });

  await t.test("rechaza un estado que no es valido (400)", async () => {
    const resp = await fetch(`${baseUrl}/api/vencimientos/1/estado`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenPara("Administrador")}` },
      body: JSON.stringify({ estado: "Cancelado" }),
    });
    assert.equal(resp.status, 400);
  });

  await t.test("responde 404 si el vencimiento no existe", async (t) => {
    t.mock.method(pool, "query", async (sql) => (sql.startsWith("SELECT") ? [[]] : [{ affectedRows: 0 }]));
    const resp = await fetch(`${baseUrl}/api/vencimientos/999/estado`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenPara("Administrador")}` },
      body: JSON.stringify({ estado: "Cumplido" }),
    });
    assert.equal(resp.status, 404);
  });

  await t.test("actualiza el estado correctamente (200)", async (t) => {
    t.mock.method(pool, "query", async (sql) => (sql.startsWith("SELECT") ? [[{ estado: "Pendiente" }]] : [{ affectedRows: 1 }]));
    const resp = await fetch(`${baseUrl}/api/vencimientos/1/estado`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenPara("Administrador")}` },
      body: JSON.stringify({ estado: "Cumplido" }),
    });
    assert.equal(resp.status, 200);
  });
});
