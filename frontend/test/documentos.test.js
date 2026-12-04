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

// ---------- Archivos ----------
const conArchivo = {
  ...rutas,
  "GET /expedientes/7/documentos": [
    {
      id_documento: 1,
      nombre_archivo: "balance.pdf",
      tipo_documento: "Declaracion",
      fecha_subida: "2026-11-10T10:00:00Z",
      tamano_bytes: 2048,
    },
    {
      id_documento: 2,
      nombre_archivo: "solo_referencia.pdf",
      tipo_documento: "Otro",
      fecha_subida: "2026-11-11T10:00:00Z",
      tamano_bytes: null,
    },
  ],
};

async function abrirExpediente(extra = {}) {
  const p = await abrirPagina("pages/documentos.html", { rol: "Contador", rutas: { ...conArchivo, ...extra } });
  await esperarHasta(() => p.document.querySelectorAll("#select-cliente option").length === 2);
  const select = p.document.getElementById("select-cliente");
  select.value = "1";
  select.dispatchEvent(new p.window.Event("change"));
  await esperarHasta(() => filas(p.document, "tabla-expedientes").length === 1);
  filas(p.document, "tabla-expedientes")[0].click();
  await esperarHasta(() => filas(p.document, "tabla-documentos").length === 2);
  return p;
}

function elegirArchivo(p, nombre, contenido = "%PDF-1.4 prueba", tipo = "application/pdf") {
  const input = p.document.getElementById("doc_archivo");
  const archivo = new p.window.File([contenido], nombre, { type: tipo });
  Object.defineProperty(input, "files", { value: [archivo], configurable: true });
  input.dispatchEvent(new p.window.Event("change"));
  return archivo;
}
const enviarFormulario = (p) =>
  p.document.getElementById("form-documento").dispatchEvent(new p.window.Event("submit", { cancelable: true }));

test("archivos: solo los documentos con archivo guardado tienen boton Descargar", async () => {
  const p = await abrirExpediente();
  const [con, sin] = filas(p.document, "tabla-documentos");
  assert.equal(con.querySelectorAll("button").length, 1);
  assert.equal(con.querySelector("button").getAttribute("aria-label"), "Descargar balance.pdf");
  assert.equal(sin.querySelectorAll("button").length, 0);
});

test("archivos: Descargar pide el archivo a la API y lo entrega con su nombre", async () => {
  const p = await abrirExpediente({ "GET /documentos/1/archivo": { ok: true } });
  const entregados = [];
  p.window.guardarBlob = (blob, nombre) => entregados.push({ nombre, tamano: blob.size });
  filas(p.document, "tabla-documentos")[0].querySelector("button").click();
  await esperarHasta(() => entregados.length === 1);
  assert.equal(entregados[0].nombre, "balance.pdf");
  assert.ok(p.llamadas.some((l) => l.metodo === "GET" && l.ruta === "/documentos/1/archivo"));
});

test("archivos: si la descarga falla se avisa con el motivo de la API", async () => {
  const p = await abrirExpediente({
    "GET /documentos/1/archivo": { __status: 404, cuerpo: { mensaje: "El archivo ya no esta en el almacenamiento" } },
  });
  p.window.guardarBlob = () => assert.fail("no debe entregar nada");
  filas(p.document, "tabla-documentos")[0].querySelector("button").click();
  await esperarHasta(() => /ya no esta en el almacenamiento/.test(p.document.body.textContent));
});

test("archivos: al elegir un archivo se sube como cuerpo binario, sin pedir la ruta", async () => {
  const p = await abrirExpediente({ "POST /expedientes/7/archivos": { id_documento: 9, tamano_bytes: 15, antivirus: "limpio" } });
  p.document.getElementById("btn-nuevo-documento").click();
  const archivo = elegirArchivo(p, "declaracion 2026.pdf");
  assert.equal(p.document.getElementById("doc_nombre").value, "declaracion 2026.pdf", "toma el nombre del archivo");
  assert.equal(p.document.getElementById("ruta-opcional").hidden, false);
  enviarFormulario(p);
  await esperarHasta(() => p.llamadas.some((l) => l.metodo === "POST"));
  const post = p.llamadas.find((l) => l.metodo === "POST");
  assert.equal(post.ruta, "/expedientes/7/archivos?nombre=declaracion%202026.pdf&tipo_documento=Declaracion");
  assert.equal(post.body, archivo, "el cuerpo es el archivo, no JSON");
  assert.equal(post.headers["Content-Type"], "application/pdf");
  assert.equal(post.headers["X-Cliente"], "web");
  await esperarHasta(() => !p.document.getElementById("modal-bg-documento").classList.contains("open"));
});

test("archivos: un rechazo de la API (por ejemplo el antivirus) se muestra en el formulario y no se cierra", async () => {
  const p = await abrirExpediente({
    "POST /expedientes/7/archivos": { __status: 422, cuerpo: { mensaje: "El antivirus detecto una amenaza en el archivo; no se guardo." } },
  });
  p.document.getElementById("btn-nuevo-documento").click();
  elegirArchivo(p, "malo.pdf");
  enviarFormulario(p);
  await esperarHasta(() => /antivirus/.test(p.document.getElementById("error-documento").textContent));
  assert.ok(p.document.getElementById("modal-bg-documento").classList.contains("open"));
});

test("archivos: sin archivo se sigue registrando solo la referencia, y la ruta es obligatoria", async () => {
  const p = await abrirExpediente({ "POST /expedientes/7/documentos": { id_documento: 10 } });
  p.document.getElementById("btn-nuevo-documento").click();
  p.document.getElementById("doc_nombre").value = "acta.pdf";
  enviarFormulario(p);
  assert.match(p.document.getElementById("error-campo-doc_ruta").textContent, /ruta o seleccione un archivo/);
  assert.ok(!p.llamadas.some((l) => l.metodo === "POST"));
  p.document.getElementById("doc_ruta").value = "/expedientes/acta.pdf";
  enviarFormulario(p);
  await esperarHasta(() => p.llamadas.some((l) => l.metodo === "POST"));
  assert.deepEqual(p.llamadas.find((l) => l.metodo === "POST").body, {
    nombre_archivo: "acta.pdf",
    tipo_documento: "Declaracion",
    ruta_archivo: "/expedientes/acta.pdf",
  });
});

test("documentos: los expedientes del cliente se paginan y el expediente abierto se conserva al pasar de pagina", async () => {
  const expedientes = Array.from({ length: 12 }, (_, i) => ({
    id_expediente: i + 1,
    nombre: `Expediente ${String(i + 1).padStart(2, "0")}`,
    estado: "Abierto",
  }));
  const p = await abrirPagina("pages/documentos.html", {
    rol: "Contador",
    rutas: {
      ...conArchivo,
      "GET /clientes/1/expedientes": expedientes,
      "GET /expedientes/1/documentos": conArchivo["GET /expedientes/7/documentos"],
    },
  });
  await esperarHasta(() => p.document.querySelectorAll("#select-cliente option").length === 2);
  const select = p.document.getElementById("select-cliente");
  select.value = "1";
  select.dispatchEvent(new p.window.Event("change"));
  await esperarHasta(() => filas(p.document, "tabla-expedientes").length === 10);
  assert.equal(p.document.getElementById("paginador-expedientes-limite-resumen").textContent, "Mostrando 1–10 de 12 expedientes");
  filas(p.document, "tabla-expedientes")[0].click(); // abre el Expediente 01
  await esperarHasta(() => filas(p.document, "tabla-documentos").length === 2);

  p.document.querySelector("#paginador-expedientes [data-paginador=siguiente]").click();
  await esperarHasta(() => filas(p.document, "tabla-expedientes").length === 2);
  assert.ok(p.llamadas.some((l) => l.ruta === "/clientes/1/expedientes?pagina=2&limite=10"));
  assert.equal(filas(p.document, "tabla-documentos").length, 2, "los documentos del expediente abierto siguen a la vista");
  assert.match(p.document.getElementById("titulo-documentos").textContent, /Expediente 01/);
});
