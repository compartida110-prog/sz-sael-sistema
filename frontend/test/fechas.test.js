// formatearFecha (js/ui.js): fechas legibles en espanol sin correrse por la zona horaria del equipo.
const test = require("node:test");
const assert = require("node:assert/strict");
const { abrirPagina } = require("./helpers");

test("formatearFecha: muestra el dia calendario tal cual llega de la API", async () => {
  const { window } = await abrirPagina("index.html");
  assert.match(window.formatearFecha("2026-12-12"), /^12 dic\.? 2026$/);
  assert.match(window.formatearFecha("2027-01-07"), /^7 ene\.? 2027$/);
  // una marca ISO de medianoche UTC no debe retroceder un dia
  assert.match(window.formatearFecha("2026-12-01T00:00:00.000Z"), /^1 dic\.? 2026$/);
});

test("formatearFecha: vacio y valores que no son fecha no rompen la pantalla", async () => {
  const { window } = await abrirPagina("index.html");
  assert.equal(window.formatearFecha(null), "");
  assert.equal(window.formatearFecha(undefined), "");
  assert.equal(window.formatearFecha(""), "");
  assert.equal(window.formatearFecha("sin fecha"), "sin fecha");
});

test("las tablas muestran las fechas formateadas", async () => {
  const p = await abrirPagina("pages/vencimientos.html", {
    rol: "Administrador",
    rutas: {
      "GET /vencimientos": [
        { id_vencimiento: 1, razon_social_nombres: "A", tipo_obligacion: "X", fecha_vencimiento: "2026-12-12", estado: "Pendiente" },
      ],
      "GET /clientes": [],
    },
  });
  const { esperarHasta, filas } = require("./helpers");
  await esperarHasta(() => filas(p.document, "tabla-vencimientos").length === 1);
  assert.match(filas(p.document, "tabla-vencimientos")[0].children[2].textContent, /^12 dic\.? 2026$/);
});
