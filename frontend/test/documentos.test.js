const test = require("node:test");
const assert = require("node:assert/strict");
const { abrirPagina, esperarHasta, filas } = require("./helpers");

const NOMBRE_EXP = `Balance "Anual" 2026 de O'Hara`;
const rutas = {
  "GET /clientes": [{ id_cliente: 1, razon_social_nombres: "Juan Perez", numero_documento: "75490717", estado: "Activo" }],
  "GET /clientes/1/expedientes": [{ id_expediente: 7, nombre: NOMBRE_EXP, estado: "Abierto" }],
  "GET /expedientes/7/documentos": [
    {
      id_documento: 1,
      nombre_archivo: "<img src=x onerror=alert(1)>.pdf",
      tipo_documento: "Declaracion",
      fecha_subida: "2026-11-10T10:00:00Z",
    },
  ],
};

async function elegirCliente(rol) {
  const p = await abrirPagina("pages/documentos.html", { rol, rutas });
  await esperarHasta(() => p.document.querySelectorAll("#select-cliente option").length === 2);
  const select = p.document.getElementById("select-cliente");
  select.value = "1";
  select.dispatchEvent(new p.window.Event("change"));
  await esperarHasta(() => filas(p.document, "tabla-expedientes").length === 1);
  return p;
}

test("documentos: un expediente con comillas/apostrofes se puede abrir y muestra sus documentos", async () => {
  const p = await elegirCliente("Contador");
  const fila = filas(p.document, "tabla-expedientes")[0];
  assert.equal(fila.children[0].textContent, NOMBRE_EXP);
  fila.click();
  await esperarHasta(() => filas(p.document, "tabla-documentos").length === 1);
  assert.equal(p.document.getElementById("titulo-documentos").textContent, `Documentos — ${NOMBRE_EXP}`);
});

test("documentos: el nombre de archivo con HTML se muestra como texto", async () => {
  const p = await elegirCliente("Contador");
  filas(p.document, "tabla-expedientes")[0].click();
  await esperarHasta(() => filas(p.document, "tabla-documentos").length === 1);
  const celda = filas(p.document, "tabla-documentos")[0].children[0];
  assert.equal(celda.querySelector("img"), null);
  assert.equal(celda.textContent, "<img src=x onerror=alert(1)>.pdf");
});

test("documentos: el Asistente no ve los botones de crear expediente ni registrar documento", async () => {
  const p = await elegirCliente("Asistente");
  assert.equal(p.document.getElementById("btn-nuevo-expediente").style.display, "none");
  assert.equal(p.document.getElementById("btn-nuevo-documento").style.display, "none");
});

test("documentos: el Contador si los ve", async () => {
  const p = await elegirCliente("Contador");
  assert.notEqual(p.document.getElementById("btn-nuevo-expediente").style.display, "none");
  assert.notEqual(p.document.getElementById("btn-nuevo-documento").style.display, "none");
});
