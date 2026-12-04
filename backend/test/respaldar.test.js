// Respaldo y verificacion (scripts/respaldar.js): nombres, retencion, base temporal segura, reescritura del volcado y el programa
// completo con un "mysqldump" de mentira. La restauracion real se prueba en la integracion continua (MySQL descartable).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const { Readable } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const {
  nombreDeRespaldo,
  fechaDeNombre,
  respaldosVencidos,
  ultimoRespaldo,
  nombreBaseTemporal,
  escribirOpciones,
  crearReescritor,
  respaldar,
} = require("../scripts/respaldar");

const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), "sz-sael-respaldo-"));
test.after(() => fs.rmSync(carpeta, { recursive: true, force: true }));

test("nombreDeRespaldo y fechaDeNombre son inversos", () => {
  const f = new Date(2026, 11, 4, 3, 7, 9);
  assert.equal(nombreDeRespaldo(f), "sz_sael_20261204-030709.sql.gz");
  assert.equal(fechaDeNombre("sz_sael_20261204-030709.sql.gz").getTime(), f.getTime());
  for (const ajeno of ["notas.txt", "sz_sael_20261204.sql.gz", "sz_sael_20261204-030709.sql.gz.sha256", "otro_20261204-030709.sql.gz", "../sz_sael_20261204-030709.sql.gz"]) {
    assert.equal(fechaDeNombre(ajeno), null, ajeno);
  }
});

test("respaldosVencidos: solo los respaldos mas viejos que los dias pedidos; nunca archivos ajenos", () => {
  const ahora = new Date(2026, 11, 20, 12, 0, 0);
  const nombres = ["sz_sael_20261201-120000.sql.gz", "sz_sael_20261205-120000.sql.gz", "sz_sael_20261206-120000.sql.gz", "sz_sael_20261219-030000.sql.gz", "notas.txt", "sz_sael_20261201-120000.sql.gz.sha256", "foto.sql.gz"];
  assert.deepEqual(respaldosVencidos(nombres, 14, ahora), ["sz_sael_20261201-120000.sql.gz", "sz_sael_20261205-120000.sql.gz"]);
  assert.deepEqual(respaldosVencidos(nombres, 30, ahora), []);
  assert.deepEqual(respaldosVencidos(nombres, 0, ahora), [], "0 dias = no borrar nunca");
  assert.deepEqual(respaldosVencidos(nombres, NaN, ahora), []);
});

test("ultimoRespaldo: el de nombre mas reciente, ignorando lo que no es respaldo", () => {
  assert.equal(ultimoRespaldo(["sz_sael_20261201-120000.sql.gz", "sz_sael_20261203-010101.sql.gz", "z.txt", "sz_sael_20261203-010101.sql.gz.sha256"]), "sz_sael_20261203-010101.sql.gz");
  assert.equal(ultimoRespaldo(["z.txt"]), null);
  assert.equal(ultimoRespaldo([]), null);
});

test("nombreBaseTemporal: termina en _verif, es distinta de la real y no admite caracteres raros", () => {
  assert.deepEqual(nombreBaseTemporal({ DB_NAME: "sz_sael_gestion" }), { nombre: "sz_sael_gestion_verif" });
  assert.deepEqual(nombreBaseTemporal({ DB_NAME: "x", VERIFICAR_DB: "temporal_verif" }), { nombre: "temporal_verif" });
  for (const mala of ["sz_sael_gestion", "otra", "a`; DROP DATABASE x; --_verif", "con espacio_verif", "mi-base_verif"]) {
    assert.match(nombreBaseTemporal({ DB_NAME: "sz_sael_gestion", VERIFICAR_DB: mala }).error, /_verif|termina/, mala);
  }
  assert.match(nombreBaseTemporal({ DB_NAME: "base_verif", VERIFICAR_DB: "base_verif" }).error, /no puede ser la base del sistema/);
});

test("escribirOpciones: la contrasena va en un archivo que solo lee su dueno, escapada, y no en la linea de comandos", () => {
  const ruta = escribirOpciones({ usuario: "sz_sael", clave: 'a"b\\c', host: "localhost", puerto: 3306 });
  try {
    const texto = fs.readFileSync(ruta, "utf8");
    assert.match(texto, /^\[client\]\nuser="sz_sael"\nhost="localhost"\nport=3306\npassword="a\\"b\\\\c"\n$/);
    if (process.platform !== "win32") assert.equal(fs.statSync(ruta).mode & 0o777, 0o600);
  } finally {
    fs.rmSync(ruta, { force: true });
  }
  const sinClave = escribirOpciones({ usuario: "u", clave: "", host: "h", puerto: 1 });
  try {
    assert.ok(!/password/.test(fs.readFileSync(sinClave, "utf8")));
  } finally {
    fs.rmSync(sinClave, { force: true });
  }
});

test("crearReescritor: quita CREATE DATABASE, apunta el USE a la base temporal y respeta lineas cortadas entre trozos", async () => {
  const volcado =
    "-- comentario\nCREATE DATABASE /*!32312 IF NOT EXISTS*/ `sz_sael_gestion` /*!40100 DEFAULT CHARACTER SET utf8mb4 */;\nUSE `sz_sael_gestion`;\nDROP TABLE IF EXISTS `roles`;\nINSERT INTO `roles` VALUES (1,'USE `x`'),(2,'CREATE DATABASE falso');\nfin sin salto";
  for (const tam of [1, 7, 50, 10000]) {
    const trozos = [];
    for (let i = 0; i < volcado.length; i += tam) trozos.push(Buffer.from(volcado.slice(i, i + tam)));
    let salida = "";
    await pipeline(Readable.from(trozos), crearReescritor("sz_sael_gestion_verif"), async function* (fuente) { for await (const p of fuente) salida += p; });
    const lineas = salida.split("\n");
    assert.ok(!salida.includes("CREATE DATABASE /*!"), `tam ${tam}: se quito el CREATE DATABASE`);
    assert.ok(lineas.includes("USE `sz_sael_gestion_verif`;"), `tam ${tam}`);
    assert.ok(!salida.includes("USE `sz_sael_gestion`"), `tam ${tam}: no queda el USE de la base real`);
    assert.ok(salida.includes("INSERT INTO `roles` VALUES (1,'USE `x`'),(2,'CREATE DATABASE falso');"), `tam ${tam}: no toca datos`);
    assert.ok(salida.endsWith("fin sin salto"), `tam ${tam}: conserva la ultima linea sin salto`);
  }
});

// Un "mysqldump" de mentira: un script de Node que imprime un volcado fijo. Se invoca como `node <script> <argumentos>` porque en Windows
// no se puede ejecutar un .cmd sin shell; respaldar() admite ese cambio de programa solo para las pruebas.
function programaFalso(nombre, cuerpo) {
  const ruta = path.join(carpeta, nombre);
  fs.writeFileSync(ruta, `${cuerpo}\n`);
  return { programa: process.execPath, prefijo: [ruta] };
}

test("respaldar: crea el .gz y su huella, entrega la contrasena por archivo (no por argumento) y borra los viejos", async () => {
  const bitacora = path.join(carpeta, "llamadas.json");
  const dump = programaFalso(
    "mysqldump-falso.js",
    `const fs = require("fs");
const args = process.argv.slice(2);
const cnf = args.find((a) => a.startsWith("--defaults-extra-file=")).split("=")[1];
fs.writeFileSync(${JSON.stringify(bitacora)}, JSON.stringify({ args, cnf: fs.readFileSync(cnf, "utf8") }));
process.stdout.write("-- volcado de prueba\\n" + "CREATE TABLE t (a int);\\n".repeat(20));`,
  );
  const destino = path.join(carpeta, "salida");
  fs.mkdirSync(destino);
  const viejo = path.join(destino, "sz_sael_20200101-000000.sql.gz");
  fs.writeFileSync(viejo, "x");
  fs.writeFileSync(`${viejo}.sha256`, "x");
  fs.writeFileSync(path.join(destino, "notas.txt"), "no se toca");

  const r = await respaldar({ RESPALDO_DIR: destino, RESPALDO_DIAS: "14", DB_NAME: "sz_sael_gestion", DB_USER: "sz_sael", DB_PASSWORD: "clave-secreta-1", DB_HOST: "127.0.0.1" }, dump);
  assert.ok(fs.existsSync(r.archivo));
  assert.match(path.basename(r.archivo), /^sz_sael_\d{8}-\d{6}\.sql\.gz$/);
  assert.match(zlib.gunzipSync(fs.readFileSync(r.archivo)).toString(), /^-- volcado de prueba\nCREATE TABLE t/);
  assert.match(fs.readFileSync(`${r.archivo}.sha256`, "utf8"), new RegExp(`^${r.huella}  sz_sael_\\d{8}-\\d{6}\\.sql\\.gz\\n$`));
  assert.deepEqual(r.borrados, ["sz_sael_20200101-000000.sql.gz"]);
  assert.ok(!fs.existsSync(viejo) && !fs.existsSync(`${viejo}.sha256`));
  assert.equal(fs.readFileSync(path.join(destino, "notas.txt"), "utf8"), "no se toca");

  const llamada = JSON.parse(fs.readFileSync(bitacora, "utf8"));
  assert.ok(!JSON.stringify(llamada.args).includes("clave-secreta-1"), "la contrasena no va en los argumentos");
  assert.match(llamada.cnf, /password="clave-secreta-1"/);
  for (const esperado of ["--single-transaction", "--no-tablespaces", "--set-gtid-purged=OFF", "--databases", "sz_sael_gestion"]) assert.ok(llamada.args.includes(esperado), esperado);
  const archivosTemporales = fs.readdirSync(os.tmpdir()).filter((n) => /^sz-sael-[0-9a-f]{12}\.cnf$/.test(n));
  assert.deepEqual(archivosTemporales, [], "el archivo de opciones se borra");
});

test("respaldar: si mysqldump no conoce una opcion, se reintenta sin ella (MariaDB)", async () => {
  const dump = programaFalso(
    "mysqldump-mariadb.js",
    `if (process.argv.includes("--set-gtid-purged=OFF")) { console.error("mysqldump: unknown variable 'set-gtid-purged=OFF'"); process.exit(7); }
process.stdout.write("CREATE TABLE t (a int);\\n".repeat(20));`,
  );
  const destino = path.join(carpeta, "salida-mariadb");
  const r = await respaldar({ RESPALDO_DIR: destino, DB_NAME: "x", DB_USER: "u" }, dump);
  assert.ok(fs.existsSync(r.archivo));
});

test("respaldar: si mysqldump falla, no queda un respaldo a medias y el error dice por que", async () => {
  const dump = programaFalso("mysqldump-roto.js", `console.error("mysqldump: Got error: 1045: Access denied"); process.exit(2);`);
  const destino = path.join(carpeta, "salida-rota");
  await assert.rejects(() => respaldar({ RESPALDO_DIR: destino, DB_NAME: "x", DB_USER: "u" }, dump), /mysqldump termino con codigo 2.*Access denied/);
  assert.deepEqual(fs.readdirSync(destino), []);
});

test("respaldar: sin el programa mysqldump explica que hacer", async () => {
  await assert.rejects(() => respaldar({ MYSQLDUMP_BIN: path.join(carpeta, "no-existe-mysqldump"), RESPALDO_DIR: path.join(carpeta, "salida-sin"), DB_NAME: "x", DB_USER: "u" }), /No se encontro el programa mysqldump.*MYSQLDUMP_BIN/);
});

test("respaldar: un volcado vacio se rechaza", async () => {
  const dump = programaFalso("mysqldump-vacio.js", `process.stdout.write("-- nada\\n");`);
  const destino = path.join(carpeta, "salida-vacia");
  await assert.rejects(() => respaldar({ RESPALDO_DIR: destino, DB_NAME: "x", DB_USER: "u" }, dump), /vacio o incompleto/);
});
