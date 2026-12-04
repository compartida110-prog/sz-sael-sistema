// =========================================================================
// Utilidades de tablas de datos: dias hasta una fecha, orden por urgencia, ordenamiento elegible
// (lista desplegable + encabezados) y exportacion a CSV para Excel. Requiere js/ui.js (textoDias).
// =========================================================================

// ---------- Fechas ----------
// Fecha de hoy ("2026-12-03") segun el calendario local del equipo.
function hoyIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Dias de calendario que faltan para una fecha ("2026-12-12" o marca ISO). Negativo si ya paso. null si no es fecha.
function diasHasta(fecha) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(fecha || ""));
  if (!m) return null;
  const hoy = new Date();
  const base = Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  return Math.round((Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - base) / 86400000);
}

// "Cumplido", "Vence hoy", "Faltan 3 días", "Hace 5 días" para un vencimiento
function textoPlazo(v) {
  if (v.estado === "Cumplido") return "Cumplido";
  const dias = diasHasta(v.fecha_vencimiento);
  return dias === null ? "" : textoDias(dias);
}

// "Cumplido el 4 dic. 2026" si se sabe el dia; "" si no (los vencimientos cumplidos antes de existir la fecha no la tienen).
function textoCumplimiento(v) {
  return v.estado === "Cumplido" && v.fecha_cumplimiento ? `Cumplido el ${formatearFecha(v.fecha_cumplimiento)}` : "";
}

// El cuadro que pregunta el dia de cumplimiento (hoy por defecto; nunca posterior a hoy). Requiere js/ui.js. Devuelve la fecha o null.
function pedirFechaDeCumplimiento(disparador) {
  const hoy = hoyIso();
  return pedirFecha({
    titulo: "Marcar como cumplido",
    mensaje: "¿Qué día se cumplió la obligación?",
    etiqueta: "Fecha de cumplimiento",
    valor: hoy,
    max: hoy,
    errorMax: "La fecha de cumplimiento no puede ser posterior a hoy.",
    confirmar: "Marcar cumplido",
    disparador,
  });
}

// ---------- Agrupar por plazo ----------
// Para encabezados dentro de una lista ordenada por urgencia: vencidos, hoy, proximos 7 dias, resto del mes, mas adelante y cumplidos.
const GRUPOS_PLAZO = [
  { id: "vencidos", titulo: "Vencidos" },
  { id: "hoy", titulo: "Vencen hoy" },
  { id: "semana", titulo: "Próximos 7 días" },
  { id: "mes", titulo: "Resto de este mes" },
  { id: "despues", titulo: "Más adelante" },
  { id: "cumplidos", titulo: "Cumplidos" },
];

function grupoDePlazo(v) {
  if (v.estado === "Cumplido") return "cumplidos";
  const dias = diasHasta(v.fecha_vencimiento);
  if (dias === null) return "despues";
  if (v.estado === "Vencido" || dias < 0) return "vencidos";
  if (dias === 0) return "hoy";
  if (dias <= 7) return "semana";
  return String(v.fecha_vencimiento).slice(0, 7) === hoyIso().slice(0, 7) ? "mes" : "despues";
}

// ---------- Orden por urgencia ----------
// Primero lo vencido (lo mas atrasado arriba), luego lo pendiente (lo mas cercano arriba) y al final lo cumplido (lo mas reciente arriba).
function rangoUrgencia(v) {
  if (v.estado === "Cumplido") return 2;
  return v.estado === "Vencido" ? 0 : 1;
}

function compararUrgencia(a, b) {
  const ra = rangoUrgencia(a);
  const rb = rangoUrgencia(b);
  if (ra !== rb) return ra - rb;
  const fa = String(a.fecha_vencimiento || "");
  const fb = String(b.fecha_vencimiento || "");
  return ra === 2 ? fb.localeCompare(fa) : fa.localeCompare(fb);
}

function compararTexto(a, b) {
  return String(a || "").localeCompare(String(b || ""), "es", { sensitivity: "base" });
}

// ---------- Orden elegible ----------
// Une una lista desplegable "Ordenar por" con los encabezados de la tabla marcados con data-orden="columna".
//   const orden = activarOrden({
//     select: "orden", tabla: "tabla-clientes", inicial: "reciente", alCambiar: pintar,
//     opciones: [{ id: "reciente", texto: "Más recientes" },                        // sin cmp: se respeta el orden de la API
//                { id: "nombre-asc", texto: "Nombre (A–Z)", columna: "nombre", cmp: (a, b) => ... }, ...],
//   });
//   orden.aplicar(lista) -> copia ordenada
// Un clic en un encabezado alterna entre las opciones de esa columna (ascendente y descendente); lo mismo hace la lista desplegable.
function activarOrden({ select, tabla, opciones, inicial, alCambiar }) {
  const lista = document.getElementById(select);
  const encabezados = [...document.querySelectorAll(`#${tabla} thead th[data-orden]`)];
  let actual = opciones.find((o) => o.id === inicial) || opciones[0];

  if (lista) {
    lista.replaceChildren(
      ...opciones.map((o) => {
        const opt = document.createElement("option");
        opt.value = o.id;
        opt.textContent = o.texto;
        return opt;
      }),
    );
  }

  // Cada encabezado ordenable se vuelve un boton (se opera con teclado) que anuncia su estado con aria-sort.
  encabezados.forEach((th) => {
    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "th-orden";
    boton.textContent = th.textContent.trim();
    const flecha = document.createElement("span");
    flecha.className = "th-orden__flecha";
    flecha.setAttribute("aria-hidden", "true");
    boton.appendChild(flecha);
    th.replaceChildren(boton);
    boton.addEventListener("click", () => {
      const deLaColumna = opciones.filter((o) => o.columna === th.dataset.orden);
      if (deLaColumna.length === 0) return;
      const i = deLaColumna.indexOf(actual);
      elegir(deLaColumna[i === -1 ? 0 : (i + 1) % deLaColumna.length]);
    });
  });

  function marcar() {
    if (lista) lista.value = actual.id;
    encabezados.forEach((th) => {
      const activo = actual.columna === th.dataset.orden;
      th.setAttribute("aria-sort", activo ? (/-desc$/.test(actual.id) ? "descending" : "ascending") : "none");
    });
  }

  function elegir(opcion) {
    actual = opcion;
    marcar();
    if (alCambiar) alCambiar(actual);
  }

  if (lista) lista.addEventListener("change", () => elegir(opciones.find((o) => o.id === lista.value) || opciones[0]));
  marcar();

  return {
    actual: () => actual,
    aplicar: (datos) => (actual.cmp ? [...datos].sort(actual.cmp) : [...datos]),
  };
}

// ---------- Exportacion a CSV (se abre en Excel) ----------
// Una celda que empieza con = + - @ se tomaria como formula en Excel: se antepone un apostrofo (inyeccion de formulas).
function celdaCsv(valor) {
  let s = valor === null || valor === undefined ? "" : String(valor);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// columnas: [{ titulo, valor: (fila) => ... }]. BOM UTF-8 al inicio para que Excel respete las tildes.
function construirCsv(columnas, filas) {
  const lineas = [columnas.map((c) => celdaCsv(c.titulo)).join(",")];
  filas.forEach((f) => lineas.push(columnas.map((c) => celdaCsv(c.valor(f))).join(",")));
  return `﻿${lineas.join("\r\n")}\r\n`;
}

function descargarArchivo(nombre, contenido, tipo) {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  enlace.hidden = true;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Descarga "nombre-2026-12-03.csv" con las filas indicadas. Devuelve la cantidad exportada.
// Tambien deja constancia en la bitacora de que se descargo (quien, que conjunto y cuantas filas): un archivo exportado sale del
// sistema y ya no se puede controlar. Se avisa sin esperar y un fallo no cambia nada: la descarga ya ocurrio.
function exportarCsv(nombreBase, columnas, filas) {
  descargarArchivo(`${nombreBase}-${hoyIso()}.csv`, construirCsv(columnas, filas), "text/csv;charset=utf-8");
  if (typeof apiFetch === "function") {
    apiFetch("/bitacora/exportaciones", { method: "POST", body: JSON.stringify({ conjunto: nombreBase, filas: filas.length }) }).catch(
      () => {},
    );
  }
  return filas.length;
}
