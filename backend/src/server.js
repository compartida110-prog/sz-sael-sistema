const app = require("./app"); // app.js carga el .env
const { validarConfiguracion } = require("./config/validarConfiguracion");
const log = require("./utils/log");
const { migracionesPendientes, avisoDeMigraciones } = require("./utils/migraciones");

// Un error que nadie atrapo deja al proceso en un estado desconocido: se registra y se termina con codigo 1
// para que PM2 (o el gestor que se use) lo reinicie limpio. Antes se registraba y el servidor seguia corriendo.
process.on("unhandledRejection", (reason) => {
  log.error("Promesa rechazada sin manejar", reason);
  process.exit(1);
});

process.on("uncaughtException", (err) => {
  log.error("Excepcion no capturada", err);
  process.exit(1);
});

const errores = validarConfiguracion();
if (errores.length > 0) {
  console.error("No se puede iniciar: la configuracion (.env) tiene problemas:");
  errores.forEach((e) => console.error(`  - ${e}`));
  process.exit(1);
}

// Antes de abrir el puerto se mira (solo lectura, con el usuario de la API) si faltan migraciones de la base: una columna que falta
// hace fallar el login o la bitacora recien cuando alguien los usa. Por defecto solo avisa; con EXIGIR_MIGRACIONES=true no arranca.
// La comprobacion tiene un plazo (si la base no responde, el arranque no se queda esperando) y nunca impide arrancar por si sola.
const PLAZO_MIGRACIONES_MS = 5000;

async function comprobarMigraciones() {
  const pool = require("./config/db");
  let temporizador;
  const plazo = new Promise((resolve) => {
    temporizador = setTimeout(() => resolve({ estado: "desconocido", pendientes: [], motivo: "la base no respondio a tiempo" }), PLAZO_MIGRACIONES_MS);
  });
  try {
    return await Promise.race([migracionesPendientes(pool), plazo]);
  } finally {
    clearTimeout(temporizador);
  }
}

async function iniciar() {
  const migraciones = await comprobarMigraciones();
  const aviso = avisoDeMigraciones(migraciones);
  if (aviso) log.warn(`Aviso: ${aviso}`);
  const falta = migraciones.estado === "pendientes" || migraciones.estado === "sin_registro";
  if (falta && process.env.EXIGIR_MIGRACIONES === "true") {
    log.error("No se puede iniciar: EXIGIR_MIGRACIONES=true y la base no esta al dia.");
    process.exit(1);
  }

  const PORT = process.env.PORT || 4000;
  app.listen(PORT, () => {
    log.info(`Servidor SZ SAEL escuchando en el puerto ${PORT}`);
  });
}

iniciar();
