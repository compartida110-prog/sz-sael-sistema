const app = require("./app");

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
