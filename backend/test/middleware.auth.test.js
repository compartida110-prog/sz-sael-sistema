const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = process.env.JWT_SECRET || "clave_de_prueba";

const { autenticar, autorizar } = require("../src/middleware/auth");

function mockRes() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
}

test("autenticar rechaza peticiones sin token", () => {
  const req = { headers: {} };
  const res = mockRes();
  let siguienteLlamado = false;
  autenticar(req, res, () => { siguienteLlamado = true; });
  assert.equal(siguienteLlamado, false);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.mensaje, "Token no proporcionado");
});

test("autenticar rechaza un token invalido o mal formado", () => {
  const req = { headers: { authorization: "Bearer esto-no-es-un-jwt" } };
  const res = mockRes();
  let siguienteLlamado = false;
  autenticar(req, res, () => { siguienteLlamado = true; });
  assert.equal(siguienteLlamado, false);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.mensaje, "Token invalido o expirado");
});

test("autenticar rechaza un token expirado", () => {
  const token = jwt.sign({ usuario: "lescalante", rol: "Administrador" }, process.env.JWT_SECRET, { expiresIn: -10 });
  const req = { headers: { authorization: `Bearer ${token}` } };
  const res = mockRes();
  let siguienteLlamado = false;
  autenticar(req, res, () => { siguienteLlamado = true; });
  assert.equal(siguienteLlamado, false);
  assert.equal(res.statusCode, 401);
});

test("autenticar acepta un token valido y adjunta el usuario a la peticion", () => {
  const token = jwt.sign({ id_usuario: 1, usuario: "lescalante", rol: "Administrador" }, process.env.JWT_SECRET);
  const req = { headers: { authorization: `Bearer ${token}` } };
  const res = mockRes();
  let siguienteLlamado = false;
  autenticar(req, res, () => { siguienteLlamado = true; });
  assert.equal(siguienteLlamado, true);
  assert.equal(req.usuario.usuario, "lescalante");
  assert.equal(req.usuario.rol, "Administrador");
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
