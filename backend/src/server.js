const app = require("./app"); // app.js carga el .env
const { validarConfiguracion } = require("./config/validarConfiguracion");

// Un error que nadie atrapo deja al proceso en un estado desconocido: se registra y se termina con codigo 1
// para que PM2 (o el gestor que se use) lo reinicie limpio. Antes se registraba y el servidor seguia corriendo.
process.on("unhandledRejection", (reason) => {
  console.error("Promesa rechazada sin manejar:", reason);
  process.exit(1);
});

process.on("uncaughtException", (err) => {
  console.error("Excepcion no capturada:", err);
  process.exit(1);
});

const errores = validarConfiguracion();
if (errores.length > 0) {
  console.error("No se puede iniciar: la configuracion (.env) tiene problemas:");
  errores.forEach((e) => console.error(`  - ${e}`));
  process.exit(1);
}

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`Servidor SZ SAEL escuchando en el puerto ${PORT}`);
});
