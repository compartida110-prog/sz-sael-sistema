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
