// Regresion del grupo "validacion de entradas": un dato invalido del cliente responde 400 (nunca 500) y
// NO llega a la base de datos. Cada prueba cuenta las consultas para comprobarlo.
const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = process.env.JWT_SECRET || "clave_de_prueba";

const pool = require("../src/config/db");
const app = require("../src/app");
const { iniciarServidor } = require("./helpers");

const auth = (rol = "Administrador") => ({
  "Content-Type": "application/json",
  Authorization: `Bearer ${jwt.sign({ id_usuario: 1, usuario: "prueba", rol }, process.env.JWT_SECRET)}`,
});

// Simula pool.query y getConnection guardando lo que se intento ejecutar.
function espiarBd(t, respuesta = [{ insertId: 1, affectedRows: 1 }]) {
  const consultas = [];
  t.mock.method(pool, "query", async (sql, params) => {
    consultas.push({ sql, params });
    // La edicion lee primero lo que habia (para anotar el antes y el despues en la bitacora)
    if (/^SELECT razon_social_nombres, telefono, correo, direccion, estado FROM clientes/.test(sql)) {
      return [[{ razon_social_nombres: "Ana", telefono: "900000000", correo: "a@a.pe", direccion: "Av. 1", estado: "Activo" }]];
    }
    return respuesta;
  });
  t.mock.method(pool, "getConnection", async () => ({
    beginTransaction: async () => {},
    query: async (sql, params) => { consultas.push({ sql, params }); return [{ insertId: 9 }]; },
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
  }));
  return consultas;
}

const clienteValido = { tipo_cliente: "Natural", razon_social_nombres: "Juan Perez", numero_documento: "75490717" };

test("parametros de la URL y cuerpo con forma invalida", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  for (const ruta of [
    "/api/vencimientos?desde[estado]=Pendiente",
    "/api/vencimientos?hasta[id_cliente]=1",
    "/api/clientes?desde[estado]=x",
    "/api/clientes?buscar[a]=1",
    "/api/clientes?buscar=a&buscar=b",
    "/api/alertas?estado[x]=1",
  ]) {
    await t.test(`GET ${ruta} -> 400 sin consultar la base`, async (t) => {
      const consultas = espiarBd(t, [[]]);
      const r = await fetch(`${baseUrl}${ruta}`, { headers: auth("Asistente") });
      assert.equal(r.status, 400);
      assert.equal(consultas.length, 0);
    });
  }

  await t.test("un cuerpo que es un arreglo y no un objeto -> 400", async (t) => {
    const consultas = espiarBd(t);
    const r = await fetch(`${baseUrl}/api/clientes`, { method: "POST", headers: auth(), body: "[1,2]" });
    assert.equal(r.status, 400);
    assert.equal(consultas.length, 0);
  });

  await t.test("una peticion sin cuerpo da 400 (no 500): Express 5 deja req.body sin definir", async (t) => {
    const consultas = espiarBd(t);
    for (const ruta of ["/api/clientes", "/api/usuarios", "/api/auth/login"]) {
      const r = await fetch(`${baseUrl}${ruta}`, { method: "POST", headers: ruta === "/api/auth/login" ? {} : auth() });
      assert.equal(r.status, 400, ruta);
      assert.ok((await r.json()).mensaje, ruta);
    }
    assert.equal(consultas.length, 0);
  });

  await t.test("JSON malformado -> 400 {mensaje: 'JSON invalido'} (antes decia 'Error interno')", async () => {
    const r = await fetch(`${baseUrl}/api/clientes`, { method: "POST", headers: auth(), body: "{malo" });
    assert.equal(r.status, 400);
    assert.deepEqual(await r.json(), { mensaje: "JSON invalido" });
  });

  await t.test("cuerpo demasiado grande -> 413, no 500", async () => {
    const r = await fetch(`${baseUrl}/api/clientes`, {
      method: "POST", headers: auth(), body: JSON.stringify({ razon_social_nombres: "x".repeat(200 * 1024) }),
    });
    assert.equal(r.status, 413);
  });

  await t.test("un id que no es numero -> 400 (antes 404 o 500)", async (t) => {
    const consultas = espiarBd(t, [[]]);
    for (const [metodo, ruta] of [
      ["GET", "/api/clientes/abc"], ["PUT", "/api/clientes/1abc"], ["DELETE", "/api/clientes/-1"],
      ["GET", "/api/clientes/abc/expedientes"], ["GET", "/api/expedientes/abc/documentos"],
      ["PATCH", "/api/vencimientos/abc/estado"], ["PATCH", "/api/alertas/abc/enviar"],
    ]) {
      const r = await fetch(`${baseUrl}${ruta}`, {
        method: metodo, headers: auth(), body: metodo === "GET" || metodo === "DELETE" ? undefined : JSON.stringify({ telefono: "1", estado: "Cumplido" }),
      });
      assert.equal(r.status, 400, `${metodo} ${ruta}`);
    }
    assert.equal(consultas.length, 0);
  });
});

test("clientes: largos, enums y PUT parcial", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  const casos = [
    ["razon_social de 300 caracteres (maximo 200)", { ...clienteValido, razon_social_nombres: "A".repeat(300) }],
    ["tipo_cliente fuera del ENUM", { ...clienteValido, tipo_cliente: "Otro" }],
    ["razon_social como objeto", { ...clienteValido, razon_social_nombres: { a: 1 } }],
    ["numero_documento como arreglo", { ...clienteValido, numero_documento: ["75490717"] }],
    ["numero_documento como numero", { ...clienteValido, numero_documento: 75490717 }],
    ["telefono de 21 caracteres (maximo 20)", { ...clienteValido, telefono: "9".repeat(21) }],
    ["correo de 121 caracteres (maximo 120)", { ...clienteValido, correo: `${"a".repeat(115)}@b.com` }],
    ["direccion de 201 caracteres (maximo 200)", { ...clienteValido, direccion: "d".repeat(201) }],
  ];
  for (const [nombre, body] of casos) {
    await t.test(`POST /clientes con ${nombre} -> 400 sin tocar la base`, async (t) => {
      const consultas = espiarBd(t);
      const r = await fetch(`${baseUrl}/api/clientes`, { method: "POST", headers: auth(), body: JSON.stringify(body) });
      assert.equal(r.status, 400);
      assert.equal(consultas.length, 0);
    });
  }

  await t.test("PUT con estado invalido -> 400 (antes 500 al chocar con el ENUM)", async (t) => {
    const consultas = espiarBd(t);
    const r = await fetch(`${baseUrl}/api/clientes/1`, { method: "PUT", headers: auth(), body: JSON.stringify({ estado: "Cualquiera" }) });
    assert.equal(r.status, 400);
    assert.equal(consultas.length, 0);
  });

  await t.test("PUT sin ningun campo -> 400", async (t) => {
    const consultas = espiarBd(t);
    const r = await fetch(`${baseUrl}/api/clientes/1`, { method: "PUT", headers: auth(), body: JSON.stringify({}) });
    assert.equal(r.status, 400);
    assert.equal(consultas.length, 0);
  });

  await t.test("PUT puede vaciar telefono, correo y direccion enviandolos vacios o null (se guardan NULL)", async (t) => {
    const consultas = espiarBd(t);
    const r = await fetch(`${baseUrl}/api/clientes/4`, {
      method: "PUT", headers: auth(), body: JSON.stringify({ telefono: "", correo: null, direccion: "   " }),
    });
    assert.equal(r.status, 200);
    const upd = consultas.find((c) => c.sql.startsWith("UPDATE clientes"));
    assert.ok(upd, "debe ejecutar el UPDATE");
    assert.doesNotMatch(upd.sql, /COALESCE/);
    assert.deepEqual(upd.params, [null, null, null, 4]);
  });

  await t.test("PUT solo cambia los campos enviados (no toca los demas)", async (t) => {
    const consultas = espiarBd(t);
    await fetch(`${baseUrl}/api/clientes/4`, { method: "PUT", headers: auth(), body: JSON.stringify({ telefono: " 951111111 " }) });
    const upd = consultas.find((c) => c.sql.startsWith("UPDATE clientes"));
    assert.match(upd.sql, /SET telefono = \? WHERE/);
    assert.deepEqual(upd.params, ["951111111", 4]);
  });
});

test("expedientes, documentos y vencimientos: largos, enums y fechas reales", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  const post = (ruta, body) => fetch(`${baseUrl}${ruta}`, { method: "POST", headers: auth(), body: JSON.stringify(body) });
  const vencimiento = { id_cliente: 1, tipo_obligacion: "IGV", fecha_vencimiento: "2026-12-10" };

  const casos = [
    ["expediente con nombre de 151 caracteres", "/api/clientes/1/expedientes", { nombre: "n".repeat(151) }],
    ["expediente con descripcion de 256 caracteres", "/api/clientes/1/expedientes", { nombre: "x", descripcion: "d".repeat(256) }],
    ["expediente con nombre objeto", "/api/clientes/1/expedientes", { nombre: { a: 1 } }],
    ["documento con tipo fuera del ENUM (DDJJ)", "/api/expedientes/1/documentos", { nombre_archivo: "a.pdf", tipo_documento: "DDJJ", ruta_archivo: "/a.pdf" }],
    ["documento con nombre de 201 caracteres", "/api/expedientes/1/documentos", { nombre_archivo: "a".repeat(201), tipo_documento: "Otro", ruta_archivo: "/a" }],
    ["documento con ruta de 256 caracteres", "/api/expedientes/1/documentos", { nombre_archivo: "a", tipo_documento: "Otro", ruta_archivo: "/".repeat(256) }],
    ["vencimiento con fecha 2026-02-31", "/api/vencimientos", { ...vencimiento, fecha_vencimiento: "2026-02-31" }],
    ["vencimiento con fecha 2026-04-31", "/api/vencimientos", { ...vencimiento, fecha_vencimiento: "2026-04-31" }],
    ["vencimiento con tipo_obligacion de 101 caracteres", "/api/vencimientos", { ...vencimiento, tipo_obligacion: "t".repeat(101) }],
    ["vencimiento con observaciones de 256 caracteres", "/api/vencimientos", { ...vencimiento, observaciones: "o".repeat(256) }],
    ["vencimiento con id_cliente texto", "/api/vencimientos", { ...vencimiento, id_cliente: "abc" }],
    ["vencimiento con id_cliente objeto", "/api/vencimientos", { ...vencimiento, id_cliente: { a: 1 } }],
    ["vencimiento con dias_anticipacion_alerta 366", "/api/vencimientos", { ...vencimiento, dias_anticipacion_alerta: 366 }],
    ["vencimiento con dias_anticipacion_alerta -1", "/api/vencimientos", { ...vencimiento, dias_anticipacion_alerta: -1 }],
    ["vencimiento con dias_anticipacion_alerta 1.5", "/api/vencimientos", { ...vencimiento, dias_anticipacion_alerta: 1.5 }],
  ];
  for (const [nombre, ruta, body] of casos) {
    await t.test(`${nombre} -> 400 sin tocar la base`, async (t) => {
      const consultas = espiarBd(t);
      const r = await post(ruta, body);
      assert.equal(r.status, 400);
      assert.equal(consultas.length, 0);
    });
  }

  await t.test("GET /vencimientos con fecha desde inexistente -> 400", async (t) => {
    const consultas = espiarBd(t, [[]]);
    const r = await fetch(`${baseUrl}/api/vencimientos?desde=2026-02-31`, { headers: auth("Asistente") });
    assert.equal(r.status, 400);
    assert.equal(consultas.length, 0);
  });

  await t.test("PATCH estado invalido -> 400", async (t) => {
    const consultas = espiarBd(t);
    const r = await fetch(`${baseUrl}/api/vencimientos/1/estado`, { method: "PATCH", headers: auth(), body: JSON.stringify({ estado: ["Cumplido"] }) });
    assert.equal(r.status, 400);
    assert.equal(consultas.length, 0);
  });

  for (const [enviado, esperado] of [[0, 0], ["0", 0], [365, 365], [undefined, 5], [null, 5], ["", 5], ["7", 7]]) {
    await t.test(`dias_anticipacion_alerta ${JSON.stringify(enviado)} se guarda como ${esperado} (antes el 0 se volvia 5)`, async (t) => {
      const consultas = espiarBd(t);
      const body = { ...vencimiento };
      if (enviado !== undefined) body.dias_anticipacion_alerta = enviado;
      const r = await post("/api/vencimientos", body);
      assert.equal(r.status, 201);
      const alerta = consultas.find((c) => c.sql.startsWith("INSERT INTO alertas"));
      assert.deepEqual(alerta.params, [9, esperado]);
    });
  }

  await t.test("el id_cliente enviado como texto del formulario ('1') se guarda como numero", async (t) => {
    const consultas = espiarBd(t);
    await post("/api/vencimientos", { ...vencimiento, id_cliente: "1" });
    const ins = consultas.find((c) => c.sql.startsWith("INSERT INTO vencimientos_tributarios"));
    assert.equal(ins.params[0], 1);
  });
});

test("login: usuario y password deben ser texto", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  for (const body of [
    { usuario: { usuario: 1 }, password: "x" },
    { usuario: "admin", password: { $ne: "" } },
    { usuario: ["admin"], password: "x" },
    { usuario: 123, password: "x" },
  ]) {
    await t.test(`login con ${JSON.stringify(body)} -> 400 sin consultar la base`, async (t) => {
      const consultas = espiarBd(t, [[]]);
      const r = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      assert.equal(r.status, 400);
      assert.equal(consultas.length, 0);
    });
  }
});

test("un fallo real de la base responde 500 sin filtrar detalles internos", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  t.mock.method(pool, "query", async () => { throw new Error("Table 'sz_sael_gestion.clientes' doesn't exist (secreto interno)"); });
  t.mock.method(console, "error", () => {}); // el error se registra en el servidor, no se devuelve
  const r = await fetch(`${baseUrl}/api/clientes`, { headers: auth("Asistente") });
  assert.equal(r.status, 500);
  const texto = await r.text();
  assert.doesNotMatch(texto, /secreto|sz_sael_gestion|Table/);
});
