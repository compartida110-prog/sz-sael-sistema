require("dotenv").config({ quiet: true }); // dotenv 17+ imprime un aviso en cada carga si no se silencia
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");

const authRoutes = require("./routes/authRoutes");
const clientesRoutes = require("./routes/clientesRoutes");
const documentosRoutes = require("./routes/documentosRoutes");
const expedientesRoutes = require("./routes/expedientesRoutes");
const vencimientosRoutes = require("./routes/vencimientosRoutes");
const alertasRoutes = require("./routes/alertasRoutes");
const cronogramaRoutes = require("./routes/cronogramaRoutes");
const usuariosRoutes = require("./routes/usuariosRoutes");
const bitacoraRoutes = require("./routes/bitacoraRoutes");
const { validarEntrada } = require("./middleware/validarEntrada");
const { protegerContraCsrf } = require("./middleware/csrf");
const { registroPeticiones } = require("./middleware/registroPeticiones");
const log = require("./utils/log");
const pool = require("./config/db");
const { origenesPermitidos } = require("./config/cors");

const app = express();
// Express 5 usa por defecto el analizador "simple" (sin objetos anidados): ?a[b]=1 ya no llega como objeto. Se conserva el de Express 4
// porque las validaciones rechazan esos valores con 400 en vez de ignorarlos.
app.set("query parser", "extended");

app.disable("x-powered-by");

// Detras de nginx (u otro proxy) la IP real del cliente viene en X-Forwarded-For. TRUST_PROXY = numero de proxies
// de confianza delante de la app (normalmente 1). Sin esto, el limite de intentos de login vera siempre la IP del
// proxy y todos los usuarios compartirian el mismo cupo. Si no hay proxy, dejarlo sin definir.
if (process.env.TRUST_PROXY) {
  const saltos = Number(process.env.TRUST_PROXY);
  app.set("trust proxy", Number.isInteger(saltos) && saltos >= 0 ? saltos : process.env.TRUST_PROXY);
}

// Id de cada peticion (X-Request-Id) y, con LOG_PETICIONES=true, una linea de log por peticion. Va primero para cubrir todo lo demas.
app.use(registroPeticiones);
app.use(helmet());
// credentials: la sesion del navegador viaja en una cookie; en desarrollo (frontend y API en puertos distintos) hace falta permitirla.
app.use(cors({ origin: origenesPermitidos(), credentials: true }));
app.use(express.json());
// Express 5 deja req.body sin definir cuando la peticion no trae cuerpo (Express 4 lo dejaba en {}): los controladores lo desestructuran,
// asi que una peticion vacia daba 500 en vez del 400 de siempre.
app.use((req, res, next) => {
  if (req.body === undefined) req.body = {};
  next();
});
app.use("/api", protegerContraCsrf);
app.use("/api", validarEntrada);

// Salud real: ademas de responder, comprueba que la base de datos conteste (SELECT 1, con limite de 3 s).
// Antes devolvia siempre "ok", incluso con MySQL caido.
app.get("/api/salud", async (req, res) => {
  const sistema = "SZ SAEL - Gestion de Clientes y Expedientes";
  let temporizador;
  try {
    await Promise.race([
      pool.query("SELECT 1"),
      new Promise((_, rechazar) => { temporizador = setTimeout(() => rechazar(new Error("tiempo agotado")), 3000); }),
    ]);
    return res.json({ estado: "ok", bd: "ok", sistema });
  } catch (err) {
    log.error("Salud: la base de datos no responde", err);
    return res.status(503).json({ estado: "error", bd: "sin conexion", sistema });
  } finally {
    clearTimeout(temporizador);
  }
});

app.use("/api/auth", authRoutes);
app.use("/api/clientes", clientesRoutes);
app.use("/api/expedientes", expedientesRoutes);
app.use("/api/documentos", documentosRoutes);
app.use("/api/vencimientos", vencimientosRoutes);
app.use("/api/alertas", alertasRoutes);
app.use("/api/cronograma", cronogramaRoutes);
app.use("/api/usuarios", usuariosRoutes);
app.use("/api/bitacora", bitacoraRoutes);

app.use((req, res) => {
  res.status(404).json({ mensaje: "Recurso no encontrado" });
});

// Red de seguridad: cualquier error no controlado en una ruta termina aqui en vez de tumbar el proceso.
// Un error del cliente (JSON malformado, cuerpo demasiado grande...) responde 4xx, nunca 500.
// El 500 queda para fallos reales y no devuelve detalles internos.
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ mensaje: "JSON invalido" });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ mensaje: "La peticion es demasiado grande" });
  }
  if (Number.isInteger(err.status) && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ mensaje: "Peticion invalida" });
  }
  log.error("Error no controlado", err);
  res.status(500).json({ mensaje: "Error interno del servidor" });
});

module.exports = app;
