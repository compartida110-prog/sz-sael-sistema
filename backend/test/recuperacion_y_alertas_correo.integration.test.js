// Recuperacion de la contrasena por correo, aviso de bloqueo y envio real de alertas. La base y el servidor SMTP se simulan:
// el transporte de correo es un objeto que guarda lo que "enviaria" (el recorrido real por SMTP se prueba en correo.test.js).
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const express = require("express");

process.env.JWT_SECRET = process.env.JWT_SECRET || "clave_de_prueba";

const pool = require("../src/config/db");
const app = require("../src/app");
const sesion = require("../src/utils/sesion");
const correo = require("../src/utils/correo");
const { mensajeDeAlerta, fechaLegible } = require("../src/utils/alertasCorreo");
const { crearLimitadorLogin } = require("../src/middleware/limiteLogin");
const { validarConfiguracion } = require("../src/config/validarConfiguracion");
const { leerArgumentos } = require("../scripts/enviar_alertas");
const { iniciarServidor } = require("./helpers");

const ENTORNO_SMTP = {
  SMTP_HOST: "smtp.prueba.pe",
  CORREO_REMITENTE: "Estudio de Prueba <no-responder@prueba.pe>",
  APP_URL: "https://sistema.prueba.pe/",
  ALERTAS_COPIA: "oficina@prueba.pe",
  CORREO_FIRMA: "Estudio de Prueba SAC",
};
function conCorreo(t, extra = {}) {
  Object.assign(process.env, ENTORNO_SMTP, extra);
  const enviados = [];
  correo.usarTransporte({
    sendMail: async (mensaje) => {
      if (conCorreo.fallar) throw Object.assign(new Error("fallo simulado"), { code: "ECONNREFUSED" });
      enviados.push(mensaje);
      return { messageId: `<${enviados.length}@prueba>` };
    },
  });
  conCorreo.fallar = false;
  t.after(() => {
    for (const k of [...Object.keys(ENTORNO_SMTP), ...Object.keys(extra)]) delete process.env[k];
    correo.usarTransporte(null);
    conCorreo.fallar = false;
  });
  return enviados;
}
const siguienteTurno = () => new Promise((ok) => setImmediate(ok));
const silenciar = (t) => {
  const log = require("../src/utils/log");
  t.mock.method(log, "warn", () => {});
  t.mock.method(log, "error", () => {});
};

function baseSimulada(t, respuestas = () => undefined) {
  const consultas = [];
  t.mock.method(pool, "query", async (sql, params = []) => {
    consultas.push({ sql, params });
    return respuestas(sql, params) || [{ affectedRows: 1 }];
  });
  return consultas;
}
const bitacoraDe = (consultas) => consultas.filter((c) => c.sql.startsWith("INSERT INTO bitacora")).map((c) => c.params);

const enviar = (baseUrl, metodo, ruta, cuerpo, { token } = {}) =>
  fetch(`${baseUrl}${ruta}`, {
    method: metodo,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });

const PERSONA = { id_usuario: 7, nombres_apellidos: "Pepe Quispe", usuario: "pepe", correo: "pepe@prueba.pe" };

// ---------- Opciones y solicitud del enlace ----------
test("GET /auth/opciones dice si el correo esta configurado y nada mas", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  let r = await enviar(baseUrl, "GET", "/api/auth/opciones");
  assert.deepEqual(await r.json(), { correo: false });
  conCorreo(t);
  r = await enviar(baseUrl, "GET", "/api/auth/opciones");
  assert.deepEqual(await r.json(), { correo: true });
});

test("recuperar: sin correo configurado responde 503 con el motivo y no toca la base", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const consultas = baseSimulada(t);
  const r = await enviar(baseUrl, "POST", "/api/auth/recuperar", { correo: "pepe@prueba.pe" });
  assert.equal(r.status, 503);
  assert.equal((await r.json()).codigo, "CORREO_NO_CONFIGURADO");
  assert.equal(consultas.length, 0);
});

test("recuperar: un correo mal escrito se rechaza (400) sin consultar la base", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  conCorreo(t);
  const consultas = baseSimulada(t);
  for (const malo of [undefined, "", "   ", "sin-arroba", 42, ["a@b.pe"], { $ne: 1 }, `${"x".repeat(120)}@b.pe`]) {
    const r = await enviar(baseUrl, "POST", "/api/auth/recuperar", { correo: malo });
    assert.equal(r.status, 400, JSON.stringify(malo));
  }
  assert.equal(consultas.length, 0);
});

test("recuperar: un correo conocido recibe un enlace con codigo secreto; en la base solo queda su SHA-256", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const enviados = conCorreo(t);
  const consultas = baseSimulada(t, (sql) => {
    if (sql.startsWith("SELECT id_usuario, nombres_apellidos")) return [[PERSONA]];
    if (sql.startsWith("SELECT 1 FROM recuperaciones_password")) return [[]];
  });
  const r = await enviar(baseUrl, "POST", "/api/auth/recuperar", { correo: " pepe@prueba.pe " });
  assert.equal(r.status, 200);
  await siguienteTurno();
  assert.equal(enviados.length, 1);
  const [mail] = enviados;
  assert.equal(mail.to, "pepe@prueba.pe");
  assert.match(mail.subject, /nueva contraseña/);
  const enlace = mail.text.match(/https:\/\/sistema\.prueba\.pe\/pages\/recuperar.html#codigo=([0-9a-f]{64})/);
  assert.ok(enlace, "el enlace va al frontend, con el codigo en el fragmento (#), sin la barra final de APP_URL duplicada");
  assert.match(mail.text, /Vale 30 minutos/);
  assert.match(mail.text, /Estudio de Prueba SAC/);

  const alta = consultas.find((c) => c.sql.startsWith("INSERT INTO recuperaciones_password"));
  assert.equal(alta.params[0], 7);
  assert.equal(alta.params[1], crypto.createHash("sha256").update(enlace[1]).digest("hex"));
  assert.notEqual(alta.params[1], enlace[1], "el codigo en si no se guarda");
  assert.equal(alta.params[2], 30);
  assert.ok(consultas.some((c) => c.sql.startsWith("UPDATE recuperaciones_password SET usada = 1 WHERE id_usuario = ? AND usada = 0")), "reemplaza los enlaces anteriores");
  assert.ok(!JSON.stringify(consultas).includes(enlace[1]), "el codigo no pasa por la base");
  assert.deepEqual(bitacoraDe(consultas), [[7, "Solicitud de recuperacion de contrasena por correo", "usuario:pepe"]]);
});

test("recuperar: responde lo mismo exista o no el correo, y no repite el envio si se pidio hace poco", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const enviados = conCorreo(t);
  let estado = "desconocido";
  const consultas = baseSimulada(t, (sql) => {
    if (sql.startsWith("SELECT id_usuario, nombres_apellidos")) return [estado === "desconocido" ? [] : [PERSONA]];
    if (sql.startsWith("SELECT 1 FROM recuperaciones_password")) return [estado === "reciente" ? [{ 1: 1 }] : []];
  });
  const respuestas = [];
  for (const e of ["desconocido", "reciente"]) {
    estado = e;
    const r = await enviar(baseUrl, "POST", "/api/auth/recuperar", { correo: "pepe@prueba.pe" });
    respuestas.push([r.status, await r.json()]);
  }
  await siguienteTurno();
  assert.deepEqual(respuestas[0], respuestas[1]);
  assert.equal(respuestas[0][0], 200);
  assert.equal(enviados.length, 0, "ni al desconocido ni al que ya pidio hace menos de 2 minutos");
  assert.ok(!consultas.some((c) => c.sql.startsWith("INSERT INTO recuperaciones_password")));
  // La busqueda solo mira usuarios activos
  assert.match(consultas[0].sql, /estado = 'Activo'/);
});

test("recuperar: si el servidor de correo falla, la respuesta sigue siendo la misma (nadie se entera) y no se cae nada", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  silenciar(t);
  conCorreo(t);
  conCorreo.fallar = true;
  baseSimulada(t, (sql) => {
    if (sql.startsWith("SELECT id_usuario, nombres_apellidos")) return [[PERSONA]];
    if (sql.startsWith("SELECT 1 FROM recuperaciones_password")) return [[]];
  });
  const r = await enviar(baseUrl, "POST", "/api/auth/recuperar", { correo: "pepe@prueba.pe" });
  assert.equal(r.status, 200);
  await siguienteTurno();
});

// ---------- Elegir la contrasena con el enlace ----------
const CODIGO = "a".repeat(64);
const FILA_ENLACE = { id_recuperacion: 11, id_usuario: 7, usuario: "pepe", nombres_apellidos: "Pepe Quispe", correo: "pepe@prueba.pe" };

test("restablecer: un codigo mal formado, desconocido, usado o vencido da el mismo 400 y no cambia nada", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const consultas = baseSimulada(t, (sql) => (sql.includes("FROM recuperaciones_password r") ? [[]] : undefined));
  const mensajes = new Set();
  for (const codigo of [undefined, "", "corto", "Z".repeat(64), "A".repeat(64), 123, CODIGO]) {
    const r = await enviar(baseUrl, "POST", "/api/auth/restablecer", { codigo, password_nueva: "Clave-nueva-2026" });
    assert.equal(r.status, 400, String(codigo));
    mensajes.add((await r.json()).mensaje);
  }
  assert.equal(mensajes.size, 1);
  assert.ok(!consultas.some((c) => /^UPDATE usuarios/.test(c.sql)));
  // la consulta solo acepta enlaces sin usar, vigentes y de usuarios activos
  const busca = consultas.find((c) => c.sql.includes("FROM recuperaciones_password r"));
  assert.match(busca.sql, /r\.usada = 0 AND r\.expira_en > NOW\(\) AND u\.estado = 'Activo'/);
  assert.equal(busca.params[0], crypto.createHash("sha256").update(CODIGO).digest("hex"));
});

test("restablecer: una contrasena que no cumple las reglas se rechaza SIN gastar el enlace", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const consultas = baseSimulada(t, (sql) => (sql.includes("FROM recuperaciones_password r") ? [[FILA_ENLACE]] : undefined));
  for (const mala of ["corta", "12345678", "contrasena", "pepe-pepe-pepe", ""]) {
    const r = await enviar(baseUrl, "POST", "/api/auth/restablecer", { codigo: CODIGO, password_nueva: mala });
    assert.equal(r.status, 400, mala);
  }
  assert.ok(!consultas.some((c) => /^UPDATE/.test(c.sql)), "el enlace sigue valiendo");
});

test("restablecer: cambia la contrasena, cierra todas las sesiones, levanta el bloqueo, gasta el enlace y avisa por correo", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const enviados = conCorreo(t);
  const consultas = baseSimulada(t, (sql) => (sql.includes("FROM recuperaciones_password r") ? [[FILA_ENLACE]] : undefined));
  const r = await enviar(baseUrl, "POST", "/api/auth/restablecer", { codigo: CODIGO, password_nueva: "Clave-nueva-2026" });
  assert.equal(r.status, 200);
  assert.equal(Object.hasOwn(await r.json(), "token"), false, "no inicia sesion: la persona ingresa con su clave nueva");
  await siguienteTurno();

  const orden = consultas.map((c) => c.sql.split("\n")[0].trim().slice(0, 40));
  const gasto = consultas.findIndex((c) => c.sql.startsWith("UPDATE recuperaciones_password SET usada = 1 WHERE id_recuperacion = ? AND usada = 0"));
  const cambio = consultas.findIndex((c) => c.sql.startsWith("UPDATE usuarios"));
  assert.ok(gasto > 0 && cambio > gasto, `primero se gasta el enlace y despues se cambia la clave (${orden.join(" | ")})`);
  assert.deepEqual(consultas[gasto].params, [11]);
  const upd = consultas[cambio];
  assert.match(upd.sql, /version_sesion = version_sesion \+ 1/);
  assert.match(upd.sql, /intentos_fallidos = 0, bloqueado_hasta = NULL/);
  assert.match(upd.sql, /debe_cambiar_password = 0, password_cambiada_en = NOW\(\)/);
  assert.ok(bcrypt.compareSync("Clave-nueva-2026", upd.params[0]), "se guarda solo el hash");
  assert.equal(upd.params[1], 7);
  assert.ok(consultas.some((c) => c.sql.startsWith("DELETE FROM intentos_login WHERE id_usuario = ?")));
  assert.deepEqual(bitacoraDe(consultas), [[7, "Contrasena restablecida por correo", "usuario:pepe"]]);
  assert.equal(enviados.length, 1);
  assert.match(enviados[0].subject, /contraseña fue cambiada/);
  assert.ok(!JSON.stringify(enviados).includes("Clave-nueva-2026"), "el aviso nunca lleva la clave");
});

test("restablecer: si dos peticiones usan el mismo enlace a la vez, solo una lo consigue", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const consultas = baseSimulada(t, (sql) => {
    if (sql.includes("FROM recuperaciones_password r")) return [[FILA_ENLACE]];
    if (sql.startsWith("UPDATE recuperaciones_password SET usada = 1 WHERE id_recuperacion")) return [{ affectedRows: 0 }];
  });
  const r = await enviar(baseUrl, "POST", "/api/auth/restablecer", { codigo: CODIGO, password_nueva: "Clave-nueva-2026" });
  assert.equal(r.status, 400);
  assert.ok(!consultas.some((c) => /^UPDATE usuarios/.test(c.sql)));
});

// ---------- Aviso de bloqueo ----------
test("login: al bloquearse el usuario por intentos fallidos se le avisa por correo (si hay correo configurado)", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const enviados = conCorreo(t);
  const hash = bcrypt.hashSync("clave-buena-1", 4);
  const fila = (extra = {}) => ({
    ...PERSONA,
    password_hash: hash,
    estado: "Activo",
    debe_cambiar_password: 0,
    version_sesion: 1,
    intentos_fallidos: 24,
    bloqueado: 0,
    ip_registrada: 0,
    ip_intentos: 0,
    ip_bloqueado: 0,
    nombre_rol: "Contador",
    ...extra,
  });
  baseSimulada(t, (sql) => (sql.includes("FROM usuarios u") ? [[fila()]] : undefined));
  const mala = () => enviar(baseUrl, "POST", "/api/auth/login", { usuario: "pepe", password: "otra-clave" });
  assert.equal((await mala()).status, 401);
  await siguienteTurno();
  assert.equal(enviados.length, 1);
  assert.equal(enviados[0].to, "pepe@prueba.pe");
  assert.match(enviados[0].text, /¿Olvidó su contraseña\?/);
  assert.match(enviados[0].text, /se bloqueó 15 minutos/);

  // Una contrasena mala que NO llega al tope no manda correo
  t.mock.restoreAll();
  baseSimulada(t, (sql) => (sql.includes("FROM usuarios u") ? [[fila({ intentos_fallidos: 3 })]] : undefined));
  assert.equal((await mala()).status, 401);
  await siguienteTurno();
  assert.equal(enviados.length, 1);
});

test("login: sin correo configurado el bloqueo funciona igual y no intenta enviar nada", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  baseSimulada(t, (sql) =>
    sql.includes("FROM usuarios u")
      ? [[{ ...PERSONA, password_hash: bcrypt.hashSync("x", 4), estado: "Activo", debe_cambiar_password: 0, version_sesion: 1, intentos_fallidos: 24, bloqueado: 0, ip_registrada: 0, ip_intentos: 0, ip_bloqueado: 0, nombre_rol: "Contador" }]]
      : undefined
  );
  assert.equal((await enviar(baseUrl, "POST", "/api/auth/login", { usuario: "pepe", password: "otra" })).status, 401);
});

// ---------- Envio real de alertas ----------
const tokenDe = (rol = "Contador") => jwt.sign({ id_usuario: 7, usuario: "pepe", rol, sv: 0 }, process.env.JWT_SECRET, { expiresIn: "8h" });
const FILA_ALERTA = (extra = {}) => ({
  id_alerta: 5,
  estado: "Programada",
  tipo_obligacion: "IGV mensual",
  fecha_vencimiento: "2026-12-15",
  estado_vencimiento: "Pendiente",
  dias_restantes: 4,
  razon_social_nombres: "Comercial Andina SAC",
  correo: "contabilidad@andina.pe",
  ...extra,
});
const simularAlerta = (t, fila, reserva = { affectedRows: 1 }) =>
  baseSimulada(t, (sql) => {
    if (sql.includes("WHERE a.id_alerta = ? LIMIT 1")) return [fila ? [fila] : []];
    if (sql.startsWith("UPDATE alertas SET estado = 'Enviada'")) return [reserva];
  });

test("enviar alerta por correo: avisa al cliente con copia a la oficina, la marca como enviada con su canal y deja constancia", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const enviados = conCorreo(t);
  const consultas = simularAlerta(t, FILA_ALERTA());
  const r = await enviar(baseUrl, "POST", "/api/alertas/5/enviar-correo", undefined, { token: tokenDe() });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { mensaje: "Aviso enviado a contabilidad@andina.pe", destinatario: "contabilidad@andina.pe" });
  assert.equal(enviados.length, 1);
  assert.equal(enviados[0].to, "contabilidad@andina.pe");
  assert.equal(enviados[0].bcc, "oficina@prueba.pe");
  assert.equal(enviados[0].subject, "Recordatorio: IGV mensual vence el 15/12/2026");
  assert.match(enviados[0].text, /Estimado\(a\) Comercial Andina SAC/);
  assert.match(enviados[0].text, /vence el 15\/12\/2026 \(dentro de 4 días\)/);
  const reserva = consultas.find((c) => c.sql.startsWith("UPDATE alertas SET estado = 'Enviada'"));
  assert.deepEqual(reserva.params, ["contabilidad@andina.pe", 5]);
  assert.match(reserva.sql, /AND estado = 'Programada'/);
  await siguienteTurno();
  assert.deepEqual(bitacoraDe(consultas), [[7, "Alerta enviada por correo", "alerta:5"]]);
});

test("enviar alerta por correo: reserva ANTES de enviar y, si el envio falla, la devuelve a Programada con el motivo", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  silenciar(t);
  conCorreo(t);
  conCorreo.fallar = true;
  const consultas = simularAlerta(t, FILA_ALERTA());
  const r = await enviar(baseUrl, "POST", "/api/alertas/5/enviar-correo", undefined, { token: tokenDe() });
  assert.equal(r.status, 502);
  const cuerpo = await r.json();
  assert.equal(cuerpo.codigo, "FALLO_ENVIO");
  assert.match(cuerpo.mensaje, /no se pudo conectar con el servidor de correo.*sigue programada/s);
  const sqls = consultas.map((c) => c.sql);
  const reserva = sqls.findIndex((s) => s.startsWith("UPDATE alertas SET estado = 'Enviada'"));
  const reversa = sqls.findIndex((s) => s.startsWith("UPDATE alertas SET estado = 'Programada'"));
  assert.ok(reserva >= 0 && reversa > reserva);
  assert.deepEqual(consultas[reversa].params, ["no se pudo conectar con el servidor de correo", 5]);
  await siguienteTurno();
  assert.deepEqual(bitacoraDe(consultas), [[7, "Fallo el envio de una alerta por correo", "alerta:5"]]);
});

test("enviar alerta por correo: casos que no se envian (no habilitado, inexistente, ya enviada, cumplida, sin correo, otra persona la gano)", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  const peticion = () => enviar(baseUrl, "POST", "/api/alertas/5/enviar-correo", undefined, { token: tokenDe() });

  let consultas = simularAlerta(t, FILA_ALERTA());
  let r = await peticion();
  assert.equal(r.status, 503, "sin SMTP");
  assert.equal(consultas.length, 0);

  const enviados = conCorreo(t);
  const casos = [
    [null, undefined, 404, "NO_ENCONTRADA"],
    [FILA_ALERTA({ estado: "Enviada" }), undefined, 409, "YA_ENVIADA"],
    [FILA_ALERTA({ estado_vencimiento: "Cumplido" }), undefined, 409, "CUMPLIDA"],
    [FILA_ALERTA({ correo: null }), undefined, 422, "SIN_CORREO"],
    [FILA_ALERTA({ correo: "no-es-correo" }), undefined, 422, "SIN_CORREO"],
    [FILA_ALERTA(), { affectedRows: 0 }, 409, "YA_ENVIADA"],
  ];
  for (const [fila, reserva, status, codigo] of casos) {
    t.mock.restoreAll();
    consultas = simularAlerta(t, fila, reserva);
    r = await peticion();
    assert.equal(r.status, status, codigo);
    assert.equal((await r.json()).codigo, codigo);
    assert.ok(!consultas.some((c) => c.sql.startsWith("UPDATE alertas SET estado = 'Programada'")));
  }
  assert.equal(enviados.length, 0);
});

test("enviar alerta por correo: un Asistente no puede (403) y un id invalido es 400", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());
  conCorreo(t);
  simularAlerta(t, FILA_ALERTA());
  assert.equal((await enviar(baseUrl, "POST", "/api/alertas/5/enviar-correo", undefined, { token: tokenDe("Asistente") })).status, 403);
  assert.equal((await enviar(baseUrl, "POST", "/api/alertas/abc/enviar-correo", undefined, { token: tokenDe() })).status, 400);
  assert.equal((await enviar(baseUrl, "POST", "/api/alertas/5/enviar-correo")).status, 401);
});

test("mensajeDeAlerta: dice dentro de cuantos dias vence, que vence hoy o hace cuanto vencio; singular y plural", () => {
  const m = (dias, extra = {}) => mensajeDeAlerta(FILA_ALERTA({ dias_restantes: dias, ...extra }), "Firma");
  assert.match(m(1).texto, /dentro de 1 día\)/);
  assert.match(m(10).texto, /dentro de 10 días\)/);
  assert.match(m(0).texto, /vence hoy \(15\/12\/2026\)/);
  assert.equal(m(0).asunto, "Recordatorio: IGV mensual vence hoy");
  assert.match(m(-1).texto, /venció el 15\/12\/2026 \(hace 1 día\) y todavía figura como pendiente/);
  assert.equal(m(-3).asunto, "Obligación vencida: IGV mensual");
  assert.equal(fechaLegible("2026-01-05T00:00:00.000Z"), "05/01/2026");
});

// ---------- Configuracion, limitador y script ----------
test("el limitador de recuperacion cuenta TODAS las peticiones (siempre responden 200); el de login solo las fallidas", async (t) => {
  const probar = async (limitador) => {
    const mini = express();
    mini.post("/x", limitador, (req, res) => res.json({ ok: true }));
    const { server, baseUrl } = await iniciarServidor(mini);
    try {
      const estados = [];
      for (let i = 0; i < 4; i++) estados.push((await fetch(`${baseUrl}/x`, { method: "POST" })).status);
      return estados;
    } finally {
      server.close();
    }
  };
  assert.deepEqual(await probar(crearLimitadorLogin({ max: 2, contarTodo: true, omitir: () => false })), [200, 200, 429, 429]);
  assert.deepEqual(await probar(crearLimitadorLogin({ max: 2, omitir: () => false })), [200, 200, 200, 200]);
});

test("validarConfiguracion: con SMTP_HOST exige remitente y APP_URL; valida cifrado, puerto, copia y minutos del enlace", () => {
  const base = { JWT_SECRET: "una-clave-de-prueba-bien-larga-0123456789", DB_USER: "u", DB_NAME: "b" };
  const completo = { ...base, SMTP_HOST: "smtp.x.pe", CORREO_REMITENTE: "Estudio <no-responder@x.pe>", APP_URL: "https://sistema.x.pe" };
  assert.deepEqual(validarConfiguracion(base), []);
  assert.deepEqual(validarConfiguracion(completo), []);
  assert.deepEqual(validarConfiguracion({ ...completo, CORREO_REMITENTE: "no-responder@x.pe", SMTP_USUARIO: "u", SMTP_PASSWORD: "p", SMTP_PORT: "465", SMTP_CIFRADO: "implicito", ALERTAS_COPIA: "a@x.pe", RECUPERACION_MINUTOS: "60" }), []);
  const falla = (extra, patron) => assert.match(validarConfiguracion({ ...completo, ...extra }).join(" | "), patron, JSON.stringify(extra));
  assert.match(validarConfiguracion({ ...base, SMTP_HOST: "smtp.x.pe" }).join(" | "), /CORREO_REMITENTE es obligatorio.*APP_URL es obligatorio/);
  falla({ SMTP_CIFRADO: "tls" }, /SMTP_CIFRADO debe ser starttls, implicito o ninguno/);
  falla({ SMTP_PORT: "0" }, /SMTP_PORT debe ser/);
  falla({ SMTP_PORT: "70000" }, /SMTP_PORT debe ser/);
  falla({ SMTP_USUARIO: "u" }, /SMTP_PASSWORD esta vacio/);
  falla({ CORREO_REMITENTE: "sin direccion" }, /CORREO_REMITENTE no contiene una direccion/);
  falla({ APP_URL: "sistema.x.pe" }, /APP_URL no es una direccion valida/);
  falla({ APP_URL: "https://x.pe/?a=1" }, /APP_URL no es una direccion valida/);
  falla({ ALERTAS_COPIA: "no-es-correo" }, /ALERTAS_COPIA no es una direccion/);
  falla({ RECUPERACION_MINUTOS: "0" }, /RECUPERACION_MINUTOS debe ser/);
  falla({ RECUPERACION_MINUTOS: "5000" }, /RECUPERACION_MINUTOS debe ser/);
  // En produccion: HTTPS en el enlace y nada de enviar en claro a un servidor remoto
  const prod = { NODE_ENV: "production", DB_PASSWORD: "x" };
  assert.deepEqual(validarConfiguracion({ ...completo, ...prod }), []);
  falla({ ...prod, APP_URL: "http://sistema.x.pe" }, /En produccion APP_URL debe empezar con https/);
  falla({ ...prod, SMTP_CIFRADO: "ninguno" }, /SMTP_CIFRADO=ninguno solo se permite con un servidor de la misma maquina/);
  assert.deepEqual(validarConfiguracion({ ...completo, ...prod, SMTP_CIFRADO: "ninguno", SMTP_HOST: "localhost" }), []);
  assert.deepEqual(validarConfiguracion({ ...completo, ...prod, APP_URL: "http://localhost:8080" }), []);
});

test("enviar_alertas: lee --simular y --limite y rechaza lo demas", () => {
  assert.deepEqual(leerArgumentos([]), { simular: false, limite: 200 });
  assert.deepEqual(leerArgumentos(["--simular", "--limite=5"]), { simular: true, limite: 5 });
  for (const malo of ["--limite=0", "--limite=abc", "--enviar", "simular"]) assert.match(leerArgumentos([malo]).error, /Argumento no reconocido/, malo);
});
