// Panel principal (pages/dashboard.html). Requiere api.js, ui.js, tablas.js, layout.js.
requiereSesion();
renderLayout("dashboard.html", "Panel principal");

// "Resumen del estudio. Hoy es jueves, 3 de diciembre."
document.getElementById("fecha-hoy").textContent =
  `Resumen del estudio. Hoy es ${new Intl.DateTimeFormat("es-PE", { weekday: "long", day: "numeric", month: "long" }).format(new Date())}.`;

const PROXIMOS_A_MOSTRAR = 8;
const ALERTAS_A_MOSTRAR = 6;

function filaProximoVencimiento(v) {
  return `<tr>
    <td class="celda-principal">${escapeHtml(textoVisible(v.razon_social_nombres))}</td>
    <td>${escapeHtml(textoVisible(v.tipo_obligacion))}</td>
    <td class="fecha"><span class="fecha__valor">${escapeHtml(formatearFecha(v.fecha_vencimiento))}<span class="fecha__plazo">${escapeHtml(textoPlazo(v))}</span></span></td>
    <td>${insignia(v.estado)}</td>
  </tr>`;
}

// "Esta semana: 2 vencimientos en los proximos 7 dias y 1 ya vencido." Las cifras las cuenta el servidor (GET /vencimientos/resumen).
function resumenSemana({ proximos_7_dias: proximos, vencidos }) {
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

// El Panel no trae todo: pide las cifras ya contadas y solo las primeras filas de cada lista.
async function cargarVencimientos() {
  estadoLista("proximos", "cargando", "Cargando vencimientos…");
  try {
    // "urgencia" deja primero lo vencido y lo pendiente mas cercano, y al final lo cumplido.
    const [pagina, resumen] = await Promise.all([
      apiFetch(`/vencimientos?orden=urgencia&pagina=1&limite=${PROXIMOS_A_MOSTRAR}`),
      apiFetch("/vencimientos/resumen"),
    ]);
    if (resumen.total === 0) {
      estadoLista("proximos", "vacio", "Aún no hay vencimientos registrados", "Registre el primero desde el Calendario tributario.");
      return;
    }
    document.getElementById("resumen-semana").textContent = resumenSemana(resumen);
    // Lo ya cumplido no es "proximo".
    const abiertos = pagina.datos.filter((v) => v.estado !== "Cumplido");
    if (resumen.pendientes + resumen.vencidos === 0 || abiertos.length === 0) {
      estadoLista("proximos", "vacio", "No quedan vencimientos pendientes", "Todo lo registrado está cumplido.");
      return;
    }
    reemplazarFilas("tabla-vencimientos", abiertos.map(filaProximoVencimiento));
    estadoLista("proximos", null);
  } catch (err) {
    mostrarErrorLista("proximos", err);
  }
}

async function cargarAlertas() {
  const statRow = document.getElementById("stat-row-alertas");
  estadoLista("alertas-dash", "cargando", "Cargando alertas…");
  try {
    const [pagina, resumen] = await Promise.all([
      apiFetch(`/alertas?activas=true&pagina=1&limite=${ALERTAS_A_MOSTRAR}`),
      apiFetch("/alertas/resumen"),
    ]);

    statRow.innerHTML = `
      <div class="stat-card bad"><div class="num">${resumen.activas}</div><div class="label">Alertas activas</div></div>
      <div class="stat-card warn"><div class="num">${resumen.por_vencer}</div><div class="label">Por vencer</div></div>
      <div class="stat-card bad"><div class="num">${resumen.vencidas}</div><div class="label">Ya vencidas</div></div>
    `;

    if (pagina.datos.length === 0) {
      estadoLista("alertas-dash", "vacio", "No hay alertas activas por el momento", "Todo está al día.");
      return;
    }
    reemplazarFilas("tabla-alertas-dash", pagina.datos.map(filaAlertaPanel));
    estadoLista("alertas-dash", null);
  } catch (err) {
    mostrarErrorLista("alertas-dash", err);
  }
}

cargarVencimientos();
cargarAlertas();
