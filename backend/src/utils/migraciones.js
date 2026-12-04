// Migraciones numeradas de la base de datos (docs/migraciones/NNN_nombre.sql) con registro de las que ya se aplicaron.
// El registro vive en la tabla migraciones_aplicadas de la propia base; npm run migrar aplica en orden las que faltan.
//
// Reglas para escribir una migracion nueva:
//   - Nombre NNN_descripcion.sql (tres digitos, minusculas), con el numero siguiente al ultimo, sin saltos ni repetidos.
//   - IDEMPOTENTE: revisa antes de actuar (CREATE TABLE IF NOT EXISTS, o consultar information_schema y PREPARE/EXECUTE).
//     Una base creada con docs/modelo_base_datos.sql ya incluye los cambios de todas las migraciones y aun asi las "aplica"
//     la primera vez (no hacen nada), y una base migrada a mano antes de existir el registro tambien.
//   - Una migracion ya aplicada no se edita: se agrega otra. (Si se edita, npm run migrar -- --estado lo advierte.)
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const CARPETA_POR_DEFECTO = path.join(__dirname, "..", "..", "..", "docs", "migraciones");
const PATRON_ARCHIVO = /^(\d{3})_[a-z0-9_]+\.sql$/;
const BLOQUEO = "sz_sael_migraciones";

const checksumDe = (texto) => crypto.createHash("sha256").update(texto.replace(/\r\n/g, "\n")).digest("hex");

// Archivos .sql de la carpeta, en orden. Lanza un error si el numero se repite o hay un salto (001, 002, 004...).
function leerMigraciones(carpeta = CARPETA_POR_DEFECTO) {
  const nombres = fs.readdirSync(carpeta).filter((n) => n.toLowerCase().endsWith(".sql"));
  const invalidos = nombres.filter((n) => !PATRON_ARCHIVO.test(n));
  if (invalidos.length > 0) {
    throw new Error(`Nombre de migracion invalido: ${invalidos.join(", ")} (debe ser NNN_descripcion.sql, en minusculas).`);
  }
  nombres.sort();
  nombres.forEach((nombre, i) => {
    const numero = Number(nombre.slice(0, 3));
    if (numero !== i + 1) {
      throw new Error(`Las migraciones deben numerarse 001, 002, 003... sin repetir ni saltar: se esperaba la ${String(i + 1).padStart(3, "0")} y esta ${nombre}.`);
    }
  });
  return nombres.map((nombre) => {
    const sql = fs.readFileSync(path.join(carpeta, nombre), "utf8");
    return { nombre, sql, checksum: checksumDe(sql) };
  });
}

async function asegurarRegistro(conexion) {
  await conexion.query(`CREATE TABLE IF NOT EXISTS migraciones_aplicadas (
    nombre      VARCHAR(150) NOT NULL PRIMARY KEY,
    checksum    CHAR(64) NOT NULL,
    aplicada_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
}

// Lista cada migracion con su estado: { nombre, aplicada, aplicada_en, modificada }. "modificada" es true si el archivo cambio
// despues de aplicarse (no se vuelve a aplicar; solo se avisa). Crea el registro si no existe.
async function estadoDeMigraciones(conexion, carpeta) {
  const archivos = leerMigraciones(carpeta);
  await asegurarRegistro(conexion);
  const [filas] = await conexion.query("SELECT nombre, checksum, aplicada_en FROM migraciones_aplicadas");
  const aplicadas = new Map(filas.map((f) => [f.nombre, f]));
  return archivos.map((a) => {
    const registro = aplicadas.get(a.nombre);
    return {
      nombre: a.nombre,
      aplicada: Boolean(registro),
      aplicada_en: registro ? registro.aplicada_en : null,
      modificada: Boolean(registro) && registro.checksum !== a.checksum,
    };
  });
}

// Aplica en orden las migraciones que faltan y anota cada una al terminar bien. Se detiene en la primera que falla (las
// anteriores quedan anotadas; la que fallo no). Usa un bloqueo de MySQL para que dos ejecuciones a la vez no se pisen.
// conexion: una conexion de mysql2/promise con multipleStatements activado (los archivos tienen varias sentencias).
// Devuelve { aplicadas: [nombres] }.
async function aplicarMigraciones(conexion, { carpeta, aviso = () => {} } = {}) {
  const estado = await estadoDeMigraciones(conexion, carpeta);
  estado.filter((e) => e.modificada).forEach((e) => aviso(`Aviso: ${e.nombre} cambio despues de aplicarse; no se vuelve a aplicar.`));
  const faltan = estado.filter((e) => !e.aplicada).map((e) => e.nombre);
  if (faltan.length === 0) return { aplicadas: [] };

  const [[{ tomado }]] = await conexion.query("SELECT GET_LOCK(?, 0) AS tomado", [BLOQUEO]);
  if (Number(tomado) !== 1) throw new Error("Otra ejecucion de migraciones esta en curso. Espere a que termine y vuelva a intentar.");
  const aplicadas = [];
  try {
    const archivos = new Map(leerMigraciones(carpeta).map((a) => [a.nombre, a]));
    for (const nombre of faltan) {
      const archivo = archivos.get(nombre);
      aviso(`Aplicando ${nombre}...`);
      try {
        await conexion.query(archivo.sql);
      } catch (err) {
        err.message = `La migracion ${nombre} fallo: ${err.message}`;
        throw err;
      }
      await conexion.query("INSERT INTO migraciones_aplicadas (nombre, checksum) VALUES (?, ?)", [nombre, archivo.checksum]);
      aplicadas.push(nombre);
    }
  } finally {
    await conexion.query("SELECT RELEASE_LOCK(?)", [BLOQUEO]);
  }
  return { aplicadas };
}

// Solo lectura, para el arranque de la API: el usuario de la API no puede crear tablas ni cambiar la estructura, asi que esta
// funcion NO crea el registro (a diferencia de estadoDeMigraciones). Devuelve { estado, pendientes, motivo }:
//   al_dia       todas las migraciones de la carpeta estan anotadas
//   pendientes   faltan las de la lista "pendientes"
//   sin_registro la tabla migraciones_aplicadas no existe: la base nunca se migro con npm run migrar (puede estar al dia, pero no
//                hay forma de saberlo; npm run migrar la deja registrada sin cambiar nada si ya tenia todo)
//   desconocido  no se pudo comprobar (no hay carpeta de migraciones junto al backend, o la consulta fallo); "motivo" dice por que
async function migracionesPendientes(conexion, carpeta) {
  let archivos;
  try {
    archivos = leerMigraciones(carpeta);
  } catch (err) {
    return { estado: "desconocido", pendientes: [], motivo: `no se pudo leer la carpeta de migraciones (${err.message})` };
  }
  let filas;
  try {
    [filas] = await conexion.query("SELECT nombre FROM migraciones_aplicadas");
  } catch (err) {
    if (err.code === "ER_NO_SUCH_TABLE") return { estado: "sin_registro", pendientes: archivos.map((a) => a.nombre) };
    return { estado: "desconocido", pendientes: [], motivo: `no se pudo consultar la base (${err.message})` };
  }
  const aplicadas = new Set(filas.map((f) => f.nombre));
  const pendientes = archivos.filter((a) => !aplicadas.has(a.nombre)).map((a) => a.nombre);
  return { estado: pendientes.length > 0 ? "pendientes" : "al_dia", pendientes };
}

// El texto que se muestra al arrancar (null si no hay nada que avisar).
function avisoDeMigraciones({ estado, pendientes, motivo }) {
  if (estado === "pendientes") {
    return `Faltan ${pendientes.length} migracion(es) de la base de datos: ${pendientes.join(", ")}. Haga un respaldo y ejecute: npm run migrar`;
  }
  if (estado === "sin_registro") {
    return "La base no tiene el registro de migraciones (tabla migraciones_aplicadas), asi que no se sabe si esta al dia. Ejecute una vez: npm run migrar (si ya tenia todos los cambios, solo deja el registro).";
  }
  if (estado === "desconocido") return `No se pudo comprobar si hay migraciones pendientes: ${motivo}.`;
  return null;
}

module.exports = { CARPETA_POR_DEFECTO, leerMigraciones, estadoDeMigraciones, aplicarMigraciones, migracionesPendientes, avisoDeMigraciones, checksumDe };
