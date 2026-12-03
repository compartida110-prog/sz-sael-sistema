// Origenes del frontend que pueden llamar a la API desde el navegador (CORS).
// CORS_ORIGIN: lista separada por comas, por ejemplo "https://sistema.mi-dominio.com,http://localhost:5500".
// Por defecto solo el frontend local en el puerto 8080. Nunca se permite "*" (aunque venga en la variable).
// Con nginx sirviendo el frontend y /api en el mismo dominio no hace falta CORS: el navegador no lo usa.
const ORIGENES_POR_DEFECTO = ["http://localhost:8080", "http://127.0.0.1:8080"];

function origenesPermitidos(env = process.env) {
  const lista = String(env.CORS_ORIGIN || "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s && s !== "*");
  return lista.length > 0 ? lista : ORIGENES_POR_DEFECTO;
}

module.exports = { origenesPermitidos, ORIGENES_POR_DEFECTO };
