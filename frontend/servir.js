// Servidor estatico minimo, SOLO para probar el frontend en la propia PC (sin nginx ni dependencias).
// Uso:  cd frontend && npm start     ->  http://localhost:5500
// En un servidor real se publica la carpeta con nginx (ver docs/Guia_de_Despliegue.md, seccion 4).
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const PUERTO = Number(process.env.PORT_FRONTEND) || 5500;
const RAIZ = __dirname;
const TIPOS = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

http
  .createServer((req, res) => {
    let ruta = decodeURIComponent(req.url.split("?")[0]);
    if (ruta.endsWith("/")) ruta += "index.html";
    const archivo = path.join(RAIZ, ruta);
    if (!archivo.startsWith(RAIZ + path.sep)) {
      res.writeHead(403);
      return res.end("Prohibido");
    }
    fs.readFile(archivo, (err, datos) => {
      if (err) {
        // Pagina 404 con el mismo diseno del sistema (en nginx: error_page 404 /404.html; ver la guia de despliegue)
        return fs.readFile(path.join(RAIZ, "404.html"), (e404, pagina) => {
          res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
          res.end(e404 ? "No encontrado" : pagina);
        });
      }
      res.writeHead(200, { "Content-Type": TIPOS[path.extname(archivo)] || "application/octet-stream" });
      res.end(datos);
    });
  })
  .listen(PUERTO, () => console.log(`Frontend en http://localhost:${PUERTO}`));
