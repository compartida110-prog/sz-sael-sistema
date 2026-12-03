const mysql = require("mysql2/promise");
require("dotenv").config();

const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: process.env.DB_PORT || 3306,
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "sz_sael_gestion",
  waitForConnections: true,
  // Las columnas DATE se devuelven como texto "YYYY-MM-DD". Con el valor por defecto (objeto Date)
  // el JSON salia como "2026-12-10T00:00:00.000Z" y, segun la zona horaria del servidor, podia mostrar un dia menos.
  dateStrings: ["DATE"],
  connectionLimit: 10,
});

module.exports = pool;
