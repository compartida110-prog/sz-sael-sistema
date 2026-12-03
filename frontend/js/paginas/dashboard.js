// Panel principal (pages/dashboard.html). Requiere api.js, ui.js, tablas.js, layout.js.
requiereSesion();
renderLayout("dashboard.html", "Panel principal");

// "Resumen del estudio. Hoy es jueves, 3 de diciembre."
document.getElementById("fecha-hoy").textContent =
  `Resumen del estudio. Hoy es ${new Intl.DateTimeFormat("es-PE", { weekday: "long", day: "numeric", month: "long" }).format(new Date())}.`;

function filaProximoVencimiento(v) {
  return `<tr>
    <td class="celda-principal">${escapeHtml(textoVisible(v.razon_social_nombres))}</td>
    <td>${escapeHtml(textoVisible(v.tipo_obligacion))}</td>
    <td class="fecha"><span class="fecha__valor">${escapeHtml(formatearFecha(v.fecha_vencimiento))}<span class="fecha__plazo">${escapeHtml(textoPlazo(v))}</span></span></td>
    <td>${insignia(v.estado)}</td>
  </tr>`;
}

// "Esta semana: 2 vencimientos en los proximos 7 dias y 1 ya vencido."
function resumenSemana(vencimientos) {
  const abiertos = vencimientos.filter((v) => v.estado !== "Cumplido");
  const vencidos = abiertos.filter((v) => v.estado === "Vencido").length;
  const proximos = abiertos.filter((v) => {
    const dias = diasHasta(v.fecha_vencimiento);
    return v.estado !== "Vencido" && dias !== null && dias >= 0 && dias <= 7;
  }).length;
  const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
  if (proximos === 0 && vencidos === 0) return "Nada vence en los próximos 7 días.";
  const partes = [];
  if (proximos > 0) partes.push(`${plural(proximos, "vencimiento", "vencimientos")} en los próximos 7 días`);
  if (vencidos > 0) partes.push(`${plural(vencidos, "ya vencido", "ya vencidos")}`);
  return `Esta semana: ${partes.join(" y ")}.`;
}

function filaAlertaPanel(a) {
  const estado = a.dias_restantes < 0 ? "Vencido" : "Pendiente";
  return `<tr>
    <td class="celda-principal">${escapeHtml(textoVisible(a.razon_social_nombres))}</td>
    <td>${escapeHtml(textoVisible(a.tipo_obligacion))}</td>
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
    // Lo mas urgente primero; lo ya cumplido no es "proximo".
    const abiertos = vencimientos.filter((v) => v.estado !== "Cumplido").sort(compararUrgencia);
    document.getElementById("resumen-semana").textContent = resumenSemana(vencimientos);
    if (abiertos.length === 0) {
      estadoLista("proximos", "vacio", "No quedan vencimientos pendientes", "Todo lo registrado está cumplido.");
      return;
    }
    reemplazarFilas("tabla-vencimientos", abiertos.slice(0, 8).map(filaProximoVencimiento));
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
