// server.js se prueba en un proceso aparte (arranca de verdad): configuracion invalida y errores no atrapados.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const net = require("node:net");
const { spawnSync } = require("node:child_process");

const SERVER = path.join(__dirname, "..", "src", "server.js");
const envBuena = {
  PATH: process.env.PATH,
  SystemRoot: process.env.SystemRoot, // necesario en Windows para arrancar node
  JWT_SECRET: "una-clave-de-prueba-bien-larga-0123456789",
  DB_USER: "usuario_prueba",
  DB_NAME: "base_prueba",
  NODE_ENV: "test",
};

// Un puerto libre real: la prueba nunca choca con un backend que ya este encendido en el 4000.
function puertoLibre() {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => { const { port } = srv.address(); srv.close(() => resolve(String(port))); });
  });
}

// Carpeta vacia como directorio de trabajo: dotenv busca ".env" ahi, asi que el .env real del desarrollador
// (que rellenaria JWT_SECRET o DB_USER "faltantes") no influye en la prueba.
const carpetaSinEnv = fs.mkdtempSync(path.join(os.tmpdir(), "sz-sael-prueba-"));
test.after(() => fs.rmSync(carpetaSinEnv, { recursive: true, force: true }));

function correr(env, retraso) {
  // `-r` precarga un script que provoca el error unos milisegundos despues de arrancar.
  const args = retraso ? ["-e", `require(${JSON.stringify(SERVER)}); setTimeout(() => { ${retraso} }, 150);`] : [SERVER];
  return spawnSync(process.execPath, args, { env, cwd: carpetaSinEnv, encoding: "utf8", timeout: 20000 });
}

test("server.js no arranca con JWT_SECRET de ejemplo, corto o ausente: mensaje claro y codigo 1", async () => {
  envBuena.PORT = await puertoLibre();
  for (const [secreto, texto] of [
    ["cambia_esta_clave_por_una_segura", "valor de ejemplo"],
    ["corta", "demasiado corto"],
    [undefined, "JWT_SECRET es obligatorio"],
  ]) {
    const env = { ...envBuena, JWT_SECRET: secreto };
    if (secreto === undefined) delete env.JWT_SECRET;
    const r = correr(env);
    assert.equal(r.status, 1, `JWT_SECRET=${secreto}: ${r.stderr}`);
    assert.match(r.stderr, /No se puede iniciar/);
    assert.match(r.stderr, new RegExp(texto));
  }
});

test("server.js no arranca sin DB_USER o DB_NAME, ni con root en produccion", () => {
  const sinUsuario = { ...envBuena }; delete sinUsuario.DB_USER;
  let r = correr(sinUsuario);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /DB_USER es obligatorio/);

  r = correr({ ...envBuena, NODE_ENV: "production", DB_USER: "root", DB_PASSWORD: "x" });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no puede ser root/);
});

test("una excepcion no capturada termina el proceso con codigo 1 (antes seguia corriendo)", async () => {
  envBuena.PORT = await puertoLibre();
  const r = correr(envBuena, `throw new Error("fallo de prueba no atrapado");`);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /Excepcion no capturada/);
});

test("una promesa rechazada sin manejar termina el proceso con codigo 1", async () => {
  envBuena.PORT = await puertoLibre();
  const r = correr(envBuena, `Promise.reject(new Error("rechazo de prueba"));`);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /Promesa rechazada sin manejar/);
});

// ---------- Aviso de migraciones pendientes al arrancar ----------
// Se sustituye config/db.js (en la cache de modulos del proceso hijo) por un pool falso que responde a la consulta del registro.
const DB = path.join(__dirname, "..", "src", "config", "db.js");
const { leerMigraciones } = require("../src/utils/migraciones");
const TODAS = leerMigraciones().map((m) => m.nombre);

function correrConBase(respuesta, envExtra = {}) {
  const pool = respuesta === "sin_tabla"
    ? `{ query: async () => { throw Object.assign(new Error("no existe"), { code: "ER_NO_SUCH_TABLE" }); } }`
    : `{ query: async () => [${JSON.stringify(respuesta.map((nombre) => ({ nombre })))}] }`;
  const guion = `require.cache[${JSON.stringify(DB)}] = { id: ${JSON.stringify(DB)}, filename: ${JSON.stringify(DB)}, loaded: true, exports: ${pool} };
    require(${JSON.stringify(SERVER)}); setTimeout(() => process.exit(0), 600);`;
  return spawnSync(process.execPath, ["-e", guion], { env: { ...envBuena, ...envExtra }, cwd: carpetaSinEnv, encoding: "utf8", timeout: 20000 });
}

test("con la base al dia arranca sin ningun aviso", async () => {
  envBuena.PORT = await puertoLibre();
  const r = correrConBase(TODAS);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /escuchando en el puerto/);
  assert.doesNotMatch(r.stderr, /Aviso/);
});

test("con migraciones pendientes avisa cuales faltan y arranca igual", async () => {
  envBuena.PORT = await puertoLibre();
  const r = correrConBase(TODAS.slice(0, 2));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, new RegExp(`Faltan ${TODAS.length - 2} migracion\\(es\\).*${TODAS[2]}`));
  assert.match(r.stderr, /npm run migrar/);
  assert.match(r.stdout, /escuchando en el puerto/);
});

test("sin tabla de registro avisa que no se sabe si esta al dia y arranca", async () => {
  envBuena.PORT = await puertoLibre();
  const r = correrConBase("sin_tabla");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /no tiene el registro de migraciones/);
  assert.match(r.stdout, /escuchando en el puerto/);
});

test("con EXIGIR_MIGRACIONES=true y migraciones pendientes no arranca: mensaje claro y codigo 1, sin abrir el puerto", async () => {
  envBuena.PORT = await puertoLibre();
  for (const respuesta of [TODAS.slice(0, 2), "sin_tabla"]) {
    const r = correrConBase(respuesta, { EXIGIR_MIGRACIONES: "true" });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, /No se puede iniciar: EXIGIR_MIGRACIONES=true/);
    assert.doesNotMatch(r.stdout, /escuchando/);
  }
});

test("con EXIGIR_MIGRACIONES=true y la base al dia arranca; con un valor invalido no arranca", async () => {
  envBuena.PORT = await puertoLibre();
  let r = correrConBase(TODAS, { EXIGIR_MIGRACIONES: "true" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /escuchando en el puerto/);
  r = correrConBase(TODAS, { EXIGIR_MIGRACIONES: "si" });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /EXIGIR_MIGRACIONES debe ser true o false/);
});

test("si la base no se puede consultar no impide arrancar (solo avisa que no pudo comprobar)", async () => {
  envBuena.PORT = await puertoLibre();
  const r = correr({ ...envBuena, DB_HOST: "127.0.0.1", DB_PORT: await puertoLibre() }, `process.exit(0);`);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /No se pudo comprobar si hay migraciones pendientes/);
});
