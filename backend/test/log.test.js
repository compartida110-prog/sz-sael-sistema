// Registro (log) del servidor: formato texto igual que antes, formato json, id de peticion y lo que nunca se escribe.
const test = require("node:test");
const assert = require("node:assert/strict");

process.env.JWT_SECRET = process.env.JWT_SECRET || "clave_de_prueba";

const log = require("../src/utils/log");
const pool = require("../src/config/db");
const app = require("../src/app");
const { iniciarServidor } = require("./helpers");
const { validarConfiguracion } = require("../src/config/validarConfiguracion");

function conEntorno(t, valores) {
  const antes = {};
  for (const [k, v] of Object.entries(valores)) {
    antes[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  t.after(() => {
    for (const [k, v] of Object.entries(antes)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
}
// Captura lo que se escribe por console.log / warn / error
function capturar(t) {
  const lineas = { log: [], warn: [], error: [] };
  for (const nivel of Object.keys(lineas)) t.mock.method(console, nivel, (...args) => lineas[nivel].push(args));
  return lineas;
}

test("formato texto (por defecto): escribe lo mismo que console, con el Error aparte", (t) => {
  conEntorno(t, { LOG_FORMATO: undefined });
  const lineas = capturar(t);
  const falla = new Error("se cayo");
  log.info("arriba");
  log.warn("ojo");
  log.error("mal", falla);
  assert.deepEqual(lineas.log, [["arriba"]]);
  assert.deepEqual(lineas.warn, [["ojo"]]);
  assert.deepEqual(lineas.error, [["mal", falla]]);
});

test("formato json: una linea JSON por evento, con fecha, nivel, mensaje y el error", (t) => {
  conEntorno(t, { LOG_FORMATO: "json" });
  const lineas = capturar(t);
  const falla = Object.assign(new Error("duplicado"), { code: "ER_DUP_ENTRY" });
  log.info("listo", { puerto: 4000 });
  log.error("no se pudo", falla);
  log.warn("aviso");
  const info = JSON.parse(lineas.log[0][0]);
  assert.equal(info.nivel, "info");
  assert.equal(info.mensaje, "listo");
  assert.equal(info.puerto, 4000);
  assert.ok(!Number.isNaN(Date.parse(info.fecha)));
  const error = JSON.parse(lineas.error[0][0]);
  assert.equal(error.nivel, "error");
  assert.equal(error.error.nombre, "Error");
  assert.equal(error.error.mensaje, "duplicado");
  assert.equal(error.error.codigo, "ER_DUP_ENTRY");
  assert.match(error.error.pila, /duplicado/);
  assert.equal(JSON.parse(lineas.warn[0][0]).nivel, "warn");
  for (const l of [...lineas.log, ...lineas.error, ...lineas.warn]) assert.equal(l.length, 1, "una sola cadena por linea");
});

test("formato json: un motivo que no es Error (por ejemplo una promesa rechazada con texto) tambien se escribe", (t) => {
  conEntorno(t, { LOG_FORMATO: "json" });
  const lineas = capturar(t);
  log.error("rechazo", "motivo en texto");
  assert.equal(JSON.parse(lineas.error[0][0]).error.mensaje, "motivo en texto");
});

test("LOG_FORMATO y LOG_PETICIONES: solo valores conocidos", () => {
  const buena = { JWT_SECRET: "una-clave-de-prueba-bien-larga-0123456789", DB_USER: "u", DB_NAME: "d" };
  for (const ok of ["texto", "json", "", undefined]) assert.deepEqual(validarConfiguracion({ ...buena, LOG_FORMATO: ok }), [], String(ok));
  for (const mal of ["JSON", "xml", "1"]) assert.match(validarConfiguracion({ ...buena, LOG_FORMATO: mal }).join(" "), /LOG_FORMATO/, mal);
  for (const ok of ["true", "false", "", undefined]) assert.deepEqual(validarConfiguracion({ ...buena, LOG_PETICIONES: ok }), [], String(ok));
  for (const mal of ["si", "TRUE", "1"]) assert.match(validarConfiguracion({ ...buena, LOG_PETICIONES: mal }).join(" "), /LOG_PETICIONES/, mal);
});

test("cada respuesta lleva un X-Request-Id propio, aunque el cliente mande otro", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(pool, "query", async () => [[{ "1": 1 }]]);
  const a = await fetch(`${baseUrl}/api/salud`, { headers: { "X-Request-Id": "falso-del-cliente" } });
  const b = await fetch(`${baseUrl}/api/salud`);
  const idA = a.headers.get("x-request-id");
  const idB = b.headers.get("x-request-id");
  assert.match(idA, /^[0-9a-f-]{36}$/);
  assert.notEqual(idA, "falso-del-cliente");
  assert.notEqual(idA, idB);
});

test("sin LOG_PETICIONES no se escribe nada por peticion", async (t) => {
  conEntorno(t, { LOG_PETICIONES: undefined });
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(pool, "query", async () => [[{ "1": 1 }]]);
  const lineas = capturar(t);
  await fetch(`${baseUrl}/api/salud`);
  assert.deepEqual(lineas.log, []);
});

test("LOG_PETICIONES=true: una linea por peticion con ruta sin parametros, estado y milisegundos (y nada sensible)", async (t) => {
  conEntorno(t, { LOG_PETICIONES: "true", LOG_FORMATO: "json" });
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(pool, "query", async () => [[{ "1": 1 }]]);
  const lineas = capturar(t);
  const r = await fetch(`${baseUrl}/api/salud?token=secreto&buscar=Maria`, { headers: { Authorization: "Bearer abc.def.ghi" } });
  const id = r.headers.get("x-request-id");
  await new Promise((ok) => setImmediate(ok));
  assert.equal(lineas.log.length, 1);
  const linea = JSON.parse(lineas.log[0][0]);
  assert.equal(linea.evento, "peticion");
  assert.equal(linea.metodo, "GET");
  assert.equal(linea.ruta, "/api/salud");
  assert.equal(linea.estado, 200);
  assert.equal(linea.id, id, "la linea lleva el mismo id que la cabecera");
  assert.equal(typeof linea.ms, "number");
  assert.ok(!/secreto|Maria|abc\.def|Bearer/.test(lineas.log[0][0]), "ni el query string ni el token se escriben");
});

test("una peticion que falla (500) escribe su error con el mismo id y nivel error", async (t) => {
  conEntorno(t, { LOG_PETICIONES: "true", LOG_FORMATO: "json" });
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(pool, "query", async () => {
    throw Object.assign(new Error("MySQL se cayo"), { code: "ECONNREFUSED" });
  });
  const lineas = capturar(t);
  const r = await fetch(`${baseUrl}/api/salud`);
  assert.equal(r.status, 503);
  const id = r.headers.get("x-request-id");
  await new Promise((ok) => setImmediate(ok));
  const escritas = lineas.error.map((l) => JSON.parse(l[0]));
  const detalle = escritas.find((l) => l.mensaje.startsWith("Salud:"));
  assert.equal(detalle.id, id, "el error de salud lleva el id de su peticion");
  assert.equal(detalle.ruta, "/api/salud");
  assert.equal(detalle.error.codigo, "ECONNREFUSED");
  const resumen = escritas.find((l) => l.evento === "peticion");
  assert.equal(resumen.estado, 503);
  assert.equal(resumen.nivel, "error");
});

test("las respuestas 4xx se anotan como aviso (warn)", async (t) => {
  conEntorno(t, { LOG_PETICIONES: "true", LOG_FORMATO: "texto" });
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const lineas = capturar(t);
  assert.equal((await fetch(`${baseUrl}/api/clientes`)).status, 401);
  await new Promise((ok) => setImmediate(ok));
  assert.equal(lineas.warn.length, 1);
  assert.match(lineas.warn[0][0], /^GET \/api\/clientes 401 [\d.]+ms \[[0-9a-f-]{36}\]$/);
});
