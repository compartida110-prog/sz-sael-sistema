// Consulta de la bitacora (GET /api/bitacora): solo Administrador, filtros, orden y paginacion siempre activa.
// La base de datos se simula (nunca se usa MySQL real).
const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = process.env.JWT_SECRET || "clave_de_prueba";

const pool = require("../src/config/db");
const app = require("../src/app");
const { iniciarServidor } = require("./helpers");

const cabecera = (rol) => ({
  Authorization: `Bearer ${jwt.sign({ id_usuario: 1, usuario: "admin", rol }, process.env.JWT_SECRET)}`,
});
const pedir = (baseUrl, consulta = "", rol = "Administrador") => fetch(`${baseUrl}/api/bitacora${consulta}`, { headers: cabecera(rol) });

const fila = {
  id_bitacora: 7,
  fecha_hora: "2026-12-03 09:15:02",
  accion: "Registro de cliente",
  entidad_afectada: "cliente:12",
  id_usuario: 2,
  usuario: "contador_prueba",
  nombres_apellidos: "Contador de Prueba",
};

function baseFalsa(t, { total = 51, filas = [fila] } = {}) {
  const consultas = [];
  t.mock.method(pool, "query", async (sql, params = []) => {
    consultas.push({ sql, params });
    if (sql.includes("COUNT(*)")) return [[{ total }]];
    return [filas];
  });
  return consultas;
}
const lista = (consultas) => consultas.find((c) => c.sql.startsWith("SELECT b.id_bitacora"));

test("solo el Administrador puede ver la bitacora", async (t) => {
  const consultas = baseFalsa(t);
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  for (const rol of ["Contador", "Asistente"]) {
    const r = await pedir(baseUrl, "", rol);
    assert.equal(r.status, 403, rol);
  }
  assert.equal((await fetch(`${baseUrl}/api/bitacora`)).status, 401);
  assert.equal(consultas.length, 0, "sin permiso no se toca la base");
});

test("sin pagina ni limite igual responde paginado: primera pagina de 25, lo mas reciente primero", async (t) => {
  const consultas = baseFalsa(t);
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const r = await pedir(baseUrl);
  assert.equal(r.status, 200);
  const cuerpo = await r.json();
  assert.deepEqual(cuerpo, { datos: [{ ...fila, detalle: null }], total: 51, pagina: 1, limite: 25, paginas: 3 });
  const q = lista(consultas);
  assert.match(q.sql, /ORDER BY b\.fecha_hora DESC, b\.id_bitacora DESC LIMIT \? OFFSET \?/);
  assert.deepEqual(q.params, [25, 0]);
  assert.match(q.sql, /DATE_FORMAT\(b\.fecha_hora/);
});

test("pagina y limite desplazan las filas; orden fecha-asc invierte el sentido", async (t) => {
  const consultas = baseFalsa(t);
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const r = await pedir(baseUrl, "?pagina=3&limite=10&orden=fecha-asc");
  assert.equal(r.status, 200);
  const q = lista(consultas);
  assert.match(q.sql, /ORDER BY b\.fecha_hora ASC, b\.id_bitacora ASC/);
  assert.deepEqual(q.params, [10, 20]);
});

test("los filtros se pasan como parametros, nunca dentro del SQL", async (t) => {
  const consultas = baseFalsa(t);
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const r = await pedir(baseUrl, "?buscar=baja&id_usuario=2&entidad=cliente&desde=2026-12-01&hasta=2026-12-03");
  assert.equal(r.status, 200);
  const q = lista(consultas);
  assert.deepEqual(q.params, ["%baja%", "%baja%", "%baja%", "%baja%", "%baja%", 2, "cliente:%", "2026-12-01", "2026-12-03", 25, 0]);
  assert.match(q.sql, /b\.id_usuario = \?/);
  assert.match(q.sql, /b\.fecha_hora >= \?/);
  assert.match(q.sql, /b\.fecha_hora < DATE_ADD\(\?, INTERVAL 1 DAY\)/);
  assert.ok(!q.sql.includes("baja") && !q.sql.includes("2026-12"), "los valores no se pegan al SQL");
  // el conteo usa los mismos filtros
  const conteo = consultas.find((c) => c.sql.includes("COUNT(*)"));
  assert.equal(conteo.params.length, 9);
});

test("valores invalidos responden 400 sin tocar la base", async (t) => {
  const consultas = baseFalsa(t);
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  for (const consulta of [
    "?pagina=0",
    "?limite=101",
    "?orden=fecha",
    "?entidad=otra",
    "?id_usuario=abc",
    "?desde=2026-02-31",
    "?hasta=ayer",
    "?desde=2026-12-05&hasta=2026-12-01",
    "?buscar[]=a",
  ]) {
    const r = await pedir(baseUrl, consulta);
    assert.equal(r.status, 400, consulta);
  }
  assert.equal(consultas.length, 0);
});

test("una pagina fuera de rango devuelve datos vacios con el total real", async (t) => {
  baseFalsa(t, { total: 12, filas: [] });
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const cuerpo = await (await pedir(baseUrl, "?pagina=9&limite=10")).json();
  assert.deepEqual(cuerpo, { datos: [], total: 12, pagina: 9, limite: 10, paginas: 2 });
});

test("si la base falla responde 500 con un mensaje generico", async (t) => {
  t.mock.method(pool, "query", async () => {
    throw new Error("detalle interno");
  });
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const r = await pedir(baseUrl);
  assert.equal(r.status, 500);
  assert.deepEqual(await r.json(), { mensaje: "Error al listar la bitacora" });
});

test("detalle: se entrega el antes y el despues como objeto, y null cuando la accion no lo tiene", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const cambio = { antes: { telefono: "900" }, despues: { telefono: "911" } };
  const consultas = baseFalsa(t, {
    filas: [
      { ...fila, id_bitacora: 9, detalle: cambio }, // MySQL entrega el JSON ya convertido
      { ...fila, id_bitacora: 8, detalle: JSON.stringify(cambio) }, // MariaDB lo entrega como texto
      { ...fila, id_bitacora: 7, detalle: null }, // accion sin cambios de datos o anterior a la columna
      { ...fila, id_bitacora: 6 }, // sin la clave
      { ...fila, id_bitacora: 5, detalle: "{no es json" }, // texto danado: no rompe la lista
    ],
  });
  const r = await pedir(baseUrl);
  assert.equal(r.status, 200);
  const { datos } = await r.json();
  assert.deepEqual(datos.map((d) => d.detalle), [cambio, cambio, null, null, null]);
  assert.match(lista(consultas).sql, /b\.entidad_afectada, b\.detalle,/);
});
