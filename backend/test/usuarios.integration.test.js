// Gestion de usuarios (/api/usuarios) y cambio de contrasena: permisos, validaciones, reglas de proteccion y
// obligacion de cambiar la clave inicial. La base de datos se simula (nunca se usa MySQL real).
const test = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = process.env.JWT_SECRET || "clave_de_prueba";

const pool = require("../src/config/db");
const app = require("../src/app");
const sesion = require("../src/utils/sesion");
const { iniciarServidor } = require("./helpers");

const ID_ADMIN = 1;
const cabecera = (rol = "Administrador", id = ID_ADMIN) => ({
  "Content-Type": "application/json",
  Authorization: `Bearer ${jwt.sign({ id_usuario: id, usuario: "admin", rol }, process.env.JWT_SECRET)}`,
});
const llamar = (baseUrl, metodo, ruta, { rol, body, id } = {}) =>
  fetch(`${baseUrl}${ruta}`, { method: metodo, headers: cabecera(rol, id), body: body ? JSON.stringify(body) : undefined });

const usuarioNuevo = {
  nombres_apellidos: "Maria Quispe",
  correo: "maria@estudio.pe",
  usuario: "mquispe",
  rol: "Contador",
  password: "clave-provisoria-1",
};

// Base simulada: responde segun la consulta y guarda lo que se ejecuto.
function baseFalsa(t, { objetivo = { id_usuario: 5, usuario: "mquispe", estado: "Activo", rol: "Contador" }, errorEn } = {}) {
  const consultas = [];
  t.mock.method(pool, "query", async (sql, params = []) => {
    consultas.push({ sql, params });
    if (errorEn && sql.startsWith(errorEn.inicio)) throw Object.assign(new Error("dup"), { code: errorEn.codigo });
    if (sql.startsWith("SELECT id_rol")) return [[{ id_rol: 2 }]];
    if (sql.startsWith("INSERT INTO usuarios")) return [{ insertId: 9 }];
    if (sql.includes("COUNT(*)")) return [[{ total: 42 }]];
    if (sql.includes("FROM usuarios u JOIN roles r") && sql.includes("WHERE u.id_usuario")) return [objetivo ? [objetivo] : []];
    if (sql.startsWith("SELECT u.id_usuario, u.nombres_apellidos")) {
      return [[{ id_usuario: 1, nombres_apellidos: "Ana", correo: "a@a.pe", usuario: "ana", rol: "Administrador", estado: "Activo", debe_cambiar_password: 1, fecha_creacion: "2026-01-01" }]];
    }
    if (sql.startsWith("SELECT usuario, password_hash")) return [[{ usuario: "admin", password_hash: bcrypt.hashSync("clave-actual-1", 4) }]];
    return [{ affectedRows: 1 }];
  });
  return consultas;
}
const sinBitacora = (consultas) => consultas.filter((c) => !c.sql.startsWith("INSERT INTO bitacora"));
const bitacora = (consultas) => consultas.filter((c) => c.sql.startsWith("INSERT INTO bitacora")).map((c) => c.params);

test("permisos: solo el Administrador usa /api/usuarios", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const consultas = baseFalsa(t);
  const rutas = [
    ["GET", "/api/usuarios"],
    ["POST", "/api/usuarios", usuarioNuevo],
    ["PATCH", "/api/usuarios/5", { rol: "Asistente" }],
    ["POST", "/api/usuarios/5/restablecer-password", { password: "otra-clave-123" }],
  ];
  for (const rol of ["Contador", "Asistente"]) {
    for (const [metodo, ruta, body] of rutas) {
      assert.equal((await llamar(baseUrl, metodo, ruta, { rol, body })).status, 403, `${rol} ${metodo} ${ruta}`);
    }
  }
  for (const [metodo, ruta, body] of rutas) {
    const r = await fetch(`${baseUrl}${ruta}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    assert.equal(r.status, 401, `sin sesion ${metodo} ${ruta}`);
  }
  assert.equal(consultas.length, 0, "ninguna llego a la base de datos");
});

test("GET /api/usuarios", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  await t.test("sin paginar devuelve un arreglo, con la marca de clave inicial como booleano y sin el hash", async (t) => {
    const consultas = baseFalsa(t);
    const r = await llamar(baseUrl, "GET", "/api/usuarios");
    assert.equal(r.status, 200);
    const datos = await r.json();
    assert.ok(Array.isArray(datos));
    assert.equal(datos[0].debe_cambiar_password, true);
    assert.equal("password_hash" in datos[0], false);
    assert.doesNotMatch(consultas[0].sql, /password_hash/);
    assert.match(consultas[0].sql, /ORDER BY u\.nombres_apellidos ASC, u\.id_usuario ASC/);
  });

  await t.test("paginado: cuenta, aplica filtros y devuelve el total", async (t) => {
    const consultas = baseFalsa(t);
    const r = await llamar(baseUrl, "GET", "/api/usuarios?buscar=ana&estado=Activo&rol=Contador&orden=usuario-desc&pagina=2&limite=10");
    assert.equal(r.status, 200);
    const cuerpo = await r.json();
    assert.deepEqual([cuerpo.total, cuerpo.pagina, cuerpo.limite, cuerpo.paginas], [42, 2, 10, 5]);
    const datos = consultas.find((c) => c.sql.includes("LIMIT"));
    assert.deepEqual(datos.params, ["%ana%", "%ana%", "%ana%", "Activo", "Contador", 10, 10]);
    assert.match(datos.sql, /ORDER BY u\.usuario DESC, u\.id_usuario DESC LIMIT \? OFFSET \?/);
  });

  await t.test("valores invalidos responden 400 sin tocar la base", async (t) => {
    const consultas = baseFalsa(t);
    for (const q of ["estado=Otro", "rol=Dios", "orden=x;DROP", "pagina=0", "limite=101", "orden[a]=1"]) {
      assert.equal((await llamar(baseUrl, "GET", `/api/usuarios?${q}`)).status, 400, q);
    }
    assert.equal(consultas.length, 0);
  });
});

test("POST /api/usuarios", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  await t.test("crea el usuario con la clave provisional (solo el hash, marcada para cambiar) y lo anota en la bitacora", async (t) => {
    const consultas = baseFalsa(t);
    const r = await llamar(baseUrl, "POST", "/api/usuarios", { body: usuarioNuevo });
    assert.equal(r.status, 201);
    assert.equal((await r.json()).id_usuario, 9);
    const insert = consultas.find((c) => c.sql.startsWith("INSERT INTO usuarios"));
    const [nombre, correo, usuario, hash, idRol, debeCambiar] = insert.params;
    assert.deepEqual([nombre, correo, usuario, idRol, debeCambiar], ["Maria Quispe", "maria@estudio.pe", "mquispe", 2, 1]);
    assert.notEqual(hash, usuarioNuevo.password);
    assert.equal(await bcrypt.compare(usuarioNuevo.password, hash), true);
    await new Promise((ok) => setImmediate(ok));
    assert.deepEqual(bitacora(consultas), [[ID_ADMIN, "Usuario creado", "usuario:mquispe rol:Contador", '{"datos":{"nombres_apellidos":"Maria Quispe","correo":"maria@estudio.pe","rol":"Contador"}}']]);
  });

  await t.test("rechaza datos invalidos con 400 y no inserta nada", async (t) => {
    const consultas = baseFalsa(t);
    const casos = [
      { ...usuarioNuevo, nombres_apellidos: "" },
      { ...usuarioNuevo, correo: "no-es-correo" },
      { ...usuarioNuevo, usuario: "a b" },
      { ...usuarioNuevo, usuario: "ab" },
      { ...usuarioNuevo, rol: "Superusuario" },
      { ...usuarioNuevo, password: "corta" },
      { ...usuarioNuevo, password: "x".repeat(73) },
      { ...usuarioNuevo, password: "MQuispe" },
      { ...usuarioNuevo, password: "Contraseña2026" },
      { ...usuarioNuevo, password: "12345678" },
      { ...usuarioNuevo, password: "xx-MQuispe-2026" },
      { ...usuarioNuevo, password: undefined },
      { ...usuarioNuevo, password: 12345678 },
    ];
    for (const body of casos) {
      assert.equal((await llamar(baseUrl, "POST", "/api/usuarios", { body })).status, 400, JSON.stringify(body));
    }
    assert.equal(sinBitacora(consultas).length, 0);
  });

  await t.test("un usuario o correo repetido responde 409", async (t) => {
    baseFalsa(t, { errorEn: { inicio: "INSERT INTO usuarios", codigo: "ER_DUP_ENTRY" } });
    const r = await llamar(baseUrl, "POST", "/api/usuarios", { body: usuarioNuevo });
    assert.equal(r.status, 409);
    assert.match((await r.json()).mensaje, /Ya existe/);
  });
});

test("PATCH /api/usuarios/:id", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  await t.test("cambia el rol y lo anota con el rol anterior y el nuevo", async (t) => {
    const consultas = baseFalsa(t);
    const r = await llamar(baseUrl, "PATCH", "/api/usuarios/5", { body: { rol: "Asistente" } });
    assert.equal(r.status, 200);
    const update = consultas.find((c) => c.sql.startsWith("UPDATE usuarios"));
    assert.match(update.sql, /SET id_rol = \(SELECT id_rol FROM roles WHERE nombre_rol = \?\) WHERE id_usuario = \?/);
    assert.deepEqual(update.params, ["Asistente", 5]);
    await new Promise((ok) => setImmediate(ok));
    assert.deepEqual(bitacora(consultas), [
      [ID_ADMIN, "Rol de usuario cambiado", "usuario:mquispe Contador->Asistente", '{"antes":{"rol":"Contador"},"despues":{"rol":"Asistente"}}'],
    ]);
  });

  await t.test("dar de baja y reactivar", async (t) => {
    const consultas = baseFalsa(t);
    assert.equal((await llamar(baseUrl, "PATCH", "/api/usuarios/5", { body: { estado: "Inactivo" } })).status, 200);
    assert.equal((await llamar(baseUrl, "PATCH", "/api/usuarios/5", { body: { estado: "Activo" } })).status, 200);
    await new Promise((ok) => setImmediate(ok));
    // el usuario simulado esta Activo: solo el primer cambio es un cambio real
    assert.deepEqual(bitacora(consultas).map((p) => p[1]), ["Usuario dado de baja"]);
    assert.equal(bitacora(consultas)[0][3], '{"antes":{"estado":"Activo"},"despues":{"estado":"Inactivo"}}');
  });

  await t.test("un administrador no puede quitarse su propio rol ni darse de baja", async (t) => {
    const consultas = baseFalsa(t);
    for (const body of [{ rol: "Contador" }, { estado: "Inactivo" }]) {
      const r = await llamar(baseUrl, "PATCH", `/api/usuarios/${ID_ADMIN}`, { body });
      assert.equal(r.status, 400);
      assert.match((await r.json()).mensaje, /No puede/);
    }
    assert.equal(consultas.length, 0);
    // pero si puede corregir sus propios datos o mantenerse como Administrador
    assert.equal((await llamar(baseUrl, "PATCH", `/api/usuarios/${ID_ADMIN}`, { body: { rol: "Administrador", nombres_apellidos: "Ana B" } })).status, 200);
  });

  await t.test("400 sin datos, con id o correo invalidos; 404 si no existe; 409 con correo repetido", async (t) => {
    const consultas = baseFalsa(t);
    assert.equal((await llamar(baseUrl, "PATCH", "/api/usuarios/5", { body: {} })).status, 400);
    assert.equal((await llamar(baseUrl, "PATCH", "/api/usuarios/abc", { body: { rol: "Asistente" } })).status, 400);
    assert.equal((await llamar(baseUrl, "PATCH", "/api/usuarios/5", { body: { correo: "malo" } })).status, 400);
    assert.equal((await llamar(baseUrl, "PATCH", "/api/usuarios/5", { body: { rol: "Dios" } })).status, 400);
    assert.equal(consultas.length, 0);
    baseFalsa(t, { objetivo: null });
    assert.equal((await llamar(baseUrl, "PATCH", "/api/usuarios/77", { body: { rol: "Asistente" } })).status, 404);
  });

  await t.test("correo repetido -> 409", async (t) => {
    baseFalsa(t, { errorEn: { inicio: "UPDATE usuarios", codigo: "ER_DUP_ENTRY" } });
    assert.equal((await llamar(baseUrl, "PATCH", "/api/usuarios/5", { body: { correo: "otro@estudio.pe" } })).status, 409);
  });
});

test("POST /api/usuarios/:id/restablecer-password", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  await t.test("fija la clave provisional y marca que debe cambiarla", async (t) => {
    const consultas = baseFalsa(t);
    const r = await llamar(baseUrl, "POST", "/api/usuarios/5/restablecer-password", { body: { password: "nueva-provisoria-9" } });
    assert.equal(r.status, 200);
    const update = consultas.find((c) => c.sql.startsWith("UPDATE usuarios"));
    assert.match(update.sql, /SET password_hash = \?, debe_cambiar_password = 1, password_cambiada_en = NOW\(\), version_sesion = version_sesion \+ 1,\s+intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id_usuario = \?/);
    assert.equal(await bcrypt.compare("nueva-provisoria-9", update.params[0]), true);
    assert.equal(update.params[1], 5);
    const equipos = consultas.filter((c) => c.sql.startsWith("DELETE FROM intentos_login"));
    assert.deepEqual(equipos.map((c) => c.params), [[5]], "tambien levanta los bloqueos por equipo");
    await new Promise((ok) => setImmediate(ok));
    assert.deepEqual(bitacora(consultas), [[ID_ADMIN, "Contrasena de usuario restablecida", "usuario:mquispe"]]);
  });

  await t.test("el mensaje dice por que se rechaza una clave comun", async (t) => {
    baseFalsa(t);
    const r = await llamar(baseUrl, "POST", "/api/usuarios/5/restablecer-password", { body: { password: "Password123" } });
    assert.equal(r.status, 400);
    assert.match((await r.json()).mensaje, /demasiado comun/);
  });

  await t.test("no se aplica a uno mismo y exige una clave valida", async (t) => {
    const consultas = baseFalsa(t);
    assert.equal((await llamar(baseUrl, "POST", `/api/usuarios/${ID_ADMIN}/restablecer-password`, { body: { password: "nueva-provisoria-9" } })).status, 400);
    for (const password of ["corta", "mquispe", "x".repeat(73), undefined, 12345678, "Password123", "qwertyui"]) {
      assert.equal((await llamar(baseUrl, "POST", "/api/usuarios/5/restablecer-password", { body: { password } })).status, 400, String(password));
    }
    assert.equal(consultas.some((c) => c.sql.startsWith("UPDATE usuarios")), false);
    baseFalsa(t, { objetivo: null });
    assert.equal((await llamar(baseUrl, "POST", "/api/usuarios/77/restablecer-password", { body: { password: "nueva-provisoria-9" } })).status, 404);
  });
});

test("PATCH /api/usuarios/yo/password (cambio propio)", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const ruta = "/api/usuarios/yo/password";

  await t.test("cualquier rol cambia su clave con la actual correcta y queda sin la marca de cambio pendiente", async (t) => {
    for (const rol of ["Administrador", "Contador", "Asistente"]) {
      const consultas = baseFalsa(t);
      const r = await llamar(baseUrl, "PATCH", ruta, { rol, body: { password_actual: "clave-actual-1", password_nueva: "clave-nueva-2026" } });
      assert.equal(r.status, 200, rol);
      const update = consultas.find((c) => c.sql.startsWith("UPDATE usuarios"));
      assert.match(update.sql, /SET password_hash = \?, debe_cambiar_password = 0, password_cambiada_en = NOW\(\), version_sesion = version_sesion \+ 1 WHERE id_usuario = \?/);
      assert.equal(await bcrypt.compare("clave-nueva-2026", update.params[0]), true);
      t.mock.restoreAll();
    }
  });

  await t.test("una clave actual incorrecta responde 400 (no 401, que cerraria la sesion) y no cambia nada", async (t) => {
    const consultas = baseFalsa(t);
    const r = await llamar(baseUrl, "PATCH", ruta, { body: { password_actual: "otra-cosa-xx", password_nueva: "clave-nueva-2026" } });
    assert.equal(r.status, 400);
    assert.match((await r.json()).mensaje, /actual no es correcta/);
    assert.equal(consultas.some((c) => c.sql.startsWith("UPDATE usuarios")), false);
  });

  await t.test("valida la nueva: corta, igual a la actual, igual al usuario, demasiado larga o sin texto", async (t) => {
    const consultas = baseFalsa(t);
    const casos = [
      { password_actual: "clave-actual-1", password_nueva: "corta" },
      { password_actual: "clave-actual-1", password_nueva: "clave-actual-1" },
      { password_actual: "clave-actual-1", password_nueva: "ADMIN" },
      { password_actual: "clave-actual-1", password_nueva: "Admin2026" },
      { password_actual: "clave-actual-1", password_nueva: "Bienvenido1" },
      { password_actual: "clave-actual-1", password_nueva: "aaaaaaaaaa" },
      { password_actual: "clave-actual-1", password_nueva: "x".repeat(73) },
      { password_actual: "clave-actual-1" },
      { password_nueva: "clave-nueva-2026" },
      { password_actual: "clave-actual-1", password_nueva: 12345678 },
      { password_actual: ["clave-actual-1"], password_nueva: "clave-nueva-2026" },
    ];
    for (const body of casos) assert.equal((await llamar(baseUrl, "PATCH", ruta, { body })).status, 400, JSON.stringify(body));
    assert.equal(consultas.some((c) => c.sql.startsWith("UPDATE usuarios")), false);
  });

  await t.test("sin sesion responde 401", async () => {
    const r = await fetch(`${baseUrl}${ruta}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.equal(r.status, 401);
  });
});

test("clave inicial pendiente: el servidor solo deja cambiarla", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(sesion, "cargarUsuarioVigente", async (p) => ({ id_usuario: p.id_usuario, usuario: p.usuario, rol: p.rol, estado: "Activo", debe_cambiar_password: 1 }));
  const consultas = baseFalsa(t);

  for (const [metodo, ruta] of [["GET", "/api/clientes"], ["GET", "/api/vencimientos"], ["GET", "/api/alertas"], ["GET", "/api/usuarios"], ["POST", "/api/clientes"], ["GET", "/api/cronograma?periodo=2026-12"]]) {
    const r = await llamar(baseUrl, metodo, ruta);
    assert.equal(r.status, 403, `${metodo} ${ruta}`);
    assert.equal((await r.json()).codigo, "CAMBIO_PASSWORD_OBLIGATORIO");
  }
  assert.equal(consultas.length, 0, "no se toco la base de datos");

  const r = await llamar(baseUrl, "PATCH", "/api/usuarios/yo/password", { rol: "Contador", body: { password_actual: "clave-actual-1", password_nueva: "clave-nueva-2026" } });
  assert.equal(r.status, 200, "el cambio de clave si se permite");
});

test("contrasena vencida: el servidor solo deja cambiarla y dice que es por vencimiento", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  t.mock.method(sesion, "cargarUsuarioVigente", async (p) => ({ id_usuario: p.id_usuario, usuario: p.usuario, rol: p.rol, estado: "Activo", debe_cambiar_password: 0, password_vencida: 1 }));
  const consultas = baseFalsa(t);
  for (const [metodo, ruta] of [["GET", "/api/clientes"], ["GET", "/api/vencimientos"], ["POST", "/api/clientes"]]) {
    const r = await llamar(baseUrl, metodo, ruta);
    assert.equal(r.status, 403, `${metodo} ${ruta}`);
    const cuerpo = await r.json();
    assert.equal(cuerpo.codigo, "CAMBIO_PASSWORD_OBLIGATORIO");
    assert.equal(cuerpo.motivo, "vencida");
    assert.match(cuerpo.mensaje, /vencio/);
  }
  assert.equal(consultas.length, 0, "no se toco la base de datos");
  const r = await llamar(baseUrl, "PATCH", "/api/usuarios/yo/password", { rol: "Contador", body: { password_actual: "clave-actual-1", password_nueva: "clave-nueva-2026" } });
  assert.equal(r.status, 200, "cambiar la clave vencida si se permite");
});

test("login: una contrasena vencida entra, pero marcada para cambiarla", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const hash = await bcrypt.hash("clave-vieja-1", 4);
  const casos = [
    [{ password_vencida: 1, debe_cambiar_password: 0 }, { debe_cambiar_password: true, password_vencida: true }],
    [{ password_vencida: 0, debe_cambiar_password: 0 }, { debe_cambiar_password: false, password_vencida: false }],
    [{ password_vencida: 1, debe_cambiar_password: 1 }, { debe_cambiar_password: true, password_vencida: false }],
  ];
  for (const [fila, esperado] of casos) {
    t.mock.method(pool, "query", async () => [[{ id_usuario: 1, nombres_apellidos: "Ana", usuario: "ana", password_hash: hash, estado: "Activo", nombre_rol: "Contador", ...fila }]]);
    const r = await fetch(`${baseUrl}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuario: "ana", password: "clave-vieja-1" }) });
    assert.equal(r.status, 200);
    const { usuario } = await r.json();
    assert.equal(usuario.debe_cambiar_password, esperado.debe_cambiar_password, JSON.stringify(fila));
    assert.equal(usuario.password_vencida, esperado.password_vencida, JSON.stringify(fila));
    t.mock.restoreAll();
  }
});

test("login: informa si debe cambiar la clave inicial", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const hash = await bcrypt.hash("clave-provisoria-1", 4);
  for (const [valor, esperado] of [[1, true], [0, false]]) {
    t.mock.method(pool, "query", async () => [[{ id_usuario: 1, nombres_apellidos: "Ana", usuario: "ana", password_hash: hash, estado: "Activo", nombre_rol: "Contador", debe_cambiar_password: valor }]]);
    const r = await fetch(`${baseUrl}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuario: "ana", password: "clave-provisoria-1" }) });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).usuario.debe_cambiar_password, esperado);
    t.mock.restoreAll();
  }
});
