// Aplica las migraciones de la base de datos que todavia no se hayan aplicado (docs/migraciones/NNN_*.sql), en orden,
// y las anota en la tabla migraciones_aplicadas.
// Uso:
//   npm run migrar                  aplica las pendientes
//   npm run migrar -- --estado      muestra cuales estan aplicadas y cuales faltan (no cambia nada, salvo crear el registro)
//   npm run migrar -- --simular     lo mismo que --estado, pero termina con codigo 2 si hay pendientes (util en scripts)
// Las migraciones cambian la estructura (ALTER, CREATE, DROP INDEX), y el usuario de la API solo tiene SELECT/INSERT/UPDATE/DELETE
// (ver docs/Guia_de_Despliegue.md). Para migrar se usa otro usuario con esos permisos, por ejemplo:
//   MIGRAR_DB_USER=root MIGRAR_DB_PASSWORD=... npm run migrar
// Sin esas variables se usan DB_USER y DB_PASSWORD del .env.
// Hacer un respaldo de la base antes de migrar una base con datos reales.
const mysql = require("mysql2/promise");
require("dotenv").config({ quiet: true }); // dotenv 17+ imprime un aviso en cada carga si no se silencia
const { validarConfiguracion } = require("../src/config/validarConfiguracion");
const { estadoDeMigraciones, aplicarMigraciones } = require("../src/utils/migraciones");

async function main() {
  // Solo usa la base de datos: no exige JWT_SECRET.
  const errores = validarConfiguracion(process.env, { exigirJwt: false });
  if (errores.length > 0) {
    console.error("Configuracion (.env) incompleta:");
    errores.forEach((e) => console.error(`  - ${e}`));
    process.exitCode = 1;
    return;
  }
  const soloEstado = process.argv.includes("--estado");
  const simular = process.argv.includes("--simular");

  const conexion = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    port: process.env.DB_PORT || 3306,
    user: process.env.MIGRAR_DB_USER || process.env.DB_USER,
    password: process.env.MIGRAR_DB_USER ? process.env.MIGRAR_DB_PASSWORD : process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    multipleStatements: true, // cada archivo trae varias sentencias
  });
  try {
    if (soloEstado || simular) {
      const estado = await estadoDeMigraciones(conexion);
      estado.forEach((e) => console.log(`${e.aplicada ? "aplicada " : "PENDIENTE"}  ${e.nombre}${e.modificada ? "  (el archivo cambio despues de aplicarse)" : ""}`));
      const faltan = estado.filter((e) => !e.aplicada).length;
      console.log(faltan === 0 ? "La base esta al dia." : `Faltan ${faltan} migracion(es). Ejecute: npm run migrar`);
      if (simular && faltan > 0) process.exitCode = 2;
      return;
    }
    const { aplicadas } = await aplicarMigraciones(conexion, { aviso: (m) => console.log(m) });
    console.log(aplicadas.length === 0 ? "La base ya estaba al dia." : `Listo: se aplicaron ${aplicadas.length} migracion(es).`);
  } catch (err) {
    console.error(err.message);
    if (err.code === "ER_TABLEACCESS_DENIED_ERROR" || err.code === "ER_DBACCESS_DENIED_ERROR" || err.code === "ER_SPECIFIC_ACCESS_DENIED_ERROR") {
      console.error("El usuario de MySQL no tiene permiso para cambiar la estructura. Use MIGRAR_DB_USER y MIGRAR_DB_PASSWORD con un usuario que pueda hacerlo.");
    }
    process.exitCode = 1;
  } finally {
    await conexion.end();
  }
}

main();
