// Pruebas contra una base MySQL/MariaDB REAL. No corren con `npm test` (el resto de las pruebas simula la base): son para la
// integracion continua, que levanta un MySQL descartable, y para quien quiera comprobar a mano una base de pruebas.
//
// Como correrlas (PowerShell):
//   $env:BD_REAL = "1"; $env:BD_REAL_CONFIRMAR = "<nombre exacto de la base, el de DB_NAME>"; npm test -- test/bd_real.test.js
// La confirmacion existe para que nadie las apunte por descuido a la base de verdad: ESCRIBEN datos (con nombres "ZZ BD REAL")
// y al terminar borran lo que crearon, pero nunca deben correr contra produccion.
//
// Lo que cubren y la base simulada no puede: el SQL de verdad (estado calculado, JSON de la bitacora, CURDATE, transacciones del
// cronograma), la sesion real (version, usuario vigente) y el bloqueo por intentos con sus tablas.
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const crypto = require("node:crypto");

const activo = process.env.BD_REAL === "1" && process.env.BD_REAL_CONFIRMAR === process.env.DB_NAME && !!process.env.DB_NAME;
const razonDeOmitir = activo
  ? false
  : "pruebas de base real: defina BD_REAL=1 y BD_REAL_CONFIRMAR con el nombre exacto de DB_NAME (ver el encabezado del archivo)";

test("base real: flujo completo de la API contra MySQL", { skip: razonDeOmitir }, async (t) => {
  process.env.NODE_ENV = "test"; // sin limite de intentos por IP y bcrypt barato (el bloqueo por usuario sigue activo)
  process.env.LOG_PETICIONES = "false";
  const pool = require("../src/config/db");
  const app = require("../src/app");
  const { crearUsuario } = require("../src/utils/usuarios");
  const { migracionesPendientes } = require("../src/utils/migraciones");

  const servidor = http.createServer(app);
  await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
  const base = `http://127.0.0.1:${servidor.address().port}/api`;
  const api = async (token, metodo, ruta, cuerpo) => {
    const r = await fetch(base + ruta, {
      method: metodo,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
    return { s: r.status, j: await r.json().catch(() => ({})), cabeceras: r.headers };
  };

  const sufijo = crypto.randomBytes(3).toString("hex");
  const usuario = `zz_real_${sufijo}`;
  const clave = `Zq7-${crypto.randomBytes(8).toString("hex")}-k`;
  const creados = { clientes: [], vencimientos: [], usuarios: [] };
  const [[{ ultimaBitacora }]] = await pool.query("SELECT COALESCE(MAX(id_bitacora), 0) AS ultimaBitacora FROM bitacora");

  t.after(async () => {
    try {
      await pool.query("DELETE FROM bitacora WHERE id_bitacora > ?", [ultimaBitacora]);
      await pool.query("DELETE FROM cronograma_obligaciones WHERE obligacion LIKE 'ZZ BD REAL%'");
      // El cronograma genera vencimientos para TODOS los clientes cuyo RUC termina en ese digito, no solo para los de esta prueba:
      // se borran por el nombre de la obligacion (que lleva "ZZ BD REAL") para no dejar nada en clientes ajenos.
      await pool.query("DELETE FROM alertas WHERE id_vencimiento IN (SELECT id_vencimiento FROM (SELECT id_vencimiento FROM vencimientos_tributarios WHERE tipo_obligacion LIKE 'ZZ BD REAL%') x)");
      await pool.query("DELETE FROM vencimientos_tributarios WHERE tipo_obligacion LIKE 'ZZ BD REAL%'");
      for (const id of creados.vencimientos) {
        await pool.query("DELETE FROM alertas WHERE id_vencimiento = ?", [id]);
        await pool.query("DELETE FROM vencimientos_tributarios WHERE id_vencimiento = ?", [id]);
      }
      // Los vencimientos que genero el cronograma para estos clientes
      for (const id of creados.clientes) {
        await pool.query("DELETE FROM documentos WHERE id_expediente IN (SELECT id_expediente FROM expedientes WHERE id_cliente = ?)", [id]);
        await pool.query("DELETE FROM expedientes WHERE id_cliente = ?", [id]);
        await pool.query("DELETE FROM alertas WHERE id_vencimiento IN (SELECT id_vencimiento FROM vencimientos_tributarios WHERE id_cliente = ?)", [id]);
        await pool.query("DELETE FROM vencimientos_tributarios WHERE id_cliente = ?", [id]);
        await pool.query("DELETE FROM clientes WHERE id_cliente = ?", [id]);
      }
      for (const id of creados.usuarios) {
        await pool.query("DELETE FROM intentos_login WHERE id_usuario = ?", [id]);
        await pool.query("DELETE FROM bitacora WHERE id_usuario = ?", [id]);
        await pool.query("DELETE FROM usuarios WHERE id_usuario = ?", [id]);
      }
    } finally {
      await new Promise((ok) => servidor.close(ok));
      await pool.end();
    }
  });

  await t.test("la base esta al dia con las migraciones del repositorio", async () => {
    const estado = await migracionesPendientes(pool);
    assert.equal(estado.estado, "al_dia", `faltan migraciones: ${JSON.stringify(estado)}. Ejecute npm run migrar`);
  });

  const alta = await crearUsuario(pool, { nombres_apellidos: "ZZ BD REAL Admin", correo: `${usuario}@ejemplo.invalid`, usuario, password: clave, rol: "Administrador", debeCambiarPassword: false });
  creados.usuarios.push(alta.id_usuario);
  let token;

  await t.test("salud real y login real", async () => {
    const salud = await api(null, "GET", "/salud");
    assert.deepEqual([salud.s, salud.j.estado, salud.j.bd], [200, "ok", "ok"]);
    assert.match(salud.cabeceras.get("x-request-id"), /^[0-9a-f-]{36}$/);
    const mala = await api(null, "POST", "/auth/login", { usuario, password: "incorrecta" });
    assert.equal(mala.s, 401);
    const ok = await api(null, "POST", "/auth/login", { usuario, password: clave });
    assert.equal(ok.s, 200, JSON.stringify(ok.j));
    assert.equal(ok.j.usuario.debe_cambiar_password, false);
    token = ok.j.token;
    assert.equal((await api(token, "GET", "/clientes")).s, 200);
    assert.equal((await api(null, "GET", "/clientes")).s, 401);
  });

  let idCliente;
  let idVenc;
  await t.test("cliente y vencimiento: alta, estado calculado, cumplimiento con fecha y listados paginados", async () => {
    let r = await api(token, "POST", "/clientes", { tipo_cliente: "Juridica", razon_social_nombres: `ZZ BD REAL ${sufijo}`, numero_documento: "20999999993", correo: `zz_${sufijo}@ejemplo.invalid` });
    assert.equal(r.s, 201, JSON.stringify(r.j));
    idCliente = r.j.id_cliente;
    creados.clientes.push(idCliente);
    r = await api(token, "POST", "/clientes", { tipo_cliente: "Juridica", razon_social_nombres: "Otro", numero_documento: "20999999993" });
    assert.equal(r.s, 409, "documento repetido");

    r = await api(token, "POST", "/vencimientos", { id_cliente: idCliente, tipo_obligacion: "ZZ BD REAL PDT", fecha_vencimiento: "2000-01-15" });
    assert.equal(r.s, 201, JSON.stringify(r.j));
    idVenc = r.j.id_vencimiento;
    creados.vencimientos.push(idVenc);
    r = await api(token, "GET", `/vencimientos?id_cliente=${idCliente}&pagina=1&limite=10`);
    assert.equal(r.s, 200);
    assert.equal(r.j.total, 1);
    assert.equal(r.j.datos[0].estado, "Vencido", "pendiente con fecha pasada se muestra como vencido (SQL real)");

    assert.equal((await api(token, "PATCH", `/vencimientos/${idVenc}/estado`, { estado: "Cumplido", fecha_cumplimiento: "2999-01-01" })).s, 400, "la fecha de cumplimiento no puede ser futura (CURDATE real)");
    r = await api(token, "PATCH", `/vencimientos/${idVenc}/estado`, { estado: "Cumplido", fecha_cumplimiento: "2000-01-20" });
    assert.equal(r.s, 200, JSON.stringify(r.j));
    r = await api(token, "GET", `/vencimientos?id_cliente=${idCliente}&pagina=1&limite=10`);
    assert.deepEqual([r.j.datos[0].estado, String(r.j.datos[0].fecha_cumplimiento).slice(0, 10)], ["Cumplido", "2000-01-20"]);
    r = await api(token, "PATCH", `/vencimientos/${idVenc}/estado`, { estado: "Pendiente" });
    assert.equal(r.s, 200);
    r = await api(token, "GET", `/vencimientos?id_cliente=${idCliente}&pagina=1&limite=10`);
    assert.equal(r.j.datos[0].fecha_cumplimiento, null, "reabrir borra la fecha");
    assert.equal((await api(token, "GET", "/vencimientos/resumen")).s, 200);
  });

  await t.test("calendario: cifras por dia con los primeros vencimientos (ROW_NUMBER real) y detalle paginado del dia", async () => {
    const dia = "2000-02-10";
    const ids = [];
    for (const [i, obligacion] of ["ZZ BD REAL A", "ZZ BD REAL B", "ZZ BD REAL C", "ZZ BD REAL D", "ZZ BD REAL E"].entries()) {
      const r = await api(token, "POST", "/vencimientos", { id_cliente: idCliente, tipo_obligacion: obligacion, fecha_vencimiento: dia });
      assert.equal(r.s, 201, JSON.stringify(r.j));
      ids.push(r.j.id_vencimiento);
      creados.vencimientos.push(r.j.id_vencimiento);
      if (i < 2) assert.equal((await api(token, "PATCH", `/vencimientos/${r.j.id_vencimiento}/estado`, { estado: "Cumplido", fecha_cumplimiento: "2000-02-11" })).s, 200);
    }
    const cal = await api(token, "GET", `/vencimientos/calendario?desde=2000-02-01&hasta=2000-02-29&por_dia=3`);
    assert.equal(cal.s, 200, JSON.stringify(cal.j));
    const delDia = cal.j.dias.find((d) => d.fecha === dia);
    assert.deepEqual([delDia.total, delDia.cumplidos, delDia.vencidos, delDia.pendientes], [5, 2, 3, 0], "cifras con el estado calculado");
    assert.equal(delDia.items.length, 3, "solo los primeros por_dia");
    assert.ok(delDia.items.every((i) => i.estado === "Vencido"), "lo mas urgente primero: los vencidos antes que los cumplidos");
    assert.ok(delDia.items.every((i) => "razon_social_nombres" in i && !("n" in i)));
    const cumplidos = await api(token, "GET", `/vencimientos/calendario?desde=2000-02-01&hasta=2000-02-29&estado=Cumplido&por_dia=10`);
    assert.deepEqual([cumplidos.j.dias[0].total, cumplidos.j.dias[0].items.length], [2, 2], "el filtro de estado cuenta solo esos");
    assert.equal((await api(token, "GET", `/vencimientos/calendario?desde=2000-02-01&hasta=2000-02-29&por_dia=0`)).j.dias.find((d) => d.fecha === dia).items.length, 0);
    assert.equal((await api(token, "GET", `/vencimientos/calendario?desde=1999-01-01&hasta=1999-01-31`)).j.dias.length, 0, "un rango vacio no falla");
    assert.equal((await api(token, "GET", `/vencimientos/calendario?desde=2000-01-01&hasta=2000-06-30`)).s, 400, "rango demasiado largo");

    const pag = await api(token, "GET", `/vencimientos?desde=${dia}&hasta=${dia}&orden=urgencia&pagina=2&limite=2`);
    assert.deepEqual([pag.j.total, pag.j.paginas, pag.j.datos.length], [5, 3, 2]);
  });

  await t.test("ficha: expedientes con su cantidad de documentos y documentos del cliente paginados, con el ultimo primero", async () => {
    let r = await api(token, "POST", `/clientes/${idCliente}/expedientes`, { nombre: "ZZ BD REAL Exp 1" });
    assert.equal(r.s, 201, JSON.stringify(r.j));
    const exp1 = r.j.id_expediente;
    const exp2 = (await api(token, "POST", `/clientes/${idCliente}/expedientes`, { nombre: "ZZ BD REAL Exp 2" })).j.id_expediente;
    for (const [exp, nombre] of [[exp1, "uno.pdf"], [exp1, "dos.pdf"], [exp1, "tres.pdf"]]) {
      assert.equal((await api(token, "POST", `/expedientes/${exp}/documentos`, { nombre_archivo: nombre, tipo_documento: "Otro", ruta_archivo: `/zz/${nombre}` })).s, 201);
    }
    r = await api(token, "GET", `/clientes/${idCliente}/expedientes`);
    assert.equal(r.s, 200);
    const cuentas = Object.fromEntries(r.j.map((e) => [e.id_expediente, e.total_documentos]));
    assert.deepEqual([cuentas[exp1], cuentas[exp2]], [3, 0], "total_documentos sale en la misma consulta (numero, no texto)");
    r = await api(token, "GET", `/clientes/${idCliente}/expedientes?pagina=1&limite=1`);
    assert.equal(r.s, 200, JSON.stringify(r.j));
    assert.deepEqual([r.j.total, r.j.paginas, r.j.datos.length], [2, 2, 1], "una pagina de a un expediente (SQL real)");
    assert.equal(r.j.datos[0].id_expediente, exp2, "el mas reciente primero");

    r = await api(token, "GET", `/clientes/${idCliente}/documentos?pagina=1&limite=2`);
    assert.equal(r.s, 200, JSON.stringify(r.j));
    assert.deepEqual([r.j.total, r.j.paginas, r.j.datos.length, r.j.pagina], [3, 2, 2, 1]);
    assert.equal(r.j.datos[0].expediente, "ZZ BD REAL Exp 1");
    assert.ok(!("ruta_archivo" in r.j.datos[0]), "la ruta interna no se entrega en este listado");
    r = await api(token, "GET", `/clientes/${idCliente}/documentos?pagina=2&limite=2`);
    assert.equal(r.j.datos.length, 1);
    assert.equal((await api(token, "GET", `/clientes/${idCliente}/documentos`)).j.limite, 25, "sin pagina: la primera de 25");
    assert.equal((await api(token, "GET", `/clientes/abc/documentos`)).s, 400);
    assert.equal((await api(token, "GET", `/clientes/${idCliente}/documentos?limite=500`)).s, 400);
  });

  await t.test("cronograma: guardar, simular y generar sin duplicar (transaccion real)", async () => {
    const periodo = "2099-01";
    const obligacion = `ZZ BD REAL IGV ${sufijo}`;
    let r = await api(token, "POST", "/cronograma", { obligacion, periodo, fechas: { 3: "2099-02-10" } });
    assert.equal(r.s, 201, JSON.stringify(r.j));
    r = await api(token, "POST", "/cronograma/generar", { periodo, simular: true });
    assert.equal(r.s, 200, JSON.stringify(r.j));
    assert.equal(r.j.simulado, true);
    const contar = async () => (await pool.query("SELECT COUNT(*) AS n FROM vencimientos_tributarios WHERE tipo_obligacion = ?", [obligacion]))[0][0].n;
    const antes = await contar();
    r = await api(token, "POST", "/cronograma/generar", { periodo });
    assert.equal(r.s, 201, JSON.stringify(r.j));
    assert.ok(r.j.creados >= 1, "al menos el cliente de la prueba (RUC terminado en 3)");
    assert.equal((await contar()) - antes, r.j.creados, "lo que dice haber creado coincide con la base");
    const otra = await api(token, "POST", "/cronograma/generar", { periodo });
    assert.equal(otra.j.creados, 0, "una segunda generacion no duplica");
  });

  await t.test("cronograma: corregir una fecha mueve los vencimientos generados abiertos y respeta los cumplidos (SQL real)", async () => {
    const periodo = "2099-03";
    const obligacion = `ZZ BD REAL MOVER ${sufijo}`;
    const donde = async (fecha) => (await pool.query("SELECT COUNT(*) AS n FROM vencimientos_tributarios WHERE tipo_obligacion = ? AND fecha_vencimiento = ?", [obligacion, fecha]))[0][0].n;
    let r = await api(token, "POST", "/cronograma", { obligacion, periodo, fechas: { 3: "2099-04-10" } });
    assert.equal(r.s, 201, JSON.stringify(r.j));
    assert.equal(r.j.vencimientos_actualizados, 0, "no habia nada generado todavia");
    r = await api(token, "POST", "/cronograma/generar", { periodo });
    assert.equal(r.s, 201, JSON.stringify(r.j));
    const generados = r.j.creados;
    assert.ok(generados >= 1);

    r = await api(token, "POST", "/cronograma", { obligacion, periodo, fechas: { 3: "2099-04-20" } });
    assert.equal(r.j.vencimientos_actualizados, generados, "todos los abiertos pasan a la fecha nueva");
    assert.equal(await donde("2099-04-10"), 0);
    assert.equal(await donde("2099-04-20"), generados);

    // Uno cumplido y otro editado a mano no se mueven
    const [ids] = await pool.query("SELECT id_vencimiento FROM vencimientos_tributarios WHERE tipo_obligacion = ? ORDER BY id_vencimiento", [obligacion]);
    await pool.query("UPDATE vencimientos_tributarios SET estado = 'Cumplido', fecha_cumplimiento = '2099-04-01' WHERE id_vencimiento = ?", [ids[0].id_vencimiento]);
    if (ids.length > 1) await pool.query("UPDATE vencimientos_tributarios SET observaciones = 'editado a mano' WHERE id_vencimiento = ?", [ids[1].id_vencimiento]);
    r = await api(token, "POST", "/cronograma", { obligacion, periodo, fechas: { 3: "2099-04-25" } });
    const intocados = Math.min(ids.length, 2);
    assert.equal(r.j.vencimientos_actualizados, generados - intocados, "no se mueven el cumplido ni el editado a mano");
    assert.equal(await donde("2099-04-20"), intocados);
    assert.equal(await donde("2099-04-25"), generados - intocados);

    // Si el cliente ya tiene otro vencimiento de esa obligacion en la fecha nueva, no se duplica
    const [[abierto]] = await pool.query("SELECT id_vencimiento, id_cliente FROM vencimientos_tributarios WHERE tipo_obligacion = ? AND fecha_vencimiento = '2099-04-25' LIMIT 1", [obligacion]);
    if (abierto) {
      await pool.query("INSERT INTO vencimientos_tributarios (id_cliente, tipo_obligacion, fecha_vencimiento) VALUES (?, ?, '2099-04-30')", [abierto.id_cliente, obligacion]);
      r = await api(token, "POST", "/cronograma", { obligacion, periodo, fechas: { 3: "2099-04-30" } });
      assert.equal(r.s, 201, JSON.stringify(r.j));
      const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM vencimientos_tributarios WHERE id_cliente = ? AND tipo_obligacion = ? AND fecha_vencimiento = '2099-04-30'", [abierto.id_cliente, obligacion]);
      assert.equal(n, 1, "ese cliente no recibe un segundo vencimiento en la misma fecha");
    }
  });

  await t.test("bitacora: antes y despues en JSON, busqueda dentro del detalle y descargas", async () => {
    let r = await api(token, "PUT", `/clientes/${idCliente}`, { razon_social_nombres: `ZZ BD REAL ${sufijo}`, telefono: "988877766", estado: "Activo" });
    assert.equal(r.s, 200, JSON.stringify(r.j));
    assert.equal((await api(token, "POST", "/bitacora/exportaciones", { conjunto: "clientes", filas: 3 })).s, 201);
    await new Promise((ok) => setTimeout(ok, 300)); // la bitacora se escribe sin esperar
    r = await api(token, "GET", "/bitacora?buscar=988877766&limite=10");
    assert.equal(r.s, 200);
    const cambio = r.j.datos.find((x) => x.entidad_afectada === `cliente:${idCliente}`);
    assert.ok(cambio, "el buscador encuentra el cambio por un valor guardado en el detalle");
    assert.deepEqual(cambio.detalle.despues, { telefono: "988877766" });
    r = await api(token, "GET", "/bitacora?entidad=exportacion&limite=5");
    assert.ok(r.j.datos.some((x) => x.detalle && x.detalle.datos && x.detalle.datos.filas === 3));
  });

  await t.test("bloqueo por intentos: 5 fallos bloquean a ese usuario desde ese equipo y el login correcto no entra", async () => {
    const otro = await crearUsuario(pool, { nombres_apellidos: "ZZ BD REAL Bloqueo", correo: `${usuario}b@ejemplo.invalid`, usuario: `${usuario}b`, password: clave, rol: "Asistente", debeCambiarPassword: false });
    creados.usuarios.push(otro.id_usuario);
    for (let i = 0; i < 5; i++) assert.equal((await api(null, "POST", "/auth/login", { usuario: `${usuario}b`, password: `mala-${i}` })).s, 401);
    const bloqueado = await api(null, "POST", "/auth/login", { usuario: `${usuario}b`, password: clave });
    assert.equal(bloqueado.s, 429);
    assert.equal(bloqueado.j.codigo, "USUARIO_BLOQUEADO");
    assert.equal((await api(null, "POST", "/auth/login", { usuario, password: clave })).s, 200, "otro usuario no se ve afectado");
  });

  await t.test("sesiones: renovar, listar, cerrar una sola (las otras siguen) y vencer por el limite absoluto", async () => {
    const entrar = async () => (await api(null, "POST", "/auth/login", { usuario, password: clave })).j.token;
    const a = await entrar();
    const b = await entrar();
    const idDe = (tk) => JSON.parse(Buffer.from(tk.split(".")[1], "base64url").toString()).sid;
    assert.match(idDe(a), /^[0-9a-f]{32}$/);
    assert.notEqual(idDe(a), idDe(b));

    const lista = await api(a, "GET", "/auth/sesiones");
    assert.equal(lista.s, 200);
    const propias = lista.j.filter((s) => [idDe(a), idDe(b)].includes(s.id_sesion));
    assert.equal(propias.length, 2, "las dos sesiones aparecen");
    assert.deepEqual(propias.map((s) => [s.id_sesion === idDe(a), s.actual]).filter(([esA, actual]) => esA !== actual), [], "marca la actual");

    // Renovar: otro token de la misma sesion, que sigue valiendo (el anterior tambien, hasta vencer)
    const renovado = await api(a, "POST", "/auth/renovar");
    assert.equal(renovado.s, 200, JSON.stringify(renovado.j));
    assert.equal(idDe(renovado.j.token), idDe(a));
    assert.equal((await api(renovado.j.token, "GET", "/clientes")).s, 200);

    // Cerrar la sesion de b desde a: b deja de valer, a sigue
    assert.equal((await api(a, "DELETE", `/auth/sesiones/${idDe(b)}`)).s, 200);
    const cerrada = await api(b, "GET", "/clientes");
    assert.deepEqual([cerrada.s, cerrada.j.codigo], [401, "SESION_REVOCADA"]);
    assert.equal((await api(a, "GET", "/clientes")).s, 200);
    assert.equal((await api(a, "DELETE", `/auth/sesiones/${idDe(b)}`)).s, 404, "ya estaba cerrada");
    assert.equal((await api(a, "DELETE", `/auth/sesiones/${"0".repeat(32)}`)).s, 404, "una que no existe");

    // Una sesion ajena no se puede cerrar: la de otro usuario (el de la prueba de bloqueo) responde 404 como si no existiera
    const [[{ ajena }]] = await pool.query("SELECT COALESCE(MAX(id_sesion), '') AS ajena FROM sesiones WHERE id_usuario <> ? AND revocada = 0", [alta.id_usuario]);
    if (ajena) {
      assert.equal((await api(a, "DELETE", `/auth/sesiones/${ajena}`)).s, 404);
      const [[{ sigue }]] = await pool.query("SELECT revocada = 0 AS sigue FROM sesiones WHERE id_sesion = ?", [ajena]);
      assert.equal(Number(sigue), 1, "la sesion de otra persona quedo intacta");
    }

    // Salir cierra solo esta sesion
    const c = await entrar();
    assert.equal((await api(c, "POST", "/auth/logout")).s, 200);
    assert.equal((await api(c, "GET", "/clientes")).s, 401);
    assert.equal((await api(a, "GET", "/clientes")).s, 200, "las demas siguen");

    // Limite absoluto: una sesion cuya hora de vencimiento ya paso no vale ni se renueva
    await pool.query("UPDATE sesiones SET expira_en = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE id_sesion = ?", [idDe(a)]);
    const vencida = await api(a, "POST", "/auth/renovar");
    assert.deepEqual([vencida.s, vencida.j.codigo], [401, "SESION_VENCIDA"]);

    // Cerrar las demas: deja viva solo la actual
    const d = await entrar();
    const e = await entrar();
    const otras = await api(d, "DELETE", "/auth/sesiones");
    assert.equal(otras.s, 200);
    assert.ok(otras.j.cerradas >= 1);
    assert.equal((await api(e, "GET", "/clientes")).s, 401);
    assert.equal((await api(d, "GET", "/clientes")).s, 200);
  });

  await t.test("cambiar la contrasena cierra la sesion anterior y reinicia el plazo de caducidad", async () => {
    const nueva = `Nw9-${crypto.randomBytes(8).toString("hex")}-p`;
    token = (await api(null, "POST", "/auth/login", { usuario, password: clave })).j.token; // la prueba anterior cerro las demas sesiones
    const r = await api(token, "PATCH", "/usuarios/yo/password", { password_actual: clave, password_nueva: nueva });
    assert.equal(r.s, 200, JSON.stringify(r.j));
    assert.equal((await api(token, "GET", "/clientes")).s, 401, "el token anterior ya no vale");
    assert.equal((await api(r.j.token, "GET", "/clientes")).s, 200, "el token nuevo si");
    const [[fila]] = await pool.query("SELECT password_cambiada_en > DATE_SUB(NOW(), INTERVAL 1 MINUTE) AS reciente FROM usuarios WHERE id_usuario = ?", [alta.id_usuario]);
    assert.equal(Number(fila.reciente), 1);
  });
});
