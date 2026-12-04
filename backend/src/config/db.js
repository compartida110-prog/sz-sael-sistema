const mysql = require("mysql2/promise");
require("dotenv").config({ quiet: true }); // dotenv 17+ imprime un aviso en cada carga si no se silencia

const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: process.env.DB_PORT || 3306,
  // Sin valores por defecto para usuario, clave ni base: antes caia a root sin clave si faltaba el .env.
  // server.js (y crear-usuario) comprueban que existan antes de usar el pool (config/validarConfiguracion.js).
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  // Las columnas DATE se devuelven como texto "YYYY-MM-DD". Con el valor por defecto (objeto Date)
  // el JSON salia como "2026-12-10T00:00:00.000Z" y, segun la zona horaria del servidor, podia mostrar un dia menos.
  dateStrings: ["DATE"],
  connectionLimit: 10,
});

module.exports = pool;
