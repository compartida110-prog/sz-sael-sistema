// Sesiones renovables (tabla `sesiones`, migracion 010): token con `sid`, renovar, cerrar una sola sesion y listar las propias.
// La base de datos se simula (nunca se usa MySQL real).
const test = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = process.env.JWT_SECRET || "clave_de_prueba";

const pool = require("../src/config/db");
const app = require("../src/app");
const sesion = require("../src/utils/sesion");
const { horasMaximas, equipoDe } = require("../src/utils/sesiones");
const { validarConfiguracion } = require("../src/config/validarConfiguracion");
const { iniciarServidor, sesionReal } = require("./helpers");

const SID = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
const OTRA = "0123456789abcdef0123456789abcdef";

const tokenDe = ({ sid = SID, sv = 3 } = {}) =>
  jwt.sign({ id_usuario: 7, usuario: "pepe", rol: "Administrador", sv, ...(sid ? { sid } : {}) }, process.env.JWT_SECRET, { expiresIn: "8h" });

// El usuario vigente que devuelve la consulta de la sesion: por defecto con la sesion abierta.
const vigente = (extra = {}) => async () => ({
  id_usuario: 7,
  usuario: "pepe",
  estado: "Activo",
  rol: "Administrador",
  version_sesion: 3,
  sesion_vigente: 1,
  sesion_vencida: 0,
  ...extra,
});

const pedir = (baseUrl, metodo, ruta, token, cuerpo) =>
  fetch(`${baseUrl}${ruta}`, {
    method: metodo,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });

function baseSimulada(t, respuestas = () => undefined) {
  const consultas = [];
  t.mock.method(pool, "query", async (sql, params = []) => {
    consultas.push({ sql, params });
    return respuestas(sql, params) || [{ affectedRows: 1 }];
  });
  return consultas;
}
const bitacoraDe = (consultas) => consultas.filter((c) => c.sql.startsWith("INSERT INTO bitacora")).map((c) => c.params);
const siguienteTurno = () => new Promise((ok) => setImmediate(ok));

test("la consulta de la sesion une la tabla sesiones por el sid del token (o vacio si no lo trae)", async (t) => {
  const consulta = t.mock.method(pool, "query", async () => [[{ id_usuario: 7, sesion_vigente: 1 }]]);
  await sesionReal({ id_usuario: 7, sid: SID });
  let [sql, params] = consulta.mock.calls[0].arguments;
  assert.match(sql, /LEFT JOIN sesiones s ON s\.id_sesion = \? AND s\.id_usuario = u\.id_usuario/);
  assert.match(sql, /s\.revocada = 0 AND s\.version_sesion = u\.version_sesion AND s\.expira_en > NOW\(\)/);
  assert.deepEqual(params, [SID, 7]);
  await sesionReal({ id_usuario: 7 });
  [, params] = consulta.mock.calls[1].arguments;
  assert.deepEqual(params, ["", 7]);
  await sesionReal({ id_usuario: 7, sid: { $ne: 1 } });
  [, params] = consulta.mock.calls[2].arguments;
  assert.deepEqual(params, ["", 7], "un sid que no es texto nunca llega a la consulta");
});

test("middleware: una sesion cerrada o vencida deja de valer aunque el token siga firmado; una abierta pasa; sin sid no se exige", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  baseSimulada(t, () => [[]]);

  t.mock.method(sesion, "cargarUsuarioVigente", vigente({ sesion_vigente: 0 }));
  let r = await pedir(baseUrl, "GET", "/api/clientes", tokenDe());
  assert.equal(r.status, 401);
  assert.equal((await r.json()).codigo, "SESION_REVOCADA");

  t.mock.restoreAll();
  baseSimulada(t, () => [[]]);
  t.mock.method(sesion, "cargarUsuarioVigente", vigente({ sesion_vigente: 0, sesion_vencida: 1 }));
  r = await pedir(baseUrl, "GET", "/api/clientes", tokenDe());
  assert.equal(r.status, 401);
  assert.equal((await r.json()).codigo, "SESION_VENCIDA");

  t.mock.restoreAll();
  baseSimulada(t, () => [[]]);
  t.mock.method(sesion, "cargarUsuarioVigente", vigente());
  assert.equal((await pedir(baseUrl, "GET", "/api/clientes", tokenDe())).status, 200, "sesion abierta");
  // Token de antes de las sesiones: no trae sid y no se le exige fila.
  t.mock.restoreAll();
  baseSimulada(t, () => [[]]);
  t.mock.method(sesion, "cargarUsuarioVigente", vigente({ sesion_vigente: null }));
  assert.equal((await pedir(baseUrl, "GET", "/api/clientes", tokenDe({ sid: null }))).status, 200);
  // La version de sesion sigue mandando: cambiar la contrasena cierra todas, con o sin fila.
  assert.equal((await pedir(baseUrl, "GET", "/api/clientes", tokenDe({ sv: 2 }))).status, 401);
});

test("login: abre una sesion (con el limite de SESION_MAX_HORAS, la IP y el navegador) y el token lleva su sid", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const hash = await bcrypt.hash("clave-buena-1", 4);
  const consultas = baseSimulada(t, (sql) => {
    if (sql.includes("FROM usuarios u")) {
      return [
        [
          {
            id_usuario: 7,
            nombres_apellidos: "Pepe",
            usuario: "pepe",
            password_hash: hash,
            estado: "Activo",
            debe_cambiar_password: 0,
            version_sesion: 3,
            intentos_fallidos: 0,
            bloqueado: 0,
            ip_registrada: 0,
            ip_intentos: 0,
            ip_bloqueado: 0,
            nombre_rol: "Administrador",
          },
        ],
      ];
    }
  });
  process.env.SESION_MAX_HORAS = "24";
  t.after(() => delete process.env.SESION_MAX_HORAS);
  const r = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 (Prueba) Firefox/130" },
    body: JSON.stringify({ usuario: "pepe", password: "clave-buena-1" }),
  });
  assert.equal(r.status, 200);
  const payload = jwt.verify((await r.json()).token, process.env.JWT_SECRET);
  assert.match(payload.sid, /^[0-9a-f]{32}$/);
  assert.equal(payload.sv, 3);
  const alta = consultas.find((c) => c.sql.startsWith("INSERT INTO sesiones"));
  assert.ok(alta, "se inserto la sesion");
  assert.equal(alta.params[0], payload.sid);
  assert.deepEqual([alta.params[1], alta.params[2], alta.params[3]], [7, 3, 24]);
  assert.match(String(alta.params[4]), /127\.0\.0\.1|::1/);
  assert.equal(alta.params[5], "Mozilla/5.0 (Prueba) Firefox/130");
  assert.ok(
    consultas.some((c) => c.sql.startsWith("DELETE FROM sesiones WHERE expira_en <")),
    "limpia las sesiones viejas",
  );
});

test("logout con sid cierra SOLO esa sesion (no sube la version: las de otros equipos siguen)", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(sesion, "cargarUsuarioVigente", vigente());
  const consultas = baseSimulada(t);
  const r = await pedir(baseUrl, "POST", "/api/auth/logout", tokenDe());
  assert.equal(r.status, 200);
  const cierre = consultas.find((c) => c.sql.startsWith("UPDATE sesiones SET revocada = 1"));
  assert.deepEqual(cierre.params, [SID, 7]);
  assert.ok(!consultas.some((c) => c.sql.includes("version_sesion = version_sesion + 1")));
  await siguienteTurno();
  assert.deepEqual(bitacoraDe(consultas), [[7, "Cierre de sesion", "usuario:pepe"]]);
});

test("renovar: entrega un token nuevo de la misma sesion con la version vigente y anota la actividad; sin sesion no se puede", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(sesion, "cargarUsuarioVigente", vigente({ version_sesion: 4, rol: "Contador" }));
  const consultas = baseSimulada(t);
  assert.equal((await pedir(baseUrl, "POST", "/api/auth/renovar")).status, 401);
  const r = await pedir(baseUrl, "POST", "/api/auth/renovar", tokenDe({ sv: 4 }));
  assert.equal(r.status, 200);
  const payload = jwt.verify((await r.json()).token, process.env.JWT_SECRET);
  assert.deepEqual([payload.id_usuario, payload.usuario, payload.sid, payload.sv], [7, "pepe", SID, 4]);
  assert.equal(payload.rol, "Contador", "el rol del token nuevo es el de la base, no el del anterior");
  const act = consultas.find((c) => c.sql.startsWith("UPDATE sesiones SET ultima_actividad = NOW()"));
  assert.deepEqual(act.params, [SID, 7]);
});

test("renovar: un token de antes de las sesiones (sin sid) se cambia por uno con sesion propia", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(sesion, "cargarUsuarioVigente", vigente({ sesion_vigente: null }));
  const consultas = baseSimulada(t);
  const r = await pedir(baseUrl, "POST", "/api/auth/renovar", tokenDe({ sid: null }));
  assert.equal(r.status, 200);
  const payload = jwt.verify((await r.json()).token, process.env.JWT_SECRET);
  assert.match(payload.sid, /^[0-9a-f]{32}$/);
  const alta = consultas.find((c) => c.sql.startsWith("INSERT INTO sesiones"));
  assert.equal(alta.params[0], payload.sid);
});

test("renovar y las rutas de sesiones tambien funcionan con la contrasena inicial pendiente", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(sesion, "cargarUsuarioVigente", vigente({ debe_cambiar_password: 1 }));
  baseSimulada(t, (sql) => (sql.startsWith("SELECT s.id_sesion") ? [[]] : undefined));
  assert.equal((await pedir(baseUrl, "POST", "/api/auth/renovar", tokenDe())).status, 200);
  assert.equal((await pedir(baseUrl, "GET", "/api/auth/sesiones", tokenDe())).status, 200);
  assert.equal((await pedir(baseUrl, "GET", "/api/clientes", tokenDe())).status, 403, "lo demas sigue bloqueado");
});

test("GET /api/auth/sesiones: lista solo las propias y vigentes, marcando la actual", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(sesion, "cargarUsuarioVigente", vigente());
  const consultas = baseSimulada(t, (sql) => {
    if (sql.startsWith("SELECT s.id_sesion")) {
      return [
        [
          { id_sesion: OTRA, creada_en: "2026-12-04T10:00:00.000Z", ultima_actividad: "2026-12-04T12:00:00.000Z", expira_en: "2026-12-07T10:00:00.000Z", ip: "10.0.0.5", equipo: "Firefox" },
          { id_sesion: SID, creada_en: "2026-12-04T09:00:00.000Z", ultima_actividad: "2026-12-04T11:00:00.000Z", expira_en: "2026-12-07T09:00:00.000Z", ip: "10.0.0.9", equipo: "Chrome" },
        ],
      ];
    }
  });
  const r = await pedir(baseUrl, "GET", "/api/auth/sesiones", tokenDe());
  assert.equal(r.status, 200);
  const lista = await r.json();
  assert.deepEqual(
    lista.map((s) => [s.id_sesion, s.actual]),
    [
      [OTRA, false],
      [SID, true],
    ],
  );
  const q = consultas.find((c) => c.sql.startsWith("SELECT s.id_sesion"));
  assert.deepEqual(q.params, [7], "solo las del usuario del token");
  assert.match(q.sql, /s\.revocada = 0 AND s\.expira_en > NOW\(\)/);
  assert.match(q.sql, /u\.version_sesion = s\.version_sesion/, "las que cerro un cambio de contrasena no se muestran");
});

test("DELETE /api/auth/sesiones/:id: cierra una sesion propia y lo anota; una ajena o inexistente da 404; un id raro da 400", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(sesion, "cargarUsuarioVigente", vigente());
  let filas = 1;
  const consultas = baseSimulada(t, (sql) => (sql.startsWith("UPDATE sesiones") ? [{ affectedRows: filas }] : undefined));
  assert.equal((await pedir(baseUrl, "DELETE", `/api/auth/sesiones/${OTRA}`)).status, 401);
  assert.equal((await pedir(baseUrl, "DELETE", "/api/auth/sesiones/x%27%20OR%201%3D1", tokenDe())).status, 400);
  assert.equal((await pedir(baseUrl, "DELETE", "/api/auth/sesiones/" + OTRA.toUpperCase(), tokenDe())).status, 400);
  assert.equal(consultas.filter((c) => c.sql.startsWith("UPDATE sesiones")).length, 0, "un id invalido no llega a la base");

  let r = await pedir(baseUrl, "DELETE", `/api/auth/sesiones/${OTRA}`, tokenDe());
  assert.equal(r.status, 200);
  const cierre = consultas.find((c) => c.sql.startsWith("UPDATE sesiones SET revocada = 1"));
  assert.deepEqual(cierre.params, [OTRA, 7], "se filtra por el usuario del token: no se puede cerrar la de otra persona");
  assert.match(cierre.sql, /id_usuario = \?/);
  await siguienteTurno();
  assert.deepEqual(bitacoraDe(consultas), [[7, "Cierre de una sesion", "usuario:pepe"]]);

  filas = 0;
  r = await pedir(baseUrl, "DELETE", `/api/auth/sesiones/${OTRA}`, tokenDe());
  assert.equal(r.status, 404);
});

test("DELETE /api/auth/sesiones: cierra todas las del usuario menos la actual", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(sesion, "cargarUsuarioVigente", vigente());
  const consultas = baseSimulada(t, (sql) => (sql.startsWith("UPDATE sesiones") ? [{ affectedRows: 2 }] : undefined));
  const r = await pedir(baseUrl, "DELETE", "/api/auth/sesiones", tokenDe());
  assert.equal(r.status, 200);
  assert.equal((await r.json()).cerradas, 2);
  const cierre = consultas.find((c) => c.sql.startsWith("UPDATE sesiones SET revocada = 1"));
  assert.deepEqual(cierre.params, [7, SID]);
  assert.match(cierre.sql, /id_sesion <> \?/);
  await siguienteTurno();
  assert.deepEqual(bitacoraDe(consultas), [[7, "Cierre de las demas sesiones", "usuario:pepe"]]);
});

test("cambiar la propia contrasena abre una sesion nueva: el token que se entrega lleva su sid", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(sesion, "cargarUsuarioVigente", vigente({ version_sesion: 5 }));
  const consultas = baseSimulada(t, (sql) => {
    if (sql.startsWith("SELECT usuario, password_hash")) return [[{ usuario: "pepe", password_hash: bcrypt.hashSync("clave-actual-1", 4) }]];
    if (sql.startsWith("SELECT version_sesion")) return [[{ version_sesion: 6 }]];
  });
  const r = await pedir(baseUrl, "PATCH", "/api/usuarios/yo/password", tokenDe({ sv: 5 }), {
    password_actual: "clave-actual-1",
    password_nueva: "clave-nueva-2026",
  });
  assert.equal(r.status, 200);
  const payload = jwt.verify((await r.json()).token, process.env.JWT_SECRET);
  assert.match(payload.sid, /^[0-9a-f]{32}$/);
  assert.notEqual(payload.sid, SID, "es una sesion nueva");
  assert.equal(payload.sv, 6);
  const alta = consultas.find((c) => c.sql.startsWith("INSERT INTO sesiones"));
  assert.deepEqual([alta.params[0], alta.params[1], alta.params[2]], [payload.sid, 7, 6]);
});

test("horasMaximas y equipoDe", () => {
  assert.equal(horasMaximas({}), 72);
  assert.equal(horasMaximas({ SESION_MAX_HORAS: "12" }), 12);
  for (const malo of ["0", "-3", "1.5", "abc"]) assert.equal(horasMaximas({ SESION_MAX_HORAS: malo }), 72, malo);
  assert.equal(equipoDe({ headers: {} }), "");
  assert.equal(equipoDe({ headers: { "user-agent": "A\u0000B\nC" } }), "A B C");
  assert.equal(equipoDe({ headers: { "user-agent": "x".repeat(500) } }).length, 120);
});

test("SESION_MAX_HORAS invalida impide arrancar; vacia o valida no", () => {
  const base = { JWT_SECRET: "una-clave-de-prueba-bien-larga-0123456789", DB_USER: "u", DB_NAME: "b" };
  assert.deepEqual(validarConfiguracion({ ...base }), []);
  assert.deepEqual(validarConfiguracion({ ...base, SESION_MAX_HORAS: "24" }), []);
  for (const malo of ["0", "-1", "dos", "1.5"]) {
    assert.match(validarConfiguracion({ ...base, SESION_MAX_HORAS: malo }).join(" "), /SESION_MAX_HORAS debe ser un numero entero de horas/, malo);
  }
});
