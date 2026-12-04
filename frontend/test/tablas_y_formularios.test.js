// Orden de las tablas, exportacion a CSV, reactivar clientes, confirmacion propia y errores por campo.
const test = require("node:test");
const assert = require("node:assert/strict");
const { abrirPagina, esperarHasta, filas, botonesCon } = require("./helpers");

// Fecha "YYYY-MM-DD" a N dias de hoy (calendario local, igual que el frontend).
function enDias(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Llegan en el orden por urgencia que entrega el servidor (orden=urgencia): vencido mas atrasado, pendiente mas cercano, cumplido.
const vencimientos = [
  { id_vencimiento: 5, razon_social_nombres: "Delta SAC", tipo_obligacion: "Renta", fecha_vencimiento: enDias(-30), estado: "Vencido" },
  { id_vencimiento: 3, razon_social_nombres: "Alfa SAC", tipo_obligacion: "Renta", fecha_vencimiento: enDias(-4), estado: "Vencido" },
  { id_vencimiento: 2, razon_social_nombres: "Beta SAC", tipo_obligacion: "PLAME", fecha_vencimiento: enDias(2), estado: "Pendiente" },
  { id_vencimiento: 1, razon_social_nombres: "Zeta SAC", tipo_obligacion: "IGV", fecha_vencimiento: enDias(10), estado: "Pendiente" },
  { id_vencimiento: 4, razon_social_nombres: "Gama SAC", tipo_obligacion: "IGV", fecha_vencimiento: enDias(-20), estado: "Cumplido" },
];
const rutasVenc = { "GET /vencimientos": vencimientos, "GET /clientes": [] };

const nombres = (p, tabla = "tabla-vencimientos") => filas(p.document, tabla).map((f) => f.children[0].textContent);

async function abrirCalendario(rol = "Administrador") {
  const p = await abrirPagina("pages/vencimientos.html", { rol, rutas: rutasVenc });
  await esperarHasta(() => filas(p.document, "tabla-vencimientos").length === 5);
  return p;
}

function cambiar(p, id, valor) {
  const el = p.document.getElementById(id);
  el.value = valor;
  el.dispatchEvent(new p.window.Event("change", { bubbles: true }));
}

test("calendario: por defecto pide el orden por urgencia: vencido, pendiente cercano y al final lo cumplido", async () => {
  const p = await abrirCalendario();
  assert.deepEqual(nombres(p), ["Delta SAC", "Alfa SAC", "Beta SAC", "Zeta SAC", "Gama SAC"]);
  assert.equal(p.document.getElementById("orden").value, "urgencia");
  const consulta = new URLSearchParams(p.llamadas.find((l) => l.ruta.startsWith("/vencimientos?")).ruta.split("?")[1]);
  assert.equal(consulta.get("orden"), "urgencia");
  assert.equal(consulta.get("pagina"), "1");
  assert.equal(consulta.get("limite"), "25");
});

test("calendario: cada fila muestra el plazo debajo de la fecha", async () => {
  const p = await abrirCalendario();
  const plazos = filas(p.document, "tabla-vencimientos").map((f) => f.children[2].querySelector(".fecha__plazo")?.textContent ?? "");
  assert.deepEqual(plazos, ["Hace 30 días", "Hace 4 días", "Faltan 2 días", "Faltan 10 días", ""]); // lo cumplido no repite el plazo: ya lo dice el estado
});

test("calendario: la lista 'Ordenar por' y los encabezados cambian el orden y anuncian aria-sort", async () => {
  const p = await abrirCalendario();
  cambiar(p, "orden", "cliente-asc");
  await esperarHasta(() => nombres(p)[0] === "Alfa SAC");
  assert.deepEqual(nombres(p), ["Alfa SAC", "Beta SAC", "Delta SAC", "Gama SAC", "Zeta SAC"]);
  assert.ok(
    p.llamadas.some((l) => l.ruta.includes("orden=cliente-asc")),
    "el orden lo resuelve el servidor",
  );
  const thCliente = p.document.querySelector('#tabla-vencimientos th[data-orden="cliente"]');
  assert.equal(thCliente.getAttribute("aria-sort"), "ascending");
  assert.equal(p.document.querySelector('#tabla-vencimientos th[data-orden="vence"]').getAttribute("aria-sort"), "none");

  // un clic en el encabezado alterna ascendente/descendente
  thCliente.querySelector("button").click();
  await esperarHasta(() => nombres(p)[0] === "Zeta SAC");
  assert.deepEqual(nombres(p), ["Zeta SAC", "Gama SAC", "Delta SAC", "Beta SAC", "Alfa SAC"]);
  assert.equal(thCliente.getAttribute("aria-sort"), "descending");
  assert.equal(p.document.getElementById("orden").value, "cliente-desc");

  // y un clic en otra columna la ordena de forma ascendente
  p.document.querySelector('#tabla-vencimientos th[data-orden="vence"] button').click();
  await esperarHasta(() => nombres(p)[0] === "Delta SAC");
  assert.deepEqual(nombres(p), ["Delta SAC", "Gama SAC", "Alfa SAC", "Beta SAC", "Zeta SAC"]);
});

test("calendario: el filtro de plazo muestra solo lo que vence en los proximos 7 dias", async () => {
  const p = await abrirCalendario();
  cambiar(p, "f-periodo", "semana");
  await esperarHasta(() => nombres(p).length === 1);
  assert.deepEqual(nombres(p), ["Beta SAC"]);
  // el plazo viaja como rango de fechas: de hoy a dentro de 7 dias
  assert.ok(p.llamadas.some((l) => l.ruta.includes(`desde=${enDias(0)}`) && l.ruta.includes(`hasta=${enDias(7)}`)));
  cambiar(p, "f-periodo", "");
  await esperarHasta(() => nombres(p).length === 5);
});

test("calendario: sin coincidencias con el filtro de plazo se explica el motivo", async () => {
  const p = await abrirPagina("pages/vencimientos.html", {
    rol: "Administrador",
    rutas: { "GET /vencimientos": [vencimientos[1]], "GET /clientes": [] },
  });
  await esperarHasta(() => filas(p.document, "tabla-vencimientos").length === 1);
  cambiar(p, "f-periodo", "semana");
  await esperarHasta(() => /No hay vencimientos con esos filtros/.test(p.document.getElementById("estado-vencimientos").textContent));
  assert.equal(p.document.getElementById("btn-exportar").hidden, true);
});

test("calendario: en pantalla angosta cada celda lleva su etiqueta (tabla apilada)", async () => {
  const p = await abrirCalendario();
  const celdas = [...filas(p.document, "tabla-vencimientos")[0].children].map((td) => td.dataset.etiqueta);
  assert.deepEqual(celdas, ["Cliente", "Obligación", "Vence", "Estado", "Observaciones", undefined]);
});

test("exportar: descarga un CSV con lo que se ve en pantalla, en el mismo orden", async () => {
  const p = await abrirCalendario();
  const descargas = [];
  p.window.descargarArchivo = (nombre, contenido, tipo) => descargas.push({ nombre, contenido, tipo });
  assert.equal(p.document.getElementById("btn-exportar").hidden, false);
  cambiar(p, "f-periodo", "mes-siguiente"); // probablemente vacio: el boton se oculta
  cambiar(p, "f-periodo", "");
  await esperarHasta(() => nombres(p).length === 5);
  p.document.getElementById("btn-exportar").click();
  await esperarHasta(() => descargas.length === 1);
  assert.match(descargas[0].nombre, /^vencimientos-\d{4}-\d{2}-\d{2}\.csv$/);
  assert.equal(descargas[0].tipo, "text/csv;charset=utf-8");
  const lineas = descargas[0].contenido.replace(/^﻿/, "").trim().split("\r\n");
  assert.equal(lineas[0], "Cliente,Obligación,Fecha de vencimiento,Plazo,Estado,Fecha de cumplimiento,Observaciones");
  assert.equal(lineas.length, 6);
  assert.match(lineas[1], /^Delta SAC,Renta,\d{4}-\d{2}-\d{2},Hace 30 días,Vencido,,$/);
});

test("exportar: el CSV empieza con BOM, escapa comillas y comas, y neutraliza formulas de Excel", async () => {
  const p = await abrirCalendario();
  const csv = p.window.construirCsv(
    [
      { titulo: "A", valor: (f) => f.a },
      { titulo: "B", valor: (f) => f.b },
    ],
    [
      { a: 'Dice "hola", amigo', b: '=HYPERLINK("http://x")' },
      { a: "+51 999", b: "línea1\nlínea2" },
      { a: null, b: "-5" },
    ],
  );
  assert.equal(csv.charCodeAt(0), 0xfeff, "BOM para que Excel respete las tildes");
  const cuerpo = csv.slice(1);
  assert.ok(cuerpo.startsWith("A,B\r\n"));
  assert.ok(cuerpo.includes('"Dice ""hola"", amigo"'));
  assert.ok(cuerpo.includes(`"'=HYPERLINK(""http://x"")"`), "una formula se vuelve texto con un apostrofo");
  assert.ok(cuerpo.includes("'+51 999"));
  assert.ok(cuerpo.includes('"línea1\nlínea2"'));
  assert.ok(cuerpo.includes(",'-5"));
});

test("clientes: se pueden ordenar por nombre y exportar", async () => {
  const lista = [
    { id_cliente: 1, tipo_cliente: "Juridica", razon_social_nombres: "Zeta SAC", numero_documento: "20602219250", estado: "Activo" },
    { id_cliente: 2, tipo_cliente: "Natural", razon_social_nombres: "alberto Ruiz", numero_documento: "75490717", estado: "Activo" },
  ];
  const p = await abrirPagina("pages/clientes.html", { rol: "Contador", rutas: { "GET /clientes": lista } });
  await esperarHasta(() => filas(p.document, "tabla-clientes").length === 2);
  assert.deepEqual(nombres(p, "tabla-clientes"), ["Zeta SAC", "alberto Ruiz"], "por defecto, el orden de la API");
  cambiar(p, "orden", "nombre-asc");
  await esperarHasta(() => nombres(p, "tabla-clientes")[0] === "alberto Ruiz");
  assert.deepEqual(nombres(p, "tabla-clientes"), ["alberto Ruiz", "Zeta SAC"], "sin distinguir mayusculas");
  assert.ok(
    p.llamadas.some((l) => l.ruta.includes("orden=nombre-asc")),
    "el orden lo resuelve el servidor",
  );
  const descargas = [];
  p.window.descargarArchivo = (nombre, contenido) => descargas.push({ nombre, contenido });
  p.document.getElementById("btn-exportar").click();
  await esperarHasta(() => descargas.length === 1);
  assert.match(descargas[0].nombre, /^clientes-/);
  assert.match(descargas[0].contenido, /alberto Ruiz,Natural,75490717/);
});

// ---------- Reactivar cliente y dialogo de confirmacion ----------
const clientesMixtos = [
  { id_cliente: 1, tipo_cliente: "Juridica", razon_social_nombres: "Activa SAC", numero_documento: "20602219250", estado: "Activo" },
  { id_cliente: 2, tipo_cliente: "Natural", razon_social_nombres: "Juan Perez", numero_documento: "75490717", estado: "Inactivo" },
];

async function abrirClientes(rol, extra = {}) {
  const p = await abrirPagina("pages/clientes.html", { rol, rutas: { "GET /clientes": clientesMixtos, ...extra } });
  await esperarHasta(() => filas(p.document, "tabla-clientes").length === 2);
  return p;
}

test("clientes: el Administrador puede reactivar un cliente inactivo (tras confirmar)", async () => {
  const p = await abrirClientes("Administrador", { "PUT /clientes/2": { mensaje: "Cliente actualizado" } });
  assert.equal(botonesCon(p.document, "Reactivar").length, 1);
  botonesCon(p.document, "Reactivar")[0].click();
  await esperarHasta(() => p.document.getElementById("dialogo-confirmar")?.classList.contains("open"));
  assert.equal(p.document.getElementById("dialogo-confirmar-ok").textContent, "Reactivar");
  assert.ok(!p.llamadas.some((l) => l.metodo === "PUT"), "no cambia nada antes de confirmar");
  p.document.getElementById("dialogo-confirmar-ok").click();
  await esperarHasta(() => p.llamadas.some((l) => l.metodo === "PUT"));
  const llamada = p.llamadas.find((l) => l.metodo === "PUT");
  assert.equal(llamada.ruta, "/clientes/2");
  assert.deepEqual(llamada.body, { estado: "Activo" });
});

test("clientes: Contador y Asistente no ven 'Reactivar'", async () => {
  for (const rol of ["Contador", "Asistente"]) {
    const p = await abrirClientes(rol);
    assert.equal(botonesCon(p.document, "Reactivar").length, 0, rol);
  }
});

test("clientes: cancelar el dialogo (boton o Escape) no ejecuta la accion", async () => {
  const p = await abrirClientes("Administrador", { "DELETE /clientes/1": { mensaje: "ok" } });
  botonesCon(p.document, "Dar de baja")[0].click();
  await esperarHasta(() => p.document.getElementById("dialogo-confirmar")?.classList.contains("open"));
  assert.equal(p.document.getElementById("dialogo-confirmar-ok").className.includes("btn--peligro"), true);
  p.document.querySelector("#dialogo-confirmar [data-cerrar-dialogo]").click();
  await esperarHasta(() => !p.document.getElementById("dialogo-confirmar").classList.contains("open"));

  // el dialogo se vuelve a abrir y se cancela con Escape
  botonesCon(p.document, "Dar de baja")[0].click();
  await esperarHasta(() => p.document.getElementById("dialogo-confirmar").classList.contains("open"));
  p.document.dispatchEvent(new p.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await esperarHasta(() => !p.document.getElementById("dialogo-confirmar").classList.contains("open"));
  assert.ok(!p.llamadas.some((l) => l.metodo === "DELETE"));
});

// ---------- Errores por campo ----------
function llenarCliente(p, { tipo = "Natural", nombre = "Ana Torres", documento = "75490717", correo = "" } = {}) {
  p.document.getElementById("btn-nuevo-cliente").click();
  p.document.getElementById("tipo_cliente").value = tipo;
  p.document.getElementById("razon_social_nombres").value = nombre;
  p.document.getElementById("numero_documento").value = documento;
  p.document.getElementById("correo").value = correo;
}
const enviarCliente = (p) => p.document.getElementById("form-cliente").dispatchEvent(new p.window.Event("submit", { cancelable: true }));
const errorDe = (p, id) => p.document.getElementById(`error-campo-${id}`)?.textContent;

test("cliente nuevo: un DNI incompleto se avisa junto al campo y no se envia a la API", async () => {
  const p = await abrirClientes("Administrador", { "POST /clientes": { mensaje: "ok" } });
  llenarCliente(p, { documento: "1234" });
  enviarCliente(p);
  assert.equal(errorDe(p, "numero_documento"), "El DNI debe tener 8 dígitos.");
  const campo = p.document.getElementById("numero_documento");
  assert.equal(campo.getAttribute("aria-invalid"), "true");
  assert.match(campo.getAttribute("aria-describedby"), /error-campo-numero_documento/);
  assert.match(campo.getAttribute("aria-describedby"), /ayuda-documento/, "conserva la ayuda original");
  assert.equal(p.document.activeElement, campo, "el foco va al primer campo con error");
  assert.ok(!p.llamadas.some((l) => l.metodo === "POST"));
});

test("cliente nuevo: una persona juridica pide RUC de 11 digitos y solo numeros", async () => {
  const p = await abrirClientes("Administrador", { "POST /clientes": { mensaje: "ok" } });
  llenarCliente(p, { tipo: "Juridica", documento: "75490717" });
  enviarCliente(p);
  assert.equal(errorDe(p, "numero_documento"), "El RUC debe tener 11 dígitos.");
  p.document.getElementById("numero_documento").value = "2060-2219250";
  enviarCliente(p);
  assert.equal(errorDe(p, "numero_documento"), "Use solo números, sin espacios ni guiones.");
  p.document.getElementById("numero_documento").value = "20602219250";
  enviarCliente(p);
  await esperarHasta(() => p.llamadas.some((l) => l.metodo === "POST"));
  assert.equal(p.document.querySelectorAll(".campo__error").length, 0);
});

test("cliente nuevo: los campos obligatorios vacios y el correo mal escrito muestran su propio mensaje", async () => {
  const p = await abrirClientes("Administrador", { "POST /clientes": { mensaje: "ok" } });
  llenarCliente(p, { nombre: "", documento: "", correo: "no-es-correo" });
  enviarCliente(p);
  assert.equal(errorDe(p, "razon_social_nombres"), "Complete este campo.");
  assert.equal(errorDe(p, "numero_documento"), "Complete este campo.");
  assert.match(errorDe(p, "correo"), /correo válido/);
  assert.equal(p.document.activeElement.id, "razon_social_nombres");
  assert.ok(!p.llamadas.some((l) => l.metodo === "POST"));
});

test("cliente nuevo: un documento repetido (409) se marca en el campo del documento", async () => {
  const p = await abrirClientes("Administrador", {
    "POST /clientes": { __status: 409, cuerpo: { mensaje: "Ya existe un cliente con ese numero de documento" } },
  });
  llenarCliente(p);
  enviarCliente(p);
  await esperarHasta(() => errorDe(p, "numero_documento"));
  assert.equal(errorDe(p, "numero_documento"), "Ya existe un cliente con ese numero de documento");
  assert.equal(p.document.getElementById("error-cliente").textContent, "");
  assert.ok(p.document.getElementById("modal-bg").classList.contains("open"));
});

test("cliente nuevo: el error de un campo desaparece al corregirlo, sin tocar los demas", async () => {
  const p = await abrirClientes("Administrador");
  llenarCliente(p, { nombre: "", documento: "1" });
  enviarCliente(p);
  assert.ok(errorDe(p, "razon_social_nombres") && errorDe(p, "numero_documento"));
  const campo = p.document.getElementById("numero_documento");
  campo.value = "12345678";
  campo.dispatchEvent(new p.window.Event("input", { bubbles: true }));
  assert.equal(errorDe(p, "numero_documento"), undefined);
  assert.equal(campo.getAttribute("aria-invalid"), null);
  assert.doesNotMatch(campo.getAttribute("aria-describedby") || "", /error-campo-/);
  assert.match(campo.getAttribute("aria-describedby"), /ayuda-documento/, "conserva la ayuda original");
  assert.ok(errorDe(p, "razon_social_nombres"), "el otro campo sigue marcado hasta que se corrija");
});

test("cliente nuevo: al reabrir el formulario no quedan errores de la vez anterior", async () => {
  const p = await abrirClientes("Administrador");
  llenarCliente(p, { documento: "1" });
  enviarCliente(p);
  assert.ok(errorDe(p, "numero_documento"));
  p.document.querySelector("#modal-bg [data-cerrar-dialogo]").click();
  p.document.getElementById("btn-nuevo-cliente").click();
  assert.equal(p.document.querySelectorAll(".campo__error").length, 0);
  assert.equal(p.document.querySelectorAll('[aria-invalid="true"]').length, 0);
});

test("vencimiento nuevo: faltan campos obligatorios -> mensajes por campo, sin llamar a la API", async () => {
  const p = await abrirCalendario();
  p.document.getElementById("btn-nuevo-vencimiento").click();
  p.document.getElementById("form-vencimiento").dispatchEvent(new p.window.Event("submit", { cancelable: true }));
  for (const id of ["v_id_cliente", "v_tipo_obligacion", "v_fecha_vencimiento"]) {
    assert.equal(errorDe(p, id), "Complete este campo.", id);
  }
  assert.ok(!p.llamadas.some((l) => l.metodo === "POST"));
});

// ---------- Panel: "esta semana" ----------
test("panel: resume la semana y deja los vencimientos mas urgentes arriba, sin los ya cumplidos", async () => {
  const p = await abrirPagina("pages/dashboard.html", {
    rol: "Contador",
    rutas: { "GET /vencimientos": vencimientos, "GET /alertas": [] },
  });
  await esperarHasta(() => filas(p.document, "tabla-vencimientos").length === 4);
  assert.deepEqual(nombres(p), ["Delta SAC", "Alfa SAC", "Beta SAC", "Zeta SAC"]);
  assert.equal(
    p.document.getElementById("resumen-semana").textContent,
    "Esta semana: 1 vencimiento en los próximos 7 días y 2 ya vencidos.",
  );
});

test("panel: si no vence nada se dice asi", async () => {
  const p = await abrirPagina("pages/dashboard.html", {
    rol: "Contador",
    rutas: { "GET /vencimientos": [vencimientos[3]], "GET /alertas": [] },
  });
  await esperarHasta(() => p.document.getElementById("resumen-semana").textContent !== "");
  assert.equal(p.document.getElementById("resumen-semana").textContent, "Nada vence en los próximos 7 días.");
});

test("panel: si todo esta cumplido se muestra un estado vacio claro", async () => {
  const p = await abrirPagina("pages/dashboard.html", {
    rol: "Contador",
    rutas: { "GET /vencimientos": [vencimientos[4]], "GET /alertas": [] },
  });
  await esperarHasta(() => /No quedan vencimientos pendientes/.test(p.document.getElementById("estado-proximos").textContent));
});

test("reportes: la tabla del periodo tambien va por urgencia y se puede exportar", async () => {
  const p = await abrirPagina("pages/reportes.html", {
    rol: "Asistente",
    rutas: { "GET /vencimientos": vencimientos, "GET /alertas": [] },
  });
  await esperarHasta(() => filas(p.document, "tabla-reporte").length === 5);
  assert.deepEqual(nombres(p, "tabla-reporte"), ["Delta SAC", "Alfa SAC", "Beta SAC", "Zeta SAC", "Gama SAC"]);
  assert.ok(p.document.getElementById("stat-total").closest(".stat-card").classList.contains("neutro"));
  const descargas = [];
  p.window.descargarArchivo = (nombre) => descargas.push(nombre);
  p.document.getElementById("btn-exportar").click();
  await esperarHasta(() => descargas.length === 1); // trae todas las paginas antes de descargar
  assert.match(descargas[0], /^reporte-vencimientos-/);
});

test("documentos: el tipo 'Declaracion' se muestra con tilde", async () => {
  const p = await abrirPagina("pages/documentos.html", {
    rol: "Administrador",
    rutas: {
      "GET /clientes": [{ id_cliente: 1, razon_social_nombres: "Ana", numero_documento: "75490717", estado: "Activo" }],
      "GET /clientes/1/expedientes": [{ id_expediente: 7, nombre: "Anual 2026", estado: "Abierto" }],
      "GET /expedientes/7/documentos": [
        { id_documento: 1, nombre_archivo: "d.pdf", tipo_documento: "Declaracion", fecha_subida: "2026-12-01T10:00:00.000Z" },
      ],
    },
  });
  await esperarHasta(() => p.document.querySelectorAll("#select-cliente option").length === 2);
  cambiar(p, "select-cliente", "1");
  await esperarHasta(() => filas(p.document, "tabla-expedientes").length === 1);
  p.document.querySelector("#tabla-expedientes tbody tr").click();
  await esperarHasta(() => filas(p.document, "tabla-documentos").length === 1);
  assert.equal(filas(p.document, "tabla-documentos")[0].children[1].textContent, "Declaración");
});

// ---------- Tildes en datos antiguos y titulares ----------
test("textoVisible: corrige solo palabras conocidas, completas y respetando mayusculas", async () => {
  const { window } = await abrirPagina("index.html");
  const t = window.textoVisible;
  assert.equal(t("Declaracion mensual IGV-Renta"), "Declaración mensual IGV-Renta");
  assert.equal(t('Merceria "La Economica" E.I.R.L.'), 'Mercería "La Económica" E.I.R.L.');
  assert.equal(t("Renta de cuarta categoria"), "Renta de cuarta categoría");
  assert.equal(t("DECLARACION ANUAL"), "DECLARACIÓN ANUAL");
  assert.equal(t("Declaración ya con tilde"), "Declaración ya con tilde");
  assert.equal(t("Declaracionista"), "Declaracionista", "no toca palabras que solo empiezan igual");
  assert.equal(t("PDT 621"), "PDT 621");
  assert.equal(t(null), "");
  assert.equal(t(undefined), "");
});

test("las tablas muestran con tilde los datos antiguos, pero el formulario de edicion conserva el valor guardado", async () => {
  const lista = [
    {
      id_cliente: 1,
      tipo_cliente: "Juridica",
      razon_social_nombres: 'Merceria "La Economica" E.I.R.L.',
      numero_documento: "20000000022",
      estado: "Activo",
    },
  ];
  const p = await abrirPagina("pages/clientes.html", { rol: "Administrador", rutas: { "GET /clientes": lista } });
  await esperarHasta(() => filas(p.document, "tabla-clientes").length === 1);
  assert.equal(nombres(p, "tabla-clientes")[0], 'Mercería "La Económica" E.I.R.L.');
  botonesCon(p.document, "Editar")[0].click();
  assert.equal(p.document.getElementById("razon_social_nombres").value, 'Merceria "La Economica" E.I.R.L.', "no se reescribe lo guardado");
});

test("las obligaciones del calendario y el CSV tambien salen con tilde", async () => {
  const p = await abrirPagina("pages/vencimientos.html", {
    rol: "Administrador",
    rutas: {
      "GET /vencimientos": [
        {
          id_vencimiento: 1,
          razon_social_nombres: "Ana",
          tipo_obligacion: "Declaracion mensual IGV-Renta",
          fecha_vencimiento: enDias(3),
          estado: "Pendiente",
        },
      ],
      "GET /clientes": [],
    },
  });
  await esperarHasta(() => filas(p.document, "tabla-vencimientos").length === 1);
  assert.equal(filas(p.document, "tabla-vencimientos")[0].children[1].textContent, "Declaración mensual IGV-Renta");
  const descargas = [];
  p.window.descargarArchivo = (nombre, contenido) => descargas.push(contenido);
  p.document.getElementById("btn-exportar").click();
  await esperarHasta(() => descargas.length === 1);
  assert.match(descargas[0], /Declaración mensual IGV-Renta/);
});

test("titulares: en todas las pantallas el acento en cursiva va en la ultima palabra o frase", async () => {
  for (const pagina of [
    "dashboard",
    "clientes",
    "cliente",
    "documentos",
    "vencimientos",
    "cronograma",
    "reportes",
    "usuarios",
    "bitacora",
    "cuenta",
  ]) {
    const p = await abrirPagina(`pages/${pagina}.html`, { rol: "Administrador", rutas: {} });
    const h1 = p.document.querySelector("h1");
    const acento = h1.querySelector(".acento");
    assert.ok(acento, pagina);
    assert.equal(h1.textContent.trim().endsWith(acento.textContent.trim()), true, `${pagina}: "${h1.textContent.trim()}"`);
    assert.equal(h1.querySelectorAll(".acento").length, 1, pagina);
  }
});
