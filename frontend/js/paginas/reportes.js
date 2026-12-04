// Reportes (pages/reportes.html). Requiere api.js, ui.js, tablas.js, paginador.js, layout.js.
// El detalle de vencimientos y la lista de alertas activas se filtran, ordenan y paginan en el servidor; las cifras de arriba
// las cuenta el servidor (GET /vencimientos/resumen) con los mismos filtros. Exportar e imprimir traen TODAS las filas.
requiereSesion();
renderLayout("reportes.html", "Reportes");

let registros = []; // la pagina de vencimientos que se ve
let respuestaReporte = null; // su respuesta completa (total, pagina...), para volver a dibujar el paginador
let alertas = []; // la pagina de alertas que se ve
let respuestaAlertas = null;
let cargaReporte = 0; // descartan respuestas viejas si se filtra o se cambia de pagina rapido
let cargaAlertas = 0;

function filaReporte(v) {
  return `<tr>
    <td class="celda-principal">${escapeHtml(textoVisible(v.razon_social_nombres))}</td>
    <td>${escapeHtml(textoVisible(v.tipo_obligacion))}</td>
    <td class="fecha">${escapeHtml(formatearFecha(v.fecha_vencimiento))}</td>
    <td>${insignia(v.estado)}</td>
  </tr>`;
}

// El servidor puede enviar las alertas por correo al cliente solo si tiene SMTP configurado (GET /auth/opciones).
let correoDisponible = false;

function filaAlerta(a) {
  const id = Number(a.id_alerta);
  const porCorreo = correoDisponible
    ? `<button type="button" class="btn btn--sm no-print" data-accion="correo" data-id="${id}">Enviar por correo</button> `
    : "";
  const accion =
    a.estado === "Programada" && puedeEscribir()
      ? `${porCorreo}<button type="button" class="btn btn--secundario btn--sm no-print" data-accion="enviar" data-id="${id}">Marcar enviada</button>`
      : "";
  return `<tr>
    <td class="celda-principal">${escapeHtml(textoVisible(a.razon_social_nombres))}</td>
    <td>${escapeHtml(textoVisible(a.tipo_obligacion))}</td>
    <td class="fecha">${escapeHtml(formatearFecha(a.fecha_vencimiento))}</td>
    <td>${escapeHtml(textoDias(a.dias_restantes))}</td>
    <td>${insignia(a.estado)}</td>
    <td class="acciones no-print">${accion}</td>
  </tr>`;
}

const orden = activarOrden({
  select: "orden",
  tabla: "tabla-reporte",
  inicial: "urgencia",
  alCambiar: () => recargarReporteDesdeLaPrimera(),
  opciones: [
    { id: "urgencia", texto: "Más urgentes primero" },
    { id: "vence-asc", texto: "Fecha (más próxima primero)", columna: "vence" },
    { id: "vence-desc", texto: "Fecha (más lejana primero)", columna: "vence" },
    { id: "cliente-asc", texto: "Cliente (A–Z)", columna: "cliente" },
    { id: "cliente-desc", texto: "Cliente (Z–A)", columna: "cliente" },
    { id: "obligacion-asc", texto: "Obligación (A–Z)", columna: "obligacion" },
    { id: "obligacion-desc", texto: "Obligación (Z–A)", columna: "obligacion" },
  ],
});

const paginadorReporte = crearPaginador({ contenedor: "paginador-reporte", etiqueta: "vencimientos", alCambiar: () => cargarReporte() });
const paginadorAlertas = crearPaginador({ contenedor: "paginador-alertas", etiqueta: "alertas", alCambiar: () => cargarAlertas() });

// Los filtros de arriba (Desde, Hasta, Estado) como parametros de la API.
function filtrosDelReporte() {
  const params = new URLSearchParams();
  [
    ["f-desde", "desde"],
    ["f-hasta", "hasta"],
    ["f-estado", "estado"],
  ].forEach(([id, nombre]) => {
    const valor = document.getElementById(id).value;
    if (valor) params.set(nombre, valor);
  });
  return params;
}

function filtrosDelDetalle() {
  const params = filtrosDelReporte();
  params.set("orden", orden.actual().id);
  return params;
}

const filtrosDeAlertas = () => new URLSearchParams({ activas: "true" });

// ---------- Detalle de vencimientos ----------
function pintarReporte() {
  const total = respuestaReporte ? respuestaReporte.total : 0;
  document.getElementById("btn-exportar").hidden = total === 0;
  if (registros.length === 0) {
    paginadorReporte.ocultar();
    estadoLista("reporte", "vacio", "No hay vencimientos en el periodo seleccionado", "Amplíe las fechas o cambie el estado.");
    return;
  }
  reemplazarFilas("tabla-reporte", registros.map(filaReporte));
  estadoLista("reporte", null);
  paginadorReporte.mostrar(respuestaReporte);
}

async function cargarReporte() {
  const esta = ++cargaReporte;
  if (registros.length === 0) estadoLista("reporte", "cargando", "Generando reporte…");
  try {
    const params = filtrosDelDetalle();
    params.set("pagina", paginadorReporte.pagina);
    params.set("limite", paginadorReporte.limite);
    const r = await apiFetch(`/vencimientos?${params}`);
    if (esta !== cargaReporte) return;
    // Si la pagina pedida ya no existe, se pide la ultima que si.
    const ultima = r.datos.length === 0 && r.total > 0 ? paginadorReporte.ajustar(r.paginas) : null;
    if (ultima) {
      paginadorReporte.irA(ultima);
      return cargarReporte();
    }
    registros = r.datos;
    respuestaReporte = r;
    pintarReporte();
  } catch (err) {
    if (esta === cargaReporte) mostrarErrorLista("reporte", err);
  }
}

function recargarReporteDesdeLaPrimera() {
  paginadorReporte.primera();
  return cargarReporte();
}

// Las cuatro cifras del periodo las cuenta el servidor con los mismos filtros que el detalle.
async function cargarCifras() {
  const ids = { total: "stat-total", pendientes: "stat-pendiente", cumplidos: "stat-cumplido", vencidos: "stat-vencido" };
  try {
    const filtros = filtrosDelReporte().toString();
    const resumen = await apiFetch(`/vencimientos/resumen${filtros ? `?${filtros}` : ""}`);
    Object.entries(ids).forEach(([campo, id]) => {
      document.getElementById(id).textContent = resumen[campo];
    });
  } catch (err) {
    Object.values(ids).forEach((id) => {
      document.getElementById(id).textContent = "—";
    });
    mostrarAviso(err.message, "error");
  }
}

function generarReporte() {
  paginadorReporte.primera();
  cargarCifras();
  return cargarReporte();
}

// ---------- Alertas activas ----------
function pintarAlertas() {
  if (alertas.length === 0) {
    paginadorAlertas.ocultar();
    estadoLista("alertas", "vacio", "No hay alertas activas por el momento", "Todo está al día.");
    return;
  }
  reemplazarFilas("tabla-alertas", alertas.map(filaAlerta));
  estadoLista("alertas", null);
  paginadorAlertas.mostrar(respuestaAlertas);
}

async function cargarAlertas() {
  const esta = ++cargaAlertas;
  if (alertas.length === 0) estadoLista("alertas", "cargando", "Cargando alertas…");
  try {
    const params = filtrosDeAlertas();
    params.set("pagina", paginadorAlertas.pagina);
    params.set("limite", paginadorAlertas.limite);
    const r = await apiFetch(`/alertas?${params}`);
    if (esta !== cargaAlertas) return;
    const ultima = r.datos.length === 0 && r.total > 0 ? paginadorAlertas.ajustar(r.paginas) : null;
    if (ultima) {
      paginadorAlertas.irA(ultima);
      return cargarAlertas();
    }
    alertas = r.datos;
    respuestaAlertas = r;
    pintarAlertas();
  } catch (err) {
    if (esta === cargaAlertas) mostrarErrorLista("alertas", err);
  }
}

async function enviarAlertaPorCorreo(id, boton) {
  try {
    const r = await conBotonOcupado(boton, "Enviando…", () => apiFetch(`/alertas/${id}/enviar-correo`, { method: "POST" }));
    mostrarAviso(`${r.mensaje}.`, "exito");
    cargarAlertas();
  } catch (err) {
    mostrarAviso(err.message, "error");
  }
}

async function marcarAlertaEnviada(id) {
  try {
    await apiFetch(`/alertas/${id}/enviar`, { method: "PATCH" });
    mostrarAviso("Alerta marcada como enviada.", "exito");
    cargarAlertas();
  } catch (err) {
    mostrarAviso(err.message, "error");
  }
}

// ---------- Exportar e imprimir: siempre todas las filas, no solo la pagina que se ve ----------
async function exportarReporte(boton) {
  let todos;
  try {
    todos = await conBotonOcupado(boton, "Exportando…", () => traerTodasLasPaginas("/vencimientos", filtrosDelDetalle()));
  } catch (err) {
    mostrarAviso(err.message, "error");
    return;
  }
  exportarCsv(
    "reporte-vencimientos",
    [
      { titulo: "Cliente", valor: (v) => textoVisible(v.razon_social_nombres) },
      { titulo: "Obligación", valor: (v) => textoVisible(v.tipo_obligacion) },
      { titulo: "Fecha de vencimiento", valor: (v) => String(v.fecha_vencimiento).slice(0, 10) },
      { titulo: "Estado", valor: (v) => v.estado },
      { titulo: "Fecha de cumplimiento", valor: (v) => (v.fecha_cumplimiento ? String(v.fecha_cumplimiento).slice(0, 10) : "") },
      { titulo: "Observaciones", valor: (v) => v.observaciones },
    ],
    todos,
  );
  mostrarAviso(`Se exportaron ${todos.length} vencimientos.`, "exito");
}

// El papel no tiene "pagina siguiente": se traen todos los vencimientos y todas las alertas, se dibujan, se imprime y se vuelve
// a lo que se estaba viendo.
async function imprimirReporte(boton) {
  let vencimientos;
  let activas;
  try {
    [vencimientos, activas] = await conBotonOcupado(boton, "Preparando…", () =>
      Promise.all([traerTodasLasPaginas("/vencimientos", filtrosDelDetalle()), traerTodasLasPaginas("/alertas", filtrosDeAlertas())]),
    );
  } catch (err) {
    mostrarAviso(err.message, "error");
    return;
  }
  if (vencimientos.length > 0) reemplazarFilas("tabla-reporte", vencimientos.map(filaReporte));
  if (activas.length > 0) reemplazarFilas("tabla-alertas", activas.map(filaAlerta));
  paginadorReporte.ocultar();
  paginadorAlertas.ocultar();
  try {
    window.print();
  } finally {
    // window.print() espera a que se cierre el cuadro de impresion; despues se vuelve a la pagina que se veia.
    if (registros.length > 0) pintarReporte();
    if (alertas.length > 0) pintarAlertas();
  }
}

delegarAcciones(document.getElementById("tabla-alertas"), {
  enviar: (id) => marcarAlertaEnviada(id),
  correo: (id, boton) => enviarAlertaPorCorreo(id, boton),
});
document.getElementById("btn-filtrar").addEventListener("click", generarReporte);
document.getElementById("btn-exportar").addEventListener("click", (e) => exportarReporte(e.currentTarget));
document.getElementById("btn-imprimir").addEventListener("click", (e) => imprimirReporte(e.currentTarget));

generarReporte();
// Las alertas se dibujan cuando se sabe si hay correo (para mostrar u ocultar "Enviar por correo"); si la consulta falla, sin el boton.
apiFetch("/auth/opciones")
  .then((o) => {
    correoDisponible = Boolean(o && o.correo);
  })
  .catch(() => {})
  .then(() => cargarAlertas());
