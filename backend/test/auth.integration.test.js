// Pruebas de integracion del login: levantan la app real sobre un puerto local
// y simulan la base de datos (mock de pool.query), para no depender de MySQL.
const test = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = process.env.JWT_SECRET || "clave_de_prueba";

const pool = require("../src/config/db");
const app = require("../src/app");
const { iniciarServidor } = require("./helpers");

function filaUsuario(overrides = {}) {
  return {
    id_usuario: 1,
    nombres_apellidos: "Luis Mario Escalante Marca",
    usuario: "lescalante",
    password_hash: null,
    estado: "Activo",
    nombre_rol: "Administrador",
    ...overrides,
  };
}

test("POST /api/auth/login", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  await t.test("rechaza la peticion si falta usuario o contrasena", async () => {
    const resp = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuario: "lescalante" }),
    });
    assert.equal(resp.status, 400);
  });

  await t.test("rechaza credenciales de un usuario que no existe", async (t) => {
    t.mock.method(pool, "query", async () => [[]]);
    const resp = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuario: "no_existe", password: "123456" }),
    });
    assert.equal(resp.status, 401);
  });

  await t.test("rechaza la contrasena incorrecta", async (t) => {
    const hash = await bcrypt.hash("claveCorrecta", 10);
    t.mock.method(pool, "query", async () => [[filaUsuario({ password_hash: hash })]]);
    const resp = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuario: "lescalante", password: "claveIncorrecta" }),
    });
    assert.equal(resp.status, 401);
  });

  await t.test("rechaza a un usuario inactivo aunque la contrasena sea correcta", async (t) => {
    const hash = await bcrypt.hash("claveCorrecta", 10);
    t.mock.method(pool, "query", async () => [[filaUsuario({ password_hash: hash, estado: "Inactivo" })]]);
    const resp = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuario: "lescalante", password: "claveCorrecta" }),
    });
    assert.equal(resp.status, 403);
  });

  await t.test("devuelve un token valido con credenciales correctas", async (t) => {
    const hash = await bcrypt.hash("claveCorrecta", 10);
    t.mock.method(pool, "query", async () => [[filaUsuario({ password_hash: hash })]]);
    const resp = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuario: "lescalante", password: "claveCorrecta" }),
    });
    assert.equal(resp.status, 200);
    const data = await resp.json();
    assert.ok(data.token, "la respuesta debe incluir un token");
    const payload = jwt.verify(data.token, process.env.JWT_SECRET);
    assert.equal(payload.usuario, "lescalante");
    assert.equal(payload.rol, "Administrador");
    assert.equal(data.usuario.rol, "Administrador");
    // La contrasena (hash incluido) nunca debe salir en la respuesta.
    assert.equal(data.usuario.password_hash, undefined);
  });
});
