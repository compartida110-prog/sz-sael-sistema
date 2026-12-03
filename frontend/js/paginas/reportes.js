// Reportes (pages/reportes.html). Requiere api.js, ui.js, tablas.js, layout.js.
requiereSesion();
renderLayout("reportes.html", "Reportes");

function filaReporte(v) {
  return `<tr>
    <td class="celda-principal">${escapeHtml(textoVisible(v.razon_social_nombres))}</td>
    <td>${escapeHtml(textoVisible(v.tipo_obligacion))}</td>
    <td class="fecha">${escapeHtml(formatearFecha(v.fecha_vencimiento))}</td>
    <td>${insignia(v.estado)}</td>
  </tr>`;
}

const orden = activarOrden({
  select: "orden",
  tabla: "tabla-reporte",
  inicial: "urgencia",
  alCambiar: () => pintarReporte(),
  opciones: [
    { id: "urgencia", texto: "Más urgentes primero", cmp: compararUrgencia },
    {
      id: "vence-asc",
      texto: "Fecha (más próxima primero)",
      columna: "vence",
      cmp: (a, b) => String(a.fecha_vencimiento).localeCompare(String(b.fecha_vencimiento)),
    },
    {
      id: "vence-desc",
      texto: "Fecha (más lejana primero)",
      columna: "vence",
      cmp: (a, b) => String(b.fecha_vencimiento).localeCompare(String(a.fecha_vencimiento)),
    },
    {
      id: "cliente-asc",
      texto: "Cliente (A–Z)",
      columna: "cliente",
      cmp: (a, b) => compararTexto(a.razon_social_nombres, b.razon_social_nombres),
    },
    {
      id: "cliente-desc",
      texto: "Cliente (Z–A)",
      columna: "cliente",
      cmp: (a, b) => compararTexto(b.razon_social_nombres, a.razon_social_nombres),
    },
    {
      id: "obligacion-asc",
      texto: "Obligación (A–Z)",
      columna: "obligacion",
      cmp: (a, b) => compararTexto(a.tipo_obligacion, b.tipo_obligacion),
    },
    {
      id: "obligacion-desc",
      texto: "Obligación (Z–A)",
      columna: "obligacion",
      cmp: (a, b) => compararTexto(b.tipo_obligacion, a.tipo_obligacion),
    },
  ],
});

let vencimientosDelReporte = [];
let visiblesActuales = [];

function pintarReporte() {
  visiblesActuales = orden.aplicar(vencimientosDelReporte);
  document.getElementById("btn-exportar").hidden = visiblesActuales.length === 0;
  if (visiblesActuales.length === 0) {
    estadoLista("reporte", "vacio", "No hay vencimientos en el periodo seleccionado", "Amplíe las fechas o cambie el estado.");
    return;
  }
  reemplazarFilas("tabla-reporte", visiblesActuales.map(filaReporte));
  estadoLista("reporte", null);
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

function filaAlerta(a) {
  const accion =
    a.estado === "Programada" && puedeEscribir()
      ? `<button type="button" class="btn btn--secundario btn--sm no-print" data-accion="enviar" data-id="${Number(a.id_alerta)}">Marcar enviada</button>`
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

async function generarReporte() {
  const desde = document.getElementById("f-desde").value;
  const hasta = document.getElementById("f-hasta").value;
  const estado = document.getElementById("f-estado").value;
  const query = [];
  if (desde) query.push(`desde=${encodeURIComponent(desde)}`);
  if (hasta) query.push(`hasta=${encodeURIComponent(hasta)}`);
  if (estado) query.push(`estado=${encodeURIComponent(estado)}`);
  const qs = query.length ? `?${query.join("&")}` : "";

  estadoLista("reporte", "cargando", "Generando reporte…");
  try {
    const vencimientos = await apiFetch(`/vencimientos${qs}`);
    vencimientosDelReporte = vencimientos;
    document.getElementById("stat-total").textContent = vencimientos.length;
    document.getElementById("stat-pendiente").textContent = vencimientos.filter((v) => v.estado === "Pendiente").length;
    document.getElementById("stat-cumplido").textContent = vencimientos.filter((v) => v.estado === "Cumplido").length;
    document.getElementById("stat-vencido").textContent = vencimientos.filter((v) => v.estado === "Vencido").length;

    pintarReporte();
  } catch (err) {
    mostrarErrorLista("reporte", err);
  }
}

async function cargarAlertas() {
  estadoLista("alertas", "cargando", "Cargando alertas…");
  try {
    const alertas = await apiFetch("/alertas?activas=true");
    if (alertas.length === 0) {
      estadoLista("alertas", "vacio", "No hay alertas activas por el momento", "Todo está al día.");
      return;
    }
    reemplazarFilas("tabla-alertas", alertas.map(filaAlerta));
    estadoLista("alertas", null);
  } catch (err) {
    mostrarErrorLista("alertas", err);
  }
}

delegarAcciones(document.getElementById("tabla-alertas"), {
  enviar: (id) => marcarAlertaEnviada(id),
});
document.getElementById("btn-filtrar").addEventListener("click", generarReporte);
document.getElementById("btn-exportar").addEventListener("click", () => {
  exportarCsv(
    "reporte-vencimientos",
    [
      { titulo: "Cliente", valor: (v) => textoVisible(v.razon_social_nombres) },
      { titulo: "Obligación", valor: (v) => textoVisible(v.tipo_obligacion) },
      { titulo: "Fecha de vencimiento", valor: (v) => String(v.fecha_vencimiento).slice(0, 10) },
      { titulo: "Estado", valor: (v) => v.estado },
      { titulo: "Observaciones", valor: (v) => v.observaciones },
    ],
    visiblesActuales,
  );
  mostrarAviso(`Se exportaron ${visiblesActuales.length} vencimientos.`, "exito");
});
document.getElementById("btn-imprimir").addEventListener("click", () => window.print());

generarReporte();
cargarAlertas();
