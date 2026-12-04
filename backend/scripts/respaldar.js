// Respaldo de la base de datos y verificacion de que se puede restaurar.
//
//   npm run respaldar                      crea respaldos/sz_sael_AAAAMMDD-HHMMSS.sql.gz (+ .sha256) y borra los de mas de RESPALDO_DIAS
//   npm run respaldar -- --verificar       restaura el respaldo MAS RECIENTE en una base temporal y compara las filas de cada tabla
//   npm run respaldar -- --verificar <archivo.sql.gz>     lo mismo con un respaldo concreto
//
// Un respaldo que nunca se probo no es un respaldo: --verificar es la prueba. Hagala al menos una vez al instalar y despues de
// cambiar de servidor o de version de MySQL, y programe la verificacion (por ejemplo, cada semana) ademas del respaldo diario.
//
// Requiere los programas `mysqldump` y `mysql` (vienen con MySQL o MariaDB). Si no estan en el PATH: MYSQLDUMP_BIN y MYSQL_BIN.
// Variables (todas opcionales salvo las de conexion del .env):
//   RESPALDO_DIR       carpeta de destino (por defecto <proyecto>/backend/respaldos, que git ignora)
//   RESPALDO_DIAS      dias que se conservan los respaldos (por defecto 14; 0 = no borrar nunca)
//   Verificacion: MIGRAR_DB_USER / MIGRAR_DB_PASSWORD  usuario con permiso de crear y borrar bases (el de la API no lo tiene);
//                 VERIFICAR_DB  nombre de la base temporal (por defecto <DB_NAME>_verif; debe terminar en _verif).
// La contrasena nunca va en la linea de comandos (se veria en la lista de procesos): se entrega a mysqldump/mysql en un archivo
// temporal de opciones que solo puede leer quien lo crea y se borra al terminar.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const zlib = require("node:zlib");
const { spawn } = require("node:child_process");
const { pipeline } = require("node:stream/promises");

const PREFIJO = "sz_sael_";
const PATRON = /^sz_sael_\d{8}-\d{6}\.sql\.gz$/;

const dos = (n) => String(n).padStart(2, "0");

// "sz_sael_20261204-153007.sql.gz" (hora local del servidor)
function nombreDeRespaldo(fecha = new Date()) {
  const f = fecha;
  return `${PREFIJO}${f.getFullYear()}${dos(f.getMonth() + 1)}${dos(f.getDate())}-${dos(f.getHours())}${dos(f.getMinutes())}${dos(f.getSeconds())}.sql.gz`;
}

// Fecha que lleva el nombre de un respaldo (o null si no es un respaldo nuestro: nunca se borra algo ajeno).
function fechaDeNombre(nombre) {
  if (!PATRON.test(nombre)) return null;
  const m = /_(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})\./.exec(nombre);
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]));
}

// De una lista de nombres de archivo, los respaldos que ya pasaron de `dias` (0 = ninguno). Ignora todo lo que no sea un respaldo.
function respaldosVencidos(nombres, dias, ahora = new Date()) {
  if (!(dias > 0)) return [];
  const limite = ahora.getTime() - dias * 24 * 3600 * 1000;
  return nombres.filter((n) => {
    const f = fechaDeNombre(n);
    return f && f.getTime() < limite;
  });
}

// El respaldo mas reciente de una lista de nombres (o null).
function ultimoRespaldo(nombres) {
  const validos = nombres.filter((n) => PATRON.test(n)).sort();
  return validos.length ? validos[validos.length - 1] : null;
}

// La base temporal de la verificacion: nunca la de verdad, y siempre con el sufijo _verif (se borra al terminar).
function nombreBaseTemporal(env = process.env) {
  const nombre = (env.VERIFICAR_DB || `${env.DB_NAME}_verif`).trim();
  if (!/^[A-Za-z0-9_]+_verif$/.test(nombre)) return { error: `La base temporal debe llamarse con letras, numeros o guion bajo y terminar en _verif (recibido: "${nombre}").` };
  if (nombre === env.DB_NAME) return { error: "La base temporal no puede ser la base del sistema." };
  return { nombre };
}

// Archivo temporal de opciones de mysql/mysqldump: la contrasena no pasa por la linea de comandos.
function escribirOpciones({ usuario, clave, host, puerto }) {
  const ruta = path.join(os.tmpdir(), `sz-sael-${crypto.randomBytes(6).toString("hex")}.cnf`);
  const comillas = (v) => `"${String(v).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  const lineas = ["[client]", `user=${comillas(usuario)}`, `host=${comillas(host)}`, `port=${Number(puerto)}`];
  if (clave) lineas.push(`password=${comillas(clave)}`);
  fs.writeFileSync(ruta, lineas.join("\n") + "\n", { mode: 0o600 });
  return ruta;
}

function conexionDe(env, { admin = false } = {}) {
  const usarAdmin = admin && env.MIGRAR_DB_USER;
  return {
    usuario: usarAdmin ? env.MIGRAR_DB_USER : env.DB_USER,
    clave: usarAdmin ? env.MIGRAR_DB_PASSWORD : env.DB_PASSWORD,
    host: env.DB_HOST || "localhost",
    puerto: env.DB_PORT || 3306,
  };
}

const sha256DeArchivo = (ruta) =>
  new Promise((resolve, reject) => {
    const h = crypto.createHash("sha256");
    fs.createReadStream(ruta).on("data", (d) => h.update(d)).on("end", () => resolve(h.digest("hex"))).on("error", reject);
  });

function esperarProceso(proceso, nombre) {
  return new Promise((resolve, reject) => {
    let salida = "";
    proceso.stderr.on("data", (d) => (salida += d));
    proceso.on("error", (err) => reject(new Error(err.code === "ENOENT" ? `No se encontro el programa ${nombre}. Instale el cliente de MySQL/MariaDB o indique su ruta en ${nombre === "mysqldump" ? "MYSQLDUMP_BIN" : "MYSQL_BIN"}.` : err.message)));
    proceso.on("close", (codigo) => (codigo === 0 ? resolve() : reject(new Error(`${nombre} termino con codigo ${codigo}: ${salida.trim().split("\n").slice(-3).join(" | ")}`))));
  });
}

// Ejecuta mysqldump y deja su salida comprimida en `destino`.
async function volcar(programa, args, destino) {
  const proceso = spawn(programa, args, { stdio: ["ignore", "pipe", "pipe"] });
  const espera = esperarProceso(proceso, "mysqldump");
  await Promise.all([pipeline(proceso.stdout, zlib.createGzip({ level: 9 }), fs.createWriteStream(destino, { mode: 0o600 })), espera]);
}

// `ejecutable` (solo para pruebas): { programa, prefijo } cambia el programa y sus primeros argumentos.
async function respaldar(env = process.env, ejecutable = {}) {
  const carpeta = env.RESPALDO_DIR || path.join(__dirname, "..", "respaldos");
  fs.mkdirSync(carpeta, { recursive: true });
  const destino = path.join(carpeta, nombreDeRespaldo());
  const opciones = escribirOpciones(conexionDe(env));
  try {
    // --single-transaction: copia consistente sin bloquear a quien trabaja; --routines: por si algun dia hay procedimientos.
    // Opciones que no todas las versiones conocen (MariaDB no tiene --set-gtid-purged ni, segun la version, --no-tablespaces):
    //   --no-tablespaces: el usuario de la API no tiene el permiso PROCESS (sin esta opcion MySQL 8 se niega a volcar).
    //   --set-gtid-purged=OFF: con GTID activado, MySQL pediria el permiso RELOAD (FLUSH TABLES) que tampoco tiene ese usuario.
    // Si el programa dice que no conoce una de ellas, se reintenta sin ella.
    let opcionales = ["--set-gtid-purged=OFF", "--no-tablespaces"];
    for (let intento = 0; ; intento++) {
      const args = [`--defaults-extra-file=${opciones}`, "--single-transaction", "--routines", "--default-character-set=utf8mb4", ...opcionales, "--databases", env.DB_NAME];
      try {
        await volcar(ejecutable.programa || env.MYSQLDUMP_BIN || "mysqldump", [...(ejecutable.prefijo || []), ...args], destino);
        break;
      } catch (err) {
        const desconocida = /unknown (?:variable|option)[^\n]*?(?:--)?([a-z][a-z-]+)/i.exec(err.message);
        const quedan = desconocida ? opcionales.filter((o) => !o.includes(desconocida[1])) : opcionales;
        if (!desconocida || quedan.length === opcionales.length || intento >= 2) throw err;
        opcionales = quedan;
      }
    }
  } catch (err) {
    fs.rmSync(destino, { force: true });
    throw err;
  } finally {
    fs.rmSync(opciones, { force: true });
  }
  // Se comprueba que el .gz se lee completo y que no quedo vacio
  let bytes = 0;
  await pipeline(fs.createReadStream(destino), zlib.createGunzip(), async function* (fuente) { for await (const parte of fuente) bytes += parte.length; });
  if (bytes < 100) throw new Error("El respaldo quedo vacio o incompleto.");
  const huella = await sha256DeArchivo(destino);
  fs.writeFileSync(`${destino}.sha256`, `${huella}  ${path.basename(destino)}\n`);
  const borrados = respaldosVencidos(fs.readdirSync(carpeta), Number(env.RESPALDO_DIAS ?? 14));
  for (const n of borrados) {
    fs.rmSync(path.join(carpeta, n), { force: true });
    fs.rmSync(path.join(carpeta, `${n}.sha256`), { force: true });
  }
  return { archivo: destino, bytesSinComprimir: bytes, huella, borrados };
}

// Transforma el volcado linea por linea para que se restaure en la base temporal y nunca en la real: quita CREATE DATABASE y cambia el USE.
// Trabaja por lineas aunque los trozos que llegan del archivo corten una linea por la mitad.
function crearReescritor(nombreTemporal) {
  const { Transform } = require("node:stream");
  const cambiar = (linea) => {
    if (/^CREATE DATABASE\b/i.test(linea)) return "";
    if (/^USE `/i.test(linea)) return `USE \`${nombreTemporal}\`;`;
    return linea;
  };
  let resto = "";
  return new Transform({
    transform(parte, _codificacion, listo) {
      resto += parte.toString("utf8");
      const lineas = resto.split("\n");
      resto = lineas.pop();
      listo(null, lineas.length ? lineas.map(cambiar).join("\n") + "\n" : "");
    },
    flush(listo) {
      listo(null, resto ? cambiar(resto) : "");
    },
  });
}

// Restaura el respaldo en una base temporal y compara las filas de cada tabla con la base de verdad.
async function verificar(env = process.env, archivoPedido) {
  const temporal = nombreBaseTemporal(env);
  if (temporal.error) throw new Error(temporal.error);
  const carpeta = env.RESPALDO_DIR || path.join(__dirname, "..", "respaldos");
  const nombre = archivoPedido ? path.basename(archivoPedido) : ultimoRespaldo(fs.existsSync(carpeta) ? fs.readdirSync(carpeta) : []);
  if (!nombre) throw new Error(`No hay respaldos en ${carpeta}. Cree uno con: npm run respaldar`);
  const archivo = archivoPedido ? path.resolve(archivoPedido) : path.join(carpeta, nombre);
  if (!fs.existsSync(archivo)) throw new Error(`No existe el respaldo ${archivo}`);

  // 1) La huella guardada debe coincidir: detecta un archivo dañado o cambiado despues de crearse.
  const huellaGuardada = fs.existsSync(`${archivo}.sha256`) ? fs.readFileSync(`${archivo}.sha256`, "utf8").split(/\s+/)[0] : null;
  if (huellaGuardada && huellaGuardada !== (await sha256DeArchivo(archivo))) throw new Error("La huella SHA-256 del respaldo no coincide: el archivo cambio o se daño.");

  const mysql = require("mysql2/promise");
  const admin = conexionDe(env, { admin: true });
  const base = { host: admin.host, port: admin.puerto, user: admin.usuario, password: admin.clave };
  const conexion = await mysql.createConnection(base);
  const opciones = escribirOpciones(admin);
  try {
    try {
      await conexion.query(`DROP DATABASE IF EXISTS \`${temporal.nombre}\``);
      await conexion.query(`CREATE DATABASE \`${temporal.nombre}\` CHARACTER SET utf8mb4`);
    } catch (err) {
      if (/^ER_(DBACCESS|SPECIFIC_ACCESS|TABLEACCESS)_DENIED/.test(err.code || "")) {
        throw new Error(`El usuario ${admin.usuario} no puede crear la base temporal ${temporal.nombre}. Defina MIGRAR_DB_USER y MIGRAR_DB_PASSWORD con un usuario que pueda crear y borrar bases (el de la API no debe poder).`);
      }
      throw err;
    }
    // El volcado trae "CREATE DATABASE IF NOT EXISTS <base de verdad>" y "USE": se reescribe a la temporal para no tocar nunca la real.
    const reescribir = crearReescritor(temporal.nombre);
    const cliente = spawn(env.MYSQL_BIN || "mysql", [`--defaults-extra-file=${opciones}`, "--default-character-set=utf8mb4", temporal.nombre], { stdio: ["pipe", "ignore", "pipe"] });
    const espera = esperarProceso(cliente, "mysql");
    await Promise.all([pipeline(fs.createReadStream(archivo), zlib.createGunzip(), reescribir, cliente.stdin), espera]);

    // 2) Mismas tablas y mismas filas que la base de verdad (la del respaldo se tomo antes: se informa la diferencia, no se oculta).
    const lista = async (bd) => (await conexion.query("SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME", [bd]))[0].map((r) => r.t);
    const real = env.DB_NAME;
    const tablasReales = await lista(real);
    const tablasRestauradas = await lista(temporal.nombre);
    const resultado = { archivo, temporal: temporal.nombre, tablas: [], faltantes: tablasReales.filter((t) => !tablasRestauradas.includes(t)), diferencias: [] };
    for (const t of tablasRestauradas) {
      const [[a]] = await conexion.query(`SELECT COUNT(*) AS n FROM \`${real}\`.\`${t}\``).catch(() => [[{ n: null }]]);
      const [[b]] = await conexion.query(`SELECT COUNT(*) AS n FROM \`${temporal.nombre}\`.\`${t}\``);
      resultado.tablas.push({ tabla: t, base: a.n, restaurada: b.n });
      if (a.n !== null && Number(a.n) !== Number(b.n)) resultado.diferencias.push(`${t}: la base tiene ${a.n} filas y la restauracion ${b.n}`);
    }
    return resultado;
  } finally {
    fs.rmSync(opciones, { force: true });
    if (!process.argv.includes("--conservar")) await conexion.query(`DROP DATABASE IF EXISTS \`${temporal.nombre}\``).catch(() => {});
    await conexion.end();
  }
}

async function main() {
  require("dotenv").config({ quiet: true });
  const { validarConfiguracion } = require("../src/config/validarConfiguracion");
  const errores = validarConfiguracion(process.env, { exigirJwt: false });
  if (errores.length > 0) {
    console.error("Configuracion (.env) incompleta:");
    errores.forEach((e) => console.error(`  - ${e}`));
    process.exitCode = 1;
    return;
  }
  try {
    if (process.argv.includes("--verificar")) {
      const i = process.argv.indexOf("--verificar");
      const pedido = process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : undefined;
      const r = await verificar(process.env, pedido);
      console.log(`Restaurado ${path.basename(r.archivo)} en ${r.temporal}:`);
      r.tablas.forEach((t) => console.log(`  ${t.tabla.padEnd(26)} ${String(t.restaurada).padStart(8)} filas (base actual: ${t.base})`));
      if (r.faltantes.length) console.log(`FALTAN tablas en la restauracion: ${r.faltantes.join(", ")}`);
      r.diferencias.forEach((d) => console.log(`  diferencia: ${d}`));
      if (r.faltantes.length) {
        console.error("FALLO: el respaldo no trae todas las tablas.");
        process.exitCode = 1;
      } else if (r.diferencias.length) {
        console.log("AVISO: hay diferencias; si el respaldo no es de hoy es normal (la base siguio cambiando).");
      } else {
        console.log("OK: el respaldo se restauro y tiene las mismas filas que la base.");
      }
      return;
    }
    const r = await respaldar(process.env);
    console.log(`Respaldo creado: ${r.archivo}`);
    console.log(`  tamano sin comprimir: ${r.bytesSinComprimir} bytes, SHA-256: ${r.huella}`);
    if (r.borrados.length) console.log(`  se borraron ${r.borrados.length} respaldo(s) viejo(s): ${r.borrados.join(", ")}`);
  } catch (err) {
    console.error(`FALLO: ${err.message}`);
    process.exitCode = 1;
  }
}

if (require.main === module) main();

module.exports = { nombreDeRespaldo, fechaDeNombre, respaldosVencidos, ultimoRespaldo, nombreBaseTemporal, escribirOpciones, crearReescritor, respaldar, verificar };
