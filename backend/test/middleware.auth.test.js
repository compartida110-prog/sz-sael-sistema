const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = process.env.JWT_SECRET || "clave_de_prueba";

require("./helpers"); // pool simulado y sesion por defecto: estas pruebas nunca llegan a una base real
const sesion = require("../src/utils/sesion");
const { autenticar, autorizar } = require("../src/middleware/auth");

function mockRes() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
}

// autenticar ahora es asincrono (consulta la base): se espera su resultado.
async function ejecutar(req) {
  const res = mockRes();
  let siguienteLlamado = false;
  await autenticar(req, res, () => { siguienteLlamado = true; });
  return { res, siguienteLlamado };
}

const tokenDe = (payload, opciones) => jwt.sign(payload, process.env.JWT_SECRET, opciones);

test("autenticar rechaza peticiones sin token", async (t) => {
  const consulta = t.mock.method(sesion, "cargarUsuarioVigente", async () => null);
  const { res, siguienteLlamado } = await ejecutar({ headers: {} });
  assert.equal(siguienteLlamado, false);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.mensaje, "Token no proporcionado");
  assert.equal(consulta.mock.callCount(), 0, "sin token no se consulta la base");
});

test("autenticar rechaza un token invalido o mal formado", async (t) => {
  const consulta = t.mock.method(sesion, "cargarUsuarioVigente", async () => null);
  const { res, siguienteLlamado } = await ejecutar({ headers: { authorization: "Bearer esto-no-es-un-jwt" } });
  assert.equal(siguienteLlamado, false);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.mensaje, "Token invalido o expirado");
  assert.equal(consulta.mock.callCount(), 0);
});

test("autenticar rechaza un token expirado", async () => {
  const token = tokenDe({ id_usuario: 1, usuario: "lescalante", rol: "Administrador" }, { expiresIn: -10 });
  const { res, siguienteLlamado } = await ejecutar({ headers: { authorization: `Bearer ${token}` } });
  assert.equal(siguienteLlamado, false);
  assert.equal(res.statusCode, 401);
});

test("autenticar rechaza un token sin id_usuario valido", async (t) => {
  const consulta = t.mock.method(sesion, "cargarUsuarioVigente", async () => null);
  for (const payload of [{ usuario: "x", rol: "Administrador" }, { id_usuario: "1; DROP TABLE usuarios", rol: "Administrador" }, { id_usuario: { a: 1 } }]) {
    const { res, siguienteLlamado } = await ejecutar({ headers: { authorization: `Bearer ${tokenDe(payload)}` } });
    assert.equal(siguienteLlamado, false);
    assert.equal(res.statusCode, 401);
  }
  assert.equal(consulta.mock.callCount(), 0);
});

test("autenticar acepta un token valido y adjunta el usuario vigente a la peticion", async () => {
  const token = tokenDe({ id_usuario: 1, usuario: "lescalante", rol: "Administrador" });
  const req = { headers: { authorization: `Bearer ${token}` } };
  const { siguienteLlamado } = await ejecutar(req);
  assert.equal(siguienteLlamado, true);
  assert.equal(req.usuario.usuario, "lescalante");
  assert.equal(req.usuario.rol, "Administrador");
  assert.equal(req.usuario.id_usuario, 1);
});

test("autenticar usa el rol ACTUAL de la base, no el del token", async (t) => {
  t.mock.method(sesion, "cargarUsuarioVigente", async () => ({ id_usuario: 1, usuario: "lescalante", estado: "Activo", rol: "Asistente" }));
  const token = tokenDe({ id_usuario: 1, usuario: "lescalante", rol: "Administrador" });
  const req = { headers: { authorization: `Bearer ${token}` } };
  const { siguienteLlamado } = await ejecutar(req);
  assert.equal(siguienteLlamado, true);
  assert.equal(req.usuario.rol, "Asistente");
});

test("autenticar rechaza (401) a un usuario dado de baja o que ya no existe, aunque el token siga vigente", async (t) => {
  const token = tokenDe({ id_usuario: 1, usuario: "lescalante", rol: "Administrador" });
  for (const respuesta of [
    { id_usuario: 1, usuario: "lescalante", estado: "Inactivo", rol: "Administrador" },
    null,
  ]) {
    t.mock.method(sesion, "cargarUsuarioVigente", async () => respuesta);
    const { res, siguienteLlamado } = await ejecutar({ headers: { authorization: `Bearer ${token}` } });
    assert.equal(siguienteLlamado, false);
    assert.equal(res.statusCode, 401);
  }
});

test("autenticar responde 500 (sin tumbar el proceso) si la base falla al verificar la sesion", async (t) => {
  t.mock.method(sesion, "cargarUsuarioVigente", async () => { throw new Error("ECONNREFUSED"); });
  t.mock.method(console, "error", () => {});
  const token = tokenDe({ id_usuario: 1, usuario: "lescalante", rol: "Administrador" });
  const { res, siguienteLlamado } = await ejecutar({ headers: { authorization: `Bearer ${token}` } });
  assert.equal(siguienteLlamado, false);
  assert.equal(res.statusCode, 500);
  assert.doesNotMatch(JSON.stringify(res.body), /ECONNREFUSED/);
});

test("autorizar permite el acceso cuando el rol esta en la lista permitida", () => {
  const req = { usuario: { rol: "Contador" } };
  const res = mockRes();
  let siguienteLlamado = false;
  autorizar("Administrador", "Contador")(req, res, () => { siguienteLlamado = true; });
  assert.equal(siguienteLlamado, true);
});

test("autorizar bloquea un rol que no esta en la lista permitida", () => {
  const req = { usuario: { rol: "Asistente" } };
  const res = mockRes();
  let siguienteLlamado = false;
  autorizar("Administrador")(req, res, () => { siguienteLlamado = true; });
  assert.equal(siguienteLlamado, false);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.mensaje, "No tiene permisos para esta accion");
});

test("autorizar bloquea cuando no hay usuario autenticado en la peticion", () => {
  const req = {};
  const res = mockRes();
  let siguienteLlamado = false;
  autorizar("Administrador")(req, res, () => { siguienteLlamado = true; });
  assert.equal(siguienteLlamado, false);
  assert.equal(res.statusCode, 403);
});
