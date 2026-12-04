// Sesiones revocables (version de sesion en el token) y bloqueo temporal por usuario, de punta a punta por la API.
// La base de datos se simula (nunca se usa MySQL real).
const test = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = process.env.JWT_SECRET || "clave_de_prueba";

const pool = require("../src/config/db");
const app = require("../src/app");
const sesion = require("../src/utils/sesion");
const { iniciarServidor, sesionReal } = require("./helpers");

const post = (baseUrl, ruta, body, token) =>
  fetch(`${baseUrl}${ruta}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
const tokenDe = (sv) => jwt.sign({ id_usuario: 7, usuario: "pepe", rol: "Administrador", ...(sv === undefined ? {} : { sv }) }, process.env.JWT_SECRET);

function filaLogin(hash, extra = {}) {
  return {
    id_usuario: 7,
    nombres_apellidos: "Pepe",
    usuario: "pepe",
    password_hash: hash,
    estado: "Activo",
    debe_cambiar_password: 0,
    version_sesion: 3,
    intentos_fallidos: 0,
    bloqueado: 0,
    segundos_de_bloqueo: 0,
    nombre_rol: "Administrador",
    ...extra,
  };
}

// Base simulada del login: devuelve la fila y guarda lo que se ejecuto.
function baseDeLogin(t, fila) {
  const consultas = [];
  t.mock.method(pool, "query", async (sql, params = []) => {
    consultas.push({ sql, params });
    if (sql.includes("FROM usuarios u")) return [[fila]];
    return [{ affectedRows: 1 }];
  });
  return consultas;
}
const actualizaciones = (consultas) => consultas.filter((c) => c.sql.includes("UPDATE usuarios"));

test("el token del login lleva la version de sesion del usuario", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  baseDeLogin(t, filaLogin(await bcrypt.hash("clave-buena-1", 4)));
  const r = await post(baseUrl, "/api/auth/login", { usuario: "pepe", password: "clave-buena-1" });
  assert.equal(r.status, 200);
  assert.equal(jwt.verify((await r.json()).token, process.env.JWT_SECRET).sv, 3);
});

test("middleware: un token con otra version de sesion deja de valer (401 SESION_REVOCADA); un token antiguo sin version cuenta como 0", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const consultas = [];
  t.mock.method(pool, "query", async (sql, params = []) => {
    consultas.push({ sql, params });
    return [[]];
  });
  const vigente = (version_sesion) => async () => ({ id_usuario: 7, usuario: "pepe", estado: "Activo", rol: "Administrador", version_sesion });
  const pedir = (sv) => fetch(`${baseUrl}/api/clientes`, { headers: { Authorization: `Bearer ${tokenDe(sv)}` } });

  t.mock.method(sesion, "cargarUsuarioVigente", vigente(4));
  let r = await pedir(3);
  assert.equal(r.status, 401);
  assert.equal((await r.json()).codigo, "SESION_REVOCADA");
  assert.equal(consultas.length, 0, "una sesion revocada no llega a la base");
  assert.equal((await pedir(4)).status, 200, "la version vigente pasa");
  assert.equal((await pedir(undefined)).status, 401, "un token sin version ya no sirve cuando la version subio");

  t.mock.restoreAll();
  t.mock.method(pool, "query", async () => [[]]);
  t.mock.method(sesion, "cargarUsuarioVigente", vigente(0));
  assert.equal((await pedir(undefined)).status, 200, "sin revocaciones, un token anterior a esta version sigue valiendo hasta vencer");
});

test("la consulta de la sesion trae la version de sesion", async (t) => {
  const consultas = [];
  t.mock.method(pool, "query", async (sql) => {
    consultas.push(sql);
    return [[{ id_usuario: 7, version_sesion: 2 }]];
  });
  const u = await sesionReal({ id_usuario: 7 });
  assert.equal(u.version_sesion, 2);
  assert.match(consultas[0], /u\.version_sesion/);
});

test("POST /api/auth/logout sube la version de sesion y registra el cierre", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const consultas = [];
  t.mock.method(pool, "query", async (sql, params = []) => {
    consultas.push({ sql, params });
    return [{ affectedRows: 1 }];
  });
  assert.equal((await post(baseUrl, "/api/auth/logout")).status, 401, "sin sesion no se puede");
  const r = await post(baseUrl, "/api/auth/logout", undefined, tokenDe(0));
  assert.equal(r.status, 200);
  const u = actualizaciones(consultas)[0];
  assert.match(u.sql, /version_sesion = version_sesion \+ 1/);
  assert.deepEqual(u.params, [7]);
  await new Promise((ok) => setImmediate(ok));
  assert.deepEqual(
    consultas.filter((c) => c.sql.startsWith("INSERT INTO bitacora")).map((c) => c.params),
    [[7, "Cierre de sesion", "usuario:pepe"]],
  );
});

test("logout tambien funciona con la contrasena inicial pendiente", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(pool, "query", async () => [{ affectedRows: 1 }]);
  t.mock.method(sesion, "cargarUsuarioVigente", async () => ({ id_usuario: 7, usuario: "pepe", estado: "Activo", rol: "Asistente", debe_cambiar_password: 1 }));
  assert.equal((await post(baseUrl, "/api/auth/logout", undefined, tokenDe(0))).status, 200);
});

test("cambiar la propia contrasena sube la version y entrega un token nuevo que si vale", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(sesion, "cargarUsuarioVigente", async () => ({ id_usuario: 7, usuario: "pepe", estado: "Activo", rol: "Administrador", version_sesion: 5 }));
  const consultas = [];
  t.mock.method(pool, "query", async (sql, params = []) => {
    consultas.push({ sql, params });
    if (sql.startsWith("SELECT usuario, password_hash")) return [[{ usuario: "pepe", password_hash: bcrypt.hashSync("clave-actual-1", 4) }]];
    if (sql.startsWith("SELECT version_sesion")) return [[{ version_sesion: 6 }]];
    return [{ affectedRows: 1 }];
  });
  const r = await fetch(`${baseUrl}/api/usuarios/yo/password`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenDe(5)}` },
    body: JSON.stringify({ password_actual: "clave-actual-1", password_nueva: "clave-nueva-2026" }),
  });
  assert.equal(r.status, 200);
  const cuerpo = await r.json();
  const payload = jwt.verify(cuerpo.token, process.env.JWT_SECRET);
  assert.deepEqual([payload.id_usuario, payload.usuario, payload.rol, payload.sv], [7, "pepe", "Administrador", 6]);
  assert.match(actualizaciones(consultas)[0].sql, /version_sesion = version_sesion \+ 1/);
});

test("login: cada clave incorrecta suma un intento; al llegar al maximo se bloquea y se anota en la bitacora", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const hash = await bcrypt.hash("clave-buena-1", 4);

  let consultas = baseDeLogin(t, filaLogin(hash, { intentos_fallidos: 1 }));
  let r = await post(baseUrl, "/api/auth/login", { usuario: "pepe", password: "mala" });
  assert.equal(r.status, 401);
  let u = actualizaciones(consultas)[0];
  assert.deepEqual(u.params, [false, 15, false, 7], "no llega al maximo: solo suma");
  t.mock.restoreAll();

  consultas = baseDeLogin(t, filaLogin(hash, { intentos_fallidos: 4 }));
  r = await post(baseUrl, "/api/auth/login", { usuario: "pepe", password: "mala" });
  assert.equal(r.status, 401, "el intento que bloquea sigue siendo una credencial invalida");
  u = actualizaciones(consultas)[0];
  assert.deepEqual(u.params, [true, 15, true, 7], "es el quinto: bloquea 15 minutos y reinicia el contador");
  assert.match(u.sql, /bloqueado_hasta = IF\(\? , DATE_ADD\(NOW\(\), INTERVAL \? MINUTE\), bloqueado_hasta\)/);
  await new Promise((ok) => setImmediate(ok));
  assert.deepEqual(
    consultas.filter((c) => c.sql.startsWith("INSERT INTO bitacora")).map((c) => c.params),
    [[7, "Usuario bloqueado por intentos fallidos", "usuario:pepe"]],
  );
});

test("login: un usuario bloqueado recibe 429 aunque la clave sea correcta, y no suma intentos ni emite token", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const hash = await bcrypt.hash("clave-buena-1", 4);
  const consultas = baseDeLogin(t, filaLogin(hash, { bloqueado: 1, segundos_de_bloqueo: 590 }));
  for (const password of ["clave-buena-1", "mala"]) {
    const r = await post(baseUrl, "/api/auth/login", { usuario: "pepe", password });
    assert.equal(r.status, 429, password);
    const cuerpo = await r.json();
    assert.equal(cuerpo.codigo, "USUARIO_BLOQUEADO");
    assert.match(cuerpo.mensaje, /10 minutos/);
    assert.equal(cuerpo.token, undefined);
  }
  assert.equal(actualizaciones(consultas).length, 0);
});

test("login: un ingreso correcto reinicia los intentos; sin intentos previos no escribe nada", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const hash = await bcrypt.hash("clave-buena-1", 4);

  let consultas = baseDeLogin(t, filaLogin(hash, { intentos_fallidos: 3 }));
  assert.equal((await post(baseUrl, "/api/auth/login", { usuario: "pepe", password: "clave-buena-1" })).status, 200);
  assert.match(actualizaciones(consultas)[0].sql, /intentos_fallidos = 0, bloqueado_hasta = NULL/);
  t.mock.restoreAll();

  consultas = baseDeLogin(t, filaLogin(hash, { intentos_fallidos: 0 }));
  assert.equal((await post(baseUrl, "/api/auth/login", { usuario: "pepe", password: "clave-buena-1" })).status, 200);
  assert.equal(actualizaciones(consultas).length, 0);
});

test("login: un usuario inexistente o inactivo no acumula intentos ni se bloquea", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const hash = await bcrypt.hash("clave-buena-1", 4);
  let consultas = baseDeLogin(t, filaLogin(hash, { estado: "Inactivo", intentos_fallidos: 4 }));
  assert.equal((await post(baseUrl, "/api/auth/login", { usuario: "pepe", password: "mala" })).status, 401);
  assert.equal(actualizaciones(consultas).length, 0);
  t.mock.restoreAll();
  consultas = [];
  t.mock.method(pool, "query", async (sql, params) => {
    consultas.push({ sql, params });
    return [[]];
  });
  assert.equal((await post(baseUrl, "/api/auth/login", { usuario: "nadie", password: "mala" })).status, 401);
  assert.equal(actualizaciones(consultas).length, 0);
});

test("login: el maximo de intentos y los minutos salen del entorno", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  process.env.LOGIN_USUARIO_MAX_INTENTOS = "2";
  process.env.LOGIN_USUARIO_BLOQUEO_MIN = "30";
  t.after(() => {
    delete process.env.LOGIN_USUARIO_MAX_INTENTOS;
    delete process.env.LOGIN_USUARIO_BLOQUEO_MIN;
  });
  const consultas = baseDeLogin(t, filaLogin(await bcrypt.hash("clave-buena-1", 4), { intentos_fallidos: 1 }));
  await post(baseUrl, "/api/auth/login", { usuario: "pepe", password: "mala" });
  assert.deepEqual(actualizaciones(consultas)[0].params, [true, 30, true, 7]);
});

test("desbloquear: solo Administrador; levanta el bloqueo sin tocar la contrasena y lo anota", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const consultas = [];
  t.mock.method(pool, "query", async (sql, params = []) => {
    consultas.push({ sql, params });
    if (sql.includes("WHERE u.id_usuario")) return [[{ id_usuario: 5, usuario: "mquispe", estado: "Activo", rol: "Contador" }]];
    return [{ affectedRows: 1 }];
  });
  const llamar = (rol, id = 5) =>
    fetch(`${baseUrl}/api/usuarios/${id}/desbloquear`, {
      method: "POST",
      headers: { Authorization: `Bearer ${jwt.sign({ id_usuario: 1, usuario: "admin", rol }, process.env.JWT_SECRET)}` },
    });
  assert.equal((await llamar("Contador")).status, 403);
  assert.equal((await llamar("Administrador", "abc")).status, 400);
  const r = await llamar("Administrador");
  assert.equal(r.status, 200);
  const u = actualizaciones(consultas)[0];
  assert.match(u.sql, /SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id_usuario = \?/);
  assert.ok(!/password_hash/.test(u.sql));
  await new Promise((ok) => setImmediate(ok));
  assert.deepEqual(
    consultas.filter((c) => c.sql.startsWith("INSERT INTO bitacora")).map((c) => c.params),
    [[1, "Usuario desbloqueado", "usuario:mquispe"]],
  );
  t.mock.restoreAll();
  t.mock.method(pool, "query", async () => [[]]);
  assert.equal((await llamar("Administrador", 99)).status, 404);
});

test("dar de baja sube la version de sesion (al reactivar no vuelven a valer los tokens de antes); reactivar no la sube", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const consultas = [];
  let estadoActual = "Activo";
  t.mock.method(pool, "query", async (sql, params = []) => {
    consultas.push({ sql, params });
    if (sql.includes("WHERE u.id_usuario")) return [[{ id_usuario: 5, usuario: "mquispe", estado: estadoActual, rol: "Contador" }]];
    return [{ affectedRows: 1 }];
  });
  const patch = (estado) =>
    fetch(`${baseUrl}/api/usuarios/5`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${jwt.sign({ id_usuario: 1, usuario: "admin", rol: "Administrador" }, process.env.JWT_SECRET)}` },
      body: JSON.stringify({ estado }),
    });
  assert.equal((await patch("Inactivo")).status, 200);
  assert.match(actualizaciones(consultas).at(-1).sql, /estado = \?, version_sesion = version_sesion \+ 1/);
  estadoActual = "Inactivo";
  assert.equal((await patch("Activo")).status, 200);
  assert.ok(!/version_sesion/.test(actualizaciones(consultas).at(-1).sql));
});

test("la lista de usuarios informa cuales estan bloqueados", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const consultas = [];
  t.mock.method(pool, "query", async (sql, params = []) => {
    consultas.push({ sql, params });
    return [[{ id_usuario: 5, usuario: "mquispe", bloqueado: 1, debe_cambiar_password: 0 }]];
  });
  const r = await fetch(`${baseUrl}/api/usuarios`, {
    headers: { Authorization: `Bearer ${jwt.sign({ id_usuario: 1, usuario: "admin", rol: "Administrador" }, process.env.JWT_SECRET)}` },
  });
  assert.equal(r.status, 200);
  assert.equal((await r.json())[0].bloqueado, true);
  assert.match(consultas[0].sql, /bloqueado_hasta > NOW\(\)\) AS bloqueado/);
  assert.ok(!/password_hash/.test(consultas[0].sql));
});
