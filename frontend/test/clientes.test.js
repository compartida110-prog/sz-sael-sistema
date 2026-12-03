const test = require("node:test");
const assert = require("node:assert/strict");
const { abrirPagina, esperarHasta, filas, botonesCon } = require("./helpers");

const NOMBRE_RARO = `Merceria "La O'Brien" <b>SAC</b>`;
const clientes = [
  {
    id_cliente: 1,
    tipo_cliente: "Juridica",
    razon_social_nombres: NOMBRE_RARO,
    numero_documento: "20602219250",
    estado: "Activo",
    telefono: "999",
    correo: "a@b.com",
  },
  { id_cliente: 2, tipo_cliente: "Natural", razon_social_nombres: "Juan Perez", numero_documento: "75490717", estado: "Inactivo" },
];

async function cargar(rol, extra = {}) {
  const p = await abrirPagina("pages/clientes.html", { rol, rutas: { "GET /clientes": clientes, ...extra } });
  await esperarHasta(() => filas(p.document, "tabla-clientes").length === 2);
  return p;
}

test("clientes: los datos con comillas y HTML se muestran como texto, no como codigo", async () => {
  const { document } = await cargar("Administrador");
  const celda = filas(document, "tabla-clientes")[0].children[0];
  assert.equal(celda.textContent, NOMBRE_RARO);
  assert.equal(celda.querySelector("b"), null, "no debe crearse un elemento <b> a partir del nombre");
});

test("clientes: 'Editar' funciona aunque el nombre tenga comillas y apostrofes", async () => {
  const { document } = await cargar("Administrador");
  botonesCon(document, "Editar")[0].click();
  assert.ok(document.getElementById("modal-bg").classList.contains("open"));
  assert.equal(document.getElementById("razon_social_nombres").value, NOMBRE_RARO);
  assert.equal(document.getElementById("numero_documento").disabled, true);
});

test("clientes: el Administrador puede crear, editar y dar de baja", async () => {
  const { document } = await cargar("Administrador");
  assert.notEqual(document.getElementById("btn-nuevo-cliente").style.display, "none");
  assert.equal(botonesCon(document, "Editar").length, 2);
  assert.equal(botonesCon(document, "Dar de baja").length, 1); // solo el cliente activo
});

test("clientes: el Contador puede crear y editar, pero no dar de baja", async () => {
  const { document } = await cargar("Contador");
  assert.notEqual(document.getElementById("btn-nuevo-cliente").style.display, "none");
  assert.equal(botonesCon(document, "Editar").length, 2);
  assert.equal(botonesCon(document, "Dar de baja").length, 0);
});

test("clientes: el Asistente solo consulta (sin botones de escritura)", async () => {
  const { document } = await cargar("Asistente");
  assert.equal(document.getElementById("btn-nuevo-cliente").style.display, "none");
  assert.equal(botonesCon(document, "Editar").length, 0);
  assert.equal(botonesCon(document, "Dar de baja").length, 0);
});

test("clientes: dar de baja pide confirmacion y llama a DELETE", async () => {
  const p = await cargar("Administrador", { "DELETE /clientes/1": { mensaje: "ok" } });
  botonesCon(p.document, "Dar de baja")[0].click();
  // ya no se usa el confirm() del navegador: se abre un dialogo propio y la baja espera a que se acepte
  await esperarHasta(() => p.document.getElementById("dialogo-confirmar")?.classList.contains("open"));
  assert.equal(p.confirmaciones.length, 0);
  assert.ok(!p.llamadas.some((l) => l.metodo === "DELETE"), "no se da de baja antes de confirmar");
  p.document.getElementById("dialogo-confirmar-ok").click();
  await esperarHasta(() => p.llamadas.some((l) => l.metodo === "DELETE"));
  assert.ok(p.llamadas.some((l) => l.metodo === "DELETE" && l.ruta === "/clientes/1"));
});

test("clientes: si la API rechaza el alta (400) el mensaje se muestra en el formulario", async () => {
  const p = await cargar("Administrador", {
    "POST /clientes": { __status: 400, cuerpo: { mensaje: "El DNI debe tener 8 digitos" } },
  });
  p.document.getElementById("btn-nuevo-cliente").click();
  p.document.getElementById("razon_social_nombres").value = "Prueba";
  p.document.getElementById("numero_documento").value = "12345678";
  p.document.getElementById("form-cliente").dispatchEvent(new p.window.Event("submit", { cancelable: true }));
  await esperarHasta(() => p.document.getElementById("error-cliente").textContent !== "");
  assert.equal(p.document.getElementById("error-cliente").textContent, "El DNI debe tener 8 digitos");
});

test("clientes: al buscar o recargar la tabla reemplaza las filas (no las acumula)", async () => {
  // Regresion: las filas se agregan con insertAdjacentHTML sobre <table>, y el navegador crea un
  // <tbody> por cada una. Antes la limpieza no las encontraba y cada busqueda duplicaba resultados.
  let respuestas = clientes;
  const p = await abrirPagina("pages/clientes.html", { rol: "Administrador", rutas: { "GET /clientes": () => respuestas } });
  await esperarHasta(() => filas(p.document, "tabla-clientes").length === 2);
  respuestas = [clientes[1]];
  const buscar = p.document.getElementById("buscar");
  buscar.value = "Juan";
  buscar.dispatchEvent(new p.window.Event("input", { bubbles: true }));
  await esperarHasta(() => filas(p.document, "tabla-clientes").length === 1);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(filas(p.document, "tabla-clientes").length, 1, "debe quedar solo el resultado de la busqueda");
  assert.match(filas(p.document, "tabla-clientes")[0].textContent, /Juan Perez/);
});
