// Envio de correo (utils/correo.js) con nodemailer de verdad contra un servidor SMTP de mentira que escucha en un puerto local:
// se comprueba lo que realmente sale por el cable (destinatarios, copia oculta, acentos, asunto sin saltos de linea).
const test = require("node:test");
const assert = require("node:assert/strict");
const net = require("node:net");
const correo = require("../src/utils/correo");
const log = require("../src/utils/log");

// Servidor SMTP minimo: acepta cualquier mensaje y lo guarda. `ofrecer` = lineas extra del EHLO (por ejemplo STARTTLS).
function servidorSmtp({ rechazarRcpt = false } = {}) {
  const mensajes = [];
  const server = net.createServer((socket) => {
    let enDatos = false;
    let buffer = "";
    let actual = { rcpt: [], datos: "" };
    socket.write("220 prueba ESMTP\r\n");
    socket.on("data", (trozo) => {
      buffer += trozo.toString("latin1");
      for (;;) {
        if (enDatos) {
          const fin = buffer.indexOf("\r\n.\r\n");
          if (fin < 0) return;
          actual.datos = buffer.slice(0, fin);
          buffer = buffer.slice(fin + 5);
          enDatos = false;
          mensajes.push(actual);
          actual = { rcpt: [], datos: "" };
          socket.write("250 aceptado\r\n");
          continue;
        }
        const salto = buffer.indexOf("\r\n");
        if (salto < 0) return;
        const linea = buffer.slice(0, salto);
        buffer = buffer.slice(salto + 2);
        const orden = linea.slice(0, 4).toUpperCase();
        if (orden === "EHLO" || orden === "HELO") socket.write("250-prueba\r\n250 8BITMIME\r\n");
        else if (orden === "STAR") socket.write("502 este servidor no ofrece cifrado\r\n");
        else if (orden === "MAIL") {
          actual.de = linea;
          socket.write("250 ok\r\n");
        } else if (orden === "RCPT") {
          if (rechazarRcpt) socket.write("550 buzon inexistente\r\n");
          else {
            actual.rcpt.push(linea.replace(/^RCPT TO:\s*<?|>?\s*$/gi, ""));
            socket.write("250 ok\r\n");
          }
        } else if (orden === "DATA") {
          enDatos = true;
          socket.write("354 siga\r\n");
        } else if (orden === "QUIT") {
          socket.end("221 adios\r\n");
        } else socket.write("250 ok\r\n");
      }
    });
    socket.on("error", () => {});
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, mensajes, puerto: server.address().port })));
}

// Texto de un mensaje recibido (decodifica quoted-printable o base64 del cuerpo).
function cuerpoDe(datos) {
  const [cabeceras, ...resto] = datos.split("\r\n\r\n");
  const cuerpo = resto.join("\r\n\r\n");
  if (/content-transfer-encoding:\s*base64/i.test(cabeceras)) return Buffer.from(cuerpo.replace(/\s+/g, ""), "base64").toString("utf8");
  if (/content-transfer-encoding:\s*quoted-printable/i.test(cabeceras)) {
    const bytes = cuerpo.replace(/=\r\n/g, "").replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
    return Buffer.from(bytes, "latin1").toString("utf8");
  }
  return cuerpo;
}

const entorno = (puerto, extra = {}) => ({
  SMTP_HOST: "127.0.0.1",
  SMTP_PORT: String(puerto),
  SMTP_CIFRADO: "ninguno",
  CORREO_REMITENTE: "Estudio de Prueba <no-responder@prueba.pe>",
  ...extra,
});

test.afterEach(() => correo.usarTransporte(null));

test("correoHabilitado y configuracionCorreo: el correo solo esta activo con SMTP_HOST; puertos y cifrado por omision", () => {
  assert.equal(correo.correoHabilitado({}), false);
  assert.equal(correo.correoHabilitado({ SMTP_HOST: "  " }), false);
  assert.equal(correo.correoHabilitado({ SMTP_HOST: "smtp.x.pe" }), true);
  const cfg = correo.configuracionCorreo({ SMTP_HOST: "smtp.x.pe", CORREO_REMITENTE: "a@x.pe" });
  assert.deepEqual([cfg.puerto, cfg.cifrado, cfg.usuario, cfg.copia, cfg.firma], [587, "starttls", null, null, "Estudio SZ SAEL"]);
  assert.equal(correo.configuracionCorreo({ SMTP_HOST: "h", SMTP_CIFRADO: "implicito" }).puerto, 465);
  assert.equal(correo.configuracionCorreo({ SMTP_HOST: "h", SMTP_PORT: "2525" }).puerto, 2525);
  assert.equal(correo.urlDeLaApp({ APP_URL: " https://sistema.x.pe/// " }), "https://sistema.x.pe");
  assert.equal(correo.urlDeLaApp({}), "");
});

test("paraCabecera quita saltos de linea y caracteres de control (no se pueden inyectar cabeceras)", () => {
  assert.equal(correo.paraCabecera("Hola\r\nBcc: robo@x.pe"), "Hola Bcc: robo@x.pe");
  assert.equal(correo.paraCabecera("a\u0000b\u007fc"), "a b c");
  assert.equal(correo.paraCabecera("x".repeat(500)).length, 150);
  assert.equal(correo.paraCabecera(null), "");
});

test("enviarCorreo entrega el mensaje por SMTP con destinatario, copia oculta, asunto y acentos intactos", async (t) => {
  const { server, mensajes, puerto } = await servidorSmtp();
  t.after(() => server.close());
  const env = entorno(puerto);
  const r = await correo.enviarCorreo(
    { para: "cliente@ejemplo.pe", asunto: "Recordatorio: IGV\r\nBcc: robo@x.pe", texto: "Estimado(a) Peña Ñandú:\n\nSu obligación vence mañana.\n", copiaOculta: "oficina@prueba.pe" },
    env
  );
  assert.ok(r.id);
  assert.equal(mensajes.length, 1);
  const [m] = mensajes;
  assert.deepEqual(m.rcpt.sort(), ["cliente@ejemplo.pe", "oficina@prueba.pe"]);
  assert.match(m.de, /no-responder@prueba\.pe/);
  assert.ok(!/^Bcc:/im.test(m.datos), "la copia oculta no aparece en las cabeceras");
  assert.ok(!/robo@x\.pe/.test(m.rcpt.join()), "el asunto no inyecto un destinatario");
  assert.match(m.datos, /^Subject: /m);
  const texto = cuerpoDe(m.datos).split(String.fromCharCode(13, 10)).join(String.fromCharCode(10)).trim();
  assert.equal(texto, ["Estimado(a) Peña Ñandú:", "", "Su obligación vence mañana."].join(String.fromCharCode(10)));
});

test("enviarCorreo: sin SMTP_HOST no hace nada y lo dice; si el servidor rechaza la direccion, el error es legible y sin datos tecnicos", async (t) => {
  t.mock.method(log, "warn", () => {});
  await assert.rejects(() => correo.enviarCorreo({ para: "a@b.pe", asunto: "x", texto: "y" }, {}), /no esta configurado \(falta SMTP_HOST\)/);
  const { server, puerto } = await servidorSmtp({ rechazarRcpt: true });
  t.after(() => server.close());
  await assert.rejects(
    () => correo.enviarCorreo({ para: "nadie@ejemplo.pe", asunto: "x", texto: "y" }, entorno(puerto)),
    (err) => /rechazó el mensaje o la dirección/.test(err.message) && !/550|127\.0\.0\.1/.test(err.message)
  );
});

test("enviarCorreo: si no hay nadie escuchando, dice que no se pudo conectar", async (t) => {
  t.mock.method(log, "warn", () => {});
  const libre = net.createServer();
  await new Promise((ok) => libre.listen(0, "127.0.0.1", ok));
  const { port } = libre.address();
  await new Promise((ok) => libre.close(ok));
  await assert.rejects(() => correo.enviarCorreo({ para: "a@b.pe", asunto: "x", texto: "y" }, entorno(port)), /no se pudo conectar con el servidor de correo/);
});

test("con SMTP_CIFRADO=starttls (por defecto) no se envia nada si el servidor no ofrece cifrado", async (t) => {
  t.mock.method(log, "warn", () => {});
  const { server, mensajes, puerto } = await servidorSmtp();
  t.after(() => server.close());
  await assert.rejects(() => correo.enviarCorreo({ para: "a@b.pe", asunto: "x", texto: "contrasena secreta" }, entorno(puerto, { SMTP_CIFRADO: "starttls" })));
  assert.equal(mensajes.length, 0, "nada salio en claro");
});
