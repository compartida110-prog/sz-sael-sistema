const nodemailer = require("nodemailer");
const log = require("./log");

// Envio de correo por SMTP (nodemailer). Solo esta activo si el .env define SMTP_HOST; sin eso el sistema funciona como siempre y las
// funciones que dependen del correo (recuperar la contrasena, avisar una alerta) responden que no estan habilitadas.
//
//   SMTP_HOST, SMTP_PORT    servidor de correo (por defecto el puerto 587)
//   SMTP_CIFRADO            starttls (por defecto: cifra y se niega a seguir sin cifrado) | implicito (TLS desde el inicio, puerto 465)
//                           | ninguno (sin cifrar: solo un servidor de la misma maquina, por ejemplo localhost)
//   SMTP_USUARIO, SMTP_PASSWORD   credenciales (opcionales si el servidor deja enviar sin ellas)
//   CORREO_REMITENTE        direccion "De", por ejemplo  Estudio SZ SAEL <no-responder@mi-dominio.pe>
//   APP_URL                 direccion publica del sistema (para armar el enlace de recuperacion), por ejemplo https://sistema.mi-dominio.pe
//   ALERTAS_COPIA           (opcional) direccion que recibe copia oculta de cada aviso de alerta enviado a un cliente
//   CORREO_FIRMA            (opcional) nombre del estudio al pie de los avisos
const CIFRADOS = ["starttls", "implicito", "ninguno"];

const vacio = (v) => v === undefined || v === null || String(v).trim() === "";

function correoHabilitado(env = process.env) {
  return !vacio(env.SMTP_HOST);
}

function configuracionCorreo(env = process.env) {
  const cifrado = vacio(env.SMTP_CIFRADO) ? "starttls" : String(env.SMTP_CIFRADO).trim().toLowerCase();
  const puerto = vacio(env.SMTP_PORT) ? (cifrado === "implicito" ? 465 : 587) : Number(env.SMTP_PORT);
  return {
    host: String(env.SMTP_HOST || "").trim(),
    puerto,
    cifrado,
    usuario: vacio(env.SMTP_USUARIO) ? null : String(env.SMTP_USUARIO),
    password: vacio(env.SMTP_PASSWORD) ? null : String(env.SMTP_PASSWORD),
    remitente: String(env.CORREO_REMITENTE || "").trim(),
    copia: vacio(env.ALERTAS_COPIA) ? null : String(env.ALERTAS_COPIA).trim(),
    firma: vacio(env.CORREO_FIRMA) ? "Estudio SZ SAEL" : String(env.CORREO_FIRMA).trim(),
  };
}

// Direccion publica del sistema sin "/" final, o "" si no esta definida.
function urlDeLaApp(env = process.env) {
  return String(env.APP_URL || "").trim().replace(/\/+$/, "");
}

function crearTransporte(cfg) {
  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.puerto,
    secure: cfg.cifrado === "implicito",
    requireTLS: cfg.cifrado === "starttls", // con STARTTLS nunca se sigue en claro si el servidor no ofrece cifrado
    ignoreTLS: cfg.cifrado === "ninguno",
    auth: cfg.usuario ? { user: cfg.usuario, pass: cfg.password || "" } : undefined,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  });
}

// El transporte se crea al primer envio. Las pruebas ponen uno propio con usarTransporte.
let transporte = null;
function usarTransporte(nuevo) {
  transporte = nuevo;
}

// Quita saltos de linea y caracteres de control de un texto que va en una cabecera (asunto, nombre): impide inyectar otras cabeceras.
function paraCabecera(texto, max = 150) {
  return String(texto ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .trim()
    .slice(0, max);
}

// Envia un correo de solo texto. Devuelve { id } si el servidor lo acepto; lanza un Error con un motivo legible (sin credenciales) si no.
//   para (obligatorio), asunto, texto, copiaOculta (opcional)
async function enviarCorreo({ para, asunto, texto, copiaOculta }, env = process.env) {
  if (!correoHabilitado(env)) throw new Error("El envio de correo no esta configurado (falta SMTP_HOST)");
  const cfg = configuracionCorreo(env);
  if (!transporte) transporte = crearTransporte(cfg);
  try {
    const r = await transporte.sendMail({
      from: cfg.remitente,
      to: para,
      ...(copiaOculta ? { bcc: copiaOculta } : {}),
      subject: paraCabecera(asunto),
      text: texto,
    });
    return { id: r && r.messageId ? String(r.messageId) : null };
  } catch (err) {
    // Se conserva el motivo tecnico en el log (sin el contenido del mensaje) y se entrega uno corto a quien llama.
    log.warn("No se pudo enviar el correo", err);
    throw new Error(motivoLegible(err));
  }
}

function motivoLegible(err) {
  const codigo = err && err.code;
  if (codigo === "EAUTH") return "el servidor de correo rechazó el usuario o la contraseña SMTP";
  if (codigo === "ECONNREFUSED" || codigo === "ENOTFOUND" || codigo === "ETIMEDOUT" || codigo === "ESOCKET" || codigo === "ECONNECTION") {
    return "no se pudo conectar con el servidor de correo";
  }
  if (err && err.responseCode >= 500) return "el servidor de correo rechazó el mensaje o la dirección";
  return "el servidor de correo no aceptó el mensaje";
}

// Envia sin esperar la respuesta (para no hacer mas lenta ni delatar nada en una respuesta publica). Un fallo solo queda en el log.
function enviarEnSegundoPlano(datos, env = process.env) {
  enviarCorreo(datos, env).catch(() => {
    /* ya registrado en enviarCorreo */
  });
}

module.exports = { correoHabilitado, configuracionCorreo, urlDeLaApp, enviarCorreo, enviarEnSegundoPlano, usarTransporte, paraCabecera, CIFRADOS };
