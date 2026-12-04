// Bitacora de consultas sensibles y detalle de altas, bajas y cronograma: que se anota, con que datos y quien puede anotarlo.
// La base de datos se simula (nunca se usa MySQL real).
const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = process.env.JWT_SECRET || "clave_de_prueba";

const pool = require("../src/config/db");
const app = require("../src/app");
const { iniciarServidor } = require("./helpers");

const cabecera = (rol) => ({
  "Content-Type": "application/json",
  Authorization: `Bearer ${jwt.sign({ id_usuario: 1, usuario: "prueba", rol }, process.env.JWT_SECRET)}`,
});
const llamar = (baseUrl, metodo, ruta, { rol = "Administrador", body } = {}) =>
  fetch(`${baseUrl}${ruta}`, { method: metodo, headers: cabecera(rol), body: body ? JSON.stringify(body) : undefined });

// Responde segun el SQL y guarda todo lo ejecutado.
function baseFalsa(t, respuestas = {}) {
  const consultas = [];
  t.mock.method(pool, "query", async (sqlOriginal, params = []) => {
    const sql = sqlOriginal.trimStart();
    consultas.push({ sql, params });
    for (const [inicio, valor] of Object.entries(respuestas)) if (sql.startsWith(inicio)) return typeof valor === "function" ? valor(sql, params) : valor;
    if (sql.startsWith("INSERT")) return [{ insertId: 77, affectedRows: 1 }];
    if (sql.startsWith("UPDATE") || sql.startsWith("DELETE")) return [{ affectedRows: 1 }];
    return [[]];
  });
  return consultas;
}
const anotaciones = (consultas) =>
  consultas.filter((c) => c.sql.startsWith("INSERT INTO bitacora")).map(({ params: [usuario, accion, entidad, detalle] }) => ({
    usuario,
    accion,
    entidad,
    detalle: detalle ? JSON.parse(detalle) : null,
  }));
const esperarAnotaciones = () => new Promise((ok) => setImmediate(ok));

test("abrir los documentos de un expediente queda anotado con cuantos habia", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const consultas = baseFalsa(t, { "SELECT * FROM documentos": [[{ id_documento: 1 }, { id_documento: 2 }, { id_documento: 3 }]] });
  const r = await llamar(baseUrl, "GET", "/api/expedientes/12/documentos", { rol: "Asistente" });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).length, 3);
  await esperarAnotaciones();
  assert.deepEqual(anotaciones(consultas), [
    { usuario: 1, accion: "Consulta de documentos del expediente", entidad: "expediente:12", detalle: { datos: { documentos: 3 } } },
  ]);
});

test("abrir la ficha de un cliente y listar sus expedientes quedan anotados; un cliente inexistente no", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  let consultas = baseFalsa(t, { "SELECT * FROM clientes": [[{ id_cliente: 5, razon_social_nombres: "Andinas SAC" }]] });
  let r = await llamar(baseUrl, "GET", "/api/clientes/5", { rol: "Asistente" });
  assert.equal(r.status, 200);
  await esperarAnotaciones();
  assert.deepEqual(anotaciones(consultas), [{ usuario: 1, accion: "Consulta de ficha de cliente", entidad: "cliente:5", detalle: null }]);
  t.mock.restoreAll();

  consultas = baseFalsa(t, { "SELECT * FROM clientes": [[]] });
  r = await llamar(baseUrl, "GET", "/api/clientes/999");
  assert.equal(r.status, 404);
  await esperarAnotaciones();
  assert.deepEqual(anotaciones(consultas), [], "no se anota la consulta de algo que no existe");
  t.mock.restoreAll();

  // Sin paginar: se anota cuantos expedientes entrego.
  consultas = baseFalsa(t, { "SELECT e.*": [[{ id_expediente: 1, total_documentos: "0" }, { id_expediente: 2, total_documentos: "1" }]] });
  r = await llamar(baseUrl, "GET", "/api/clientes/5/expedientes");
  assert.equal(r.status, 200);
  await esperarAnotaciones();
  assert.deepEqual(anotaciones(consultas), [
    { usuario: 1, accion: "Consulta de expedientes del cliente", entidad: "cliente:5", detalle: { datos: { expedientes: 2 } } },
  ]);
  t.mock.restoreAll();

  // Paginado: solo la primera pagina se anota (pasar de pagina no llena la bitacora).
  const paginado = { "SELECT COUNT(*)": [[{ total: 40 }]], "SELECT e.*": [[{ id_expediente: 1, total_documentos: "0" }]] };
  consultas = baseFalsa(t, paginado);
  await llamar(baseUrl, "GET", "/api/clientes/5/expedientes?pagina=1&limite=25");
  await llamar(baseUrl, "GET", "/api/clientes/5/expedientes?pagina=2&limite=25");
  await esperarAnotaciones();
  assert.deepEqual(anotaciones(consultas), [
    { usuario: 1, accion: "Consulta de expedientes del cliente", entidad: "cliente:5", detalle: { datos: { expedientes: 40 } } },
  ]);
});

test("un expediente o un documento nuevo se anotan con sus datos", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const consultas = baseFalsa(t);
  let r = await llamar(baseUrl, "POST", "/api/clientes/4/expedientes", { rol: "Contador", body: { nombre: "  IGV 2026  " } });
  assert.equal(r.status, 201);
  r = await llamar(baseUrl, "POST", "/api/expedientes/77/documentos", {
    rol: "Contador",
    body: { nombre_archivo: "pdt621.pdf", tipo_documento: "Declaracion", ruta_archivo: "/archivo/pdt621.pdf" },
  });
  assert.equal(r.status, 201);
  await esperarAnotaciones();
  assert.deepEqual(anotaciones(consultas), [
    { usuario: 1, accion: "Registro de expediente", entidad: "expediente:77", detalle: { datos: { id_cliente: 4, nombre: "IGV 2026" } } },
    { usuario: 1, accion: "Registro de documento", entidad: "expediente:77", detalle: { datos: { nombre_archivo: "pdt621.pdf", tipo_documento: "Declaracion" } } },
  ]);
  assert.ok(!JSON.stringify(anotaciones(consultas)).includes("/archivo/"), "la ruta del archivo no se copia a la bitacora");
});

test("POST /api/bitacora/exportaciones: cualquier rol anota una descarga y se validan los datos", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  for (const rol of ["Administrador", "Contador", "Asistente"]) {
    const consultas = baseFalsa(t);
    const r = await llamar(baseUrl, "POST", "/api/bitacora/exportaciones", { rol, body: { conjunto: "clientes", filas: 31 } });
    assert.equal(r.status, 201, rol);
    assert.deepEqual(anotaciones(consultas), [
      { usuario: 1, accion: "Exportacion de datos a CSV", entidad: "exportacion:clientes", detalle: { datos: { filas: 31 } } },
    ]);
    t.mock.restoreAll();
  }
  const consultas = baseFalsa(t);
  for (const body of [
    {},
    { conjunto: "usuarios", filas: 3 },
    { conjunto: "clientes" },
    { conjunto: "clientes", filas: -1 },
    { conjunto: "clientes", filas: "muchas" },
    { conjunto: "clientes", filas: 1000001 },
    { conjunto: ["clientes"], filas: 3 },
  ]) {
    assert.equal((await llamar(baseUrl, "POST", "/api/bitacora/exportaciones", { body })).status, 400, JSON.stringify(body));
  }
  assert.equal((await fetch(`${baseUrl}/api/bitacora/exportaciones`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status, 401);
  assert.equal(consultas.length, 0, "ninguna peticion invalida o sin sesion toca la base");
  assert.equal((await llamar(baseUrl, "POST", "/api/bitacora/exportaciones", { body: { conjunto: "clientes", filas: 0 } })).status, 201, "exportar cero filas tambien se anota");
});

test("la bitacora se puede filtrar por expediente y exportacion, y el buscador mira tambien dentro del detalle", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const consultas = baseFalsa(t, { "SELECT COUNT(*)": [[{ total: 0 }]] });
  for (const entidad of ["expediente", "exportacion"]) {
    assert.equal((await llamar(baseUrl, "GET", `/api/bitacora?entidad=${entidad}`)).status, 200, entidad);
  }
  const lista = consultas.filter((c) => c.sql.startsWith("SELECT b.id_bitacora"));
  assert.deepEqual(lista.map((c) => c.params[0]), ["expediente:%", "exportacion:%"]);
  consultas.length = 0;
  await llamar(baseUrl, "GET", "/api/bitacora?buscar=900111222");
  const q = consultas.find((c) => c.sql.startsWith("SELECT b.id_bitacora"));
  assert.match(q.sql, /CAST\(b\.detalle AS CHAR\) LIKE \?/);
  assert.equal(q.params.filter((p) => p === "%900111222%").length, 5);
  assert.ok(!q.sql.includes("900111222"));
});

test("alta de cliente y de vencimiento, y baja de cliente, anotan que datos eran", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const consultas = baseFalsa(t, { "SELECT estado FROM clientes": [[{ estado: "Activo" }]] });
  // El alta de un vencimiento va en una transaccion: se simula la conexion con las mismas respuestas.
  t.mock.method(pool, "getConnection", async () => ({
    beginTransaction: async () => {},
    query: (sql, params) => pool.query(sql, params),
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
  }));
  let r = await llamar(baseUrl, "POST", "/api/clientes", {
    body: { tipo_cliente: "Juridica", razon_social_nombres: "  Andinas SAC ", numero_documento: "20602219250", telefono: "900111222", correo: "a@andinas.pe", direccion: "Av. Uno 1" },
  });
  assert.equal(r.status, 201, JSON.stringify(await r.json()));
  r = await llamar(baseUrl, "DELETE", "/api/clientes/77");
  assert.equal(r.status, 200);
  r = await llamar(baseUrl, "POST", "/api/vencimientos", { body: { id_cliente: 77, tipo_obligacion: " PDT 621 ", fecha_vencimiento: "2030-01-15" } });
  assert.equal(r.status, 201, JSON.stringify(await r.json()));
  await esperarAnotaciones();
  assert.deepEqual(anotaciones(consultas), [
    { usuario: 1, accion: "Registro de cliente", entidad: "cliente:77", detalle: { datos: { tipo_cliente: "Juridica", razon_social_nombres: "Andinas SAC", numero_documento: "20602219250" } } },
    { usuario: 1, accion: "Baja de cliente", entidad: "cliente:77", detalle: { antes: { estado: "Activo" }, despues: { estado: "Inactivo" } } },
    { usuario: 1, accion: "Registro de vencimiento", entidad: "vencimiento:77", detalle: { datos: { id_cliente: 77, tipo_obligacion: "PDT 621", fecha_vencimiento: "2030-01-15" } } },
  ]);
  const texto = JSON.stringify(anotaciones(consultas));
  assert.ok(!/900111222|andinas\.pe|Av\. Uno/.test(texto), "el alta no copia telefono, correo ni direccion");
});

test("baja de un cliente que ya estaba inactivo: se anota sin cambio de estado (no se inventa un antes)", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const consultas = baseFalsa(t, { "SELECT estado FROM clientes": [[{ estado: "Inactivo" }]] });
  assert.equal((await llamar(baseUrl, "DELETE", "/api/clientes/5")).status, 200);
  await esperarAnotaciones();
  assert.deepEqual(anotaciones(consultas), [{ usuario: 1, accion: "Baja de cliente", entidad: "cliente:5", detalle: null }]);
});

test("cargar, quitar y generar el cronograma anotan cuantas fechas y vencimientos fueron", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const consultas = baseFalsa(t, {
    "DELETE FROM cronograma_obligaciones": [{ affectedRows: 3 }],
    "SELECT cr.id_cronograma": [[
      { id_cronograma: 1, obligacion: "IGV", ultimo_digito: 1, fecha_vencimiento: "2026-12-15", id_cliente: 10, razon_social_nombres: "A", ya_existe: 0 },
      { id_cronograma: 1, obligacion: "IGV", ultimo_digito: 1, fecha_vencimiento: "2026-12-15", id_cliente: 11, razon_social_nombres: "B", ya_existe: 1 },
    ]],
    "SELECT c.id_cliente": [[{ id_cliente: 12, razon_social_nombres: "G", ultimo_digito: 7 }]],
  });
  t.mock.method(pool, "getConnection", async () => ({
    beginTransaction: async () => {},
    query: (sql, params) => (sql.trimStart().startsWith("INSERT INTO vencimientos_tributarios") ? [{ affectedRows: 1, insertId: 500 }] : pool.query(sql, params)),
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
  }));
  let r = await llamar(baseUrl, "POST", "/api/cronograma", { body: { obligacion: " IGV ", periodo: "2026-11", fechas: { 0: "2026-12-14", 1: "2026-12-15" } } });
  assert.equal(r.status, 201);
  r = await llamar(baseUrl, "DELETE", "/api/cronograma?obligacion=IGV&periodo=2026-11&fecha=2026-12-14");
  assert.equal(r.status, 200);
  r = await llamar(baseUrl, "POST", "/api/cronograma/generar", { body: { periodo: "2026-11" } });
  assert.equal(r.status, 201, JSON.stringify(await r.json()));
  await esperarAnotaciones();
  assert.deepEqual(anotaciones(consultas), [
    { usuario: 1, accion: "Carga de cronograma", entidad: "cronograma:2026-11", detalle: { datos: { obligacion: "IGV", aplica_a: "Juridica", fechas_cargadas: 2, fechas_corregidas: 0, vencimientos_actualizados: 0 } } },
    { usuario: 1, accion: "Quitar fechas del cronograma", entidad: "cronograma:2026-11", detalle: { datos: { obligacion: "IGV", aplica_a: "Juridica", fecha: "2026-12-14", digitos_quitados: 3 } } },
    { usuario: 1, accion: "Generacion de 1 vencimientos del cronograma", entidad: "cronograma:2026-11", detalle: { datos: { creados: 1, ya_existian: 1, clientes_sin_fecha: 1 } } },
  ]);
});
