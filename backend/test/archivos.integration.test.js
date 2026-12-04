// Subida y descarga de archivos de los expedientes: tipos por contenido, limite de tamano, antivirus conectable y almacenamiento.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = process.env.JWT_SECRET || "clave_de_prueba";

const pool = require("../src/config/db");
const app = require("../src/app");
const { iniciarServidor } = require("./helpers");
const almacen = require("../src/utils/almacen");

const PDF = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.from("contenido del balance ".repeat(20))]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 1)]);
const ZIP = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(40, 2)]);
const EXE = Buffer.concat([Buffer.from("MZ"), Buffer.alloc(60, 3)]);

const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), "sz-sael-archivos-"));
test.after(() => fs.rmSync(carpeta, { recursive: true, force: true }));

const cabeceras = (rol, tipo = "application/octet-stream") => ({
  "Content-Type": tipo,
  Authorization: `Bearer ${jwt.sign({ id_usuario: 1, usuario: "prueba", rol }, process.env.JWT_SECRET)}`,
});

function entorno(t, variables) {
  const antes = {};
  for (const [k, v] of Object.entries(variables)) {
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

// ---------- Logica pura ----------
test("tipoPorContenido: reconoce por los primeros bytes y exige una extension coherente", () => {
  assert.deepEqual(almacen.tipoPorContenido(PDF, "balance.PDF"), { mime: "application/pdf", ext: "pdf" });
  assert.equal(almacen.tipoPorContenido(PNG, "foto.png").mime, "image/png");
  assert.match(almacen.tipoPorContenido(ZIP, "libro.xlsx").mime, /spreadsheetml/);
  assert.match(almacen.tipoPorContenido(ZIP, "carta.docx").mime, /wordprocessingml/);
  assert.equal(almacen.tipoPorContenido(ZIP, "paquete.zip"), null, "un zip cualquiera no se acepta");
  assert.equal(almacen.tipoPorContenido(EXE, "balance.pdf"), null, "un ejecutable con nombre de PDF se rechaza");
  assert.equal(almacen.tipoPorContenido(PDF, "balance.png"), null, "extension que no corresponde al contenido");
  assert.equal(almacen.tipoPorContenido(PDF, "sin_extension"), null);
  assert.equal(almacen.tipoPorContenido(Buffer.from("%PDF"), "a.pdf"), null, "demasiado corto");
});

test("limpiarNombre y nombreGuardadoValido", () => {
  assert.equal(almacen.limpiarNombre("..\\..\\etc/pasa wd.pdf"), "pasa wd.pdf");
  assert.equal(almacen.limpiarNombre("a\u0000b\n.pdf"), "ab.pdf");
  assert.equal(almacen.limpiarNombre("x".repeat(300)).length, 200);
  assert.equal(almacen.nombreGuardadoValido("0123456789abcdef0123456789abcdef"), true);
  for (const malo of ["../secreto", "0123456789abcdef0123456789abcde", "0123456789ABCDEF0123456789ABCDEF", "", null, undefined]) assert.equal(almacen.nombreGuardadoValido(malo), false, String(malo));
  assert.throws(() => almacen.rutaGuardada({ dir: carpeta }, "../x"), /no valido/);
});

test("configuracion: es opt-in, el limite por defecto es 10 MB y nunca pasa de 100", () => {
  assert.equal(almacen.configuracion({}).habilitada, false);
  const c = almacen.configuracion({ UPLOADS_DIR: carpeta });
  assert.equal(c.habilitada, true);
  assert.equal(c.maxBytes, 10 * 1024 * 1024);
  assert.equal(almacen.configuracion({ UPLOADS_DIR: carpeta, UPLOAD_MAX_MB: "5" }).maxBytes, 5 * 1024 * 1024);
  assert.equal(almacen.configuracion({ UPLOADS_DIR: carpeta, UPLOAD_MAX_MB: "5000" }).maxBytes, 100 * 1024 * 1024);
  assert.equal(almacen.configuracion({ UPLOADS_DIR: carpeta, UPLOAD_MAX_MB: "x" }).maxBytes, 10 * 1024 * 1024);
});

// Antivirus de mentira: un script de Node que sale con el codigo pedido. Se invoca con comillas porque la ruta de node puede tener espacios.
function antivirusFalso(codigo, nombre = `av${codigo}.js`) {
  const script = path.join(carpeta, nombre);
  fs.writeFileSync(script, `if (!require("fs").existsSync(process.argv[2])) process.exit(9); process.stdout.write("Eicar-Test"); process.exit(${codigo});\n`);
  return `"${process.execPath}" "${script}" {archivo}`;
}

test("analizar: sin comando no analiza; 0 = limpio, 1 = infectado, otro = error (se rechaza)", async () => {
  const archivo = path.join(carpeta, "muestra.bin");
  fs.writeFileSync(archivo, "x");
  assert.deepEqual(await almacen.analizar({ antivirus: "" }, archivo), { estado: "sin_antivirus" });
  assert.equal((await almacen.analizar({ antivirus: antivirusFalso(0) }, archivo)).estado, "limpio");
  const infectado = await almacen.analizar({ antivirus: antivirusFalso(1) }, archivo);
  assert.equal(infectado.estado, "infectado");
  assert.match(infectado.detalle, /Eicar/);
  assert.equal((await almacen.analizar({ antivirus: antivirusFalso(2) }, archivo)).estado, "error");
  assert.equal((await almacen.analizar({ antivirus: "programa-que-no-existe-xyz {archivo}" }, archivo)).estado, "error");
});

// ---------- Rutas ----------
const documento = { id_expediente: 7, nombre_archivo: "balance.pdf", tipo_mime: "application/pdf", archivo_guardado: null };

test("POST /api/expedientes/:id/archivos", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const almacenamiento = path.join(carpeta, "subidas");
  const subir = (cuerpo, { rol = "Contador", query = "nombre=balance.pdf&tipo_documento=Declaracion", id = 7 } = {}) =>
    fetch(`${baseUrl}/api/expedientes/${id}/archivos?${query}`, { method: "POST", headers: cabeceras(rol), body: cuerpo });
  const baseDeDatos = (t, { existe = true, falla = false } = {}) => {
    const inserciones = [];
    t.mock.method(pool, "query", async (sql, params) => {
      if (sql.startsWith("SELECT 1 FROM expedientes")) return [existe ? [{ 1: 1 }] : []];
      if (sql.startsWith("INSERT INTO documentos")) {
        if (falla) throw new Error("se cayo la base");
        inserciones.push(params);
        return [{ insertId: 55 }];
      }
      return [{ affectedRows: 1 }];
    });
    return inserciones;
  };
  const archivosGuardados = () => (fs.existsSync(almacenamiento) ? fs.readdirSync(almacenamiento) : []);

  await t.test("sin UPLOADS_DIR responde 501 y no toca nada", async (t) => {
    entorno(t, { UPLOADS_DIR: undefined });
    assert.equal((await subir(PDF)).status, 501);
  });

  await t.test("guarda el archivo con nombre al azar, anota sus datos y devuelve el id", async (t) => {
    entorno(t, { UPLOADS_DIR: almacenamiento, ANTIVIRUS_CMD: undefined });
    const inserciones = baseDeDatos(t);
    const r = await subir(PDF);
    assert.equal(r.status, 201);
    assert.deepEqual(await r.json(), { id_documento: 55, tamano_bytes: PDF.length, antivirus: "sin_antivirus" });
    const [guardado] = archivosGuardados();
    assert.match(guardado, /^[0-9a-f]{32}$/, "el nombre en disco no depende de lo que mando el usuario");
    assert.deepEqual(fs.readFileSync(path.join(almacenamiento, guardado)), PDF);
    const [idExpediente, nombre, tipo, ruta, nombreGuardado, mime, tamano, sha, usuario] = inserciones[0];
    assert.deepEqual([idExpediente, nombre, tipo, ruta, nombreGuardado, mime, tamano, usuario], [7, "balance.pdf", "Declaracion", `almacen:${guardado}`, guardado, "application/pdf", PDF.length, 1]);
    assert.match(sha, /^[0-9a-f]{64}$/);
  });

  await t.test("el Asistente no puede subir (403)", async (t) => {
    entorno(t, { UPLOADS_DIR: almacenamiento });
    assert.equal((await subir(PDF, { rol: "Asistente" })).status, 403);
  });

  await t.test("un contenido que no corresponde a un tipo aceptado se rechaza (415) y no se guarda", async (t) => {
    entorno(t, { UPLOADS_DIR: almacenamiento });
    baseDeDatos(t);
    const antes = archivosGuardados().length;
    const r = await subir(EXE);
    assert.equal(r.status, 415);
    assert.match((await r.json()).mensaje, /PDF, PNG, JPG/);
    assert.equal(archivosGuardados().length, antes);
  });

  await t.test("faltan datos o el cuerpo esta vacio (400)", async (t) => {
    entorno(t, { UPLOADS_DIR: almacenamiento });
    baseDeDatos(t);
    assert.equal((await subir(PDF, { query: "tipo_documento=Declaracion" })).status, 400);
    assert.equal((await subir(PDF, { query: "nombre=a.pdf&tipo_documento=Otra" })).status, 400);
    assert.equal((await subir(Buffer.alloc(0))).status, 400);
    assert.equal((await subir(PDF, { id: "abc" })).status, 400);
  });

  await t.test("un archivo mas grande que UPLOAD_MAX_MB se rechaza (413)", async (t) => {
    entorno(t, { UPLOADS_DIR: almacenamiento, UPLOAD_MAX_MB: "0.001" });
    baseDeDatos(t);
    const grande = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(5000, 7)]);
    assert.equal((await subir(grande)).status, 413);
  });

  await t.test("el expediente no existe (404) y no queda el archivo", async (t) => {
    entorno(t, { UPLOADS_DIR: almacenamiento });
    baseDeDatos(t, { existe: false });
    const antes = archivosGuardados().length;
    assert.equal((await subir(PDF)).status, 404);
    assert.equal(archivosGuardados().length, antes);
  });

  await t.test("antivirus: limpio se guarda; infectado se borra (422); si no se pudo analizar se borra (503)", async (t) => {
    const inserciones = baseDeDatos(t);
    const antes = archivosGuardados().length;
    entorno(t, { UPLOADS_DIR: almacenamiento, ANTIVIRUS_CMD: antivirusFalso(0) });
    let r = await subir(PNG, { query: "nombre=foto.png&tipo_documento=Otro" });
    assert.equal(r.status, 201);
    assert.equal((await r.json()).antivirus, "limpio");
    assert.equal(archivosGuardados().length, antes + 1);

    process.env.ANTIVIRUS_CMD = antivirusFalso(1);
    r = await subir(PDF);
    assert.equal(r.status, 422);
    assert.match((await r.json()).mensaje, /antivirus/);
    process.env.ANTIVIRUS_CMD = antivirusFalso(2);
    r = await subir(PDF);
    assert.equal(r.status, 503);
    assert.equal(archivosGuardados().length, antes + 1, "ni lo infectado ni lo no analizado queda en el disco");
    assert.equal(inserciones.length, 1, "ni se registra en la base");
  });

  await t.test("si falla la base, no queda el archivo a medias (500)", async (t) => {
    entorno(t, { UPLOADS_DIR: almacenamiento, ANTIVIRUS_CMD: undefined });
    baseDeDatos(t, { falla: true });
    const antes = archivosGuardados().length;
    assert.equal((await subir(PDF)).status, 500);
    assert.equal(archivosGuardados().length, antes);
  });
});

test("GET /api/documentos/:id/archivo", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const almacenamiento = path.join(carpeta, "descargas");
  fs.mkdirSync(almacenamiento, { recursive: true });
  const nombreGuardado = "0123456789abcdef0123456789abcdef";
  fs.writeFileSync(path.join(almacenamiento, nombreGuardado), PDF);
  const bajar = (id = 3, rol = "Asistente") => fetch(`${baseUrl}/api/documentos/${id}/archivo`, { headers: cabeceras(rol) });
  const base = (t, fila) => t.mock.method(pool, "query", async (sql) => (sql.startsWith("SELECT id_expediente, nombre_archivo") ? [fila ? [fila] : []] : [{ affectedRows: 1 }]));

  await t.test("entrega el archivo como adjunto, sin que el navegador lo interprete, y queda anotado", async (t) => {
    entorno(t, { UPLOADS_DIR: almacenamiento });
    const consulta = base(t, { ...documento, nombre_archivo: "Balance 2026 ñ.pdf", archivo_guardado: nombreGuardado });
    const r = await bajar();
    assert.equal(r.status, 200);
    assert.deepEqual(Buffer.from(await r.arrayBuffer()), PDF);
    assert.match(r.headers.get("content-disposition"), /^attachment; filename=/);
    assert.match(r.headers.get("content-disposition"), /filename\*=UTF-8''Balance%202026%20%C3%B1\.pdf/);
    assert.equal(r.headers.get("content-type"), "application/pdf");
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    assert.equal(r.headers.get("cache-control"), "no-store");
    await new Promise((resolve) => setImmediate(resolve));
    assert.ok(consulta.mock.calls.some((c) => /INSERT INTO bitacora/.test(c.arguments[0]) && c.arguments[1].includes("Descarga de archivo")));
  });

  await t.test("un documento que solo es referencia no tiene archivo (404)", async (t) => {
    entorno(t, { UPLOADS_DIR: almacenamiento });
    base(t, documento);
    assert.equal((await bajar()).status, 404);
  });

  await t.test("un nombre guardado manipulado en la base no sale de la carpeta (404)", async (t) => {
    entorno(t, { UPLOADS_DIR: almacenamiento });
    base(t, { ...documento, archivo_guardado: "../../etc/passwd" });
    assert.equal((await bajar()).status, 404);
  });

  await t.test("el archivo ya no esta en el disco (404); el documento no existe (404); id invalido (400); sin UPLOADS_DIR (501)", async (t) => {
    entorno(t, { UPLOADS_DIR: almacenamiento });
    base(t, { ...documento, archivo_guardado: "ffffffffffffffffffffffffffffffff" });
    assert.equal((await bajar()).status, 404);
    base(t, null);
    assert.equal((await bajar()).status, 404);
    assert.equal((await bajar("abc")).status, 400);
    process.env.UPLOADS_DIR = "";
    assert.equal((await bajar()).status, 501);
  });
});
