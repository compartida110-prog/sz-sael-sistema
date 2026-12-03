// =========================================================================
// Calendario de vencimientos (vista Semana y Mes de pages/vencimientos.html).
// Aritmetica de fechas en UTC (sin saltos por horario de verano) y HTML de la rejilla.
// Las semanas empiezan en lunes. Requiere js/ui.js (escapeHtml, textoVisible).
// =========================================================================
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre"];
const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"];
const DIAS_SEMANA = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
const DIAS_SEMANA_CORTOS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];

function partesDeFecha(iso) {
  const [a, m, d] = String(iso).slice(0, 10).split("-").map(Number);
  return { a, m, d };
}
function msDeFecha(iso) {
  const { a, m, d } = partesDeFecha(iso);
  return Date.UTC(a, m - 1, d);
}
function fechaDeMs(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}
function sumarDias(iso, n) {
  return fechaDeMs(msDeFecha(iso) + n * 86400000);
}
// 0 = lunes ... 6 = domingo
function indiceSemana(iso) {
  return (new Date(msDeFecha(iso)).getUTCDay() + 6) % 7;
}
function lunesDe(iso) {
  return sumarDias(iso, -indiceSemana(iso));
}
function primerDiaDelMes(iso) {
  return `${String(iso).slice(0, 7)}-01`;
}
function sumarMeses(iso, n) {
  const { a, m } = partesDeFecha(iso);
  const total = a * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}-01`;
}
function ultimoDiaDelMes(iso) {
  return sumarDias(sumarMeses(iso, 1), -1);
}

// Rango de dias que dibuja la rejilla: la semana, o el mes completado hasta lunes y domingo.
function rangoDeVista(vista, ancla) {
  if (vista === "semana") {
    const desde = lunesDe(ancla);
    return { desde, hasta: sumarDias(desde, 6) };
  }
  return { desde: lunesDe(primerDiaDelMes(ancla)), hasta: sumarDias(lunesDe(ultimoDiaDelMes(ancla)), 6) };
}
function diasDelRango({ desde, hasta }) {
  const dias = [];
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) dias.push(d);
  return dias;
}
// Anterior / siguiente: una semana o un mes
function moverAncla(vista, ancla, delta) {
  return vista === "semana" ? sumarDias(ancla, 7 * delta) : sumarMeses(primerDiaDelMes(ancla), delta);
}
function tituloDeVista(vista, ancla) {
  if (vista !== "semana") {
    const { a, m } = partesDeFecha(ancla);
    return `${MESES[m - 1]} de ${a}`;
  }
  const { desde, hasta } = rangoDeVista("semana", ancla);
  const i = partesDeFecha(desde);
  const f = partesDeFecha(hasta);
  const inicio = i.a === f.a ? `${i.d} ${MESES_CORTOS[i.m - 1]}` : `${i.d} ${MESES_CORTOS[i.m - 1]} ${i.a}`;
  return `${inicio} – ${f.d} ${MESES_CORTOS[f.m - 1]} ${f.a}`;
}
// "martes 15 de diciembre"
function etiquetaDeDia(iso) {
  const { m, d } = partesDeFecha(iso);
  return `${DIAS_SEMANA[indiceSemana(iso)]} ${d} de ${MESES[m - 1]}`;
}

function agruparPorDia(vencimientos) {
  const mapa = new Map();
  vencimientos.forEach((v) => {
    const dia = String(v.fecha_vencimiento || "").slice(0, 10);
    if (!dia) return;
    if (!mapa.has(dia)) mapa.set(dia, []);
    mapa.get(dia).push(v);
  });
  return mapa;
}

// El peor estado del dia manda: algo vencido > algo pendiente > todo cumplido
function peorEstado(lista) {
  if (lista.some((v) => v.estado === "Vencido")) return "vencido";
  return lista.some((v) => v.estado !== "Cumplido") ? "pendiente" : "cumplido";
}

function textoCantidad(n) {
  return n === 0 ? "sin vencimientos" : n === 1 ? "1 vencimiento" : `${n} vencimientos`;
}

function htmlDiaCalendario({ iso, vista, ancla, lista, seleccion, hoy, parada }) {
  const n = lista.length;
  const maximo = vista === "semana" ? 6 : 3;
  const clases = ["cal-dia"];
  if (vista === "mes" && iso.slice(0, 7) !== String(ancla).slice(0, 7)) clases.push("cal-dia--fuera");
  if (iso === hoy) clases.push("cal-dia--hoy");
  if (iso === seleccion) clases.push("cal-dia--sel");
  if (n) clases.push(`cal-dia--${peorEstado(lista)}`);
  const etiqueta = `${etiquetaDeDia(iso)}${iso === hoy ? " (hoy)" : ""}, ${textoCantidad(n)}`;
  const chips = lista
    .slice(0, maximo)
    .map(
      (v) =>
        `<li class="cal-chip cal-chip--${v.estado === "Cumplido" ? "cumplido" : v.estado === "Vencido" ? "vencido" : "pendiente"}">${escapeHtml(textoVisible(v.razon_social_nombres))}<span class="cal-chip__oblig"> · ${escapeHtml(textoVisible(v.tipo_obligacion))}</span></li>`,
    )
    .join("");
  const mas = n > maximo ? `<li class="cal-mas">+${n - maximo} más</li>` : "";
  return `<td class="${clases.join(" ")}">
    <button type="button" class="cal-dia__boton" data-dia="${escapeHtml(iso)}"${n ? ` data-total="${n}"` : ""} tabindex="${iso === parada ? 0 : -1}" aria-pressed="${iso === seleccion}" aria-label="${escapeHtml(etiqueta)}">
      <span class="cal-dia__num" aria-hidden="true">${partesDeFecha(iso).d}</span>
    </button>${n ? `<ul class="cal-lista" aria-hidden="true">${chips}${mas}</ul>` : ""}
  </td>`;
}

// Tabla completa del calendario: encabezado de dias y una fila por semana
function htmlCalendario({ vista, ancla, porDia, seleccion, hoy }) {
  const dias = diasDelRango(rangoDeVista(vista, ancla));
  // Un solo dia entra en el orden del Tab (los demas se recorren con las flechas): el elegido, hoy o el primero del mes
  const parada = dias.includes(seleccion) ? seleccion : dias.includes(hoy) ? hoy : vista === "semana" ? dias[0] : primerDiaDelMes(ancla);
  const encabezado = DIAS_SEMANA.map(
    (d, i) => `<th scope="col"><span class="solo-lectores">${d}</span><span aria-hidden="true">${DIAS_SEMANA_CORTOS[i]}</span></th>`,
  ).join("");
  const filas = [];
  for (let i = 0; i < dias.length; i += 7) {
    filas.push(
      `<tr>${dias
        .slice(i, i + 7)
        .map((iso) => htmlDiaCalendario({ iso, vista, ancla, lista: porDia.get(iso) || [], seleccion, hoy, parada }))
        .join("")}</tr>`,
    );
  }
  return `<caption class="solo-lectores">Calendario de vencimientos: ${escapeHtml(tituloDeVista(vista, ancla))}</caption>
    <thead><tr>${encabezado}</tr></thead><tbody>${filas.join("")}</tbody>`;
}
