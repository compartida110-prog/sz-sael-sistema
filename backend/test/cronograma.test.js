// Cronograma de obligaciones por ultimo digito del RUC: logica pura y rutas /api/cronograma (con la base simulada).
const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = process.env.JWT_SECRET || "clave_de_prueba";

const pool = require("../src/config/db");
const app = require("../src/app");
const { iniciarServidor } = require("./helpers");
const { leerPeriodo, validarPeriodo, ultimoDigitoRuc, normalizarFechas, observacionGenerada } = require("../src/utils/cronograma");

const auth = (rol) => ({
  "Content-Type": "application/json",
  Authorization: `Bearer ${jwt.sign({ id_usuario: 1, usuario: "prueba", rol }, process.env.JWT_SECRET)}`,
});

// ---------- Logica pura ----------
test("leerPeriodo: acepta meses reales AAAA-MM y rechaza el resto", () => {
  assert.deepEqual(leerPeriodo("2026-11"), { anio: 2026, mes: 11, inicio: "2026-11-01", etiqueta: "11/2026" });
  assert.equal(leerPeriodo("2026-1"), null);
  assert.equal(leerPeriodo("2026-13"), null);
  assert.equal(leerPeriodo("2026-00"), null);
  assert.equal(leerPeriodo("1999-12"), null);
  assert.equal(leerPeriodo("2026-11-01"), null);
  assert.equal(leerPeriodo(202611), null);
  assert.equal(leerPeriodo(null), null);
  assert.equal(validarPeriodo(undefined), "periodo es obligatorio");
  assert.equal(validarPeriodo(undefined, "periodo", { obligatorio: false }), null);
  assert.match(validarPeriodo("noviembre"), /AAAA-MM/);
});

test("ultimoDigitoRuc: solo un RUC de 11 digitos tiene cronograma", () => {
  assert.equal(ultimoDigitoRuc("20602219250"), 0);
  assert.equal(ultimoDigitoRuc("20000000033"), 3);
  assert.equal(ultimoDigitoRuc(" 20551234567 "), 7);
  assert.equal(ultimoDigitoRuc("75490717"), null, "un DNI no es RUC");
  assert.equal(ultimoDigitoRuc("2060221925a"), null);
  assert.equal(ultimoDigitoRuc(null), null);
});

test("normalizarFechas: valida digitos y fechas, y las devuelve ordenadas", () => {
  assert.deepEqual(normalizarFechas({ 3: "2026-12-17", 0: "2026-12-14" }, "2026-11-01"), {
    filas: [
      [0, "2026-12-14"],
      [3, "2026-12-17"],
    ],
  });
  assert.match(normalizarFechas({}, "2026-11-01").error, /al menos una fecha/);
  assert.match(normalizarFechas([], "2026-11-01").error, /objeto/);
  assert.match(normalizarFechas(null, "2026-11-01").error, /objeto/);
  assert.match(normalizarFechas({ 10: "2026-12-14" }, "2026-11-01").error, /entre 0 y 9/);
  assert.match(normalizarFechas({ a: "2026-12-14" }, "2026-11-01").error, /entre 0 y 9/);
  assert.match(normalizarFechas({ 1: "2026-02-31" }, "2026-01-01").error, /fecha real/);
  assert.match(normalizarFechas({ 1: 20261214 }, "2026-11-01").error, /fecha real/);
  assert.match(normalizarFechas({ 1: "2026-10-30" }, "2026-11-01").error, /anterior al inicio del periodo/);
});

test("observacionGenerada deja claro de donde sale el vencimiento", () => {
  assert.equal(observacionGenerada(leerPeriodo("2026-11"), 7), "Periodo 11/2026 (cronograma), RUC termina en 7");
});

// ---------- Rutas ----------
test("GET /api/cronograma", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  await t.test("sin token responde 401", async () => {
    assert.equal((await fetch(`${baseUrl}/api/cronograma`)).status, 401);
  });

  await t.test("cualquier usuario (Asistente) puede consultar; el periodo se filtra por su primer dia", async (t) => {
    const consulta = t.mock.method(pool, "query", async () => [[{ id_cronograma: 1, obligacion: "IGV", periodo: "2026-11", ultimo_digito: 0, fecha_vencimiento: "2026-12-14" }]]);
    const r = await fetch(`${baseUrl}/api/cronograma?periodo=2026-11`, { headers: auth("Asistente") });
    assert.equal(r.status, 200);
    assert.equal((await r.json())[0].obligacion, "IGV");
    const [sql, params] = consulta.mock.calls[0].arguments;
    assert.match(sql, /WHERE periodo = \?/);
    assert.deepEqual(params, ["2026-11-01"]);
  });

  await t.test("un periodo invalido responde 400", async () => {
    const r = await fetch(`${baseUrl}/api/cronograma?periodo=2026-13`, { headers: auth("Contador") });
    assert.equal(r.status, 400);
  });

  await t.test("un fallo de la base responde 500 sin detalles", async (t) => {
    t.mock.method(pool, "query", async () => {
      throw new Error("secreto interno");
    });
    t.mock.method(console, "error", () => {});
    const r = await fetch(`${baseUrl}/api/cronograma`, { headers: auth("Contador") });
    assert.equal(r.status, 500);
    assert.doesNotMatch(JSON.stringify(await r.json()), /secreto/);
  });
});

test("POST /api/cronograma (cargar fechas)", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const enviar = (rol, cuerpo) => fetch(`${baseUrl}/api/cronograma`, { method: "POST", headers: auth(rol), body: JSON.stringify(cuerpo) });
  const valido = { obligacion: "Declaración mensual IGV-Renta", periodo: "2026-11", fechas: { 0: "2026-12-14", 1: "2026-12-15" } };

  await t.test("el Asistente no puede (403)", async () => {
    assert.equal((await enviar("Asistente", valido)).status, 403);
  });

  // Conexion de mentira: cada consulta se responde segun su SQL y todas quedan anotadas; tambien cuenta commit, rollback y release.
  function conexion(t, { anteriores = [], idsAMover = [], movidos = 0, falla = false } = {}) {
    const consultas = [];
    const marcas = { commit: 0, rollback: 0, release: 0 };
    t.mock.method(pool, "getConnection", async () => ({
      beginTransaction: async () => {},
      commit: async () => (marcas.commit += 1),
      rollback: async () => (marcas.rollback += 1),
      release: () => (marcas.release += 1),
      query: async (sql, params) => {
        consultas.push({ sql, params });
        if (sql.startsWith("SELECT ultimo_digito")) return [anteriores];
        if (sql.startsWith("INSERT INTO cronograma_obligaciones")) {
          if (falla) throw new Error("se cayo la base");
          return [{ affectedRows: 2 }];
        }
        if (sql.includes("SELECT v.id_vencimiento")) return [idsAMover];
        if (sql.startsWith("UPDATE vencimientos_tributarios")) return [{ affectedRows: movidos }];
        throw new Error(`consulta inesperada: ${sql.slice(0, 40)}`);
      },
    }));
    t.mock.method(pool, "query", async () => [{ affectedRows: 1 }]); // la bitacora
    return { consultas, marcas };
  }

  await t.test("guarda una fila por digito en una transaccion; si son digitos nuevos no toca vencimientos", async (t) => {
    const { consultas, marcas } = conexion(t);
    const r = await enviar("Contador", valido);
    assert.equal(r.status, 201);
    assert.deepEqual(await r.json(), { guardadas: 2, vencimientos_actualizados: 0 });
    const insercion = consultas.find((c) => /INSERT INTO cronograma_obligaciones/.test(c.sql));
    assert.match(insercion.sql, /ON DUPLICATE KEY UPDATE/);
    assert.deepEqual(insercion.params[0], [
      ["Declaración mensual IGV-Renta", "2026-11-01", "Juridica", 0, "2026-12-14"],
      ["Declaración mensual IGV-Renta", "2026-11-01", "Juridica", 1, "2026-12-15"],
    ]);
    assert.ok(!consultas.some((c) => /UPDATE vencimientos_tributarios/.test(c.sql)));
    assert.deepEqual(marcas, { commit: 1, rollback: 0, release: 1 });
  });

  await t.test("al corregir la fecha de un digito, mueve los vencimientos ya generados con la fecha anterior", async (t) => {
    const { consultas, marcas } = conexion(t, {
      anteriores: [
        { ultimo_digito: 0, fecha_vencimiento: "2026-12-14" },
        { ultimo_digito: 1, fecha_vencimiento: "2026-12-15" },
      ],
      idsAMover: [{ id_vencimiento: 5 }, { id_vencimiento: 6 }],
      movidos: 2,
    });
    const r = await enviar("Contador", { ...valido, fechas: { 0: "2026-12-14", 1: "2026-12-16" } });
    assert.equal(r.status, 201);
    assert.deepEqual(await r.json(), { guardadas: 2, vencimientos_actualizados: 2 });
    const busquedas = consultas.filter((c) => c.sql.includes("SELECT v.id_vencimiento"));
    assert.equal(busquedas.length, 1, "solo el digito 1 cambio de fecha");
    assert.match(busquedas[0].sql, /v\.estado <> 'Cumplido'/, "los cumplidos no se mueven");
    assert.match(busquedas[0].sql, /NOT EXISTS/, "no crea un duplicado");
    assert.deepEqual(busquedas[0].params, ["Declaración mensual IGV-Renta", "2026-12-15", "Periodo 11/2026 (cronograma), RUC termina en 1", "Juridica", 1, "2026-12-16"]);
    const mover = consultas.find((c) => /^UPDATE vencimientos_tributarios/.test(c.sql));
    assert.deepEqual(mover.params, ["2026-12-16", [5, 6]]);
    assert.equal(marcas.commit, 1);
  });

  await t.test("si falla la base se deshace todo y se libera la conexion (500)", async (t) => {
    const { marcas } = conexion(t, { falla: true });
    const r = await enviar("Contador", valido);
    assert.equal(r.status, 500);
    assert.deepEqual(marcas, { commit: 0, rollback: 1, release: 1 });
  });

  const casos = [
    ["sin obligacion", { ...valido, obligacion: "  " }, /obligacion es obligatorio/],
    ["obligacion demasiado larga", { ...valido, obligacion: "x".repeat(101) }, /100 caracteres/],
    ["obligacion que no es texto", { ...valido, obligacion: { a: 1 } }, /debe ser texto/],
    ["periodo invalido", { ...valido, periodo: "2026-13" }, /AAAA-MM/],
    ["sin fechas", { ...valido, fechas: {} }, /al menos una fecha/],
    ["fechas como arreglo", { ...valido, fechas: ["2026-12-14"] }, /objeto/],
    ["digito fuera de rango", { ...valido, fechas: { 12: "2026-12-14" } }, /entre 0 y 9/],
    ["fecha inexistente", { ...valido, fechas: { 0: "2026-12-32" } }, /fecha real/],
    ["fecha anterior al periodo", { ...valido, fechas: { 0: "2026-10-31" } }, /anterior al inicio/],
  ];
  for (const [nombre, cuerpo, mensaje] of casos) {
    await t.test(`rechaza ${nombre} (400) sin llegar a la base`, async (t) => {
      const consulta = t.mock.method(pool, "query", async () => [{ affectedRows: 1 }]);
      const r = await enviar("Administrador", cuerpo);
      assert.equal(r.status, 400);
      assert.match((await r.json()).mensaje, mensaje);
      assert.equal(consulta.mock.callCount(), 0);
    });
  }
});

test("DELETE /api/cronograma (quitar fechas)", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const qs = "obligacion=IGV&periodo=2026-11&fecha=2026-12-14";
  const quitar = (rol, query = qs) => fetch(`${baseUrl}/api/cronograma?${query}`, { method: "DELETE", headers: auth(rol) });

  await t.test("el Asistente no puede (403)", async () => assert.equal((await quitar("Asistente")).status, 403));

  await t.test("quita las filas con esa obligacion, periodo y fecha", async (t) => {
    const consulta = t.mock.method(pool, "query", async () => [{ affectedRows: 2 }]);
    const r = await quitar("Contador");
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { eliminadas: 2 });
    const llamada = consulta.mock.calls.find((c) => /DELETE FROM cronograma_obligaciones/.test(c.arguments[0]));
    assert.deepEqual(llamada.arguments[1], ["IGV", "2026-11-01", "2026-12-14", "Juridica"]);
  });

  await t.test("si no hay nada que quitar responde 404", async (t) => {
    t.mock.method(pool, "query", async () => [{ affectedRows: 0 }]);
    assert.equal((await quitar("Contador")).status, 404);
  });

  await t.test("faltan datos -> 400", async () => {
    assert.equal((await quitar("Contador", "periodo=2026-11&fecha=2026-12-14")).status, 400);
    assert.equal((await quitar("Contador", "obligacion=IGV&periodo=2026-11")).status, 400);
    assert.equal((await quitar("Contador", "obligacion=IGV&periodo=xx&fecha=2026-12-14")).status, 400);
  });
});

test("POST /api/cronograma/generar", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const generar = (rol, cuerpo) => fetch(`${baseUrl}/api/cronograma/generar`, { method: "POST", headers: auth(rol), body: JSON.stringify(cuerpo) });

  const candidatos = [
    { id_cronograma: 1, obligacion: "IGV", ultimo_digito: 1, fecha_vencimiento: "2026-12-15", id_cliente: 10, razon_social_nombres: "Andinas", ya_existe: 0 },
    { id_cronograma: 1, obligacion: "IGV", ultimo_digito: 1, fecha_vencimiento: "2026-12-15", id_cliente: 11, razon_social_nombres: "Beta", ya_existe: 1 },
    { id_cronograma: 2, obligacion: "PLAME", ultimo_digito: 1, fecha_vencimiento: "2026-12-16", id_cliente: 10, razon_social_nombres: "Andinas", ya_existe: 0 },
  ];
  const sinFecha = [{ id_cliente: 12, razon_social_nombres: "Gama", ultimo_digito: 7 }];

  // Base simulada: contesta segun el SQL y anota lo que se escribio.
  function baseConEscrituras() {
    const escrituras = [];
    const eventos = [];
    let siguienteId = 100;
    const consultar = async (sql, params) => {
      if (/^\s*SELECT c\.id_cliente/.test(sql)) return [sinFecha];
      if (/^\s*SELECT cr\.id_cronograma/.test(sql)) return [candidatos];
      if (/INSERT INTO vencimientos_tributarios/.test(sql)) {
        escrituras.push({ tabla: "vencimientos", params });
        return [{ affectedRows: 1, insertId: siguienteId++ }];
      }
      if (/INSERT INTO alertas/.test(sql)) {
        escrituras.push({ tabla: "alertas", params });
        return [{ affectedRows: 1 }];
      }
      return [[]];
    };
    const conn = {
      beginTransaction: async () => eventos.push("begin"),
      query: consultar,
      commit: async () => eventos.push("commit"),
      rollback: async () => eventos.push("rollback"),
      release: () => eventos.push("release"),
    };
    return { conn, escrituras, eventos, consultar };
  }

  await t.test("el Asistente no puede (403)", async () => {
    assert.equal((await generar("Asistente", { periodo: "2026-11" })).status, 403);
  });

  await t.test("simular cuenta lo que se crearia y no escribe nada", async (t) => {
    const b = baseConEscrituras();
    t.mock.method(pool, "query", b.consultar);
    const getConnection = t.mock.method(pool, "getConnection", async () => b.conn);
    const r = await generar("Contador", { periodo: "2026-11", simular: true });
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), {
      simulado: true,
      por_crear: 2,
      ya_existian: 1,
      clientes: 1,
      obligaciones: 2,
      sin_fecha: [{ id_cliente: 12, razon_social_nombres: "Gama", ultimo_digito: 7 }],
    });
    assert.equal(b.escrituras.length, 0);
    assert.equal(getConnection.mock.callCount(), 0, "simular no abre transaccion");
  });

  await t.test("generar crea cada vencimiento con su alerta, omite los que ya existian y confirma la transaccion", async (t) => {
    const b = baseConEscrituras();
    t.mock.method(pool, "query", async () => [{ affectedRows: 1 }]); // bitacora
    t.mock.method(pool, "getConnection", async () => b.conn);
    const r = await generar("Administrador", { periodo: "2026-11", dias_anticipacion: 3 });
    assert.equal(r.status, 201);
    const cuerpo = await r.json();
    assert.equal(cuerpo.creados, 2);
    assert.equal(cuerpo.ya_existian, 1);
    assert.equal(cuerpo.simulado, false);
    const vencimientos = b.escrituras.filter((e) => e.tabla === "vencimientos");
    const alertas = b.escrituras.filter((e) => e.tabla === "alertas");
    assert.equal(vencimientos.length, 2);
    assert.deepEqual(vencimientos[0].params.slice(0, 4), [10, "IGV", "2026-12-15", "Periodo 11/2026 (cronograma), RUC termina en 1"]);
    assert.deepEqual(alertas.map((a) => a.params), [[100, 3], [101, 3]], "una alerta por vencimiento con los dias elegidos");
    assert.deepEqual(b.eventos, ["begin", "commit", "release"]);
  });

  await t.test("usa 5 dias de anticipacion por defecto y respeta el 0", async (t) => {
    for (const [enviado, esperado] of [[undefined, 5], [0, 0]]) {
      const b = baseConEscrituras();
      t.mock.method(pool, "query", async () => [{ affectedRows: 1 }]);
      t.mock.method(pool, "getConnection", async () => b.conn);
      const r = await generar("Contador", { periodo: "2026-11", dias_anticipacion: enviado });
      assert.equal(r.status, 201);
      assert.equal(b.escrituras.find((e) => e.tabla === "alertas").params[1], esperado);
      t.mock.reset();
    }
  });

  await t.test("si otra persona lo cargo un instante antes (el INSERT no inserta nada), no se crea ni su alerta", async (t) => {
    const b = baseConEscrituras();
    const original = b.conn.query;
    b.conn.query = async (sql, params) => (/INSERT INTO vencimientos_tributarios/.test(sql) ? [{ affectedRows: 0, insertId: 0 }] : original(sql, params));
    t.mock.method(pool, "query", async () => [{ affectedRows: 1 }]);
    t.mock.method(pool, "getConnection", async () => b.conn);
    const r = await generar("Contador", { periodo: "2026-11" });
    assert.equal((await r.json()).creados, 0);
    assert.equal(b.escrituras.filter((e) => e.tabla === "alertas").length, 0);
  });

  await t.test("un fallo a mitad deshace todo (rollback) y responde 500 sin detalles", async (t) => {
    const b = baseConEscrituras();
    const original = b.conn.query;
    let inserts = 0;
    b.conn.query = async (sql, params) => {
      if (/INSERT INTO alertas/.test(sql) && ++inserts === 2) throw new Error("detalle interno");
      return original(sql, params);
    };
    t.mock.method(pool, "getConnection", async () => b.conn);
    t.mock.method(console, "error", () => {});
    const r = await generar("Contador", { periodo: "2026-11" });
    assert.equal(r.status, 500);
    assert.doesNotMatch(JSON.stringify(await r.json()), /detalle interno/);
    assert.deepEqual(b.eventos, ["begin", "rollback", "release"]);
  });

  await t.test("si la base esta caida (no hay conexion) responde 500, no deja la promesa rechazada", async (t) => {
    t.mock.method(pool, "getConnection", async () => {
      throw new Error("sin conexion");
    });
    t.mock.method(console, "error", () => {});
    assert.equal((await generar("Contador", { periodo: "2026-11" })).status, 500);
  });

  for (const [nombre, cuerpo, mensaje] of [
    ["sin periodo", {}, /periodo es obligatorio/],
    ["periodo invalido", { periodo: "2026-11-01" }, /AAAA-MM/],
    ["dias de anticipacion fuera de rango", { periodo: "2026-11", dias_anticipacion: 400 }, /entre 0 y 365/],
    ["dias de anticipacion que no son numero", { periodo: "2026-11", dias_anticipacion: "abc" }, /numero entero/],
    ["simular que no es booleano", { periodo: "2026-11", simular: "si" }, /verdadero o falso/],
  ]) {
    await t.test(`rechaza ${nombre} (400)`, async (t) => {
      const getConnection = t.mock.method(pool, "getConnection", async () => baseConEscrituras().conn);
      const r = await generar("Contador", cuerpo);
      assert.equal(r.status, 400);
      assert.match((await r.json()).mensaje, mensaje);
      assert.equal(getConnection.mock.callCount(), 0);
    });
  }
});

test("cronograma por tipo de cliente (aplica_a): personas naturales aparte de las juridicas", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const enviar = (cuerpo) => fetch(`${baseUrl}/api/cronograma`, { method: "POST", headers: auth("Contador"), body: JSON.stringify(cuerpo) });
  const base = { obligacion: "IGV-Renta", periodo: "2026-11", fechas: { 0: "2026-12-14" } };

  await t.test("guarda la fecha para el tipo pedido", async (t) => {
    const consultas = [];
    t.mock.method(pool, "getConnection", async () => ({
      beginTransaction: async () => {},
      commit: async () => {},
      rollback: async () => {},
      release: () => {},
      query: async (sql, params) => {
        consultas.push({ sql, params });
        return sql.startsWith("SELECT") ? [[]] : [{ affectedRows: 1 }];
      },
    }));
    t.mock.method(pool, "query", async () => [{ affectedRows: 1 }]);
    assert.equal((await enviar({ ...base, aplica_a: "Natural" })).status, 201);
    const llamada = consultas.find((c) => /INSERT INTO cronograma_obligaciones/.test(c.sql));
    assert.deepEqual(llamada.params[0], [["IGV-Renta", "2026-11-01", "Natural", 0, "2026-12-14"]]);
    assert.deepEqual(consultas[0].params, ["IGV-Renta", "2026-11-01", "Natural"], "busca las fechas anteriores del mismo tipo");
  });

  await t.test("un tipo desconocido se rechaza (400)", async () => {
    for (const malo of ["Otro", "natural", 5]) {
      const r = await enviar({ ...base, aplica_a: malo });
      assert.equal(r.status, 400, String(malo));
      assert.match((await r.json()).mensaje, /aplica_a debe ser Juridica o Natural/);
    }
  });

  await t.test("la lista devuelve aplica_a", async (t) => {
    const consulta = t.mock.method(pool, "query", async () => [[{ id_cronograma: 1, obligacion: "IGV-Renta", periodo: "2026-11", aplica_a: "Natural", ultimo_digito: 0, fecha_vencimiento: "2026-12-14" }]]);
    const r = await fetch(`${baseUrl}/api/cronograma?periodo=2026-11`, { headers: auth("Contador") });
    assert.equal((await r.json())[0].aplica_a, "Natural");
    assert.match(consulta.mock.calls[0].arguments[0], /aplica_a/);
  });

  await t.test("quitar respeta el tipo", async (t) => {
    const consulta = t.mock.method(pool, "query", async () => [{ affectedRows: 1 }]);
    const r = await fetch(`${baseUrl}/api/cronograma?obligacion=IGV-Renta&periodo=2026-11&fecha=2026-12-14&aplica_a=Natural`, { method: "DELETE", headers: auth("Contador") });
    assert.equal(r.status, 200);
    const llamada = consulta.mock.calls.find((c) => /DELETE FROM cronograma_obligaciones/.test(c.arguments[0]));
    assert.deepEqual(llamada.arguments[1], ["IGV-Renta", "2026-11-01", "2026-12-14", "Natural"]);
    const mala = await fetch(`${baseUrl}/api/cronograma?obligacion=IGV&periodo=2026-11&fecha=2026-12-14&aplica_a=x`, { method: "DELETE", headers: auth("Contador") });
    assert.equal(mala.status, 400);
  });
});
