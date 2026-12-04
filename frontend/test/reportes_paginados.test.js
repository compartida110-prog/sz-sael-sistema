// Reportes y Panel con paginacion en el servidor: el detalle y las alertas piden una pagina a la vez, las cifras llegan ya contadas,
// y exportar e imprimir traen todas las filas.
const test = require("node:test");
const assert = require("node:assert/strict");
const { abrirPagina, esperarHasta, filas, botonesCon } = require("./helpers");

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
function alertasDe(n) {
  return Array.from({ length: n }, (_, i) => ({
    id_alerta: i + 1,
    razon_social_nombres: `Cliente ${String(i + 1).padStart(3, "0")}`,
    tipo_obligacion: "IGV",
    fecha_vencimiento: enDias(i + 1),
    dias_restantes: i + 1,
    estado: "Programada",
  }));
}

const consultaDe = (llamada) => new URLSearchParams(llamada.ruta.split("?")[1] || "");
const pedidos = (p, prefijo) => p.llamadas.filter((l) => l.metodo === "GET" && l.ruta.startsWith(prefijo + "?"));
const ultimoPedido = (p, prefijo) => consultaDe(pedidos(p, prefijo).at(-1));
const texto = (p, id) => p.document.getElementById(id).textContent.replace(/\s+/g, " ").trim();
const cambiar = (p, id, valor) => {
  const el = p.document.getElementById(id);
  el.value = valor;
  el.dispatchEvent(new p.window.Event("change", { bubbles: true }));
};

async function abrirReportes(nVencimientos, nAlertas, extra = {}, rol = "Contador") {
  const p = await abrirPagina("pages/reportes.html", {
    rol,
    rutas: { "GET /vencimientos": vencimientosDe(nVencimientos), "GET /alertas": alertasDe(nAlertas), ...extra },
  });
  await esperarHasta(() => nVencimientos === 0 || filas(p.document, "tabla-reporte").length > 0);
  await esperarHasta(() => nAlertas === 0 || filas(p.document, "tabla-alertas").length > 0);
  return p;
}

test("reportes: el detalle pide la primera pagina de 25 y muestra el resumen y los controles", async () => {
  const p = await abrirReportes(60, 3);
  const q = ultimoPedido(p, "/vencimientos");
  assert.equal(q.get("pagina"), "1");
  assert.equal(q.get("limite"), "25");
  assert.equal(q.get("orden"), "urgencia");
  assert.equal(filas(p.document, "tabla-reporte").length, 25);
  assert.equal(texto(p, "paginador-reporte-limite-resumen"), "Mostrando 1–25 de 60 vencimientos");
  assert.equal(p.document.getElementById("paginador-reporte").hidden, false);
  // pocas alertas: no hay nada que paginar
  assert.equal(p.document.getElementById("paginador-alertas").hidden, true);
});

test("reportes: las cifras salen del servidor y cuentan todo el periodo, no solo la pagina que se ve", async () => {
  const p = await abrirReportes(60, 0);
  await esperarHasta(() => p.document.getElementById("stat-total").textContent === "60");
  assert.equal(p.document.getElementById("stat-pendiente").textContent, "60");
  assert.equal(filas(p.document, "tabla-reporte").length, 25);
  assert.ok(p.llamadas.some((l) => l.ruta === "/vencimientos/resumen"));
  assert.ok(!p.llamadas.some((l) => l.ruta === "/vencimientos"), "ya no se piden todos los vencimientos");
});

test("reportes: Siguiente pide la pagina 2 sin volver a contar", async () => {
  const p = await abrirReportes(60, 0);
  await esperarHasta(() => p.document.getElementById("stat-total").textContent === "60");
  const cifrasPedidas = () => p.llamadas.filter((l) => l.ruta.startsWith("/vencimientos/resumen")).length;
  const antes = cifrasPedidas();
  p.document.querySelector('#paginador-reporte [data-paginador="siguiente"]').click();
  await esperarHasta(() => texto(p, "paginador-reporte-limite-resumen") === "Mostrando 26–50 de 60 vencimientos");
  assert.equal(ultimoPedido(p, "/vencimientos").get("pagina"), "2");
  assert.equal(cifrasPedidas(), antes);
});

test("reportes: cambiar el orden lo pide al servidor y vuelve a la pagina 1", async () => {
  const p = await abrirReportes(60, 0);
  p.document.querySelector('#paginador-reporte [data-paginador="siguiente"]').click();
  await esperarHasta(() => ultimoPedido(p, "/vencimientos").get("pagina") === "2");
  cambiar(p, "orden", "cliente-desc");
  await esperarHasta(() => ultimoPedido(p, "/vencimientos").get("orden") === "cliente-desc");
  assert.equal(ultimoPedido(p, "/vencimientos").get("pagina"), "1");
  await esperarHasta(() => filas(p.document, "tabla-reporte")[0].children[0].textContent === "Cliente 060");
});

test("reportes: filtrar vuelve a la pagina 1 y manda los filtros a las cifras y al detalle", async () => {
  const p = await abrirReportes(60, 0);
  p.document.querySelector('#paginador-reporte [data-paginador="siguiente"]').click();
  await esperarHasta(() => ultimoPedido(p, "/vencimientos").get("pagina") === "2");
  cambiar(p, "f-estado", "Vencido");
  p.document.getElementById("btn-filtrar").click();
  await esperarHasta(() => p.llamadas.some((l) => l.ruta === "/vencimientos/resumen?estado=Vencido"));
  await esperarHasta(() => ultimoPedido(p, "/vencimientos").get("estado") === "Vencido");
  assert.equal(ultimoPedido(p, "/vencimientos").get("pagina"), "1");
  await esperarHasta(() => /No hay vencimientos en el periodo/.test(texto(p, "estado-reporte")));
  assert.equal(p.document.getElementById("btn-exportar").hidden, true);
});

test("reportes: exportar trae todas las paginas, no solo la que se ve", async () => {
  const p = await abrirReportes(130, 0);
  const descargas = [];
  p.window.descargarArchivo = (nombre, contenido) => descargas.push(contenido);
  p.document.getElementById("btn-exportar").click();
  await esperarHasta(() => descargas.length === 1);
  const lineas = descargas[0]
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/);
  assert.equal(lineas.length, 131, "encabezado + 130 vencimientos");
  const cargas = pedidos(p, "/vencimientos").filter((l) => consultaDe(l).get("limite") === "100");
  assert.deepEqual(
    cargas.map((l) => consultaDe(l).get("pagina")),
    ["1", "2"],
  );
  await esperarHasta(() => p.document.getElementById("btn-exportar").textContent.includes("Exportar"));
});

test("reportes: imprimir dibuja todos los vencimientos y alertas, imprime y vuelve a la pagina que se veia", async () => {
  const p = await abrirReportes(60, 40);
  let filasAlImprimir = null;
  p.window.print = () => {
    filasAlImprimir = {
      vencimientos: filas(p.document, "tabla-reporte").length,
      alertas: filas(p.document, "tabla-alertas").length,
      paginadores: [p.document.getElementById("paginador-reporte").hidden, p.document.getElementById("paginador-alertas").hidden],
    };
  };
  p.document.getElementById("btn-imprimir").click();
  await esperarHasta(() => filasAlImprimir !== null);
  assert.deepEqual(filasAlImprimir, { vencimientos: 60, alertas: 40, paginadores: [true, true] });
  // despues de imprimir se ve otra vez la primera pagina y su control
  await esperarHasta(() => filas(p.document, "tabla-reporte").length === 25);
  assert.equal(filas(p.document, "tabla-alertas").length, 25);
  assert.equal(p.document.getElementById("paginador-reporte").hidden, false);
  assert.equal(p.document.getElementById("btn-imprimir").textContent, "Imprimir reporte");
});

test("reportes: si falla la preparacion de la impresion se avisa y no se imprime", async () => {
  const p = await abrirReportes(60, 0);
  let impreso = false;
  p.window.print = () => {
    impreso = true;
  };
  // desde ahora el servidor deja de responder las paginas completas
  p.window.fetch = async () => ({ status: 500, ok: false, json: async () => ({ mensaje: "Error al listar vencimientos" }) });
  p.document.getElementById("btn-imprimir").click();
  await esperarHasta(() => /Error al listar vencimientos/.test(p.document.body.textContent));
  assert.equal(impreso, false);
  assert.equal(filas(p.document, "tabla-reporte").length, 25, "la pagina que se veia no cambia");
});

test("reportes: las alertas pagan de a 25 y 'Marcar enviada' vuelve a pedir la pagina", async () => {
  const p = await abrirReportes(0, 60, { "PATCH /alertas/1/enviar": { mensaje: "ok" } });
  const q = ultimoPedido(p, "/alertas");
  assert.equal(q.get("activas"), "true");
  assert.equal(q.get("pagina"), "1");
  assert.equal(q.get("limite"), "25");
  assert.equal(texto(p, "paginador-alertas-limite-resumen"), "Mostrando 1–25 de 60 alertas");
  const antes = pedidos(p, "/alertas").length;
  botonesCon(p.document, "Marcar enviada")[0].click();
  await esperarHasta(() => pedidos(p, "/alertas").length === antes + 1);
  assert.ok(p.llamadas.some((l) => l.metodo === "PATCH" && l.ruta === "/alertas/1/enviar"));
});

test("reportes: si las cifras fallan se avisa, pero el detalle sigue", async () => {
  const p = await abrirReportes(5, 0, {
    "GET /vencimientos/resumen": { __status: 500, cuerpo: { mensaje: "Error al resumir los vencimientos" } },
  });
  await esperarHasta(() => /Error al resumir los vencimientos/.test(p.document.body.textContent));
  assert.equal(p.document.getElementById("stat-total").textContent, "—");
  assert.equal(filas(p.document, "tabla-reporte").length, 5);
});

test("panel: pide solo las primeras filas y las cifras ya contadas", async () => {
  const p = await abrirPagina("pages/dashboard.html", {
    rol: "Contador",
    rutas: {
      "GET /vencimientos": vencimientosDe(200),
      "GET /alertas": alertasDe(200),
      "GET /alertas/resumen": { activas: 200, por_vencer: 150, vencidas: 50 },
    },
  });
  await esperarHasta(() => filas(p.document, "tabla-vencimientos").length === 8);
  await esperarHasta(() => filas(p.document, "tabla-alertas-dash").length === 6);
  const q = ultimoPedido(p, "/vencimientos");
  assert.deepEqual([q.get("orden"), q.get("pagina"), q.get("limite")], ["urgencia", "1", "8"]);
  const a = ultimoPedido(p, "/alertas");
  assert.deepEqual([a.get("activas"), a.get("pagina"), a.get("limite")], ["true", "1", "6"]);
  const cifras = [...p.document.querySelectorAll("#stat-row-alertas .num")].map((n) => n.textContent);
  assert.deepEqual(cifras, ["200", "150", "50"]);
  assert.equal(p.document.getElementById("resumen-semana").textContent, "Esta semana: 7 vencimientos en los próximos 7 días.");
  assert.ok(!p.llamadas.some((l) => l.ruta === "/vencimientos" || l.ruta === "/alertas?activas=true"), "no se piden las listas completas");
});

test("panel: sin vencimientos ni alertas muestra los estados vacios", async () => {
  const p = await abrirPagina("pages/dashboard.html", { rol: "Contador", rutas: { "GET /vencimientos": [], "GET /alertas": [] } });
  await esperarHasta(() => /Aún no hay vencimientos registrados/.test(texto(p, "estado-proximos")));
  await esperarHasta(() => /No hay alertas activas por el momento/.test(texto(p, "estado-alertas-dash")));
  assert.deepEqual(
    [...p.document.querySelectorAll("#stat-row-alertas .num")].map((n) => n.textContent),
    ["0", "0", "0"],
  );
});

test("panel: si falla una cifra el panel lo dice en la lista afectada", async () => {
  const p = await abrirPagina("pages/dashboard.html", {
    rol: "Contador",
    rutas: {
      "GET /vencimientos": vencimientosDe(3),
      "GET /alertas": alertasDe(3),
      "GET /vencimientos/resumen": { __status: 500, cuerpo: { mensaje: "Error al resumir los vencimientos" } },
    },
  });
  await esperarHasta(() => /Error al resumir los vencimientos/.test(texto(p, "estado-proximos")));
  await esperarHasta(() => filas(p.document, "tabla-alertas-dash").length === 3);
});
