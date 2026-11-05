// Pruebas de integracion de /api/clientes: verifican que la autenticacion y
// los permisos por rol (middleware) esten correctamente conectados a las rutas.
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

test("GET /api/clientes", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  await t.test("rechaza peticiones sin token (401)", async () => {
    const resp = await fetch(`${baseUrl}/api/clientes`);
    assert.equal(resp.status, 401);
  });

  await t.test("rechaza un token invalido (401)", async () => {
    const resp = await fetch(`${baseUrl}/api/clientes`, {
      headers: { Authorization: "Bearer token-invalido" },
    });
    assert.equal(resp.status, 401);
  });

  await t.test("devuelve la lista de clientes a cualquier usuario autenticado", async (t) => {
    t.mock.method(pool, "query", async () => [[
      { id_cliente: 1, razon_social_nombres: "Juan Perez", numero_documento: "75490717" },
    ]]);
    const resp = await fetch(`${baseUrl}/api/clientes`, {
      headers: { Authorization: `Bearer ${tokenPara("Asistente")}` },
    });
    assert.equal(resp.status, 200);
    const data = await resp.json();
    assert.equal(data.length, 1);
    assert.equal(data[0].razon_social_nombres, "Juan Perez");
  });
});

test("POST /api/clientes (creacion)", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  await t.test("bloquea la creacion a un rol sin permiso (Asistente) con 403", async () => {
    const resp = await fetch(`${baseUrl}/api/clientes`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenPara("Asistente")}` },
      body: JSON.stringify({ tipo_cliente: "Natural", razon_social_nombres: "Prueba", numero_documento: "75490717" }),
    });
    assert.equal(resp.status, 403);
  });

  await t.test("permite la creacion a Administrador y Contador", async (t) => {
    t.mock.method(pool, "query", async () => [{ insertId: 10 }]);
    for (const rol of ["Administrador", "Contador"]) {
      const resp = await fetch(`${baseUrl}/api/clientes`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenPara(rol)}` },
        body: JSON.stringify({
          tipo_cliente: "Natural",
          razon_social_nombres: "Cliente de prueba",
          numero_documento: "75490717",
        }),
      });
      assert.equal(resp.status, 201, `rol ${rol} deberia poder crear clientes`);
    }
  });
});

test("DELETE /api/clientes/:id", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  await t.test("bloquea la baja a Contador (solo Administrador puede) con 403", async () => {
    const resp = await fetch(`${baseUrl}/api/clientes/1`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${tokenPara("Contador")}` },
    });
    assert.equal(resp.status, 403);
  });
});
