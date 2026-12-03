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

  await t.test("rechaza a un usuario inactivo aunque la contrasena sea correcta (401, no 403: no delata que existe)", async (t) => {
    const hash = await bcrypt.hash("claveCorrecta", 10);
    t.mock.method(pool, "query", async () => [[filaUsuario({ password_hash: hash, estado: "Inactivo" })]]);
    const resp = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usuario: "lescalante", password: "claveCorrecta" }),
    });
    assert.equal(resp.status, 401);
    assert.deepEqual(await resp.json(), { mensaje: "Credenciales invalidas" });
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

// ---- Login mas seguro: respuesta uniforme, tiempo parejo, limite de intentos y costo de bcrypt ----

async function intentarLogin(baseUrl, usuario, password) {
  const resp = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ usuario, password }),
  });
  return { status: resp.status, cuerpo: await resp.json() };
}

test("login: usuario inexistente, usuario inactivo y clave incorrecta dan EXACTAMENTE la misma respuesta", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const hash = await bcrypt.hash("claveCorrecta", 4);

  t.mock.method(pool, "query", async () => [[]]);
  const inexistente = await intentarLogin(baseUrl, "no_existe", "claveCorrecta");

  t.mock.method(pool, "query", async () => [[filaUsuario({ password_hash: hash, estado: "Inactivo" })]]);
  const inactivo = await intentarLogin(baseUrl, "lescalante", "claveCorrecta");

  t.mock.method(pool, "query", async () => [[filaUsuario({ password_hash: hash })]]);
  const claveMala = await intentarLogin(baseUrl, "lescalante", "otraClave");

  for (const r of [inexistente, inactivo, claveMala]) {
    assert.equal(r.status, 401);
    assert.deepEqual(r.cuerpo, { mensaje: "Credenciales invalidas" });
  }
});

test("login: si el usuario no existe o esta inactivo se ejecuta igual un bcrypt.compare (igualar el tiempo)", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const comparar = t.mock.method(bcrypt, "compare", async () => false);

  t.mock.method(pool, "query", async () => [[]]);
  await intentarLogin(baseUrl, "no_existe", "x");
  assert.equal(comparar.mock.callCount(), 1, "usuario inexistente: debe comparar contra un hash falso");
  assert.match(comparar.mock.calls[0].arguments[1], /^\$2[aby]\$/, "el hash falso tiene formato bcrypt");

  t.mock.method(pool, "query", async () => [[filaUsuario({ password_hash: "$2a$04$noimporta", estado: "Inactivo" })]]);
  await intentarLogin(baseUrl, "lescalante", "x");
  assert.equal(comparar.mock.callCount(), 2, "usuario inactivo: debe comparar contra el hash falso");
  assert.notEqual(comparar.mock.calls[1].arguments[1], "$2a$04$noimporta", "no debe usar el hash real de un inactivo");
});

test("login: un hash de costo 10 anterior sigue funcionando", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const hashAntiguo = await bcrypt.hash("claveCorrecta", 10);
  t.mock.method(pool, "query", async () => [[filaUsuario({ password_hash: hashAntiguo })]]);
  const r = await intentarLogin(baseUrl, "lescalante", "claveCorrecta");
  assert.equal(r.status, 200);
});

test("login: en NODE_ENV=test el limite de intentos no estorba (20 fallos seguidos siguen dando 401)", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(pool, "query", async () => [[]]);
  for (let i = 0; i < 20; i++) {
    const r = await intentarLogin(baseUrl, "x", "y");
    assert.equal(r.status, 401, `intento ${i + 1}`);
  }
});

test("login: el limitador responde 429 al pasar el maximo de intentos fallidos y los aciertos no cuentan", async (t) => {
  const express = require("express");
  const { crearLimitadorLogin } = require("../src/middleware/limiteLogin");
  const mini = express();
  mini.use(express.json());
  mini.post("/login", crearLimitadorLogin({ max: 3, ventanaMin: 1, omitir: () => false }), (req, res) => {
    if (req.body.ok) return res.json({ token: "t" });
    return res.status(401).json({ mensaje: "Credenciales invalidas" });
  });
  const { server, baseUrl } = await iniciarServidor(mini);
  t.after(() => server.close());

  const llamar = async (ok) => {
    const resp = await fetch(`${baseUrl}/login`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ok }),
    });
    return { status: resp.status, cuerpo: await resp.json() };
  };

  // Tres aciertos no gastan cupo...
  for (let i = 0; i < 3; i++) assert.equal((await llamar(true)).status, 200);
  // ...tres fallos si, y el cuarto ya llega bloqueado.
  for (let i = 0; i < 3; i++) assert.equal((await llamar(false)).status, 401);
  const bloqueado = await llamar(false);
  assert.equal(bloqueado.status, 429);
  assert.deepEqual(bloqueado.cuerpo, { mensaje: "Demasiados intentos, intente mas tarde" });
});

test("limitador de login: usa LOGIN_MAX_INTENTOS y LOGIN_VENTANA_MIN del entorno", async (t) => {
  const express = require("express");
  const { crearLimitadorLogin } = require("../src/middleware/limiteLogin");
  const previoMax = process.env.LOGIN_MAX_INTENTOS;
  const previoVentana = process.env.LOGIN_VENTANA_MIN;
  process.env.LOGIN_MAX_INTENTOS = "2";
  process.env.LOGIN_VENTANA_MIN = "5";
  t.after(() => {
    if (previoMax === undefined) delete process.env.LOGIN_MAX_INTENTOS; else process.env.LOGIN_MAX_INTENTOS = previoMax;
    if (previoVentana === undefined) delete process.env.LOGIN_VENTANA_MIN; else process.env.LOGIN_VENTANA_MIN = previoVentana;
  });
  const mini = express();
  mini.post("/login", crearLimitadorLogin({ omitir: () => false }), (req, res) => res.status(401).json({}));
  const { server, baseUrl } = await iniciarServidor(mini);
  t.after(() => server.close());
  const estados = [];
  for (let i = 0; i < 3; i++) estados.push((await fetch(`${baseUrl}/login`, { method: "POST" })).status);
  assert.deepEqual(estados, [401, 401, 429]);
});
