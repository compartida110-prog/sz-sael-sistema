require("dotenv").config();
const express = require("express");
const cors = require("cors");

const authRoutes = require("./routes/authRoutes");
const clientesRoutes = require("./routes/clientesRoutes");
const expedientesRoutes = require("./routes/expedientesRoutes");
const vencimientosRoutes = require("./routes/vencimientosRoutes");
const alertasRoutes = require("./routes/alertasRoutes");
const { validarEntrada } = require("./middleware/validarEntrada");

const app = express();

app.use(cors());
app.use(express.json());
app.use("/api", validarEntrada);

app.get("/api/salud", (req, res) => {
  res.json({ estado: "ok", sistema: "SZ SAEL - Gestion de Clientes y Expedientes" });
});

app.use("/api/auth", authRoutes);
app.use("/api/clientes", clientesRoutes);
app.use("/api/expedientes", expedientesRoutes);
app.use("/api/vencimientos", vencimientosRoutes);
app.use("/api/alertas", alertasRoutes);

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
  console.error("Error no controlado:", err);
  res.status(500).json({ mensaje: "Error interno del servidor" });
});

module.exports = app;
