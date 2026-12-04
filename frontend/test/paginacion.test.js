// Paginacion en el servidor: Clientes y la lista del Calendario piden una pagina a la vez y la dibujan con su control.
const test = require("node:test");
const assert = require("node:assert/strict");
const { abrirPagina, esperarHasta, filas, botonesCon } = require("./helpers");

function clientesDe(n) {
  return Array.from({ length: n }, (_, i) => ({
    id_cliente: i + 1,
    tipo_cliente: "Natural",
    razon_social_nombres: `Cliente ${String(i + 1).padStart(3, "0")}`,
    numero_documento: String(70000000 + i),
    estado: "Activo",
  }));
}

function enDias(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function vencimientosDe(n) {
  return Array.from({ length: n }, (_, i) => ({
    id_vencimiento: i + 1,
    id_cliente: i + 1,
    razon_social_nombres: `Cliente ${String(i + 1).padStart(3, "0")}`,
    tipo_obligacion: "IGV",
    fecha_vencimiento: enDias(i + 1),
    estado: "Pendiente",
  }));
}

const consultaDe = (llamada) => new URLSearchParams(llamada.ruta.split("?")[1] || "");
const pedidos = (p, prefijo) => p.llamadas.filter((l) => l.metodo === "GET" && l.ruta.startsWith(prefijo + "?"));
const ultimoPedido = (p, prefijo) => consultaDe(pedidos(p, prefijo).at(-1));
const texto = (p, id) => p.document.getElementById(id).textContent.replace(/\s+/g, " ").trim();
const cambiar = (p, id, valor) => {
  const el = p.document.getElementById(id);
  el.value = valor;
  el.dispatchEvent(new p.window.Event(el.tagName === "INPUT" ? "input" : "change", { bubbles: true }));
};

async function abrirClientes(n, extra = {}) {
  const p = await abrirPagina("pages/clientes.html", { rol: "Administrador", rutas: { "GET /clientes": clientesDe(n), ...extra } });
  await esperarHasta(() => filas(p.document, "tabla-clientes").length > 0);
  return p;
}

test("clientes: pide la primera pagina de 25 y muestra el resumen y los controles", async () => {
  const p = await abrirClientes(60);
  const q = ultimoPedido(p, "/clientes");
  assert.equal(q.get("pagina"), "1");
  assert.equal(q.get("limite"), "25");
  assert.equal(q.get("orden"), "reciente");
  assert.equal(filas(p.document, "tabla-clientes").length, 25);
  const pag = p.document.getElementById("paginador-clientes");
  assert.equal(pag.hidden, false);
  assert.equal(texto(p, "paginador-clientes-limite-resumen"), "Mostrando 1–25 de 60 clientes");
  assert.equal(texto(p, "paginador-clientes-limite-pagina"), "Página 1 de 3");
  assert.equal(pag.querySelector('[data-paginador="anterior"]').disabled, true);
  assert.equal(pag.querySelector('[data-paginador="siguiente"]').disabled, false);
});

test("clientes: Siguiente y Anterior piden la pagina que corresponde", async () => {
  const p = await abrirClientes(60);
  const pag = p.document.getElementById("paginador-clientes");
  pag.querySelector('[data-paginador="siguiente"]').click();
  await esperarHasta(() => /Página 2 de 3/.test(texto(p, "paginador-clientes-limite-pagina")));
  assert.equal(ultimoPedido(p, "/clientes").get("pagina"), "2");
  assert.equal(filas(p.document, "tabla-clientes")[0].children[0].textContent, "Cliente 026");
  assert.equal(texto(p, "paginador-clientes-limite-resumen"), "Mostrando 26–50 de 60 clientes");
  pag.querySelector('[data-paginador="siguiente"]').click();
  await esperarHasta(() => /Página 3 de 3/.test(texto(p, "paginador-clientes-limite-pagina")));
  assert.equal(filas(p.document, "tabla-clientes").length, 10);
  assert.equal(pag.querySelector('[data-paginador="siguiente"]').disabled, true, "en la ultima no hay Siguiente");
  pag.querySelector('[data-paginador="anterior"]').click();
  await esperarHasta(() => /Página 2 de 3/.test(texto(p, "paginador-clientes-limite-pagina")));
});

test("clientes: 'Por pagina' cambia el tamano y vuelve a la primera pagina", async () => {
  const p = await abrirClientes(120);
  p.document.querySelector('[data-paginador="siguiente"]').click();
  await esperarHasta(() => /Página 2 de 5/.test(texto(p, "paginador-clientes-limite-pagina")));
  cambiar(p, "paginador-clientes-limite", "50");
  await esperarHasta(() => filas(p.document, "tabla-clientes").length === 50);
  const q = ultimoPedido(p, "/clientes");
  assert.equal(q.get("limite"), "50");
  assert.equal(q.get("pagina"), "1");
  assert.equal(texto(p, "paginador-clientes-limite-pagina"), "Página 1 de 3");
});

test("clientes: buscar, filtrar o reordenar vuelve a la primera pagina", async () => {
  const p = await abrirClientes(120);
  const siguiente = () => p.document.querySelector('[data-paginador="siguiente"]').click();
  siguiente();
  await esperarHasta(() => /Página 2/.test(texto(p, "paginador-clientes-limite-pagina")));
  cambiar(p, "buscar", "Cliente 01");
  await esperarHasta(() => ultimoPedido(p, "/clientes").get("buscar") === "Cliente 01");
  assert.equal(ultimoPedido(p, "/clientes").get("pagina"), "1");

  cambiar(p, "buscar", "");
  await esperarHasta(() => /Página 1 de 5/.test(texto(p, "paginador-clientes-limite-pagina")));
  siguiente();
  await esperarHasta(() => /Página 2/.test(texto(p, "paginador-clientes-limite-pagina")));
  cambiar(p, "f-estado", "Activo");
  await esperarHasta(() => ultimoPedido(p, "/clientes").get("estado") === "Activo");
  assert.equal(ultimoPedido(p, "/clientes").get("pagina"), "1");

  siguiente();
  await esperarHasta(() => /Página 2/.test(texto(p, "paginador-clientes-limite-pagina")));
  cambiar(p, "orden", "nombre-desc");
  await esperarHasta(() => ultimoPedido(p, "/clientes").get("orden") === "nombre-desc");
  assert.equal(ultimoPedido(p, "/clientes").get("pagina"), "1");
});

test("clientes: con 10 o menos resultados no se muestra el paginador", async () => {
  const p = await abrirClientes(8);
  assert.equal(filas(p.document, "tabla-clientes").length, 8);
  assert.equal(p.document.getElementById("paginador-clientes").hidden, true);
});

test("clientes: si la pagina pedida ya no existe se pide la ultima", async () => {
  const todos = clientesDe(30);
  const p = await abrirClientes(30, {
    "GET /clientes": (opts, q) => {
      const pagina = Number(q.get("pagina"));
      // el servidor responde vacio para una pagina fuera de rango (por ejemplo, tras dar de baja o filtrar)
      return pagina > 2
        ? { datos: [], total: 30, pagina, limite: 25, paginas: 2 }
        : { datos: todos.slice((pagina - 1) * 25, pagina * 25), total: 30, pagina, limite: 25, paginas: 2 };
    },
  });
  p.window.eval("paginador.irA(5); cargarClientes();");
  await esperarHasta(() => /Página 2 de 2/.test(texto(p, "paginador-clientes-limite-pagina")));
  assert.equal(filas(p.document, "tabla-clientes").length, 5);
  assert.deepEqual(
    pedidos(p, "/clientes").map((l) => consultaDe(l).get("pagina")),
    ["1", "5", "2"],
  );
});

test("clientes: sin resultados se explica y no se muestra el paginador ni el boton de exportar", async () => {
  const p = await abrirClientes(60);
  cambiar(p, "buscar", "zzz");
  await esperarHasta(() => /No se encontraron clientes/.test(texto(p, "estado-clientes")));
  assert.equal(p.document.getElementById("paginador-clientes").hidden, true);
  assert.equal(p.document.getElementById("btn-exportar").hidden, true);
});

test("clientes: exportar descarga todos los que cumplen los filtros, no solo la pagina que se ve", async () => {
  const p = await abrirClientes(120);
  const descargas = [];
  p.window.descargarArchivo = (nombre, contenido) => descargas.push({ nombre, contenido });
  p.document.getElementById("btn-exportar").click();
  await esperarHasta(() => descargas.length === 1);
  const lineas = descargas[0].contenido.replace(/^﻿/, "").trim().split("\r\n");
  assert.equal(lineas.length, 121, "encabezado + 120 clientes");
  const exportacion = pedidos(p, "/clientes").filter((l) => consultaDe(l).get("limite") === "100");
  assert.deepEqual(
    exportacion.map((l) => consultaDe(l).get("pagina")),
    ["1", "2"],
    "se trae de a 100, que es el maximo del servidor",
  );
  assert.match(texto(p, "avisos"), /Se exportaron 120 clientes/);
});

test("clientes: el nombre sigue enlazando a la ficha y las acciones funcionan en la segunda pagina", async () => {
  const p = await abrirClientes(60, { "DELETE /clientes/26": { mensaje: "ok" } });
  p.document.querySelector('[data-paginador="siguiente"]').click();
  await esperarHasta(() => /Página 2/.test(texto(p, "paginador-clientes-limite-pagina")));
  assert.equal(filas(p.document, "tabla-clientes")[0].querySelector("a").getAttribute("href"), "cliente.html?id=26");
  botonesCon(p.document, "Dar de baja")[0].click();
  await esperarHasta(() => p.document.getElementById("dialogo-confirmar")?.classList.contains("open"));
  p.document.getElementById("dialogo-confirmar-ok").click();
  await esperarHasta(() => p.llamadas.some((l) => l.metodo === "DELETE" && l.ruta === "/clientes/26"));
});

// ---------- Calendario ----------
async function abrirVencimientos(n, extra = {}) {
  const p = await abrirPagina("pages/vencimientos.html", {
    rol: "Administrador",
    rutas: { "GET /vencimientos": vencimientosDe(n), "GET /clientes": [], ...extra },
  });
  await esperarHasta(() => filas(p.document, "tabla-vencimientos").length > 0);
  return p;
}

test("calendario: la lista pide una pagina a la vez y la recorre con Siguiente", async () => {
  const p = await abrirVencimientos(60);
  const q = ultimoPedido(p, "/vencimientos");
  assert.equal(q.get("pagina"), "1");
  assert.equal(q.get("limite"), "25");
  assert.equal(q.get("orden"), "urgencia");
  assert.equal(filas(p.document, "tabla-vencimientos").length, 25);
  assert.equal(texto(p, "paginador-vencimientos-limite-resumen"), "Mostrando 1–25 de 60 vencimientos");
  p.document.querySelector("#paginador-vencimientos [data-paginador=siguiente]").click();
  await esperarHasta(() => /Página 2 de 3/.test(texto(p, "paginador-vencimientos-limite-pagina")));
  assert.equal(ultimoPedido(p, "/vencimientos").get("pagina"), "2");
  assert.equal(filas(p.document, "tabla-vencimientos")[0].children[0].textContent, "Cliente 026");
});

test("calendario: con varias paginas los encabezados de grupo no cuentan filas (solo cuentan las de esa pagina)", async () => {
  const una = await abrirVencimientos(5);
  assert.match(una.document.querySelector("#tabla-vencimientos .fila-grupo th").textContent, /\(\d+\)/);
  const varias = await abrirVencimientos(60);
  const th = varias.document.querySelector("#tabla-vencimientos .fila-grupo th");
  assert.ok(th, "sigue habiendo encabezados de grupo");
  assert.doesNotMatch(th.textContent, /\(\d+\)/);
});

test("calendario: cambiar el estado o el plazo vuelve a la primera pagina", async () => {
  const p = await abrirVencimientos(60);
  p.document.querySelector("#paginador-vencimientos [data-paginador=siguiente]").click();
  await esperarHasta(() => /Página 2/.test(texto(p, "paginador-vencimientos-limite-pagina")));
  cambiar(p, "f-periodo", "mes");
  await esperarHasta(() => ultimoPedido(p, "/vencimientos").has("desde"));
  const q = ultimoPedido(p, "/vencimientos");
  assert.equal(q.get("pagina"), "1");
  assert.equal(q.get("hasta").slice(0, 7), enDias(0).slice(0, 7), "el plazo 'Este mes' llega como rango de fechas");
  assert.match(q.get("desde"), /-01$/);
});

test("calendario: exportar trae todos los vencimientos que cumplen los filtros", async () => {
  const p = await abrirVencimientos(130);
  const descargas = [];
  p.window.descargarArchivo = (nombre, contenido) => descargas.push(contenido);
  p.document.getElementById("btn-exportar").click();
  await esperarHasta(() => descargas.length === 1);
  assert.equal(descargas[0].replace(/^﻿/, "").trim().split("\r\n").length, 131, "encabezado + 130 vencimientos");
});

test("calendario: las vistas Semana y Mes piden las cifras del rango visible, no los vencimientos", async () => {
  const p = await abrirVencimientos(40);
  p.document.querySelector('[data-vista="mes"]').click();
  await esperarHasta(() => p.document.querySelector("#tabla-calendario [data-dia]"));
  const q = ultimoPedido(p, "/vencimientos/calendario");
  assert.equal(q.has("pagina"), false);
  assert.equal(q.has("limite"), false);
  assert.equal(q.get("por_dia"), "3");
  assert.match(q.get("desde"), /^\d{4}-\d\d-\d\d$/);
  assert.match(q.get("hasta"), /^\d{4}-\d\d-\d\d$/);
  assert.equal(p.document.getElementById("seccion-lista").hidden, true);
});

test("calendario: al pasar de pagina dos veces seguidas queda la ultima que se pidio", async () => {
  const todos = vencimientosDe(60);
  const p = await abrirVencimientos(60, {
    "GET /vencimientos": (opts, q) => {
      const pagina = Number(q.get("pagina"));
      return { datos: todos.slice((pagina - 1) * 25, pagina * 25), total: 60, pagina, limite: 25, paginas: 3 };
    },
  });
  const siguiente = p.document.querySelector("#paginador-vencimientos [data-paginador=siguiente]");
  siguiente.click();
  siguiente.click();
  await esperarHasta(() => /Página 3 de 3/.test(texto(p, "paginador-vencimientos-limite-pagina")));
  assert.equal(texto(p, "paginador-vencimientos-limite-resumen"), "Mostrando 51–60 de 60 vencimientos");
  assert.equal(filas(p.document, "tabla-vencimientos").length, 10);
});

// ---------- Detalle del dia, "+N mas" y lista de clientes con busqueda ----------
function vencimientosDelMismoDia(n, dia) {
  return Array.from({ length: n }, (_, i) => ({
    id_vencimiento: i + 1,
    id_cliente: i + 1,
    razon_social_nombres: `Cliente ${String(i + 1).padStart(3, "0")}`,
    tipo_obligacion: "IGV",
    fecha_vencimiento: dia,
    estado: "Pendiente",
  }));
}

async function abrirMesConDia(n) {
  const hoy = enDias(0);
  const p = await abrirPagina("pages/vencimientos.html", {
    rol: "Administrador",
    rutas: { "GET /vencimientos": vencimientosDelMismoDia(n, hoy), "GET /clientes": [] },
  });
  await esperarHasta(() => filas(p.document, "tabla-vencimientos").length > 0);
  p.document.querySelector('[data-vista="mes"]').click();
  await esperarHasta(() => p.document.querySelector(`#tabla-calendario [data-dia="${hoy}"]`));
  return { p, hoy };
}

test("mes: un dia con muchos vencimientos muestra tres en la celda con '+N mas' y su detalle se pagina de a diez", async () => {
  const { p, hoy } = await abrirMesConDia(25);
  const celda = p.document.querySelector(`#tabla-calendario [data-dia="${hoy}"]`);
  assert.match(celda.getAttribute("aria-label"), /25 vencimientos$/);
  const lista = celda.closest("td").querySelector(".cal-lista");
  assert.equal(lista.querySelectorAll(".cal-chip").length, 3);
  assert.equal(lista.querySelector(".cal-mas").textContent, "+22 más");

  await esperarHasta(() => p.document.querySelectorAll("#detalle-dia .lista-venc__item").length === 10);
  assert.equal(texto(p, "paginador-detalle-limite-resumen"), "Mostrando 1–10 de 25 vencimientos del día");
  const q = ultimoPedido(p, "/vencimientos");
  assert.equal(q.get("desde"), hoy);
  assert.equal(q.get("hasta"), hoy);
  assert.equal(q.get("limite"), "10");

  p.document.querySelector("#paginador-detalle [data-paginador=siguiente]").click();
  await esperarHasta(() => /Página 2 de 3/.test(texto(p, "paginador-detalle-limite-pagina")));
  assert.equal(ultimoPedido(p, "/vencimientos").get("pagina"), "2");
  assert.match(p.document.querySelector("#detalle-dia .lista-venc__item").textContent, /Cliente 011/);
});

test("mes: un dia con pocos vencimientos no muestra '+N mas' ni paginador en el detalle", async () => {
  const { p, hoy } = await abrirMesConDia(3);
  const lista = p.document.querySelector(`#tabla-calendario [data-dia="${hoy}"]`).closest("td").querySelector(".cal-lista");
  assert.equal(lista.querySelector(".cal-mas"), null);
  await esperarHasta(() => p.document.querySelectorAll("#detalle-dia .lista-venc__item").length === 3);
  assert.equal(p.document.getElementById("paginador-detalle").hidden, true);
});

const clientesDelSelector = Array.from({ length: 80 }, (_, i) => ({
  id_cliente: i + 1,
  tipo_cliente: "Juridica",
  razon_social_nombres: i === 70 ? "Zorro Andino SAC" : `Cliente ${String(i + 1).padStart(3, "0")}`,
  numero_documento: String(20000000000 + i),
  estado: "Activo",
}));
const opcionesDe = (p, id) => [...p.document.querySelectorAll(`#${id} option`)].map((o) => o.value);

test("lista de clientes del formulario: trae solo 50, avisa que hay mas y se acota escribiendo (el servidor filtra)", async () => {
  const p = await abrirPagina("pages/vencimientos.html", {
    rol: "Administrador",
    rutas: { "GET /vencimientos": vencimientosDe(3), "GET /clientes": clientesDelSelector },
  });
  await esperarHasta(() => opcionesDe(p, "v_id_cliente").length === 51);
  const primero = ultimoPedido(p, "/clientes");
  assert.equal(primero.get("limite"), "50");
  assert.equal(primero.get("estado"), "Activo");
  assert.match(texto(p, "ayuda-cliente-venc"), /Se muestran 50 de 80 clientes/);

  cambiar(p, "v_buscar_cliente", "Zorro");
  await esperarHasta(() => opcionesDe(p, "v_id_cliente").length === 2);
  assert.equal(ultimoPedido(p, "/clientes").get("buscar"), "Zorro");
  assert.deepEqual(opcionesDe(p, "v_id_cliente"), ["", "71"]);
  assert.equal(texto(p, "ayuda-cliente-venc"), "");

  cambiar(p, "v_buscar_cliente", "no-existe-nadie");
  await esperarHasta(() => /Ningún cliente coincide/.test(texto(p, "ayuda-cliente-venc")));
  assert.deepEqual(opcionesDe(p, "v_id_cliente"), [""]);
});

test("lista de clientes del formulario: el cliente elegido se conserva aunque la busqueda siguiente ya no lo incluya", async () => {
  const p = await abrirPagina("pages/vencimientos.html", {
    rol: "Administrador",
    rutas: { "GET /vencimientos": vencimientosDe(3), "GET /clientes": clientesDelSelector },
  });
  await esperarHasta(() => opcionesDe(p, "v_id_cliente").length === 51);
  const lista = p.document.getElementById("v_id_cliente");
  lista.value = "3";
  cambiar(p, "v_buscar_cliente", "Zorro");
  await esperarHasta(() => opcionesDe(p, "v_id_cliente").includes("71"));
  assert.equal(lista.value, "3", "sigue elegido el cliente de antes");
  assert.deepEqual(opcionesDe(p, "v_id_cliente"), ["", "71", "3"]);
});
