require("dotenv").config();
const express = require("express");
const cors = require("cors");

const authRoutes = require("./routes/authRoutes");
const clientesRoutes = require("./routes/clientesRoutes");
const expedientesRoutes = require("./routes/expedientesRoutes");
const vencimientosRoutes = require("./routes/vencimientosRoutes");
const alertasRoutes = require("./routes/alertasRoutes");

const app = express();

app.use(cors());
app.use(express.json());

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

// Red de seguridad: cualquier error no controlado en una ruta (incluido JSON malformado
// en el body, capturado por express.json) termina aqui en vez de tumbar el proceso.
app.use((err, req, res, next) => {
  console.error("Error no controlado:", err);
  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({ mensaje: "Error interno del servidor" });
});

process.on("unhandledRejection", (reason) => {
  console.error("Promesa rechazada sin manejar:", reason);
});

process.on("uncaughtException", (err) => {
  console.error("Excepcion no capturada:", err);
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`Servidor SZ SAEL escuchando en el puerto ${PORT}`);
});
