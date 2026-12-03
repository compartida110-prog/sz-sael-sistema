// Pruebas de integracion de expedientes y documentos:
// - /api/clientes/:idCliente/expedientes (listar/crear expedientes de un cliente)
// - /api/expedientes/:id/documentos (listar/registrar documentos de un expediente)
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

test("GET /api/clientes/:idCliente/expedientes", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  await t.test("rechaza peticiones sin token (401)", async () => {
    const resp = await fetch(`${baseUrl}/api/clientes/1/expedientes`);
    assert.equal(resp.status, 401);
  });

  await t.test("devuelve los expedientes del cliente a cualquier usuario autenticado", async (t) => {
    t.mock.method(pool, "query", async () => [[
      { id_expediente: 1, id_cliente: 1, nombre: "Expediente IGV 2026" },
    ]]);
    const resp = await fetch(`${baseUrl}/api/clientes/1/expedientes`, {
      headers: { Authorization: `Bearer ${tokenPara("Asistente")}` },
    });
    assert.equal(resp.status, 200);
    const data = await resp.json();
    assert.equal(data.length, 1);
    assert.equal(data[0].nombre, "Expediente IGV 2026");
  });
});

test("POST /api/clientes/:idCliente/expedientes", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  await t.test("bloquea la creacion a un rol sin permiso (Asistente) con 403", async () => {
    const resp = await fetch(`${baseUrl}/api/clientes/1/expedientes`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenPara("Asistente")}` },
      body: JSON.stringify({ nombre: "Expediente de prueba" }),
    });
    assert.equal(resp.status, 403);
  });

  await t.test("rechaza la creacion sin el nombre del expediente (400)", async () => {
    const resp = await fetch(`${baseUrl}/api/clientes/1/expedientes`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenPara("Contador")}` },
      body: JSON.stringify({ descripcion: "sin nombre" }),
    });
    assert.equal(resp.status, 400);
  });

  await t.test("permite crear un expediente a Administrador/Contador con 201", async (t) => {
    t.mock.method(pool, "query", async () => [{ insertId: 7 }]);
    const resp = await fetch(`${baseUrl}/api/clientes/1/expedientes`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenPara("Contador")}` },
      body: JSON.stringify({ nombre: "Expediente IGV 2026" }),
    });
    assert.equal(resp.status, 201);
    const data = await resp.json();
    assert.equal(data.id_expediente, 7);
  });
});

test("GET /api/expedientes/:id/documentos", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  await t.test("rechaza peticiones sin token (401)", async () => {
    const resp = await fetch(`${baseUrl}/api/expedientes/1/documentos`);
    assert.equal(resp.status, 401);
  });

  await t.test("devuelve los documentos del expediente", async (t) => {
    t.mock.method(pool, "query", async () => [[
      { id_documento: 1, id_expediente: 1, nombre_archivo: "ddjj_igv_octubre.pdf" },
    ]]);
    const resp = await fetch(`${baseUrl}/api/expedientes/1/documentos`, {
      headers: { Authorization: `Bearer ${tokenPara("Asistente")}` },
    });
    assert.equal(resp.status, 200);
    const data = await resp.json();
    assert.equal(data[0].nombre_archivo, "ddjj_igv_octubre.pdf");
  });
});

test("POST /api/expedientes/:id/documentos", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  await t.test("bloquea el registro a un rol sin permiso (Asistente) con 403", async () => {
    const resp = await fetch(`${baseUrl}/api/expedientes/1/documentos`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenPara("Asistente")}` },
      body: JSON.stringify({ nombre_archivo: "a.pdf", tipo_documento: "Declaracion", ruta_archivo: "/x/a.pdf" }),
    });
    assert.equal(resp.status, 403);
  });

  await t.test("rechaza el registro si faltan campos obligatorios (400)", async () => {
    const resp = await fetch(`${baseUrl}/api/expedientes/1/documentos`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenPara("Administrador")}` },
      body: JSON.stringify({ nombre_archivo: "a.pdf" }),
    });
    assert.equal(resp.status, 400);
  });

  await t.test("registra el documento con los campos completos (201)", async (t) => {
    t.mock.method(pool, "query", async () => [{ insertId: 3 }]);
    const resp = await fetch(`${baseUrl}/api/expedientes/1/documentos`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenPara("Administrador")}` },
      body: JSON.stringify({ nombre_archivo: "ddjj_igv_octubre.pdf", tipo_documento: "Declaracion", ruta_archivo: "/exp/1/ddjj_igv_octubre.pdf" }),
    });
    assert.equal(resp.status, 201);
    const data = await resp.json();
    assert.equal(data.id_documento, 3);
  });
});
