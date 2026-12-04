// Detalle del cambio (antes y despues) en la bitacora: el helper diferencias y lo que anotan cada edicion de cliente,
// de usuario y el cambio de estado de un vencimiento. La base se simula.
const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = process.env.JWT_SECRET || "clave_de_prueba";

const pool = require("../src/config/db");
const app = require("../src/app");
const { iniciarServidor } = require("./helpers");
const { registrarAccion, diferencias } = require("../src/utils/bitacora");

const cabecera = (rol = "Administrador") => ({
  "Content-Type": "application/json",
  Authorization: `Bearer ${jwt.sign({ id_usuario: 1, usuario: "admin", rol }, process.env.JWT_SECRET)}`,
});
const esperarBitacora = () => new Promise((ok) => setImmediate(ok));
const inserciones = (espia) => espia.mock.calls.filter((c) => c.arguments[0].startsWith("INSERT INTO bitacora")).map((c) => c.arguments);

test("diferencias: solo lo que cambio, solo de los campos pedidos y solo si se envio", () => {
  const antes = { telefono: "900", correo: "a@a.pe", direccion: null, estado: "Activo", password_hash: "x" };
  assert.deepEqual(diferencias(antes, { telefono: "911", correo: "a@a.pe" }, ["telefono", "correo", "direccion", "estado"]), {
    antes: { telefono: "900" },
    despues: { telefono: "911" },
  });
  assert.equal(diferencias(antes, { telefono: "900" }, ["telefono"]), null, "sin cambios -> null");
  assert.equal(diferencias(antes, {}, ["telefono"]), null, "lo que no se envio no cuenta");
  // vacio, null y undefined son lo mismo: "sin valor"
  assert.equal(diferencias({ direccion: null }, { direccion: "" }, ["direccion"]), null);
  assert.deepEqual(diferencias({ direccion: "Av. 1" }, { direccion: "" }, ["direccion"]), { antes: { direccion: "Av. 1" }, despues: { direccion: null } });
  assert.deepEqual(diferencias({}, { telefono: "911" }, ["telefono"]), { antes: { telefono: null }, despues: { telefono: "911" } });
  // un campo fuera de la lista nunca se anota, aunque venga y cambie
  assert.equal(diferencias(antes, { password_hash: "otro" }, ["telefono"]), null);
});

test("registrarAccion: con detalle lo guarda como JSON; sin detalle (o vacio) usa la consulta de siempre", async (t) => {
  const espia = t.mock.method(pool, "query", async () => [{ affectedRows: 1 }]);
  await registrarAccion(1, "Accion", "cliente:1");
  await registrarAccion(1, "Accion", "cliente:1", null);
  await registrarAccion(1, "Accion", "cliente:1", {});
  await registrarAccion(1, "Accion", "cliente:1", { antes: { a: 1 }, despues: { a: 2 } });
  const [sin1, sin2, sin3, con] = inserciones(espia);
  for (const sin of [sin1, sin2, sin3]) {
    assert.equal(sin[0], "INSERT INTO bitacora (id_usuario, accion, entidad_afectada) VALUES (?, ?, ?)");
    assert.deepEqual(sin[1], [1, "Accion", "cliente:1"]);
  }
  assert.equal(con[0], "INSERT INTO bitacora (id_usuario, accion, entidad_afectada, detalle) VALUES (?, ?, ?, ?)");
  assert.deepEqual(con[1], [1, "Accion", "cliente:1", '{"antes":{"a":1},"despues":{"a":2}}']);
});

test("PUT /api/clientes/:id anota que cambio, con el valor anterior y el nuevo", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const previo = { razon_social_nombres: "Ana SAC", telefono: "900000000", correo: "a@a.pe", direccion: "Av. 1", estado: "Activo" };
  const espia = t.mock.method(pool, "query", async (sql) => (sql.startsWith("SELECT") ? [[previo]] : [{ affectedRows: 1 }]));

  const r = await fetch(`${baseUrl}/api/clientes/7`, {
    method: "PUT",
    headers: cabecera("Contador"),
    body: JSON.stringify({ razon_social_nombres: " Ana SAC ", telefono: "911111111", direccion: "", estado: "Inactivo" }),
  });
  assert.equal(r.status, 200);
  await esperarBitacora();
  const [[, params]] = inserciones(espia);
  assert.deepEqual(params.slice(0, 3), [1, "Actualizacion de cliente", "cliente:7"]);
  assert.deepEqual(JSON.parse(params[3]), {
    antes: { telefono: "900000000", direccion: "Av. 1", estado: "Activo" },
    despues: { telefono: "911111111", direccion: null, estado: "Inactivo" },
  });
});

test("PUT /api/clientes/:id sin cambios reales anota la accion sin detalle", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const espia = t.mock.method(pool, "query", async (sql) => (sql.startsWith("SELECT") ? [[{ telefono: "900" }]] : [{ affectedRows: 1 }]));
  await fetch(`${baseUrl}/api/clientes/7`, { method: "PUT", headers: cabecera("Contador"), body: JSON.stringify({ telefono: "900" }) });
  await esperarBitacora();
  assert.deepEqual(inserciones(espia)[0][1], [1, "Actualizacion de cliente", "cliente:7"]);
});

test("PATCH /api/vencimientos/:id/estado anota el estado anterior y el nuevo", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const espia = t.mock.method(pool, "query", async (sql) =>
    sql.startsWith("SELECT") ? [[{ estado: "Pendiente", fecha_cumplimiento: null, hoy: "2026-12-04", fecha_futura: null }]] : [{ affectedRows: 1 }],
  );
  const r = await fetch(`${baseUrl}/api/vencimientos/3/estado`, { method: "PATCH", headers: cabecera("Contador"), body: JSON.stringify({ estado: "Cumplido" }) });
  assert.equal(r.status, 200);
  await esperarBitacora();
  const [[, params]] = inserciones(espia);
  assert.deepEqual(params.slice(0, 3), [1, "Vencimiento marcado como Cumplido", "vencimiento:3"]);
  assert.deepEqual(JSON.parse(params[3]), {
    antes: { estado: "Pendiente", fecha_cumplimiento: null },
    despues: { estado: "Cumplido", fecha_cumplimiento: "2026-12-04" },
  });
});

test("PATCH /api/usuarios/:id anota nombre y correo anteriores y nuevos, y nunca una contrasena", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const actual = { id_usuario: 5, usuario: "mquispe", nombres_apellidos: "Maria Quispe", correo: "m@e.pe", estado: "Activo", rol: "Contador" };
  const espia = t.mock.method(pool, "query", async (sql) => {
    if (sql.includes("FROM usuarios u JOIN roles r") && sql.includes("WHERE u.id_usuario")) return [[actual]];
    return [{ affectedRows: 1 }];
  });
  const r = await fetch(`${baseUrl}/api/usuarios/5`, {
    method: "PATCH",
    headers: cabecera(),
    body: JSON.stringify({ nombres_apellidos: "Maria Quispe Rojas", correo: "m@e.pe", password: "no-debe-guardarse-1", password_hash: "x" }),
  });
  assert.equal(r.status, 200);
  await esperarBitacora();
  const [[, params]] = inserciones(espia);
  assert.deepEqual(params.slice(0, 3), [1, "Datos de usuario actualizados", "usuario:mquispe"]);
  assert.deepEqual(JSON.parse(params[3]), { antes: { nombres_apellidos: "Maria Quispe" }, despues: { nombres_apellidos: "Maria Quispe Rojas" } });
  assert.doesNotMatch(params[3], /no-debe-guardarse|password|hash/i);
});

test("restablecer y cambiar contrasena nunca llevan detalle", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const espia = t.mock.method(pool, "query", async (sql) => {
    if (sql.includes("FROM usuarios u JOIN roles r") && sql.includes("WHERE u.id_usuario")) {
      return [[{ id_usuario: 5, usuario: "mquispe", estado: "Activo", rol: "Contador" }]];
    }
    return [{ affectedRows: 1 }];
  });
  const r = await fetch(`${baseUrl}/api/usuarios/5/restablecer-password`, { method: "POST", headers: cabecera(), body: JSON.stringify({ password: "Tomate-Azul-77" }) });
  assert.equal(r.status, 200);
  await esperarBitacora();
  for (const [sql] of inserciones(espia)) assert.doesNotMatch(sql, /detalle/);
});
