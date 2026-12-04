const test = require("node:test");
const assert = require("node:assert/strict");
const { abrirPagina, esperarHasta, filas, botonesCon, responderFecha } = require("./helpers");

const vencimientos = [
  { id_vencimiento: 3, razon_social_nombres: "Luis Diaz", tipo_obligacion: "PLAME", fecha_vencimiento: "2026-10-12", estado: "Vencido" },
  {
    id_vencimiento: 1,
    razon_social_nombres: "Perez & Hijos <SAC>",
    tipo_obligacion: "IGV-Renta",
    fecha_vencimiento: "2026-12-12",
    estado: "Pendiente",
    observaciones: "<script>x</script>",
  },
  { id_vencimiento: 2, razon_social_nombres: "Ana Lopez", tipo_obligacion: "PDT 621", fecha_vencimiento: "2026-11-12", estado: "Cumplido" },
];
const alertas = [
  {
    id_alerta: 1,
    razon_social_nombres: "Perez & Hijos <SAC>",
    tipo_obligacion: "IGV-Renta",
    fecha_vencimiento: "2026-12-12",
    dias_restantes: 3,
    estado: "Programada",
  },
  {
    id_alerta: 2,
    razon_social_nombres: "Luis Diaz",
    tipo_obligacion: "PLAME",
    fecha_vencimiento: "2026-10-12",
    dias_restantes: -5,
    estado: "Enviada",
  },
];
const rutas = {
  "GET /vencimientos": vencimientos,
  "GET /alertas": alertas,
  "GET /clientes": [{ id_cliente: 1, razon_social_nombres: "Perez", numero_documento: "20602219250", estado: "Activo" }],
};

test("vencimientos: lista todo y muestra como texto los datos con HTML", async () => {
  const p = await abrirPagina("pages/vencimientos.html", { rol: "Administrador", rutas });
  await esperarHasta(() => filas(p.document, "tabla-vencimientos").length === 3);
  // el servidor entrega el orden por urgencia: vencido, luego pendiente, al final cumplido
  const fila = filas(p.document, "tabla-vencimientos")[1];
  assert.equal(fila.children[0].textContent, "Perez & Hijos <SAC>");
  assert.equal(fila.children[4].textContent, "<script>x</script>");
  assert.equal(fila.querySelector("script"), null);
});

// Un vencimiento "Vencido" (pendiente con la fecha ya pasada) tambien se puede cumplir: el contador
// presenta la declaracion tarde y debe poder dejarla registrada. Por eso son 2 botones: Pendiente y Vencido.
test("vencimientos: 'Marcar cumplido' aparece en pendientes y vencidos, y solo para quien puede escribir", async () => {
  const admin = await abrirPagina("pages/vencimientos.html", { rol: "Administrador", rutas });
  await esperarHasta(() => filas(admin.document, "tabla-vencimientos").length === 3);
  assert.equal(botonesCon(admin.document, "Marcar cumplido").length, 2);

  const asistente = await abrirPagina("pages/vencimientos.html", { rol: "Asistente", rutas });
  await esperarHasta(() => filas(asistente.document, "tabla-vencimientos").length === 3);
  assert.equal(botonesCon(asistente.document, "Marcar cumplido").length, 0);
  assert.equal(asistente.document.getElementById("btn-nuevo-vencimiento").style.display, "none");
});

test("vencimientos: marcar cumplido envia PATCH con el estado correcto", async () => {
  const p = await abrirPagina("pages/vencimientos.html", {
    rol: "Contador",
    rutas: { ...rutas, "PATCH /vencimientos/1/estado": { mensaje: "ok" } },
  });
  await esperarHasta(() => botonesCon(p.document, "Marcar cumplido").length === 2);
  botonesCon(p.document, "Marcar cumplido")[0].click();
  await responderFecha(p);
  await esperarHasta(() => p.llamadas.some((l) => l.metodo === "PATCH"));
  const cuerpo = p.llamadas.find((l) => l.metodo === "PATCH").body;
  assert.equal(cuerpo.estado, "Cumplido");
  assert.match(cuerpo.fecha_cumplimiento, /^\d{4}-\d{2}-\d{2}$/, "por defecto, el dia de hoy");
});

test("vencimientos: marcar cumplido pregunta el dia; se puede elegir otro, cancelar y no acepta una fecha futura", async () => {
  const p = await abrirPagina("pages/vencimientos.html", {
    rol: "Contador",
    rutas: { ...rutas, "PATCH /vencimientos/1/estado": { mensaje: "ok" } },
  });
  await esperarHasta(() => botonesCon(p.document, "Marcar cumplido").length === 2);
  const boton = botonesCon(p.document, "Marcar cumplido")[0];
  const patches = () => p.llamadas.filter((l) => l.metodo === "PATCH");

  // Cancelar: no se envia nada
  boton.click();
  await responderFecha(p, { cancelar: true });
  await esperarHasta(() => !p.document.getElementById("dialogo-fecha").classList.contains("open"));
  assert.equal(patches().length, 0);

  // Una fecha futura se rechaza junto al campo y el cuadro sigue abierto
  boton.click();
  await responderFecha(p, { fecha: "2999-01-01" });
  const dialogo = p.document.getElementById("dialogo-fecha");
  assert.match(p.document.getElementById("dialogo-fecha-error").textContent, /no puede ser posterior a hoy/);
  assert.equal(p.document.getElementById("dialogo-fecha-campo").getAttribute("aria-invalid"), "true");
  assert.ok(dialogo.classList.contains("open"));
  assert.equal(patches().length, 0);

  // Sin fecha tambien se pide
  p.document.getElementById("dialogo-fecha-campo").value = "";
  p.document.getElementById("dialogo-fecha-ok").click();
  assert.match(p.document.getElementById("dialogo-fecha-error").textContent, /Elija la fecha/);

  // Una fecha valida pasada se envia tal cual
  p.document.getElementById("dialogo-fecha-campo").value = "2026-11-30";
  p.document.getElementById("dialogo-fecha-ok").click();
  await esperarHasta(() => patches().length === 1);
  assert.deepEqual(patches()[0].body, { estado: "Cumplido", fecha_cumplimiento: "2026-11-30" });
  await esperarHasta(() => !p.document.getElementById("dialogo-fecha").classList.contains("open"));
});

test("vencimientos: un cumplido muestra el dia en que se cumplio, y uno sin fecha registrada no inventa ninguna", async () => {
  const datos = [
    {
      id_vencimiento: 1,
      razon_social_nombres: "Ana Lopez",
      tipo_obligacion: "PDT 621",
      fecha_vencimiento: "2026-11-12",
      estado: "Cumplido",
      fecha_cumplimiento: "2026-11-10",
    },
    {
      id_vencimiento: 2,
      razon_social_nombres: "Beto Diaz",
      tipo_obligacion: "IGV",
      fecha_vencimiento: "2026-11-12",
      estado: "Cumplido",
      fecha_cumplimiento: null,
    },
  ];
  const p = await abrirPagina("pages/vencimientos.html", { rol: "Contador", rutas: { ...rutas, "GET /vencimientos": datos } });
  await esperarHasta(() => filas(p.document, "tabla-vencimientos").length === 2);
  const [con, sin] = filas(p.document, "tabla-vencimientos").map((tr) => tr.textContent.replace(/\s+/g, " "));
  assert.match(con, /Cumplido el 10 nov 2026|Cumplido el 10 nov\. 2026/);
  assert.doesNotMatch(sin, /Cumplido el/);
});

test("reportes: cuenta pendientes, cumplidos y vencidos", async () => {
  const p = await abrirPagina("pages/reportes.html", { rol: "Administrador", rutas });
  await esperarHasta(() => p.document.getElementById("stat-total").textContent === "3");
  assert.equal(p.document.getElementById("stat-pendiente").textContent, "1");
  assert.equal(p.document.getElementById("stat-cumplido").textContent, "1");
  assert.equal(p.document.getElementById("stat-vencido").textContent, "1");
});

test("reportes: el filtro de fechas se envia a la API", async () => {
  const p = await abrirPagina("pages/reportes.html", { rol: "Administrador", rutas });
  await esperarHasta(() => p.document.getElementById("stat-total").textContent === "3");
  p.document.getElementById("f-desde").value = "2026-11-01";
  p.document.getElementById("f-hasta").value = "2026-11-30";
  p.window.generarReporte();
  // las cifras y el detalle llevan los mismos filtros; el detalle ademas pide su orden y su pagina
  await esperarHasta(() => p.llamadas.some((l) => l.ruta === "/vencimientos/resumen?desde=2026-11-01&hasta=2026-11-30"));
  await esperarHasta(() =>
    p.llamadas.some((l) => l.ruta === "/vencimientos?desde=2026-11-01&hasta=2026-11-30&orden=urgencia&pagina=1&limite=25"),
  );
});

test("reportes: 'Marcar enviada' solo para quien puede escribir; las ya enviadas muestran la etiqueta", async () => {
  const contador = await abrirPagina("pages/reportes.html", { rol: "Contador", rutas });
  await esperarHasta(() => filas(contador.document, "tabla-alertas").length === 2);
  assert.equal(botonesCon(contador.document, "Marcar enviada").length, 1);

  const asistente = await abrirPagina("pages/reportes.html", { rol: "Asistente", rutas });
  await esperarHasta(() => filas(asistente.document, "tabla-alertas").length === 2);
  assert.equal(botonesCon(asistente.document, "Marcar enviada").length, 0);
  assert.match(filas(asistente.document, "tabla-alertas")[1].textContent, /Enviada/);
});

test("dashboard: muestra el resumen de alertas y los proximos vencimientos", async () => {
  const p = await abrirPagina("pages/dashboard.html", {
    rol: "Asistente",
    rutas: { ...rutas, "GET /alertas": alertas },
  });
  await esperarHasta(() => p.document.querySelectorAll("#stat-row-alertas .stat-card").length === 3);
  const nums = [...p.document.querySelectorAll("#stat-row-alertas .num")].map((n) => n.textContent);
  assert.deepEqual(nums, ["2", "1", "1"]); // activas, por vencer, ya vencidas
  // "Próximos" no incluye lo ya cumplido
  await esperarHasta(() => filas(p.document, "tabla-vencimientos").length === 2);
});

test("login: credenciales incorrectas muestran el mensaje de la API", async () => {
  const p = await abrirPagina("index.html", {
    rutas: { "POST /auth/login": { __status: 401, cuerpo: { mensaje: "Credenciales invalidas" } } },
  });
  p.document.getElementById("usuario").value = "admin";
  p.document.getElementById("password").value = "mala";
  p.document.getElementById("form-login").dispatchEvent(new p.window.Event("submit", { cancelable: true }));
  await esperarHasta(() => p.document.getElementById("error-msg").textContent !== "");
  assert.equal(p.document.getElementById("error-msg").textContent, "Credenciales inválidas");
  assert.equal(p.window.localStorage.getItem("sz_usuario"), null);
});

test("login: credenciales correctas guardan la sesion", async () => {
  const p = await abrirPagina("index.html", {
    rutas: { "POST /auth/login": { emitido_en: 1000, expira_en: 29800, usuario: { nombres_apellidos: "Luis", rol: "Administrador" } } },
  });
  p.document.getElementById("usuario").value = "admin";
  p.document.getElementById("password").value = "buena";
  p.document.getElementById("form-login").dispatchEvent(new p.window.Event("submit", { cancelable: true }));
  await esperarHasta(() => p.window.localStorage.getItem("sz_usuario") !== null);
  assert.deepEqual(JSON.parse(p.window.localStorage.getItem("sz_ventana")), { emitido: 1000, expira: 29800 });
  assert.equal(p.window.localStorage.getItem("sz_token"), null, "el token nunca pasa por el navegador");
  const llamada = p.llamadas.find((l) => l.ruta === "/auth/login");
  assert.equal(llamada.headers["X-Cliente"], "web", "pide la sesion en cookie");
  assert.equal(llamada.credentials, "include");
  assert.equal(JSON.parse(p.window.localStorage.getItem("sz_usuario")).rol, "Administrador");
});
