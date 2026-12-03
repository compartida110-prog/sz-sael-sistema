// Reportes (pages/reportes.html). Requiere api.js, ui.js, layout.js.
requiereSesion();
renderLayout("reportes.html", "Reportes");

function filaReporte(v) {
  return `<tr>
    <td class="celda-principal">${escapeHtml(v.razon_social_nombres)}</td>
    <td>${escapeHtml(v.tipo_obligacion)}</td>
    <td class="fecha">${escapeHtml(formatearFecha(v.fecha_vencimiento))}</td>
    <td>${insignia(v.estado)}</td>
  </tr>`;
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
    <td class="celda-principal">${escapeHtml(a.razon_social_nombres)}</td>
    <td>${escapeHtml(a.tipo_obligacion)}</td>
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
    document.getElementById("stat-total").textContent = vencimientos.length;
    document.getElementById("stat-pendiente").textContent = vencimientos.filter((v) => v.estado === "Pendiente").length;
    document.getElementById("stat-cumplido").textContent = vencimientos.filter((v) => v.estado === "Cumplido").length;
    document.getElementById("stat-vencido").textContent = vencimientos.filter((v) => v.estado === "Vencido").length;

    if (vencimientos.length === 0) {
      estadoLista("reporte", "vacio", "No hay vencimientos en el periodo seleccionado", "Amplíe las fechas o cambie el estado.");
      return;
    }
    reemplazarFilas("tabla-reporte", vencimientos.map(filaReporte));
    estadoLista("reporte", null);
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
document.getElementById("btn-imprimir").addEventListener("click", () => window.print());

generarReporte();
cargarAlertas();
