const test = require("node:test");
const assert = require("node:assert/strict");
const { abrirPagina } = require("./helpers");

// Regresion: "Salir" y el vencimiento de sesion llevaban a /pages/index.html (404),
// porque la pantalla de ingreso esta en la raiz del frontend, no en /pages/.
test("la ruta de ingreso sube un nivel desde /pages/ y no cambia desde la raiz", async () => {
  const p = await abrirPagina("pages/clientes.html", { rol: "Administrador" });
  const { rutaDeIngreso } = p.window;
  assert.equal(rutaDeIngreso("/pages/clientes.html"), "../index.html");
  assert.equal(rutaDeIngreso("/sistema/pages/reportes.html"), "../index.html");
  assert.equal(rutaDeIngreso("/index.html"), "index.html");
  assert.equal(rutaDeIngreso("/"), "index.html");
});
