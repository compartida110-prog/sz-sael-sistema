const http = require("node:http");

// Arranca la app de Express en un puerto libre del sistema, para poder
// hacerle peticiones HTTP reales desde los tests de integracion.
function iniciarServidor(app) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(app);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
    server.on("error", reject);
  });
}

module.exports = { iniciarServidor };
