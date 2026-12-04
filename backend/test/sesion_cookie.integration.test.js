// Sesion del navegador en una cookie HttpOnly (utils/cookieSesion.js, middleware/csrf.js): login, renovar, cambio de contrasena y salida
// por cookie, las defensas contra CSRF y que los clientes con `Authorization: Bearer` sigan funcionando igual. La base se simula.
const test = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = process.env.JWT_SECRET || "clave_de_prueba";

const pool = require("../src/config/db");
const app = require("../src/app");
const sesion = require("../src/utils/sesion");
const { leerCookie, cookieSegura, NOMBRE_COOKIE } = require("../src/utils/cookieSesion");
const { validarConfiguracion } = require("../src/config/validarConfiguracion");
const { iniciarServidor } = require("./helpers");

const SID = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
const tokenDe = () => jwt.sign({ id_usuario: 7, usuario: "pepe", rol: "Administrador", sv: 3, sid: SID }, process.env.JWT_SECRET, { expiresIn: "8h" });
const vigente = () => async () => ({ id_usuario: 7, usuario: "pepe", estado: "Activo", rol: "Administrador", version_sesion: 3, sesion_vigente: 1, sesion_vencida: 0 });

function baseSimulada(t, respuestas = () => undefined) {
  const consultas = [];
  t.mock.method(pool, "query", async (sql, params = []) => {
    consultas.push({ sql, params });
    return respuestas(sql, params) || [{ affectedRows: 1 }];
  });
  return consultas;
}

const pedir = (baseUrl, metodo, ruta, { cookie, bearer, web = true, origen, cuerpo } = {}) =>
  fetch(`${baseUrl}${ruta}`, {
    method: metodo,
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { Cookie: `${NOMBRE_COOKIE}=${cookie}` } : {}),
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      ...(web ? { "X-Cliente": "web" } : {}),
      ...(origen ? { Origin: origen } : {}),
    },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });

// La cookie de sesion que entrega una respuesta: { valor, atributos } (los atributos en minusculas).
function cookieDe(respuesta) {
  const linea = respuesta.headers.getSetCookie().find((c) => c.startsWith(`${NOMBRE_COOKIE}=`));
  if (!linea) return null;
  const [par, ...atributos] = linea.split(";").map((s) => s.trim());
  return { valor: decodeURIComponent(par.slice(NOMBRE_COOKIE.length + 1)), atributos: atributos.map((a) => a.toLowerCase()), linea };
}

const usuarioDeLogin = (hash) => ({
  id_usuario: 7,
  nombres_apellidos: "Pepe",
  usuario: "pepe",
  password_hash: hash,
  estado: "Activo",
  debe_cambiar_password: 0,
  version_sesion: 3,
  intentos_fallidos: 0,
  bloqueado: 0,
  ip_registrada: 0,
  ip_intentos: 0,
  ip_bloqueado: 0,
  nombre_rol: "Administrador",
});
const simularLogin = (t) => {
  const hash = bcrypt.hashSync("clave-buena-1", 4);
  return baseSimulada(t, (sql) => (sql.includes("FROM usuarios u") ? [[usuarioDeLogin(hash)]] : undefined));
};
const ingresar = (baseUrl, web) => pedir(baseUrl, "POST", "/api/auth/login", { web, cuerpo: { usuario: "pepe", password: "clave-buena-1" } });

test("login con X-Cliente: web deja el token en una cookie HttpOnly y SameSite=Strict, y no lo entrega en el cuerpo", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  simularLogin(t);
  const r = await ingresar(baseUrl, true);
  assert.equal(r.status, 200);
  const cuerpo = await r.json();
  assert.equal(cuerpo.token, undefined, "el JavaScript de la pagina nunca ve el token");
  assert.equal(cuerpo.usuario.usuario, "pepe");
  const c = cookieDe(r);
  assert.ok(c, "hay cookie de sesion");
  assert.deepEqual(
    ["httponly", "samesite=strict", "path=/api"].filter((a) => !c.atributos.includes(a)),
    [],
  );
  assert.ok(!c.atributos.includes("secure"), "por HTTP plano (localhost) no es Secure, o el navegador la descartaria");
  const payload = jwt.verify(c.valor, process.env.JWT_SECRET);
  assert.match(payload.sid, /^[0-9a-f]{32}$/);
  assert.deepEqual([cuerpo.emitido_en, cuerpo.expira_en], [payload.iat, payload.exp], "el navegador solo sabe cuando renovar");
  const duracion = c.atributos.find((a) => a.startsWith("max-age="));
  assert.ok(Math.abs(Number(duracion.slice(8)) - (payload.exp - payload.iat)) <= 5, "la cookie dura lo que el token");
});

test("login sin la cabecera (scripts, herramientas) sigue entregando el token en el cuerpo y no pone cookie", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  simularLogin(t);
  const r = await ingresar(baseUrl, false);
  assert.equal(r.status, 200);
  assert.ok(jwt.verify((await r.json()).token, process.env.JWT_SECRET).sid);
  assert.equal(cookieDe(r), null);
});

test("la cookie autentica igual que el encabezado Authorization; el encabezado manda si vienen los dos; una cookie falsa es 401", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(sesion, "cargarUsuarioVigente", vigente());
  baseSimulada(t, () => [[]]);
  assert.equal((await pedir(baseUrl, "GET", "/api/clientes", { cookie: tokenDe() })).status, 200);
  assert.equal((await pedir(baseUrl, "GET", "/api/clientes", { bearer: tokenDe() })).status, 200);
  assert.equal((await pedir(baseUrl, "GET", "/api/clientes", { bearer: tokenDe(), cookie: "basura" })).status, 200, "manda el encabezado");
  assert.equal((await pedir(baseUrl, "GET", "/api/clientes", { cookie: "basura" })).status, 401);
  assert.equal((await pedir(baseUrl, "GET", "/api/clientes", {})).status, 401);
});

test("CSRF: un cambio con la cookie exige X-Cliente: web y un Origin permitido; lecturas y Authorization no se tocan", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(sesion, "cargarUsuarioVigente", vigente());
  const consultas = baseSimulada(t, () => [[]]);
  const cookie = tokenDe();

  // Un formulario de otro sitio manda la cookie pero no puede poner X-Cliente
  let r = await pedir(baseUrl, "POST", "/api/auth/logout", { cookie, web: false });
  assert.equal(r.status, 403);
  assert.equal((await r.json()).codigo, "CSRF");
  assert.ok(!consultas.some((c) => c.sql.startsWith("UPDATE sesiones")), "no cerro nada");

  // Con la cabecera pero desde otro sitio (Origin ajeno)
  r = await pedir(baseUrl, "POST", "/api/auth/logout", { cookie, origen: "https://sitio-malo.example" });
  assert.equal(r.status, 403);
  assert.equal((await r.json()).codigo, "CSRF");

  // Origenes validos: el mismo sitio que sirve la API y los de CORS_ORIGIN
  const mismoSitio = baseUrl;
  assert.equal((await pedir(baseUrl, "POST", "/api/auth/renovar", { cookie, origen: mismoSitio })).status, 200);
  process.env.CORS_ORIGIN = "http://localhost:5500";
  t.after(() => delete process.env.CORS_ORIGIN);
  assert.equal((await pedir(baseUrl, "POST", "/api/auth/renovar", { cookie, origen: "http://localhost:5500" })).status, 200);
  assert.equal((await pedir(baseUrl, "POST", "/api/auth/renovar", { cookie })).status, 200, "sin Origin (no es navegador) basta la cabecera");

  // Las lecturas no se bloquean; con Authorization no hay cookie que falsificar
  assert.equal((await pedir(baseUrl, "GET", "/api/clientes", { cookie, web: false, origen: "https://sitio-malo.example" })).status, 200);
  assert.equal((await pedir(baseUrl, "POST", "/api/auth/renovar", { bearer: cookie, cookie, web: false })).status, 200);
});

test("renovar: por cookie entrega otra cookie y ningun token; por Authorization entrega el token y ninguna cookie", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(sesion, "cargarUsuarioVigente", vigente());
  baseSimulada(t);
  let r = await pedir(baseUrl, "POST", "/api/auth/renovar", { cookie: tokenDe() });
  assert.equal(r.status, 200);
  const cuerpo = await r.json();
  assert.equal(cuerpo.token, undefined);
  const c = cookieDe(r);
  const payload = jwt.verify(c.valor, process.env.JWT_SECRET);
  assert.deepEqual([payload.sid, payload.sv, cuerpo.expira_en], [SID, 3, payload.exp]);

  r = await pedir(baseUrl, "POST", "/api/auth/renovar", { bearer: tokenDe(), web: false });
  assert.equal(cookieDe(r), null);
  assert.ok(jwt.verify((await r.json()).token, process.env.JWT_SECRET));
});

test("cambiar la propia contrasena por cookie reemplaza la cookie (sesion nueva) y no entrega el token", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(sesion, "cargarUsuarioVigente", vigente());
  baseSimulada(t, (sql) => {
    if (sql.startsWith("SELECT usuario, password_hash")) return [[{ usuario: "pepe", password_hash: bcrypt.hashSync("clave-actual-1", 4) }]];
    if (sql.startsWith("SELECT version_sesion")) return [[{ version_sesion: 4 }]];
  });
  const r = await pedir(baseUrl, "PATCH", "/api/usuarios/yo/password", {
    cookie: tokenDe(),
    cuerpo: { password_actual: "clave-actual-1", password_nueva: "clave-nueva-2026" },
  });
  assert.equal(r.status, 200);
  const cuerpo = await r.json();
  assert.equal(cuerpo.token, undefined);
  assert.equal(cuerpo.mensaje, "Contrasena actualizada");
  const payload = jwt.verify(cookieDe(r).valor, process.env.JWT_SECRET);
  assert.equal(payload.sv, 4);
  assert.notEqual(payload.sid, SID);
});

test("logout por cookie cierra la sesion y borra la cookie del navegador", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(sesion, "cargarUsuarioVigente", vigente());
  const consultas = baseSimulada(t);
  const r = await pedir(baseUrl, "POST", "/api/auth/logout", { cookie: tokenDe() });
  assert.equal(r.status, 200);
  assert.deepEqual(consultas.find((c) => c.sql.startsWith("UPDATE sesiones SET revocada = 1")).params, [SID, 7]);
  const c = cookieDe(r);
  assert.equal(c.valor, "");
  assert.ok(c.atributos.some((a) => a.startsWith("expires=thu, 01 jan 1970")), "vence en el pasado");
  assert.ok(c.atributos.includes("httponly") && c.atributos.includes("path=/api"));
});

test("CORS permite credenciales solo a los origenes listados", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  // La lista se lee al cargar la app: aqui rige la de partida (el frontend local en el puerto 8080).
  const r = await fetch(`${baseUrl}/api/salud`, { headers: { Origin: "http://localhost:8080" } });
  assert.equal(r.headers.get("access-control-allow-credentials"), "true");
  assert.equal(r.headers.get("access-control-allow-origin"), "http://localhost:8080");
  const ajeno = await fetch(`${baseUrl}/api/salud`, { headers: { Origin: "https://sitio-malo.example" } });
  assert.equal(ajeno.headers.get("access-control-allow-origin"), null);
});

test("leerCookie: elige la cookie por nombre entre varias y tolera valores mal escritos", () => {
  const req = (cookie) => ({ headers: { cookie } });
  assert.equal(leerCookie(req(`otra=1; ${NOMBRE_COOKIE}=abc.def; mas=2`)), "abc.def");
  assert.equal(leerCookie(req(`${NOMBRE_COOKIE}=a%20b`)), "a b");
  assert.equal(leerCookie(req(`${NOMBRE_COOKIE}=%E0%A4%A`)), null, "porcentaje mal formado");
  assert.equal(leerCookie(req(`x_${NOMBRE_COOKIE}=1`)), null, "el nombre debe ser exacto");
  assert.equal(leerCookie(req(`${NOMBRE_COOKIE}=`)), null);
  assert.equal(leerCookie({ headers: {} }), null);
});

test("cookieSegura: COOKIE_SECURE manda; sin definir, Secure solo si la peticion llego por HTTPS", () => {
  assert.equal(cookieSegura({ secure: false }, {}), false);
  assert.equal(cookieSegura({ secure: true }, {}), true);
  assert.equal(cookieSegura({ secure: false }, { COOKIE_SECURE: "true" }), true);
  assert.equal(cookieSegura({ secure: true }, { COOKIE_SECURE: "false" }), false);
});

test("COOKIE_SECURE solo admite true o false", () => {
  const base = { JWT_SECRET: "una-clave-de-prueba-bien-larga-0123456789", DB_USER: "u", DB_NAME: "b" };
  assert.deepEqual(validarConfiguracion({ ...base, COOKIE_SECURE: "true" }), []);
  assert.deepEqual(validarConfiguracion({ ...base, COOKIE_SECURE: "false" }), []);
  assert.deepEqual(validarConfiguracion({ ...base }), []);
  assert.match(validarConfiguracion({ ...base, COOKIE_SECURE: "si" }).join(" "), /COOKIE_SECURE debe ser true o false/);
});
