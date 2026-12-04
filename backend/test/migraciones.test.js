// Migraciones numeradas con registro (src/utils/migraciones.js). La conexion se simula; los archivos son reales o de una carpeta temporal.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { CARPETA_POR_DEFECTO, leerMigraciones, estadoDeMigraciones, aplicarMigraciones, migracionesPendientes, avisoDeMigraciones, checksumDe } = require("../src/utils/migraciones");

function carpetaCon(archivos) {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), "migr-"));
  for (const [nombre, sql] of Object.entries(archivos)) fs.writeFileSync(path.join(carpeta, nombre), sql);
  return carpeta;
}

// Conexion falsa: guarda el registro en memoria y deja ver cada consulta. fallaEn: texto que, si esta en el SQL, hace fallar.
function conexionFalsa({ registro = [], bloqueo = 1, fallaEn } = {}) {
  const consultas = [];
  const filas = [...registro];
  return {
    consultas,
    filas,
    async query(sql, params) {
      consultas.push({ sql: sql.replace(/\s+/g, " ").trim(), params });
      if (/^SELECT nombre, checksum, aplicada_en FROM migraciones_aplicadas/.test(sql)) return [filas];
      if (/GET_LOCK/.test(sql)) return [[{ tomado: bloqueo }]];
      if (/^INSERT INTO migraciones_aplicadas/.test(sql)) {
        filas.push({ nombre: params[0], checksum: params[1], aplicada_en: new Date() });
        return [{ affectedRows: 1 }];
      }
      if (fallaEn && sql.includes(fallaEn)) throw new Error("Table 'x' already exists");
      return [[]];
    },
  };
}
const ejecutadas = (c) => c.consultas.filter((q) => /^(ALTER|CREATE TABLE IF NOT EXISTS cronograma|-- )/.test(q.sql) || q.sql.includes("MIGRACION")).map((q) => q.sql);

test("las migraciones reales: numeradas 001.., sin saltos, con checksum y ninguna vacia", () => {
  const todas = leerMigraciones(CARPETA_POR_DEFECTO);
  assert.ok(todas.length >= 4);
  todas.forEach((m, i) => {
    assert.match(m.nombre, new RegExp(`^${String(i + 1).padStart(3, "0")}_[a-z0-9_]+\\.sql$`));
    assert.ok(m.sql.trim().length > 0, m.nombre);
    assert.match(m.checksum, /^[0-9a-f]{64}$/);
  });
});

test("las migraciones reales se pueden repetir: ninguna hace un cambio sin comprobar antes que haga falta", () => {
  // Las que alteran una tabla existente lo hacen dentro de un PREPARE condicionado por information_schema; las que crean, con IF NOT EXISTS.
  for (const m of leerMigraciones(CARPETA_POR_DEFECTO)) {
    const sinComentarios = m.sql.replace(/^\s*--.*$/gm, "");
    for (const alter of sinComentarios.match(/\bALTER TABLE\b[^;]*/gi) || []) {
      assert.ok(/information_schema/i.test(sinComentarios) && /PREPARE/i.test(sinComentarios), `${m.nombre} altera sin comprobar antes: ${alter.slice(0, 60)}`);
    }
    for (const crear of sinComentarios.match(/\bCREATE TABLE\b[^(]*/gi) || []) {
      assert.match(crear, /IF NOT EXISTS/i, `${m.nombre} crea una tabla sin IF NOT EXISTS`);
    }
    assert.doesNotMatch(sinComentarios, /\bDROP TABLE\b|\bTRUNCATE\b|\bDELETE FROM\b/i, `${m.nombre} borra datos`);
  }
});

test("leerMigraciones rechaza nombres invalidos, repetidos y saltos", () => {
  assert.throws(() => leerMigraciones(carpetaCon({ "001_a.sql": "x", "Dos_b.sql": "x" })), /Nombre de migracion invalido: Dos_b\.sql/);
  assert.throws(() => leerMigraciones(carpetaCon({ "001_a.sql": "x", "001_b.sql": "x" })), /se esperaba la 002 y esta 001_b\.sql/);
  assert.throws(() => leerMigraciones(carpetaCon({ "001_a.sql": "x", "003_c.sql": "x" })), /se esperaba la 002 y esta 003_c\.sql/);
  assert.throws(() => leerMigraciones(carpetaCon({ "002_a.sql": "x" })), /se esperaba la 001/);
});

test("leerMigraciones ignora lo que no es .sql y devuelve en orden", () => {
  const carpeta = carpetaCon({ "002_b.sql": "B", "001_a.sql": "A", "LEEME.md": "no" });
  assert.deepEqual(leerMigraciones(carpeta).map((m) => m.nombre), ["001_a.sql", "002_b.sql"]);
});

test("el checksum no depende de los saltos de linea (Windows o Linux)", () => {
  assert.equal(checksumDe("a\r\nb\r\n"), checksumDe("a\nb\n"));
  assert.notEqual(checksumDe("a"), checksumDe("b"));
});

test("estadoDeMigraciones: crea el registro y marca aplicadas, pendientes y modificadas", async () => {
  const carpeta = carpetaCon({ "001_a.sql": "A", "002_b.sql": "B", "003_c.sql": "C" });
  const c = conexionFalsa({
    registro: [
      { nombre: "001_a.sql", checksum: checksumDe("A"), aplicada_en: new Date("2026-12-01") },
      { nombre: "002_b.sql", checksum: checksumDe("otro texto"), aplicada_en: new Date("2026-12-02") },
    ],
  });
  const estado = await estadoDeMigraciones(c, carpeta);
  assert.match(c.consultas[0].sql, /^CREATE TABLE IF NOT EXISTS migraciones_aplicadas/);
  assert.deepEqual(estado.map((e) => [e.nombre, e.aplicada, e.modificada]), [
    ["001_a.sql", true, false],
    ["002_b.sql", true, true],
    ["003_c.sql", false, false],
  ]);
});

test("aplicarMigraciones: aplica solo las pendientes, en orden, y anota cada una", async () => {
  const carpeta = carpetaCon({ "001_a.sql": "SELECT 'MIGRACION A'", "002_b.sql": "SELECT 'MIGRACION B'", "003_c.sql": "SELECT 'MIGRACION C'" });
  const c = conexionFalsa({ registro: [{ nombre: "001_a.sql", checksum: checksumDe("SELECT 'MIGRACION A'"), aplicada_en: new Date() }] });
  const avisos = [];
  const r = await aplicarMigraciones(c, { carpeta, aviso: (m) => avisos.push(m) });
  assert.deepEqual(r, { aplicadas: ["002_b.sql", "003_c.sql"] });
  assert.deepEqual(ejecutadas(c), ["SELECT 'MIGRACION B'", "SELECT 'MIGRACION C'"]);
  assert.deepEqual(c.filas.map((f) => f.nombre), ["001_a.sql", "002_b.sql", "003_c.sql"]);
  assert.deepEqual(avisos, ["Aplicando 002_b.sql...", "Aplicando 003_c.sql..."]);
  // el bloqueo se toma antes y se suelta al final
  const sqls = c.consultas.map((q) => q.sql);
  assert.ok(sqls.findIndex((s) => /GET_LOCK/.test(s)) < sqls.findIndex((s) => s === "SELECT 'MIGRACION B'"));
  assert.match(sqls.at(-1), /RELEASE_LOCK/);
});

test("aplicarMigraciones: si ya esta todo aplicado no ejecuta nada ni toma el bloqueo", async () => {
  const carpeta = carpetaCon({ "001_a.sql": "A" });
  const c = conexionFalsa({ registro: [{ nombre: "001_a.sql", checksum: checksumDe("A"), aplicada_en: new Date() }] });
  assert.deepEqual(await aplicarMigraciones(c, { carpeta }), { aplicadas: [] });
  assert.ok(!c.consultas.some((q) => /GET_LOCK|^INSERT/.test(q.sql)));
});

test("aplicarMigraciones: avisa de una migracion modificada pero no la repite", async () => {
  const carpeta = carpetaCon({ "001_a.sql": "A cambiada" });
  const c = conexionFalsa({ registro: [{ nombre: "001_a.sql", checksum: checksumDe("A"), aplicada_en: new Date() }] });
  const avisos = [];
  const r = await aplicarMigraciones(c, { carpeta, aviso: (m) => avisos.push(m) });
  assert.deepEqual(r, { aplicadas: [] });
  assert.match(avisos[0], /001_a\.sql cambio despues de aplicarse/);
});

test("aplicarMigraciones: se detiene en la primera que falla, deja anotadas las anteriores y suelta el bloqueo", async () => {
  const carpeta = carpetaCon({ "001_a.sql": "OK A", "002_b.sql": "FALLA B", "003_c.sql": "OK C" });
  const c = conexionFalsa({ fallaEn: "FALLA" });
  await assert.rejects(aplicarMigraciones(c, { carpeta }), /La migracion 002_b\.sql fallo: Table 'x' already exists/);
  assert.deepEqual(c.filas.map((f) => f.nombre), ["001_a.sql"]);
  assert.ok(!c.consultas.some((q) => q.sql === "OK C"), "la tercera no se ejecuta");
  assert.match(c.consultas.at(-1).sql, /RELEASE_LOCK/);
});

test("aplicarMigraciones: si otra ejecucion tiene el bloqueo, no aplica nada", async () => {
  const carpeta = carpetaCon({ "001_a.sql": "A" });
  const c = conexionFalsa({ bloqueo: 0 });
  await assert.rejects(aplicarMigraciones(c, { carpeta }), /Otra ejecucion de migraciones esta en curso/);
  assert.ok(!c.consultas.some((q) => q.sql === "A"));
});

// ---------- Comprobacion de solo lectura al arrancar la API ----------
const consultaFalsa = (respuesta) => ({
  consultas: [],
  async query(sql) {
    this.consultas.push(sql);
    if (respuesta instanceof Error) throw respuesta;
    return [respuesta];
  },
});

test("migracionesPendientes: al dia, con pendientes y solo lee (no crea el registro)", async () => {
  const carpeta = carpetaCon({ "001_a.sql": "A", "002_b.sql": "B", "003_c.sql": "C" });
  let c = consultaFalsa([{ nombre: "001_a.sql" }, { nombre: "002_b.sql" }, { nombre: "003_c.sql" }]);
  assert.deepEqual(await migracionesPendientes(c, carpeta), { estado: "al_dia", pendientes: [] });
  c = consultaFalsa([{ nombre: "001_a.sql" }]);
  assert.deepEqual(await migracionesPendientes(c, carpeta), { estado: "pendientes", pendientes: ["002_b.sql", "003_c.sql"] });
  assert.deepEqual(c.consultas, ["SELECT nombre FROM migraciones_aplicadas"], "una sola consulta, un SELECT");
});

test("migracionesPendientes: sin la tabla de registro lo dice, y cualquier otro fallo es 'desconocido'", async () => {
  const carpeta = carpetaCon({ "001_a.sql": "A", "002_b.sql": "B" });
  const sinTabla = Object.assign(new Error("Table 'x.migraciones_aplicadas' doesn't exist"), { code: "ER_NO_SUCH_TABLE" });
  assert.deepEqual(await migracionesPendientes(consultaFalsa(sinTabla), carpeta), { estado: "sin_registro", pendientes: ["001_a.sql", "002_b.sql"] });

  const r = await migracionesPendientes(consultaFalsa(new Error("connect ECONNREFUSED")), carpeta);
  assert.equal(r.estado, "desconocido");
  assert.match(r.motivo, /no se pudo consultar la base \(connect ECONNREFUSED\)/);
});

test("migracionesPendientes: sin carpeta de migraciones (despliegue solo del backend) o con numeracion rota es 'desconocido', sin lanzar error", async () => {
  const c = consultaFalsa([]);
  let r = await migracionesPendientes(c, path.join(os.tmpdir(), "no-existe-" + Date.now()));
  assert.equal(r.estado, "desconocido");
  assert.match(r.motivo, /no se pudo leer la carpeta de migraciones/);
  r = await migracionesPendientes(c, carpetaCon({ "001_a.sql": "A", "003_c.sql": "C" }));
  assert.equal(r.estado, "desconocido");
  assert.deepEqual(c.consultas, [], "ni siquiera consulta la base");
});

test("avisoDeMigraciones: nada si esta al dia; en los demas casos dice que hacer", () => {
  assert.equal(avisoDeMigraciones({ estado: "al_dia", pendientes: [] }), null);
  const p = avisoDeMigraciones({ estado: "pendientes", pendientes: ["004_x.sql", "005_y.sql"] });
  assert.match(p, /Faltan 2 migracion\(es\).*004_x\.sql, 005_y\.sql/);
  assert.match(p, /npm run migrar/);
  assert.match(avisoDeMigraciones({ estado: "sin_registro", pendientes: ["001_a.sql"] }), /migraciones_aplicadas.*npm run migrar/);
  assert.match(avisoDeMigraciones({ estado: "desconocido", pendientes: [], motivo: "la base no respondio a tiempo" }), /No se pudo comprobar.*la base no respondio a tiempo/);
});
