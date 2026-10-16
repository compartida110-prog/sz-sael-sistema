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

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`Servidor SZ SAEL escuchando en el puerto ${PORT}`);
});
