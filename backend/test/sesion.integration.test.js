// La sesion verifica que el usuario siga activo y usa su rol ACTUAL, de punta a punta por la API.
const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = process.env.JWT_SECRET || "clave_de_prueba";

const pool = require("../src/config/db");
const app = require("../src/app");
const sesion = require("../src/utils/sesion");
const { iniciarServidor, sesionReal } = require("./helpers");

const cabecera = (rol) => ({
  "Content-Type": "application/json",
  Authorization: `Bearer ${jwt.sign({ id_usuario: 7, usuario: "pepe", rol }, process.env.JWT_SECRET)}`,
});
const vigente = (rol, estado = "Activo") => async () => ({ id_usuario: 7, usuario: "pepe", estado, rol });

test("usuario dado de baja con token vigente -> 401 en todas las rutas protegidas", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(sesion, "cargarUsuarioVigente", vigente("Administrador", "Inactivo"));
  const consultas = [];
  t.mock.method(pool, "query", async (sql) => { consultas.push(sql); return [[]]; });

  for (const [metodo, ruta, body] of [
    ["GET", "/api/clientes"], ["GET", "/api/clientes/1"], ["GET", "/api/vencimientos"], ["GET", "/api/alertas"],
    ["GET", "/api/expedientes/1/documentos"], ["GET", "/api/clientes/1/expedientes"],
    ["POST", "/api/clientes", { tipo_cliente: "Natural", razon_social_nombres: "X", numero_documento: "75490717" }],
    ["DELETE", "/api/clientes/1"],
  ]) {
    const r = await fetch(`${baseUrl}${ruta}`, { method: metodo, headers: cabecera("Administrador"), body: body ? JSON.stringify(body) : undefined });
    assert.equal(r.status, 401, `${metodo} ${ruta}`);
  }
  assert.equal(consultas.length, 0, "ninguna accion llego a la base de datos");
});

test("usuario que ya no existe en la base con token vigente -> 401", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(sesion, "cargarUsuarioVigente", async () => null);
  const r = await fetch(`${baseUrl}/api/clientes`, { headers: cabecera("Administrador") });
  assert.equal(r.status, 401);
});

test("rol cambiado en la base: se aplica el rol nuevo, no el del token", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(pool, "query", async () => [{ affectedRows: 1, insertId: 1 }]);

  // Token de Administrador, pero en la base ahora es Asistente: ya no puede dar de baja ni crear.
  t.mock.method(sesion, "cargarUsuarioVigente", vigente("Asistente"));
  let r = await fetch(`${baseUrl}/api/clientes/1`, { method: "DELETE", headers: cabecera("Administrador") });
  assert.equal(r.status, 403);
  r = await fetch(`${baseUrl}/api/clientes`, {
    method: "POST", headers: cabecera("Administrador"),
    body: JSON.stringify({ tipo_cliente: "Natural", razon_social_nombres: "X", numero_documento: "75490717" }),
  });
  assert.equal(r.status, 403);

  // Token de Asistente, pero ahora es Administrador: puede dar de baja.
  t.mock.method(sesion, "cargarUsuarioVigente", vigente("Administrador"));
  r = await fetch(`${baseUrl}/api/clientes/1`, { method: "DELETE", headers: cabecera("Asistente") });
  assert.equal(r.status, 200);
});

test("el login no pasa por la verificacion de sesion (no hay token todavia)", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const consulta = t.mock.method(sesion, "cargarUsuarioVigente", async () => null);
  t.mock.method(pool, "query", async () => [[]]);
  const r = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuario: "x", password: "y" }),
  });
  assert.equal(r.status, 401);
  assert.equal(consulta.mock.callCount(), 0);
});

test("cargarUsuarioVigente consulta usuarios y roles por id y devuelve el rol actual", async (t) => {
  const consulta = t.mock.method(pool, "query", async () => [[{ id_usuario: 7, usuario: "pepe", estado: "Activo", rol: "Contador" }]]);
  const u = await sesionReal({ id_usuario: 7 });
  assert.deepEqual(u, { id_usuario: 7, usuario: "pepe", estado: "Activo", rol: "Contador" });
  const [sql, params] = consulta.mock.calls[0].arguments;
  assert.match(sql, /JOIN roles/);
  assert.match(sql, /u\.id_usuario = \?/);
  assert.deepEqual(params, ["", 7], "primero el sid del token (vacio si no trae), luego el usuario");

  t.mock.method(pool, "query", async () => [[]]);
  assert.equal(await sesionReal({ id_usuario: 99 }), null);
});
