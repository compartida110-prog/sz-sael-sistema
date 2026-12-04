// Vigilante de la API (scripts/vigilar.js): decide si el sistema esta bien y cuando avisar, sin red ni archivos reales.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFile } = require("node:child_process");
const http = require("node:http");
const { consultarSalud, vigilar } = require("../scripts/vigilar");

const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), "sz-sael-vigilar-"));
test.after(() => fs.rmSync(carpeta, { recursive: true, force: true }));
let n = 0;
const archivoNuevo = () => path.join(carpeta, `estado-${++n}.json`);

const respuesta = (estado, cuerpo) => async () => ({ status: estado, json: async () => cuerpo });
const sano = respuesta(200, { estado: "ok", bd: "ok" });
const sinBase = respuesta(503, { estado: "error", bd: "sin conexion" });

test("consultarSalud: bien solo con 200, estado ok y base ok", async () => {
  assert.equal((await consultarSalud("http://x/api", { fetchFn: sano })).ok, true);
  const sin = await consultarSalud("http://x/api", { fetchFn: sinBase });
  assert.equal(sin.ok, false);
  assert.match(sin.detalle, /503.*sin conexion/);
  assert.equal((await consultarSalud("http://x/api", { fetchFn: respuesta(200, { estado: "ok", bd: "sin conexion" }) })).ok, false, "200 pero base caida");
  assert.equal((await consultarSalud("http://x/api", { fetchFn: respuesta(200, null) })).ok, false, "respuesta sin JSON valido");
  const caido = await consultarSalud("http://x/api", { fetchFn: async () => { throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } }); } });
  assert.equal(caido.ok, false);
  assert.match(caido.detalle, /ECONNREFUSED/);
});

test("consultarSalud: si no contesta a tiempo, falla con el plazo en el mensaje", async () => {
  const colgado = (url, { signal }) => new Promise((_, rechazar) => signal.addEventListener("abort", () => rechazar(Object.assign(new Error("abortado"), { name: "AbortError" }))));
  const r = await consultarSalud("http://x/api", { fetchFn: colgado, plazoMs: 30 });
  assert.equal(r.ok, false);
  assert.match(r.detalle, /sin respuesta en 30 ms/);
});

test("vigilar: avisa al caer (tras los fallos seguidos pedidos) y al recuperarse, no en cada corrida", async () => {
  const archivo = archivoNuevo();
  const avisos = [];
  const corrida = (fetchFn) => vigilar({ url: "http://x/api", fetchFn, archivo, fallosParaAvisar: 2, enviarAviso: async (t) => avisos.push(t) });
  assert.equal((await corrida(sano)).aviso, null, "sano: nada que avisar");
  assert.equal((await corrida(sinBase)).aviso, null, "primer fallo: todavia no");
  const segundo = await corrida(sinBase);
  assert.match(segundo.aviso, /no responde/);
  assert.equal(segundo.ok, false);
  assert.equal((await corrida(sinBase)).aviso, null, "sigue caido: no repite el aviso");
  assert.equal((await corrida(sinBase)).aviso, null);
  const vuelve = await corrida(sano);
  assert.match(vuelve.aviso, /volvio a responder/);
  assert.equal((await corrida(sano)).aviso, null, "ya recuperado: silencio");
  assert.equal(avisos.length, 2);
});

test("vigilar: un tropiezo aislado no avisa, y el contador de fallos se reinicia al recuperarse", async () => {
  const archivo = archivoNuevo();
  const avisos = [];
  const corrida = (fetchFn) => vigilar({ url: "http://x/api", fetchFn, archivo, fallosParaAvisar: 2, enviarAviso: async (t) => avisos.push(t) });
  for (const f of [sinBase, sano, sinBase, sano, sinBase, sano]) await corrida(f);
  assert.deepEqual(avisos, []);
});

test("vigilar: si el aviso no se puede enviar, lo dice en la linea y sigue reportando el estado real", async () => {
  const archivo = archivoNuevo();
  const corrida = () => vigilar({ url: "http://x/api", fetchFn: sinBase, archivo, fallosParaAvisar: 1, enviarAviso: async () => { throw new Error("el servicio de avisos respondio 500"); } });
  const r = await corrida();
  assert.equal(r.ok, false);
  assert.match(r.linea, /FALLO.*no se pudo enviar el aviso: el servicio de avisos respondio 500/);
});

test("vigilar: sin donde guardar el estado no se rompe", async () => {
  const r = await vigilar({ url: "http://x/api", fetchFn: sano, archivo: path.join(carpeta, "no-existe", "estado.json") });
  assert.equal(r.ok, true);
});

test("la linea de salida no incluye la direccion del webhook (es un secreto)", async () => {
  const archivo = archivoNuevo();
  const r = await vigilar({ url: "http://x/api", fetchFn: sinBase, archivo, fallosParaAvisar: 1, enviarAviso: async () => { throw new Error("fallo"); } });
  assert.ok(!/hooks\.ejemplo|secreto/.test(r.linea));
});

test("el programa: codigo 0 con la API sana y 1 con la API caida, con una sola linea", async (t) => {
  const servidor = http.createServer((req, res) => {
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/api/salud") res.end(JSON.stringify({ estado: "ok", bd: "ok" }));
    else {
      res.statusCode = 404;
      res.end("{}");
    }
  });
  await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
  t.after(() => servidor.close());
  const puerto = servidor.address().port;
  // Asincrono: el servidor de prueba vive en este mismo proceso y no podria contestar si se bloqueara con spawnSync.
  const correr = (api, extra = {}) =>
    new Promise((resolve) => {
      execFile(
        process.execPath,
        [path.join(__dirname, "..", "scripts", "vigilar.js")],
        { env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, API_URL: api, VIGILAR_ARCHIVO: archivoNuevo(), VIGILAR_PLAZO_MS: "2000", ...extra }, timeout: 15000 },
        (error, stdout, stderr) => resolve({ status: error ? error.code : 0, stdout, stderr }),
      );
    });
  const bien = await correr(`http://127.0.0.1:${puerto}/api`);
  assert.equal(bien.status, 0, bien.stdout + bien.stderr);
  assert.match(bien.stdout.trim(), /^OK ok \(\d+ ms\)$/);
  const mal = await correr("http://127.0.0.1:9/api");
  assert.equal(mal.status, 1);
  assert.equal(mal.stdout.trim().split("\n").length, 1);
  assert.match(mal.stdout, /^FALLO/);
});
