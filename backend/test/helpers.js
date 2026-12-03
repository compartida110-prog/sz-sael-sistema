const http = require("node:http");

// Las pruebas NUNCA deben llegar a una base de datos real. Antes, acciones que no simulaban el pool
// (por ejemplo registrarAccion, que escribe en la bitacora despues de responder) abrian una conexion real
// con las credenciales del .env y dejaban filas de prueba en la base de desarrollo, ademas de colgar el proceso.
// Estos valores por defecto se aplican al cargar este archivo; cada prueba los reemplaza con t.mock.method.
const pool = require("../src/config/db");
pool.query = async () => [[]];
pool.getConnection = async () => {
  throw new Error("La prueba no simulo pool.getConnection (las pruebas no usan base de datos real)");
};

// Arranca la app de Express en un puerto libre del sistema, para poder
// hacerle peticiones HTTP reales desde los tests de integracion.
function iniciarServidor(app) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(app);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      // Cierra tambien las conexiones keep-alive abiertas por fetch; sin esto el proceso de pruebas
      // puede terminar con un "Assertion failed ... UV_HANDLE_CLOSING" en Windows.
      const cerrar = server.close.bind(server);
      server.close = (...args) => {
        server.closeAllConnections();
        return cerrar(...args);
      };
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
    server.on("error", reject);
  });
}

module.exports = { iniciarServidor };
