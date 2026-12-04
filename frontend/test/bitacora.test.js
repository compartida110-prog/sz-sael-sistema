// Pantalla Bitacora (solo Administrador, solo lectura): lista paginada en el servidor, filtros, orden, exportacion y permisos.
const test = require("node:test");
const assert = require("node:assert/strict");
const { abrirPagina, esperarHasta, filas } = require("./helpers");

const personas = [
  { id_usuario: 1, nombres_apellidos: "Usuario de Prueba", usuario: "prueba", rol: "Administrador" },
  { id_usuario: 2, nombres_apellidos: "Maria <b>Quispe</b>", usuario: "mquispe", rol: "Contador" },
];
const registros = [
  {
    id_bitacora: 1,
    fecha_hora: "2026-12-01 08:00:00",
    accion: "Inicio de sesion",
    entidad_afectada: "usuario:prueba",
    id_usuario: 1,
    usuario: "prueba",
    nombres_apellidos: "Usuario de Prueba",
  },
  {
    id_bitacora: 2,
    fecha_hora: "2026-12-02 10:30:15",
    accion: "Registro de cliente",
    entidad_afectada: "cliente:12",
    id_usuario: 2,
    usuario: "mquispe",
    nombres_apellidos: "Maria <b>Quispe</b>",
  },
  {
    id_bitacora: 3,
    fecha_hora: "2026-12-03 09:15:02",
    accion: "Rol de usuario cambiado",
    entidad_afectada: "usuario:mquispe Asistente->Contador",
    id_usuario: 1,
    usuario: "prueba",
    nombres_apellidos: "Usuario de Prueba",
  },
  {
    id_bitacora: 4,
    fecha_hora: "2026-12-03 11:00:00",
    accion: "Generacion de 3 vencimientos del cronograma",
    entidad_afectada: "cronograma:2026-11",
    id_usuario: 2,
    usuario: "mquispe",
    nombres_apellidos: "Maria <b>Quispe</b>",
  },
];

async function abrirBitacora(rol = "Administrador", extra = {}) {
  const p = await abrirPagina("pages/bitacora.html", {
    rol,
    rutas: { "GET /bitacora": registros, "GET /usuarios": personas, ...extra },
  });
  if (rol === "Administrador") await esperarHasta(() => filas(p.document, "tabla-bitacora").length === 4);
  return p;
}
const texto = (el) => el.textContent.replace(/\s+/g, " ").trim();
const cambiar = (p, id, valor) => {
  const el = p.document.getElementById(id);
  el.value = valor;
  el.dispatchEvent(new p.window.Event(el.tagName === "SELECT" || el.type === "date" ? "change" : "input", { bubbles: true }));
};
const consultaDe = (p, ruta = "/bitacora?") =>
  new URLSearchParams(
    p.llamadas
      .filter((l) => l.ruta.startsWith(ruta))
      .at(-1)
      .ruta.split("?")[1],
  );

test("menu: Bitacora solo la ve el Administrador", async () => {
  for (const [rol, ve] of [
    ["Administrador", true],
    ["Contador", false],
    ["Asistente", false],
  ]) {
    const p = await abrirPagina("pages/dashboard.html", { rol, rutas: {} });
    const enlaces = [...p.document.querySelectorAll("#sidebar a.item")].map((a) => a.getAttribute("href"));
    assert.equal(enlaces.includes("bitacora.html"), ve, rol);
  }
});

test("bitacora: pide al servidor la primera pagina, lo mas reciente primero", async () => {
  const p = await abrirBitacora();
  const c = consultaDe(p);
  assert.deepEqual([c.get("orden"), c.get("pagina"), c.get("limite")], ["fecha-desc", "1", "25"]);
  const fs = filas(p.document, "tabla-bitacora");
  assert.match(texto(fs[0].children[0]), /3 dic.? 2026, 11:00/, "la mas reciente arriba");
  assert.match(texto(fs[3].children[0]), /1 dic.? 2026, 08:00/);
});

test("bitacora: las acciones se leen con tilde y los datos se muestran como texto", async () => {
  const p = await abrirBitacora();
  const fs = filas(p.document, "tabla-bitacora");
  assert.equal(texto(fs[0].children[1]), "Generación de 3 vencimientos del cronograma");
  assert.equal(texto(fs[3].children[1]), "Inicio de sesión");
  assert.equal(texto(fs[0].children[2]), "Maria <b>Quispe</b>mquispe", "el nombre con HTML se ve como texto");
  assert.equal(fs[0].querySelector("b"), null);
});

test("bitacora: 'Sobre' nombra el tipo, lee el cambio de rol y lleva a la ficha del cliente", async () => {
  const p = await abrirBitacora();
  const fs = filas(p.document, "tabla-bitacora");
  assert.equal(texto(fs[0].children[3]), "Cronograma 2026-11");
  assert.equal(texto(fs[1].children[3]), "Usuario mquispe Asistente → Contador");
  assert.equal(texto(fs[2].children[3]), "Cliente 12");
  assert.equal(fs[2].children[3].querySelector("a").getAttribute("href"), "cliente.html?id=12");
  assert.equal(fs[1].children[3].querySelector("a"), null, "solo los clientes tienen ficha");
});

test("bitacora: las personas del filtro salen de los usuarios", async () => {
  const p = await abrirBitacora();
  await esperarHasta(() => p.document.querySelectorAll("#f-persona option").length === 3);
  const opciones = [...p.document.querySelectorAll("#f-persona option")].map((o) => [o.value, o.textContent]);
  assert.deepEqual(opciones, [
    ["", "Todas"],
    ["2", "Maria <b>Quispe</b> (mquispe)"],
    ["1", "Usuario de Prueba (prueba)"],
  ]); // por nombre, como los entrega el servidor (orden=nombre-asc)
});

test("bitacora: persona, tipo, fechas y busqueda se piden al servidor y vuelven a la primera pagina", async () => {
  const p = await abrirBitacora();
  cambiar(p, "f-persona", "2");
  await esperarHasta(() => filas(p.document, "tabla-bitacora").length === 2);
  cambiar(p, "f-entidad", "cliente");
  await esperarHasta(() => filas(p.document, "tabla-bitacora").length === 1);
  cambiar(p, "f-entidad", "");
  cambiar(p, "f-persona", "");
  cambiar(p, "f-desde", "2026-12-02");
  cambiar(p, "f-hasta", "2026-12-02");
  await esperarHasta(() => filas(p.document, "tabla-bitacora").length === 1);
  cambiar(p, "f-desde", "");
  cambiar(p, "f-hasta", "");
  cambiar(p, "buscar", "rol");
  await esperarHasta(() => filas(p.document, "tabla-bitacora").length === 1);
  const c = consultaDe(p);
  assert.deepEqual([c.get("buscar"), c.get("pagina"), c.get("id_usuario"), c.get("desde")], ["rol", "1", null, null]);
  const rango = p.llamadas
    .map((l) => new URLSearchParams(l.ruta.split("?")[1] || ""))
    .find((q) => q.get("desde") === "2026-12-02" && q.get("hasta") === "2026-12-02");
  assert.ok(rango, "se pidio el dia completo con desde y hasta");
});

test("bitacora: sin resultados se explica y no se muestra el paginador ni el boton de exportar", async () => {
  const p = await abrirBitacora();
  cambiar(p, "buscar", "zzz");
  await esperarHasta(() => /No hay registros con esos filtros/.test(texto(p.document.getElementById("estado-bitacora"))));
  assert.equal(p.document.getElementById("btn-exportar").hidden, true);
  assert.equal(p.document.getElementById("paginador-bitacora").hidden, true);
});

test("bitacora: sin ningun registro invita a esperar la primera accion", async () => {
  const p = await abrirPagina("pages/bitacora.html", { rol: "Administrador", rutas: { "GET /bitacora": [], "GET /usuarios": personas } });
  await esperarHasta(() => /Aún no hay acciones registradas/.test(texto(p.document.getElementById("estado-bitacora"))));
});

test("bitacora: un rango de fechas al reves se avisa y no se pide al servidor", async () => {
  const p = await abrirBitacora();
  cambiar(p, "f-desde", "2026-12-05"); // solo con "Desde" el rango es valido: se pide
  await esperarHasta(() => /No hay registros/.test(texto(p.document.getElementById("estado-bitacora"))));
  const antes = p.llamadas.filter((l) => l.ruta.startsWith("/bitacora?")).length;
  cambiar(p, "f-hasta", "2026-12-01");
  assert.match(texto(p.document.getElementById("avisos")), /«Desde» no puede ser posterior a «Hasta»/);
  assert.equal(p.llamadas.filter((l) => l.ruta.startsWith("/bitacora?")).length, antes);
});

test("bitacora: la flecha del encabezado invierte el orden por fecha", async () => {
  const p = await abrirBitacora();
  p.document.querySelector("#tabla-bitacora th[data-orden=fecha] button").click();
  await esperarHasta(() => /1 dic.? 2026/.test(texto(filas(p.document, "tabla-bitacora")[0].children[0])));
  assert.equal(consultaDe(p).get("orden"), "fecha-asc");
  assert.equal(p.document.querySelector("#tabla-bitacora th[data-orden=fecha]").getAttribute("aria-sort"), "ascending");
});

test("bitacora: con muchas filas pide la pagina elegida y exportar trae todas las paginas", async () => {
  const muchos = Array.from({ length: 130 }, (_, i) => ({
    id_bitacora: i + 1,
    fecha_hora: `2026-11-${String((i % 28) + 1).padStart(2, "0")} 10:00:00`,
    accion: "Registro de cliente",
    entidad_afectada: `cliente:${i + 1}`,
    id_usuario: 1,
    usuario: "prueba",
    nombres_apellidos: "Usuario de Prueba",
  }));
  const p = await abrirPagina("pages/bitacora.html", {
    rol: "Administrador",
    rutas: { "GET /bitacora": muchos, "GET /usuarios": personas },
  });
  await esperarHasta(() => filas(p.document, "tabla-bitacora").length === 25);
  assert.match(texto(p.document.getElementById("paginador-bitacora")), /Mostrando 1[–-]25 de 130 registros/);
  const descargas = [];
  p.window.descargarArchivo = (nombre, contenido) => descargas.push({ nombre, contenido });
  p.document.getElementById("btn-exportar").click();
  await esperarHasta(() => descargas.length === 1);
  const lineas = descargas[0].contenido.replace(/^﻿/, "").trim().split("\r\n");
  assert.equal(lineas.length, 131, "encabezado + 130 registros");
  assert.equal(lineas[0], "Fecha y hora,Acción,Persona,Usuario,Sobre,Cambios");
  assert.match(descargas[0].nombre, /^bitacora-\d{4}-\d{2}-\d{2}\.csv$/);
  assert.match(texto(p.document.getElementById("avisos")), /Se exportaron 130 registros/);
  // La descarga queda anotada en la bitacora (conjunto y cantidad, sin el contenido)
  await esperarHasta(() => p.llamadas.some((l) => l.metodo === "POST" && l.ruta === "/bitacora/exportaciones"));
  const aviso = p.llamadas.find((l) => l.metodo === "POST" && l.ruta === "/bitacora/exportaciones");
  assert.deepEqual(aviso.body, { conjunto: "bitacora", filas: 130 });
});

test("bitacora: un Contador que llega a la direccion no ve nada ni llama a la API", async () => {
  const p = await abrirBitacora("Contador");
  assert.match(texto(p.document.getElementById("estado-bitacora")), /solo para el Administrador/);
  assert.equal(p.llamadas.filter((l) => l.metodo === "GET").length, 0);
});

test("bitacora: si el servidor falla se muestra el error en la lista", async () => {
  const p = await abrirPagina("pages/bitacora.html", {
    rol: "Administrador",
    rutas: { "GET /bitacora": { __status: 500, cuerpo: { mensaje: "Error al listar la bitacora" } }, "GET /usuarios": personas },
  });
  await esperarHasta(() => /Error al listar la bitacora/.test(texto(p.document.getElementById("estado-bitacora"))));
});

test("bitacora: el detalle del cambio se muestra bajo la accion como texto, con 'antes → despues'", async () => {
  const conCambios = [
    {
      id_bitacora: 5,
      fecha_hora: "2026-12-04 09:00:00",
      accion: "Actualizacion de cliente",
      entidad_afectada: "cliente:12",
      detalle: {
        antes: { telefono: "900000000", direccion: "Av. <b>1</b>", estado: "Activo" },
        despues: { telefono: "911111111", direccion: null, estado: "Inactivo" },
      },
      id_usuario: 1,
      usuario: "prueba",
      nombres_apellidos: "Usuario de Prueba",
    },
    { ...registros[0], id_bitacora: 6, detalle: null },
    { ...registros[1], id_bitacora: 7, detalle: { antes: {}, despues: { campo_nuevo: "x" } } },
    { ...registros[2], id_bitacora: 8, detalle: "no es un objeto" },
  ];
  const p = await abrirBitacora("Administrador", { "GET /bitacora": conCambios });
  const celdas = filas(p.document, "tabla-bitacora").map((tr) => tr.children[1]);
  const items = (celda) => [...celda.querySelectorAll(".bitacora-cambios li")].map((li) => li.textContent);
  assert.deepEqual(items(celdas[0]), ["Teléfono: 900000000 → 911111111", "Dirección: Av. <b>1</b> → (vacío)", "Estado: Activo → Inactivo"]);
  assert.equal(celdas[0].querySelector("b"), null, "el valor se muestra como texto, no como HTML");
  assert.equal(texto(celdas[0]).startsWith("Actualización de cliente"), true, "la accion sigue primero");
  assert.deepEqual(items(celdas[1]), [], "sin detalle no hay lista");
  assert.deepEqual(items(celdas[2]), ["campo_nuevo: (vacío) → x"], "un campo desconocido se muestra con su nombre");
  assert.deepEqual(items(celdas[3]), [], "un detalle que no es objeto se ignora");
});

test("bitacora: las altas, descargas y consultas muestran sus datos (no un antes/despues)", async () => {
  const datos = [
    {
      ...registros[1],
      id_bitacora: 9,
      accion: "Registro de vencimiento",
      entidad_afectada: "vencimiento:3",
      detalle: { datos: { id_cliente: 12, tipo_obligacion: "PDT <i>621</i>", fecha_vencimiento: "2030-01-15" } },
    },
    {
      ...registros[1],
      id_bitacora: 10,
      accion: "Exportacion de datos a CSV",
      entidad_afectada: "exportacion:clientes",
      detalle: { datos: { filas: 31 } },
    },
    {
      ...registros[1],
      id_bitacora: 11,
      accion: "Consulta de documentos del expediente",
      entidad_afectada: "expediente:4",
      detalle: { datos: { documentos: 0 } },
    },
    { ...registros[2], id_bitacora: 12, detalle: { datos: "no es un objeto" } },
  ];
  const p = await abrirBitacora("Administrador", { "GET /bitacora": datos });
  // Se busca cada fila por su accion: el orden en pantalla no importa para lo que se prueba
  const fila = (accion) => filas(p.document, "tabla-bitacora").find((tr) => texto(tr.children[1]).startsWith(accion));
  const items = (tr) => [...tr.children[1].querySelectorAll(".bitacora-cambios li")].map((li) => li.textContent);
  assert.deepEqual(items(fila("Registro de vencimiento")), [
    "Cliente n.º: 12",
    "Obligación: PDT <i>621</i>",
    "Fecha de vencimiento: 2030-01-15",
  ]);
  assert.equal(fila("Registro de vencimiento").querySelector("i"), null, "los valores se muestran como texto");
  assert.deepEqual(items(fila("Exportación de datos")), ["Filas: 31"]);
  assert.deepEqual(items(fila("Consulta de documentos")), ["Documentos: 0"], "un cero es un dato, no un vacio");
  assert.deepEqual(items(fila("Rol de usuario")), [], "un detalle sin forma conocida se ignora");
  assert.match(texto(fila("Exportación de datos").children[3]), /Exportación clientes/);
  assert.match(texto(fila("Consulta de documentos").children[3]), /Expediente 4/);
});

test("bitacora: exportar incluye los cambios en su propia columna", async () => {
  const conCambios = [
    {
      ...registros[1],
      accion: "Actualizacion de cliente",
      detalle: { antes: { telefono: "900" }, despues: { telefono: "911", estado: "Inactivo" } },
    },
    { ...registros[0], detalle: null },
  ];
  const p = await abrirPagina("pages/bitacora.html", {
    rol: "Administrador",
    rutas: { "GET /bitacora": conCambios, "GET /usuarios": personas },
  });
  await esperarHasta(() => filas(p.document, "tabla-bitacora").length === 2);
  const descargas = [];
  p.window.descargarArchivo = (nombre, contenido) => descargas.push(contenido);
  p.document.getElementById("btn-exportar").click();
  await esperarHasta(() => descargas.length === 1);
  const lineas = descargas[0].replace(/^﻿/, "").trim().split("\r\n");
  assert.match(lineas.join("\n"), /Teléfono: 900 → 911; Estado: \(vacío\) → Inactivo/);
  assert.equal(lineas[2].endsWith(","), true, "sin detalle la columna queda vacia");
});
