// Panel principal (pages/dashboard.html). Requiere api.js, ui.js, layout.js.
requiereSesion();
renderLayout("dashboard.html", "Panel principal");

// "Resumen del estudio. Hoy es jueves, 3 de diciembre."
document.getElementById("fecha-hoy").textContent =
  `Resumen del estudio. Hoy es ${new Intl.DateTimeFormat("es-PE", { weekday: "long", day: "numeric", month: "long" }).format(new Date())}.`;

function filaProximoVencimiento(v) {
  return `<tr>
    <td class="celda-principal">${escapeHtml(v.razon_social_nombres)}</td>
    <td>${escapeHtml(v.tipo_obligacion)}</td>
    <td class="fecha">${escapeHtml(formatearFecha(v.fecha_vencimiento))}</td>
    <td>${insignia(v.estado)}</td>
  </tr>`;
}

function filaAlertaPanel(a) {
  const estado = a.dias_restantes < 0 ? "Vencido" : "Pendiente";
  return `<tr>
    <td class="celda-principal">${escapeHtml(a.razon_social_nombres)}</td>
    <td>${escapeHtml(a.tipo_obligacion)}</td>
    <td class="fecha">${escapeHtml(formatearFecha(a.fecha_vencimiento))}</td>
    <td>${insignia(estado, textoDias(a.dias_restantes))}</td>
  </tr>`;
}

async function cargarVencimientos() {
  estadoLista("proximos", "cargando", "Cargando vencimientos…");
  try {
    const vencimientos = await apiFetch("/vencimientos");
    if (vencimientos.length === 0) {
      estadoLista("proximos", "vacio", "Aún no hay vencimientos registrados", "Registre el primero desde el Calendario tributario.");
      return;
    }
    reemplazarFilas("tabla-vencimientos", vencimientos.slice(0, 8).map(filaProximoVencimiento));
    estadoLista("proximos", null);
  } catch (err) {
    mostrarErrorLista("proximos", err);
  }
}

async function cargarAlertas() {
  const statRow = document.getElementById("stat-row-alertas");
  estadoLista("alertas-dash", "cargando", "Cargando alertas…");
  try {
    const alertas = await apiFetch("/alertas?activas=true");
    const vencidas = alertas.filter((a) => a.dias_restantes < 0).length;
    const porVencer = alertas.length - vencidas;

    statRow.innerHTML = `
      <div class="stat-card bad"><div class="num">${alertas.length}</div><div class="label">Alertas activas</div></div>
      <div class="stat-card warn"><div class="num">${porVencer}</div><div class="label">Por vencer</div></div>
      <div class="stat-card bad"><div class="num">${vencidas}</div><div class="label">Ya vencidas</div></div>
    `;

    if (alertas.length === 0) {
      estadoLista("alertas-dash", "vacio", "No hay alertas activas por el momento", "Todo está al día.");
      return;
    }
    reemplazarFilas("tabla-alertas-dash", alertas.slice(0, 6).map(filaAlertaPanel));
    estadoLista("alertas-dash", null);
  } catch (err) {
    mostrarErrorLista("alertas-dash", err);
  }
}

cargarVencimientos();
cargarAlertas();
