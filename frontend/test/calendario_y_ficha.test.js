// Calendario tributario (lista agrupada por plazo, vistas Semana y Mes) y ficha del cliente.
const test = require("node:test");
const assert = require("node:assert/strict");
const { abrirPagina, esperarHasta, filas, responderFecha } = require("./helpers");

// Fecha "YYYY-MM-DD" a N dias de hoy (calendario local, igual que el frontend).
function enDias(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const HOY = enDias(0);
const primeroDelMesSiguiente = (() => {
  const d = new Date();
  const t = d.getFullYear() * 12 + d.getMonth() + 1;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}-01`;
})();

const ev = (p, codigo) => JSON.parse(JSON.stringify(p.window.eval(codigo))); // evita arreglos de otro "realm" de jsdom
const clic = (p, el) => el.dispatchEvent(new p.window.MouseEvent("click", { bubbles: true }));
const tecla = (p, el, key) => el.dispatchEvent(new p.window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
const botonVista = (p, vista) => p.document.querySelector(`[data-vista="${vista}"]`);
const celdaDia = (p, dia) => p.document.querySelector(`#tabla-calendario [data-dia="${dia}"]`);

// ---------- Lista agrupada por plazo ----------
// Llegan en el orden por urgencia que entrega el servidor (GET /vencimientos?orden=urgencia).
const venc = [
  {
    id_vencimiento: 5,
    id_cliente: 5,
    razon_social_nombres: "Delta SAC",
    tipo_obligacion: "Renta",
    fecha_vencimiento: enDias(-30),
    estado: "Vencido",
  },
  {
    id_vencimiento: 3,
    id_cliente: 3,
    razon_social_nombres: "Alfa SAC",
    tipo_obligacion: "Renta",
    fecha_vencimiento: enDias(-4),
    estado: "Vencido",
  },
  {
    id_vencimiento: 6,
    id_cliente: 6,
    razon_social_nombres: "Hoy SAC",
    tipo_obligacion: "Libros",
    fecha_vencimiento: HOY,
    estado: "Pendiente",
  },
  {
    id_vencimiento: 2,
    id_cliente: 2,
    razon_social_nombres: "Beta SAC",
    tipo_obligacion: "PLAME",
    fecha_vencimiento: enDias(2),
    estado: "Pendiente",
  },
  {
    id_vencimiento: 1,
    id_cliente: 1,
    razon_social_nombres: "Zeta SAC",
    tipo_obligacion: "IGV",
    fecha_vencimiento: enDias(10),
    estado: "Pendiente",
  },
  {
    id_vencimiento: 4,
    id_cliente: 4,
    razon_social_nombres: "Gama SAC",
    tipo_obligacion: "IGV",
    fecha_vencimiento: enDias(-20),
    estado: "Cumplido",
  },
];

async function abrirLista(rol = "Administrador", datos = venc) {
  const p = await abrirPagina("pages/vencimientos.html", { rol, rutas: { "GET /vencimientos": datos, "GET /clientes": [] } });
  await esperarHasta(() => filas(p.document, "tabla-vencimientos").length === datos.length);
  return p;
}

test("lista: por urgencia se parte en bloques con su encabezado y cantidad", async () => {
  const p = await abrirLista();
  const encabezados = [...p.document.querySelectorAll("#tabla-vencimientos .fila-grupo th")].map((th) =>
    th.textContent.replace(/\s+/g, " ").trim(),
  );
  const resto = enDias(10).slice(0, 7) === HOY.slice(0, 7) ? "Resto de este mes" : "Más adelante";
  assert.deepEqual(encabezados, ["Vencidos (2)", "Vencen hoy (1)", "Próximos 7 días (1)", `${resto} (1)`, "Cumplidos (1)"]);
  // cada encabezado esta justo antes de sus filas
  const orden = [...p.document.querySelectorAll("#tabla-vencimientos tbody tr")].map((tr) =>
    tr.classList.contains("fila-grupo") ? `# ${tr.textContent.replace(/\s+/g, " ").trim()}` : tr.children[0].textContent.trim(),
  );
  assert.deepEqual(orden.slice(0, 4), ["# Vencidos (2)", "Delta SAC", "Alfa SAC", "# Vencen hoy (1)"]);
});

test("lista: los encabezados de grupo no cuentan como datos ni se etiquetan, y desaparecen con otro orden", async () => {
  const p = await abrirLista();
  assert.equal(filas(p.document, "tabla-vencimientos").length, venc.length);
  assert.equal(p.document.querySelector("#tabla-vencimientos .fila-grupo th").dataset.etiqueta, undefined);
  const lista = p.document.getElementById("orden");
  lista.value = "cliente-asc";
  lista.dispatchEvent(new p.window.Event("change"));
  await esperarHasta(() => p.document.querySelectorAll("#tabla-vencimientos .fila-grupo").length === 0);
  assert.equal(filas(p.document, "tabla-vencimientos").length, venc.length);
});

test("lista: el nombre del cliente lleva a su ficha", async () => {
  const p = await abrirLista();
  const enlace = filas(p.document, "tabla-vencimientos")[0].querySelector("a.enlace-cliente");
  assert.equal(enlace.getAttribute("href"), "cliente.html?id=5");
  assert.equal(enlace.textContent, "Delta SAC");
});

// ---------- Aritmetica de fechas ----------
test("calendario: el mes se dibuja de lunes a domingo y se puede mover por mes y por semana", async () => {
  const p = await abrirLista();
  // 1 de diciembre de 2026 es martes: la rejilla empieza el lunes 30 de noviembre y termina el domingo 3 de enero
  assert.deepEqual(ev(p, "rangoDeVista('mes', '2026-12-15')"), { desde: "2026-11-30", hasta: "2027-01-03" });
  assert.deepEqual(ev(p, "rangoDeVista('semana', '2026-12-03')"), { desde: "2026-11-30", hasta: "2026-12-06" });
  assert.equal(ev(p, "diasDelRango(rangoDeVista('mes', '2026-12-15')).length"), 35);
  assert.equal(ev(p, "moverAncla('mes', '2026-12-15', 1)"), "2027-01-01");
  assert.equal(ev(p, "moverAncla('mes', '2026-01-20', -1)"), "2025-12-01");
  assert.equal(ev(p, "moverAncla('semana', '2026-12-30', 1)"), "2027-01-06");
  assert.equal(ev(p, "tituloDeVista('mes', '2026-12-15')"), "diciembre de 2026");
  assert.equal(ev(p, "tituloDeVista('semana', '2026-12-03')"), "30 nov – 6 dic 2026");
  assert.equal(ev(p, "tituloDeVista('semana', '2026-12-30')"), "28 dic 2026 – 3 ene 2027");
  assert.equal(ev(p, "etiquetaDeDia('2026-12-15')"), "martes 15 de diciembre");
  assert.equal(ev(p, "etiquetaDeDia('2028-02-29')"), "martes 29 de febrero"); // año bisiesto
});

// ---------- Vista Mes ----------
const delDia = [
  {
    id_vencimiento: 1,
    id_cliente: 1,
    razon_social_nombres: "Hoy SAC",
    tipo_obligacion: "IGV",
    fecha_vencimiento: HOY,
    estado: "Pendiente",
  },
  {
    id_vencimiento: 2,
    id_cliente: 2,
    razon_social_nombres: "Hoy Dos SAC",
    tipo_obligacion: "Renta",
    fecha_vencimiento: HOY,
    estado: "Cumplido",
  },
  {
    id_vencimiento: 3,
    id_cliente: 3,
    razon_social_nombres: "Futuro SAC",
    tipo_obligacion: "PLAME",
    fecha_vencimiento: primeroDelMesSiguiente,
    estado: "Pendiente",
  },
];

async function abrirMes(rol = "Administrador") {
  const p = await abrirLista(rol, delDia);
  clic(p, botonVista(p, "mes"));
  await esperarHasta(() => celdaDia(p, HOY));
  return p;
}

test("mes: cambia de vista, oculta lo propio de la lista y deja elegido el dia de hoy con su detalle", async () => {
  const p = await abrirMes();
  assert.equal(botonVista(p, "mes").getAttribute("aria-pressed"), "true");
  assert.equal(botonVista(p, "lista").getAttribute("aria-pressed"), "false");
  assert.equal(p.document.getElementById("seccion-lista").hidden, true);
  assert.equal(p.document.getElementById("seccion-calendario").hidden, false);
  assert.ok(
    [...p.document.querySelectorAll("[data-solo-lista]")].every((e) => e.hidden),
    "Plazo y Ordenar solo van con la lista",
  );
  assert.equal(p.document.getElementById("btn-exportar").hidden, true);
  assert.match(p.document.getElementById("titulo-calendario").textContent, /^[a-zñé]+ de \d{4}$/);

  const hoy = celdaDia(p, HOY);
  assert.equal(hoy.getAttribute("aria-pressed"), "true");
  assert.match(hoy.getAttribute("aria-label"), /\(hoy\), 2 vencimientos$/);
  assert.match(p.document.getElementById("titulo-detalle-dia").textContent, /^Vencimientos del /);
  await esperarHasta(() => p.document.querySelectorAll("#detalle-dia .lista-venc__item").length === 2);
  const items = [...p.document.querySelectorAll("#detalle-dia .lista-venc__item")];
  assert.equal(items.length, 2);
  assert.match(items[0].textContent, /Hoy SAC/, "lo pendiente va antes que lo cumplido");
  assert.match(items[1].textContent, /Cumplido/);
  assert.equal(items[0].querySelector("a").getAttribute("href"), "cliente.html?id=1");
});

test("mes: cada dia anuncia cuantos vencimientos tiene; los nombres de la rejilla no se leen dos veces", async () => {
  const p = await abrirMes();
  const celda = celdaDia(p, HOY).closest("td");
  assert.ok(celda.classList.contains("cal-dia--hoy"));
  assert.ok(celda.classList.contains("cal-dia--pendiente"), "manda el peor estado del dia");
  const lista = celda.querySelector(".cal-lista");
  assert.equal(lista.getAttribute("aria-hidden"), "true");
  assert.equal(lista.querySelectorAll(".cal-chip").length, 2);
  const total = p.document.querySelectorAll("#tabla-calendario td").length;
  assert.ok(total >= 28 && total % 7 === 0, `la rejilla tiene semanas completas (${total} celdas)`);
  assert.equal(p.document.querySelectorAll('#tabla-calendario button[tabindex="0"]').length, 1, "un solo dia entra en el orden del Tab");
});

test("mes: Siguiente muestra el mes que viene, se elige un dia y se marca cumplido desde su detalle", async () => {
  const p = await abrirMes();
  const mesActual = p.document.getElementById("titulo-calendario").textContent;
  p.document.getElementById("cal-siguiente").click();
  await esperarHasta(() => p.document.getElementById("titulo-calendario").textContent !== mesActual);
  const dia = celdaDia(p, primeroDelMesSiguiente);
  assert.match(dia.getAttribute("aria-label"), /1 vencimiento$/);
  assert.equal(p.document.querySelector("#detalle-dia .lista-venc__item"), null, "hoy ya no esta a la vista: se limpia el dia elegido");
  assert.match(p.document.getElementById("detalle-dia").textContent, /Elija un día/);
  clic(p, dia);
  assert.equal(celdaDia(p, primeroDelMesSiguiente).getAttribute("aria-pressed"), "true");
  assert.equal(p.document.activeElement.dataset.dia, primeroDelMesSiguiente, "el foco se queda en el dia elegido");
  await esperarHasta(() => /Futuro SAC/.test(p.document.getElementById("detalle-dia").textContent));
  const boton = [...p.document.querySelectorAll("#detalle-dia button")].find((b) => b.textContent === "Marcar cumplido");
  assert.ok(boton);
  boton.click();
  await responderFecha(p, { fecha: "2026-11-30" });
  await esperarHasta(() => p.llamadas.some((l) => l.metodo === "PATCH"));
  const patch = p.llamadas.find((l) => l.metodo === "PATCH");
  assert.equal(patch.ruta, "/vencimientos/3/estado");
  assert.deepEqual(patch.body, { estado: "Cumplido", fecha_cumplimiento: "2026-11-30" });
});

test("mes: Hoy vuelve al mes actual y elige el dia de hoy; Anterior retrocede", async () => {
  const p = await abrirMes();
  const titulo = p.document.getElementById("titulo-calendario");
  const actual = titulo.textContent;
  p.document.getElementById("cal-anterior").click();
  await esperarHasta(() => titulo.textContent !== actual);
  p.document.getElementById("cal-hoy").click();
  await esperarHasta(() => titulo.textContent === actual);
  assert.equal(celdaDia(p, HOY).getAttribute("aria-pressed"), "true");
});

test("mes: un Asistente ve el detalle sin el boton de marcar cumplido", async () => {
  const p = await abrirMes("Asistente");
  await esperarHasta(() => p.document.querySelectorAll("#detalle-dia .lista-venc__item").length === 2);
  assert.ok(![...p.document.querySelectorAll("#detalle-dia button")].some((b) => b.textContent === "Marcar cumplido"));
});

test("mes: el filtro de estado vuelve a pedir los datos y se queda en el calendario", async () => {
  const p = await abrirMes();
  const lista = p.document.getElementById("f-estado");
  lista.value = "Vencido";
  lista.dispatchEvent(new p.window.Event("change"));
  // se piden las cifras de los dias que se ven (desde / hasta) ya filtradas por estado
  await esperarHasta(() =>
    p.llamadas.some((l) =>
      /^\/vencimientos\/calendario\?desde=\d{4}-\d\d-\d\d&hasta=\d{4}-\d\d-\d\d&por_dia=3&estado=Vencido$/.test(l.ruta),
    ),
  );
  assert.equal(p.document.getElementById("seccion-calendario").hidden, false);
});

test("mes: con las flechas se pasa de un dia a otro, una semana arriba o abajo", async () => {
  const p = await abrirMes();
  const hoy = celdaDia(p, HOY);
  hoy.focus();
  tecla(p, hoy, "ArrowRight");
  const manana = p.window.eval(`sumarDias("${HOY}", 1)`);
  if (celdaDia(p, manana)) {
    assert.equal(p.document.activeElement.dataset.dia, manana);
    assert.equal(celdaDia(p, manana).tabIndex, 0);
    assert.equal(celdaDia(p, HOY).tabIndex, -1);
  }
  tecla(p, p.document.activeElement, "ArrowUp");
  // una semana antes puede caer en el mes anterior: se piden sus datos y el foco llega al dia destino
  await esperarHasta(() => p.document.activeElement.dataset.dia && p.document.activeElement.dataset.dia < manana);
  assert.ok(p.document.activeElement.dataset.dia < manana, "arriba es una semana antes");
});

// ---------- Vista Semana ----------
test("semana: una sola fila de siete dias; Siguiente avanza una semana y las flechas cruzan de semana", async () => {
  const p = await abrirLista("Administrador", delDia);
  clic(p, botonVista(p, "semana"));
  await esperarHasta(() => celdaDia(p, HOY));
  assert.equal(p.document.querySelectorAll("#tabla-calendario tbody tr").length, 1);
  assert.equal(p.document.querySelectorAll("#tabla-calendario tbody td").length, 7);
  assert.ok(p.document.getElementById("tabla-calendario").classList.contains("calendario--semana"));
  assert.ok(celdaDia(p, HOY), "la semana incluye hoy");
  const titulo = p.document.getElementById("titulo-calendario");
  const semana = titulo.textContent;
  assert.match(semana, /^\d+ [a-z]+( \d{4})? – \d+ [a-z]+ \d{4}$/);
  const domingo = [...p.document.querySelectorAll("#tabla-calendario [data-dia]")].pop();
  domingo.focus();
  tecla(p, domingo, "ArrowRight");
  await esperarHasta(() => titulo.textContent !== semana); // pasa a la semana siguiente
  const lunes = p.window.eval(`sumarDias("${domingo.dataset.dia}", 1)`);
  await esperarHasta(() => p.document.activeElement.dataset.dia === lunes);
  p.document.getElementById("cal-hoy").click();
  await esperarHasta(() => titulo.textContent === semana);
});

test("semana: al volver a la lista se muestran de nuevo el plazo, el orden y el detalle desaparece", async () => {
  const p = await abrirLista("Administrador", delDia);
  clic(p, botonVista(p, "semana"));
  clic(p, botonVista(p, "lista"));
  await esperarHasta(() => filas(p.document, "tabla-vencimientos").length === delDia.length);
  assert.equal(p.document.getElementById("seccion-lista").hidden, false);
  assert.equal(p.document.getElementById("seccion-calendario").hidden, true);
  assert.equal(p.document.getElementById("seccion-detalle").hidden, true);
  assert.ok([...p.document.querySelectorAll("[data-solo-lista]")].every((e) => !e.hidden));
  assert.equal(p.document.getElementById("btn-exportar").hidden, false);
});

test("calendario: los datos con HTML se muestran como texto en la rejilla y en el detalle", async () => {
  const mal = [
    {
      id_vencimiento: 9,
      id_cliente: 9,
      razon_social_nombres: "<img src=x onerror=alert(1)>",
      tipo_obligacion: "<b>IGV</b>",
      fecha_vencimiento: HOY,
      estado: "Pendiente",
    },
  ];
  const p = await abrirLista("Administrador", mal);
  clic(p, botonVista(p, "mes"));
  await esperarHasta(() => p.document.querySelector(".cal-chip"));
  assert.equal(p.document.querySelectorAll("#tabla-calendario img, #detalle-dia img, #detalle-dia b").length, 0);
  assert.match(p.document.querySelector(".cal-chip").textContent, /<img src=x onerror=alert\(1\)>/);
  assert.equal(p.alertas.length, 0);
});

// ---------- Ficha del cliente ----------
const cliente = {
  id_cliente: 7,
  tipo_cliente: "Juridica",
  razon_social_nombres: "Comercial Andina SAC",
  numero_documento: "20602219250",
  telefono: "987654321",
  correo: "contacto@andina.pe",
  direccion: null,
  estado: "Activo",
};
// En el orden por urgencia que entrega el servidor (GET /vencimientos?id_cliente=7&orden=urgencia): vencido, pendiente, cumplido.
const vencDelCliente = [
  {
    id_vencimiento: 22,
    id_cliente: 7,
    razon_social_nombres: "Comercial Andina SAC",
    tipo_obligacion: "Renta",
    fecha_vencimiento: enDias(-3),
    estado: "Vencido",
  },
  {
    id_vencimiento: 21,
    id_cliente: 7,
    razon_social_nombres: "Comercial Andina SAC",
    tipo_obligacion: "IGV",
    fecha_vencimiento: enDias(6),
    estado: "Pendiente",
    observaciones: "Periodo 11/2026 (cronograma)",
  },
  {
    id_vencimiento: 23,
    id_cliente: 7,
    razon_social_nombres: "Comercial Andina SAC",
    tipo_obligacion: "PLAME",
    fecha_vencimiento: enDias(-20),
    estado: "Cumplido",
  },
];
const expedientes = [
  {
    id_expediente: 1,
    id_cliente: 7,
    nombre: "Declaraciones 2026",
    estado: "Abierto",
    fecha_creacion: "2026-01-10T10:00:00.000Z",
    total_documentos: 2,
  },
  {
    id_expediente: 2,
    id_cliente: 7,
    nombre: "Contratos",
    estado: "Cerrado",
    fecha_creacion: "2025-06-02T10:00:00.000Z",
    total_documentos: 0,
  },
];
const rutasFicha = {
  "GET /clientes/7": cliente,
  // El servidor filtra por id_cliente, ordena y pagina; las cifras salen de /vencimientos/resumen?id_cliente=7
  "GET /vencimientos": vencDelCliente,
  "GET /clientes/7/expedientes": expedientes,
  // Los documentos de todos los expedientes del cliente, el mas reciente primero (siempre paginados)
  "GET /clientes/7/documentos": [
    {
      id_documento: 1,
      id_expediente: 1,
      expediente: "Declaraciones 2026",
      nombre_archivo: "igv_nov.pdf",
      tipo_documento: "Declaracion",
      fecha_subida: "2026-12-01T10:00:00.000Z",
      tamano_bytes: 4096,
    },
    {
      id_documento: 2,
      id_expediente: 1,
      expediente: "Declaraciones 2026",
      nombre_archivo: "planilla.xlsx",
      tipo_documento: "Otro",
      fecha_subida: "2026-11-20T10:00:00.000Z",
    },
  ],
};

async function abrirFicha({ rol = "Administrador", rutas = rutasFicha, consulta = "?id=7" } = {}) {
  const p = await abrirPagina("pages/cliente.html", { rol, rutas, consulta });
  return p;
}
const textoDe = (p, id) => p.document.getElementById(id).textContent.replace(/\s+/g, " ").trim();

test("ficha: muestra los datos del cliente y las cifras de sus vencimientos", async () => {
  const p = await abrirFicha();
  await esperarHasta(() => filas(p.document, "tabla-ficha-venc").length === 3);
  assert.equal(textoDe(p, "ficha-nombre"), "Comercial Andina SAC");
  assert.match(textoDe(p, "ficha-estado"), /Activo/);
  const datos = [...p.document.querySelectorAll("#ficha-datos > div")].map(
    (d) => `${d.querySelector("dt").textContent}: ${d.querySelector("dd").textContent}`,
  );
  assert.deepEqual(datos, [
    "Tipo de cliente: Persona jurídica",
    "RUC: 20602219250",
    "Teléfono: 987654321",
    "Correo: contacto@andina.pe",
    "Dirección: No registrado",
  ]);
  await esperarHasta(
    () => /Expedientes/.test(textoDe(p, "ficha-cifras")) && p.document.querySelectorAll("#ficha-cifras .num")[3].textContent === "2",
  );
  const cifras = [...p.document.querySelectorAll("#ficha-cifras .stat-card")].map(
    (c) => `${c.querySelector(".label").textContent}:${c.querySelector(".num").textContent}`,
  );
  assert.deepEqual(cifras, ["Pendientes:1", "Vencidos:1", "Cumplidos:1", "Expedientes:2"]);
  assert.match(p.document.title, /Ficha de Comercial Andina SAC/);
  assert.equal(p.document.querySelector("#sidebar a.active").getAttribute("href"), "clientes.html", "el menu sigue en Clientes");
});

test("ficha: pide solo los vencimientos de ese cliente y los ordena por urgencia", async () => {
  const p = await abrirFicha();
  await esperarHasta(() => filas(p.document, "tabla-ficha-venc").length === 3);
  assert.ok(p.llamadas.some((l) => l.ruta === "/vencimientos?id_cliente=7&orden=urgencia&pagina=1&limite=10"));
  assert.ok(
    p.llamadas.some((l) => l.ruta === "/vencimientos/resumen?id_cliente=7"),
    "las cifras las cuenta el servidor",
  );
  assert.deepEqual(
    filas(p.document, "tabla-ficha-venc").map((f) => f.children[0].textContent),
    ["Renta", "IGV", "PLAME"],
  );
  assert.match(filas(p.document, "tabla-ficha-venc")[1].textContent, /Periodo 11\/2026 \(cronograma\)/);
});

test("ficha: lista los expedientes con su cantidad de documentos y todos los documentos juntos", async () => {
  const p = await abrirFicha();
  await esperarHasta(() => filas(p.document, "tabla-ficha-doc").length === 2);
  const exp = filas(p.document, "tabla-ficha-exp").map((f) => [...f.cells].map((c) => c.textContent.trim()).slice(0, 3));
  assert.deepEqual(exp, [
    ["Declaraciones 2026", "Abierto", "2"],
    ["Contratos", "Cerrado", "0"],
  ]);
  const docs = filas(p.document, "tabla-ficha-doc").map((f) => [...f.cells].map((c) => c.textContent.trim()).slice(0, 3));
  assert.deepEqual(docs, [
    ["igv_nov.pdf", "Declaración", "Declaraciones 2026"],
    ["planilla.xlsx", "Otro", "Declaraciones 2026"],
  ]);
});

test("ficha: un cliente sin vencimientos, expedientes ni documentos lo explica en cada bloque", async () => {
  const p = await abrirFicha({
    rutas: { "GET /clientes/7": cliente, "GET /vencimientos": [], "GET /clientes/7/expedientes": [] },
  });
  await esperarHasta(() => !p.document.getElementById("estado-ficha-doc").hidden);
  assert.match(textoDe(p, "estado-ficha-venc"), /no tiene vencimientos/);
  assert.match(textoDe(p, "estado-ficha-exp"), /no tiene expedientes/);
  assert.match(textoDe(p, "estado-ficha-doc"), /no tiene documentos/);
});

test("ficha: si falla la lectura de los documentos lo dice en su bloque y el resto sigue a la vista", async () => {
  const rutas = { ...rutasFicha, "GET /clientes/7/documentos": { __status: 500, cuerpo: { mensaje: "Error" } } };
  const p = await abrirFicha({ rutas });
  await esperarHasta(() => !p.document.getElementById("estado-ficha-doc").hidden);
  assert.match(textoDe(p, "estado-ficha-doc"), /No se pudo cargar la información/);
  await esperarHasta(() => filas(p.document, "tabla-ficha-exp").length === 2);
  assert.equal(filas(p.document, "tabla-ficha-venc").length, 3);
});

test("ficha: los vencimientos y los documentos se piden de a una pagina; las cifras cuentan todos", async () => {
  const muchos = Array.from({ length: 23 }, (_, i) => ({
    id_vencimiento: 100 + i,
    id_cliente: 7,
    razon_social_nombres: "Comercial Andina SAC",
    tipo_obligacion: `Obligacion ${String(i + 1).padStart(2, "0")}`,
    fecha_vencimiento: enDias(i + 1),
    estado: "Pendiente",
  }));
  const docs = Array.from({ length: 12 }, (_, i) => ({
    id_documento: i + 1,
    id_expediente: 1,
    expediente: "Declaraciones 2026",
    nombre_archivo: `doc_${String(i + 1).padStart(2, "0")}.pdf`,
    tipo_documento: "Otro",
    fecha_subida: "2026-12-01T10:00:00.000Z",
  }));
  const p = await abrirFicha({ rutas: { ...rutasFicha, "GET /vencimientos": muchos, "GET /clientes/7/documentos": docs } });
  await esperarHasta(() => filas(p.document, "tabla-ficha-venc").length === 10);
  assert.equal(p.document.querySelectorAll("#ficha-cifras .num")[0].textContent, "23", "las cifras son de todos, no de la pagina");
  assert.equal(textoDe(p, "paginador-ficha-venc-limite-resumen"), "Mostrando 1–10 de 23 vencimientos");
  p.document.querySelector("#paginador-ficha-venc [data-paginador=siguiente]").click();
  await esperarHasta(() => /Página 2 de 3/.test(textoDe(p, "paginador-ficha-venc-limite-pagina")));
  assert.ok(p.llamadas.some((l) => l.ruta === "/vencimientos?id_cliente=7&orden=urgencia&pagina=2&limite=10"));
  assert.equal(filas(p.document, "tabla-ficha-venc")[0].children[0].textContent, "Obligacion 11");

  await esperarHasta(() => filas(p.document, "tabla-ficha-doc").length === 10);
  assert.equal(textoDe(p, "paginador-ficha-doc-limite-resumen"), "Mostrando 1–10 de 12 documentos");
  p.document.querySelector("#paginador-ficha-doc [data-paginador=siguiente]").click();
  await esperarHasta(() => filas(p.document, "tabla-ficha-doc").length === 2);
  assert.ok(p.llamadas.some((l) => l.ruta === "/clientes/7/documentos?pagina=2&limite=10"));
  assert.ok(!p.llamadas.some((l) => /\/expedientes\/\d+\/documentos/.test(l.ruta)), "ya no se piden los documentos de uno en uno");
});

test("ficha: 'Marcar cumplido' actualiza la tabla y las cifras", async () => {
  const vivos = vencDelCliente.map((v) => ({ ...v }));
  const rutas = {
    ...rutasFicha,
    "GET /vencimientos": () => vivos.map((v) => ({ ...v })),
    "PATCH /vencimientos/22/estado": () => {
      vivos.find((v) => v.id_vencimiento === 22).estado = "Cumplido";
      return { mensaje: "ok" };
    },
  };
  const p = await abrirFicha({ rutas });
  await esperarHasta(() => filas(p.document, "tabla-ficha-venc").length === 3);
  const boton = [...filas(p.document, "tabla-ficha-venc")[0].querySelectorAll("button")].find((b) => b.textContent === "Marcar cumplido");
  boton.click();
  await responderFecha(p);
  await esperarHasta(() => p.llamadas.some((l) => l.metodo === "PATCH"));
  assert.match(p.llamadas.find((l) => l.metodo === "PATCH").body.fecha_cumplimiento, /^\d{4}-\d{2}-\d{2}$/);
  await esperarHasta(() => p.document.querySelectorAll("#ficha-cifras .num")[1].textContent === "0");
  assert.equal(p.document.querySelectorAll("#ficha-cifras .num")[2].textContent, "2");
});

test("ficha: un Asistente la ve sin botones de accion", async () => {
  const p = await abrirFicha({ rol: "Asistente" });
  await esperarHasta(() => filas(p.document, "tabla-ficha-venc").length === 3);
  assert.equal(p.document.querySelectorAll("#tabla-ficha-venc button").length, 0);
});

test("ficha: un cliente que no existe (404) muestra el motivo y no pide nada mas", async () => {
  const p = await abrirFicha({ rutas: { "GET /clientes/7": { __status: 404, cuerpo: { mensaje: "Cliente no encontrado" } } } });
  await esperarHasta(() => !p.document.getElementById("estado-ficha").hidden && /No se encontró/.test(textoDe(p, "estado-ficha")));
  assert.equal(p.document.getElementById("lista-ficha").hidden, true);
  assert.ok(!p.llamadas.some((l) => /vencimientos|expedientes/.test(l.ruta)));
});

test("ficha: sin id o con un id que no es numero no consulta nada", async () => {
  for (const consulta of ["", "?id=abc", "?id=-1", "?id=7;drop"]) {
    const p = await abrirFicha({ consulta });
    assert.match(textoDe(p, "estado-ficha"), /No se indicó qué cliente abrir/, consulta);
    assert.equal(p.llamadas.length, 0, consulta);
  }
});

test("ficha: los datos con HTML se muestran como texto", async () => {
  const mal = { ...cliente, razon_social_nombres: "<img src=x onerror=alert(1)>", correo: "<b>x</b>@a.pe" };
  const p = await abrirFicha({ rutas: { ...rutasFicha, "GET /clientes/7": mal } });
  await esperarHasta(() => /onerror/.test(textoDe(p, "ficha-nombre")));
  assert.equal(p.document.querySelectorAll("#lista-ficha img, #ficha-datos b").length, 0);
  assert.equal(p.alertas.length, 0);
});

test("clientes: el nombre de cada cliente lleva a su ficha", async () => {
  const p = await abrirPagina("pages/clientes.html", {
    rol: "Administrador",
    rutas: {
      "GET /clientes": [
        {
          id_cliente: 7,
          tipo_cliente: "Juridica",
          razon_social_nombres: "Comercial Andina SAC",
          numero_documento: "20602219250",
          estado: "Activo",
        },
      ],
    },
  });
  await esperarHasta(() => filas(p.document, "tabla-clientes").length === 1);
  const enlace = filas(p.document, "tabla-clientes")[0].querySelector("a.enlace-cliente");
  assert.equal(enlace.getAttribute("href"), "cliente.html?id=7");
  assert.equal(enlace.textContent, "Comercial Andina SAC");
});

test("ficha: los documentos con archivo guardado se pueden descargar desde la ficha", async () => {
  const p = await abrirFicha({ rutas: { ...rutasFicha, "GET /documentos/1/archivo": { ok: true } } });
  await esperarHasta(() => filas(p.document, "tabla-ficha-doc").length === 2);
  const filasDoc = filas(p.document, "tabla-ficha-doc");
  const botones = filasDoc.map((f) => f.querySelectorAll("button").length);
  assert.equal(botones[0], 1, "el que tiene archivo");
  assert.ok(
    botones.slice(1).every((n) => n === 0),
    "los que son solo referencia no tienen boton",
  );
  const entregados = [];
  p.window.guardarBlob = (blob, nombre) => entregados.push(nombre);
  filasDoc[0].querySelector("button").click();
  await esperarHasta(() => entregados.length === 1);
  assert.equal(entregados[0], "igv_nov.pdf");
  assert.ok(p.llamadas.some((l) => l.metodo === "GET" && l.ruta === "/documentos/1/archivo"));
});

test("ficha: los expedientes se piden de a una pagina; la cifra cuenta todos y al pasar de pagina no se vuelven a pedir los documentos", async () => {
  const expedientes = Array.from({ length: 12 }, (_, i) => ({
    id_expediente: i + 1,
    id_cliente: 7,
    nombre: `Expediente ${String(i + 1).padStart(2, "0")}`,
    estado: "Abierto",
    total_documentos: 0,
    fecha_creacion: "2026-11-01T10:00:00.000Z",
  }));
  const p = await abrirFicha({ rutas: { ...rutasFicha, "GET /clientes/7/expedientes": expedientes } });
  await esperarHasta(() => filas(p.document, "tabla-ficha-exp").length === 10);
  assert.equal(textoDe(p, "paginador-ficha-exp-limite-resumen"), "Mostrando 1–10 de 12 expedientes");
  const cifras = [...p.document.querySelectorAll("#ficha-cifras > *")].map((c) => c.textContent.replace(/\s+/g, " ").trim());
  assert.match(cifras[3], /12/, "la cifra de expedientes es el total, no el de la pagina");
  await esperarHasta(() => filas(p.document, "tabla-ficha-doc").length === 2);
  const documentosAntes = p.llamadas.filter((l) => l.ruta.startsWith("/clientes/7/documentos")).length;

  p.document.querySelector("#paginador-ficha-exp [data-paginador=siguiente]").click();
  await esperarHasta(() => filas(p.document, "tabla-ficha-exp").length === 2);
  assert.ok(p.llamadas.some((l) => l.ruta === "/clientes/7/expedientes?pagina=2&limite=10"));
  assert.equal(filas(p.document, "tabla-ficha-exp")[0].children[0].textContent, "Expediente 11");
  assert.equal(
    p.llamadas.filter((l) => l.ruta.startsWith("/clientes/7/documentos")).length,
    documentosAntes,
    "los documentos no se vuelven a pedir",
  );
});
