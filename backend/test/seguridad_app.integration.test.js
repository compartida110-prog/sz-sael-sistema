// Cabeceras de seguridad, CORS restringido y /api/salud con comprobacion real de la base de datos.
const test = require("node:test");
const assert = require("node:assert/strict");

const pool = require("../src/config/db");
const app = require("../src/app");
const { iniciarServidor } = require("./helpers");

test("cabeceras de seguridad (helmet) y sin X-Powered-By", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(pool, "query", async () => [[{ 1: 1 }]]);

  const r = await fetch(`${baseUrl}/api/salud`);
  assert.equal(r.headers.get("x-powered-by"), null, "no debe anunciar Express");
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.ok(r.headers.get("strict-transport-security"), "HSTS");
  assert.ok(r.headers.get("content-security-policy"), "CSP");
  assert.ok(r.headers.get("x-frame-options"), "X-Frame-Options");
  assert.equal(r.headers.get("x-dns-prefetch-control"), "off");

  // tambien en errores y rutas inexistentes
  const r404 = await fetch(`${baseUrl}/api/no-existe`);
  assert.equal(r404.status, 404);
  assert.equal(r404.headers.get("x-powered-by"), null);
  assert.equal(r404.headers.get("x-content-type-options"), "nosniff");
});

test("CORS: solo los origenes permitidos reciben Access-Control-Allow-Origin, nunca '*'", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(pool, "query", async () => [[{ 1: 1 }]]);

  const permitido = await fetch(`${baseUrl}/api/salud`, { headers: { Origin: "http://localhost:8080" } });
  assert.equal(permitido.headers.get("access-control-allow-origin"), "http://localhost:8080");

  const malo = await fetch(`${baseUrl}/api/salud`, { headers: { Origin: "https://sitio-malo.example" } });
  assert.equal(malo.headers.get("access-control-allow-origin"), null);
  assert.notEqual(malo.headers.get("access-control-allow-origin"), "*");

  // La peticion previa (preflight) de un origen no permitido tampoco recibe el permiso.
  const previo = await fetch(`${baseUrl}/api/clientes`, {
    method: "OPTIONS",
    headers: { Origin: "https://sitio-malo.example", "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "authorization" },
  });
  assert.equal(previo.headers.get("access-control-allow-origin"), null);

  const previoBueno = await fetch(`${baseUrl}/api/clientes`, {
    method: "OPTIONS",
    headers: { Origin: "http://127.0.0.1:8080", "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "authorization" },
  });
  assert.equal(previoBueno.headers.get("access-control-allow-origin"), "http://127.0.0.1:8080");
});

test("GET /api/salud hace SELECT 1: 200 con la base arriba y 503 con la base caida", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  const consulta = t.mock.method(pool, "query", async () => [[{ 1: 1 }]]);
  const ok = await fetch(`${baseUrl}/api/salud`);
  assert.equal(ok.status, 200);
  const cuerpo = await ok.json();
  assert.equal(cuerpo.estado, "ok");
  assert.equal(cuerpo.bd, "ok");
  assert.equal(consulta.mock.calls[0].arguments[0], "SELECT 1");

  t.mock.method(pool, "query", async () => { throw new Error("connect ECONNREFUSED 127.0.0.1:3306"); });
  t.mock.method(console, "error", () => {});
  const caida = await fetch(`${baseUrl}/api/salud`);
  assert.equal(caida.status, 503);
  assert.deepEqual({ estado: (await caida.json()).estado }, { estado: "error" });
});

test("GET /api/salud con la base caida no filtra el error interno", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(pool, "query", async () => { throw new Error("Access denied for user 'sz_sael'@'localhost' (secreto)"); });
  t.mock.method(console, "error", () => {});
  const r = await fetch(`${baseUrl}/api/salud`);
  const cuerpo = await r.json();
  assert.equal(r.status, 503);
  assert.equal(cuerpo.bd, "sin conexion");
  assert.doesNotMatch(JSON.stringify(cuerpo), /secreto|Access denied|sz_sael'@/);
});
