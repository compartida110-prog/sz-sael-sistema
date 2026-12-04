// Archivos de los expedientes: donde se guardan, que tipos se aceptan, el limite de tamano y el analisis antivirus.
// Se guardan FUERA del servidor web (nunca dentro de frontend/), con un nombre al azar que no depende de lo que mande el usuario, y
// solo se entregan por la API autenticada. El nombre original queda en la base de datos, no en el disco.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFile } = require("node:child_process");

const MB = 1024 * 1024;
const REGEX_NOMBRE_GUARDADO = /^[0-9a-f]{32}$/;

// Subir archivos es opt-in: sin UPLOADS_DIR la API responde 501 y todo sigue como antes (solo se registra la referencia).
function configuracion(env = process.env) {
  const dir = (env.UPLOADS_DIR || "").trim();
  const mb = Number(env.UPLOAD_MAX_MB);
  return {
    habilitada: dir !== "",
    dir: dir ? path.resolve(dir) : null,
    maxBytes: (Number.isFinite(mb) && mb > 0 ? Math.min(mb, 100) : 10) * MB,
    antivirus: (env.ANTIVIRUS_CMD || "").trim(),
  };
}

// Tipos aceptados, reconocidos por el CONTENIDO (los primeros bytes), no por la extension ni por lo que declare el navegador.
const FIRMAS = [
  { mime: "application/pdf", ext: ["pdf"], empieza: Buffer.from("%PDF-") },
  { mime: "image/png", ext: ["png"], empieza: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  { mime: "image/jpeg", ext: ["jpg", "jpeg"], empieza: Buffer.from([0xff, 0xd8, 0xff]) },
  // .docx y .xlsx son archivos zip; .doc y .xls antiguos usan el contenedor OLE. Se distinguen por la extension declarada.
  { mime: "application/zip-office", ext: ["docx", "xlsx"], empieza: Buffer.from([0x50, 0x4b, 0x03, 0x04]) },
  { mime: "application/ole-office", ext: ["doc", "xls"], empieza: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]) },
];
const MIME_OFFICE = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  doc: "application/msword",
  xls: "application/vnd.ms-excel",
};

function extensionDe(nombre) {
  const m = /\.([A-Za-z0-9]{1,5})$/.exec(String(nombre || "").trim());
  return m ? m[1].toLowerCase() : "";
}

// { mime, ext } si el contenido es de un tipo aceptado y la extension del nombre es coherente; null si no.
function tipoPorContenido(buffer, nombre) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8) return null;
  const ext = extensionDe(nombre);
  const firma = FIRMAS.find((f) => buffer.subarray(0, f.empieza.length).equals(f.empieza));
  if (!firma || !firma.ext.includes(ext)) return null;
  return { mime: MIME_OFFICE[ext] || firma.mime, ext };
}

const EXTENSIONES_ACEPTADAS = "PDF, PNG, JPG, DOC, DOCX, XLS y XLSX";

// Nombre para mostrar: sin rutas ni caracteres de control, de hasta 200 caracteres.
function limpiarNombre(nombre) {
  const base = String(nombre || "").split(/[\\/]/).pop();
  return base.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 200);
}

function nombreGuardadoValido(nombre) {
  return typeof nombre === "string" && REGEX_NOMBRE_GUARDADO.test(nombre);
}

function rutaGuardada(cfg, nombre) {
  if (!nombreGuardadoValido(nombre)) throw new Error("Nombre de archivo guardado no valido");
  return path.join(cfg.dir, nombre);
}

// Escribe el archivo con un nombre al azar. Devuelve { nombre, ruta, sha256 }. La carpeta se crea si falta (solo el dueno puede leerla).
async function guardar(cfg, buffer) {
  await fs.promises.mkdir(cfg.dir, { recursive: true, mode: 0o700 });
  const nombre = crypto.randomBytes(16).toString("hex");
  const ruta = rutaGuardada(cfg, nombre);
  await fs.promises.writeFile(ruta, buffer, { flag: "wx", mode: 0o600 });
  return { nombre, ruta, sha256: crypto.createHash("sha256").update(buffer).digest("hex") };
}

async function borrar(cfg, nombre) {
  try {
    await fs.promises.unlink(rutaGuardada(cfg, nombre));
  } catch (e) {
    /* ya no estaba */
  }
}

// Analisis antivirus conectable: ANTIVIRUS_CMD es el comando, con {archivo} donde va la ruta (por ejemplo
// "clamdscan --no-summary --fdpass {archivo}"). Se ejecuta SIN shell. Convencion de los antivirus de linea de comandos:
// salida 0 = limpio, 1 = infectado, cualquier otra cosa = el analisis no se pudo hacer (la subida se rechaza: no se acepta lo que
// no se pudo revisar). Devuelve { estado: "limpio" | "infectado" | "error" | "sin_antivirus", detalle? }.
function analizar(cfg, ruta, { espera = 60000 } = {}) {
  if (!cfg.antivirus) return Promise.resolve({ estado: "sin_antivirus" });
  // Las partes se separan por espacios; lo que va entre comillas dobles es una sola parte (rutas con espacios).
  const partes = (cfg.antivirus.match(/"[^"]*"|\S+/g) || []).map((p) => (p === "{archivo}" ? ruta : p.replace(/^"(.*)"$/, "$1")));
  const [programa, ...argumentos] = partes;
  if (!partes.includes(ruta)) argumentos.push(ruta);
  return new Promise((resolve) => {
    execFile(programa, argumentos, { timeout: espera, windowsHide: true }, (err, salida, errores) => {
      if (!err) return resolve({ estado: "limpio" });
      if (err.code === 1) return resolve({ estado: "infectado", detalle: String(salida || "").trim().slice(0, 200) });
      resolve({ estado: "error", detalle: String(errores || err.message || "").trim().slice(0, 200) });
    });
  });
}

module.exports = { configuracion, tipoPorContenido, extensionDe, limpiarNombre, nombreGuardadoValido, rutaGuardada, guardar, borrar, analizar, EXTENSIONES_ACEPTADAS };
