// "Vencido" calculado al leer: un vencimiento Pendiente con fecha anterior a hoy se muestra como Vencido
// (sin modificar lo guardado), igual en los listados de vencimientos y de alertas.
const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = process.env.JWT_SECRET || "clave_de_prueba";

const pool = require("../src/config/db");
const app = require("../src/app");
const { estadoCalculadoSql } = require("../src/utils/estadosVencimiento");
const { iniciarServidor } = require("./helpers");

const cabecera = (rol = "Asistente") => ({
  Authorization: `Bearer ${jwt.sign({ id_usuario: 1, usuario: "prueba", rol }, process.env.JWT_SECRET)}`,
});

const CASE_ESPERADO = "CASE WHEN v.estado = 'Pendiente' AND v.fecha_vencimiento < CURDATE() THEN 'Vencido' ELSE v.estado END";

test("estadoCalculadoSql: Pendiente atrasado -> Vencido, y el resto queda como esta", () => {
  assert.equal(estadoCalculadoSql("v"), CASE_ESPERADO);
  assert.equal(estadoCalculadoSql(), CASE_ESPERADO);
  assert.match(estadoCalculadoSql("x"), /x\.estado = 'Pendiente' AND x\.fecha_vencimiento < CURDATE\(\)/);
  // Solo transforma Pendiente: no aparece ningun UPDATE y Cumplido nunca se convierte.
  assert.doesNotMatch(estadoCalculadoSql("v"), /UPDATE|Cumplido/);
});

test("GET /api/vencimientos devuelve el estado calculado y no el guardado", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const consulta = t.mock.method(pool, "query", async () => [[]]);

  const r = await fetch(`${baseUrl}/api/vencimientos`, { headers: cabecera() });
  assert.equal(r.status, 200);
  const sql = consulta.mock.calls[0].arguments[0];
  assert.ok(sql.includes(`${CASE_ESPERADO} AS estado`), "el campo estado sale de la expresion calculada");
  assert.doesNotMatch(sql, /v\.\*/, "ya no se usa v.* (devolveria el estado guardado)");
  for (const campo of ["id_vencimiento", "id_cliente", "tipo_obligacion", "fecha_vencimiento", "observaciones", "razon_social_nombres"]) {
    assert.ok(sql.includes(campo), `sigue devolviendo ${campo}`);
  }
});

test("GET /api/vencimientos?estado= filtra por el estado calculado (Vencido incluye los pendientes atrasados)", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const consulta = t.mock.method(pool, "query", async () => [[]]);

  let r = await fetch(`${baseUrl}/api/vencimientos?estado=Vencido`, { headers: cabecera() });
  assert.equal(r.status, 200);
  let [sql, params] = consulta.mock.calls[0].arguments;
  assert.ok(sql.includes(`WHERE ${CASE_ESPERADO} = ?`), "filtra con la expresion calculada, no con v.estado");
  assert.deepEqual(params, ["Vencido"]);

  r = await fetch(`${baseUrl}/api/vencimientos?desde=2026-01-01&hasta=2026-12-31&estado=Pendiente`, { headers: cabecera() });
  assert.equal(r.status, 200);
  [sql, params] = consulta.mock.calls[1].arguments;
  assert.deepEqual(params, ["2026-01-01", "2026-12-31", "Pendiente"]);
  assert.match(sql, /fecha_vencimiento >= \?.*fecha_vencimiento <= \?.*= \?/s);

  r = await fetch(`${baseUrl}/api/vencimientos?estado=Cancelado`, { headers: cabecera() });
  assert.equal(r.status, 400);
  assert.equal(consulta.mock.callCount(), 2, "un estado invalido no llega a la base");
});

test("GET /api/alertas usa el mismo estado calculado, y un pendiente atrasado cuenta como alerta activa pero no un cumplido", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const consulta = t.mock.method(pool, "query", async () => [[]]);

  const r = await fetch(`${baseUrl}/api/alertas?activas=true`, { headers: cabecera() });
  assert.equal(r.status, 200);
  const sql = consulta.mock.calls[0].arguments[0].replace(/\s+/g, " ");
  assert.ok(sql.includes(`${CASE_ESPERADO} AS estado_vencimiento`));
  // La alerta activa se decide con el estado calculado (un Pendiente atrasado es Vencido y sigue activo; un Cumplido no)
  assert.ok(sql.includes(`${CASE_ESPERADO.replace(/\s+/g, " ")} <> 'Cumplido'`));
});

test("el estado calculado no modifica la base: listar no ejecuta ningun UPDATE", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const consulta = t.mock.method(pool, "query", async () => [[]]);
  await fetch(`${baseUrl}/api/vencimientos`, { headers: cabecera() });
  await fetch(`${baseUrl}/api/alertas?activas=true`, { headers: cabecera() });
  for (const llamada of consulta.mock.calls) assert.doesNotMatch(llamada.arguments[0], /^\s*UPDATE/i);
});
