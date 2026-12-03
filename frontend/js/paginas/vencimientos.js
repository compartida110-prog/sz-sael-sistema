// Calendario tributario (pages/vencimientos.html). Requiere api.js, ui.js, tablas.js, layout.js.
requiereSesion();
renderLayout("vencimientos.html", "Calendario tributario");
if (!puedeEscribir()) document.getElementById("btn-nuevo-vencimiento").style.display = "none";

let vencimientosActuales = [];

async function cargarClientesEnSelect() {
  const select = document.getElementById("v_id_cliente");
  try {
    const clientes = await apiFetch("/clientes");
    clientes
      .filter((c) => c.estado === "Activo")
      .forEach((c) => {
        const opt = document.createElement("option");
        opt.value = c.id_cliente;
        opt.textContent = `${textoVisible(c.razon_social_nombres)} (${c.numero_documento})`;
        select.appendChild(opt);
      });
  } catch (err) {
    mostrarAviso(`No se pudo cargar la lista de clientes: ${err.message}`, "error");
  }
}

async function marcarCumplido(id) {
  try {
    await apiFetch(`/vencimientos/${id}/estado`, {
      method: "PATCH",
      body: JSON.stringify({ estado: "Cumplido" }),
    });
    mostrarAviso("Vencimiento marcado como cumplido.", "exito");
    cargar();
  } catch (err) {
    mostrarAviso(err.message, "error");
  }
}

// El nombre del cliente lleva a su ficha
function enlaceCliente(v) {
  return `<a class="enlace-cliente" href="cliente.html?id=${Number(v.id_cliente)}">${escapeHtml(textoVisible(v.razon_social_nombres))}</a>`;
}

function filaGrupo(grupo, cantidad) {
  return `<tr class="fila-grupo"><th scope="colgroup" colspan="6">${escapeHtml(grupo.titulo)} <span class="fila-grupo__n">(${cantidad})</span></th></tr>`;
}

// Con el orden por urgencia, la lista se parte en bloques con su encabezado (Vencidos, Vencen hoy, Próximos 7 días...).
function filasConGrupos(visibles) {
  if (orden.actual().id !== "urgencia") return visibles.map(filaVencimiento);
  const filas = [];
  let anterior = null;
  visibles.forEach((v) => {
    const id = grupoDePlazo(v);
    if (id !== anterior) {
      filas.push(
        filaGrupo(
          GRUPOS_PLAZO.find((g) => g.id === id),
          visibles.filter((x) => grupoDePlazo(x) === id).length,
        ),
      );
      anterior = id;
    }
    filas.push(filaVencimiento(v));
  });
  return filas;
}

function filaVencimiento(v) {
  const accion =
    v.estado !== "Cumplido" && puedeEscribir()
      ? `<button type="button" class="btn btn--secundario btn--sm" data-accion="cumplir" data-id="${Number(v.id_vencimiento)}">Marcar cumplido</button>`
      : "";
  const plazo = v.estado === "Cumplido" ? "" : textoPlazo(v); // el estado ya dice "Cumplido"
  return `<tr>
    <td class="celda-principal">${enlaceCliente(v)}</td>
    <td>${escapeHtml(textoVisible(v.tipo_obligacion))}</td>
    <td class="fecha"><span class="fecha__valor">${escapeHtml(formatearFecha(v.fecha_vencimiento))}${plazo ? `<span class="fecha__plazo">${escapeHtml(plazo)}</span>` : ""}</span></td>
    <td>${insignia(v.estado)}</td>
    <td>${escapeHtml(v.observaciones || "")}</td>
    <td class="acciones">${accion}</td>
  </tr>`;
}

// Orden elegible: por defecto lo mas urgente primero (vencido, luego lo pendiente mas cercano y al final lo cumplido).
const orden = activarOrden({
  select: "orden",
  tabla: "tabla-vencimientos",
  inicial: "urgencia",
  alCambiar: () => pintar(),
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

// Filtro por plazo, calculado en el navegador sobre la fecha de vencimiento (los cumplidos tambien se filtran por su fecha).
function dentroDelPeriodo(v, periodo) {
  if (!periodo) return true;
  const dias = diasHasta(v.fecha_vencimiento);
  if (dias === null) return false;
  const hoy = hoyIso();
  const fecha = String(v.fecha_vencimiento).slice(0, 7);
  if (periodo === "semana") return dias >= 0 && dias <= 7;
  if (periodo === "mes") return fecha === hoy.slice(0, 7);
  const [a, m] = hoy.split("-").map(Number);
  return fecha === `${m === 12 ? a + 1 : a}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}`;
}

let visiblesActuales = [];

function pintar() {
  if (vista !== "lista") return pintarCalendario();
  const estado = document.getElementById("f-estado").value;
  const periodo = document.getElementById("f-periodo").value;
  const visibles = orden.aplicar(vencimientosActuales.filter((v) => dentroDelPeriodo(v, periodo)));
  visiblesActuales = visibles;
  document.getElementById("btn-exportar").hidden = visibles.length === 0;
  if (visibles.length === 0) {
    const hayFiltro = estado || periodo;
    estadoLista(
      "vencimientos",
      "vacio",
      hayFiltro ? "No hay vencimientos con esos filtros" : "No hay vencimientos registrados",
      hayFiltro ? "Pruebe con otro estado o plazo." : puedeEscribir() ? "Registre el primero con el botón Nuevo vencimiento." : "",
    );
    return;
  }
  reemplazarFilas("tabla-vencimientos", filasConGrupos(visibles));
  estadoLista("vencimientos", null);
}

async function cargar() {
  const estado = document.getElementById("f-estado").value;
  if (vencimientosActuales.length === 0) estadoLista("vencimientos", "cargando", "Cargando vencimientos…");
  try {
    vencimientosActuales = await apiFetch(estado ? `/vencimientos?estado=${encodeURIComponent(estado)}` : "/vencimientos");
    pintar();
  } catch (err) {
    mostrarErrorLista(vista === "lista" ? "vencimientos" : "calendario", err);
  }
}

delegarAcciones(document.getElementById("tabla-vencimientos"), {
  cumplir: (id) => marcarCumplido(id),
});

// ---------- Vistas Semana y Mes ----------
let vista = "lista";
let ancla = hoyIso(); // un dia cualquiera de la semana o del mes que se muestra
let seleccion = null; // dia elegido (su detalle sale bajo el calendario)

function itemDetalle(v) {
  const accion =
    v.estado !== "Cumplido" && puedeEscribir()
      ? `<button type="button" class="btn btn--secundario btn--sm" data-accion="cumplir" data-id="${Number(v.id_vencimiento)}">Marcar cumplido</button>`
      : "";
  const plazo = v.estado === "Cumplido" ? "" : textoPlazo(v);
  return `<li class="lista-venc__item">
    <div class="lista-venc__texto">
      <strong>${enlaceCliente(v)}</strong>
      <span>${escapeHtml(textoVisible(v.tipo_obligacion))}</span>
      ${v.observaciones ? `<span class="lista-venc__obs">${escapeHtml(v.observaciones)}</span>` : ""}
    </div>
    <div class="lista-venc__estado">${insignia(v.estado)}${plazo ? `<span class="fecha__plazo">${escapeHtml(plazo)}</span>` : ""}</div>
    <div class="lista-venc__accion">${accion}</div>
  </li>`;
}

function pintarDetalle(porDia) {
  const titulo = document.getElementById("titulo-detalle-dia");
  const cuerpo = document.getElementById("detalle-dia");
  if (!seleccion) {
    titulo.textContent = "Vencimientos del día";
    cuerpo.innerHTML = '<p class="card__nota">Elija un día del calendario para ver sus vencimientos.</p>';
    return;
  }
  const lista = [...(porDia.get(seleccion) || [])].sort(compararUrgencia);
  titulo.textContent = `Vencimientos del ${etiquetaDeDia(seleccion)}`;
  cuerpo.innerHTML = lista.length
    ? `<ul class="lista-venc">${lista.map(itemDetalle).join("")}</ul>`
    : '<p class="card__nota">No hay vencimientos ese día.</p>';
}

function pintarCalendario(enfocar) {
  document.getElementById("btn-exportar").hidden = true;
  const porDia = agruparPorDia(vencimientosActuales);
  document.getElementById("titulo-calendario").textContent = tituloDeVista(vista, ancla);
  document.getElementById("tabla-calendario").className = `calendario calendario--${vista}`;
  document.getElementById("tabla-calendario").innerHTML = htmlCalendario({ vista, ancla, porDia, seleccion, hoy: hoyIso() });
  estadoLista("calendario", null);
  pintarDetalle(porDia);
  if (enfocar) {
    const boton = document.querySelector(`#tabla-calendario [data-dia="${enfocar}"]`);
    if (boton) boton.focus();
  }
}

function cambiarVista(nueva) {
  vista = nueva;
  const enLista = nueva === "lista";
  document.querySelectorAll("[data-vista]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.vista === nueva)));
  document.querySelectorAll("[data-solo-lista]").forEach((e) => (e.hidden = !enLista));
  document.getElementById("seccion-lista").hidden = !enLista;
  document.getElementById("seccion-calendario").hidden = enLista;
  document.getElementById("seccion-detalle").hidden = enLista;
  if (!enLista) {
    const { desde, hasta } = rangoDeVista(nueva, ancla);
    const hoy = hoyIso();
    seleccion = seleccion && seleccion >= desde && seleccion <= hasta ? seleccion : hoy >= desde && hoy <= hasta ? hoy : null;
  }
  pintar();
}

function moverCalendario(nuevaAncla) {
  ancla = nuevaAncla;
  const { desde, hasta } = rangoDeVista(vista, ancla);
  if (seleccion && (seleccion < desde || seleccion > hasta)) seleccion = null;
  pintarCalendario();
}

document.querySelectorAll("[data-vista]").forEach((b) => b.addEventListener("click", () => cambiarVista(b.dataset.vista)));
document.getElementById("cal-anterior").addEventListener("click", () => moverCalendario(moverAncla(vista, ancla, -1)));
document.getElementById("cal-siguiente").addEventListener("click", () => moverCalendario(moverAncla(vista, ancla, 1)));
document.getElementById("cal-hoy").addEventListener("click", () => {
  seleccion = hoyIso();
  ancla = seleccion;
  pintarCalendario(seleccion);
});
document.getElementById("tabla-calendario").addEventListener("click", (e) => {
  const boton = e.target.closest("[data-dia]");
  if (!boton) return;
  seleccion = boton.dataset.dia;
  pintarCalendario(seleccion);
});
// Flechas entre dias: izquierda y derecha mueven un dia; arriba y abajo, una semana. Fuera de la rejilla cambia de semana o mes.
document.getElementById("tabla-calendario").addEventListener("keydown", (e) => {
  const boton = e.target.closest("[data-dia]");
  const paso = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
  if (!boton || paso === undefined) return;
  e.preventDefault();
  const destino = sumarDias(boton.dataset.dia, paso);
  const vecino = document.querySelector(`#tabla-calendario [data-dia="${destino}"]`);
  if (vecino) {
    boton.tabIndex = -1;
    vecino.tabIndex = 0;
    vecino.focus();
  } else {
    ancla = destino;
    pintarCalendario();
    const nuevo = document.querySelector(`#tabla-calendario [data-dia="${destino}"]`);
    if (nuevo) nuevo.focus();
  }
});
delegarAcciones(document.getElementById("detalle-dia"), {
  cumplir: (id) => marcarCumplido(id),
});

document.getElementById("f-estado").addEventListener("change", cargar);
document.getElementById("f-periodo").addEventListener("change", pintar);
document.getElementById("btn-exportar").addEventListener("click", () => {
  exportarCsv(
    "vencimientos",
    [
      { titulo: "Cliente", valor: (v) => textoVisible(v.razon_social_nombres) },
      { titulo: "Obligación", valor: (v) => textoVisible(v.tipo_obligacion) },
      { titulo: "Fecha de vencimiento", valor: (v) => String(v.fecha_vencimiento).slice(0, 10) },
      { titulo: "Plazo", valor: (v) => textoPlazo(v) },
      { titulo: "Estado", valor: (v) => v.estado },
      { titulo: "Observaciones", valor: (v) => v.observaciones },
    ],
    visiblesActuales,
  );
  mostrarAviso(`Se exportaron ${visiblesActuales.length} vencimientos.`, "exito");
});
document.getElementById("btn-nuevo-vencimiento").addEventListener("click", (e) => {
  document.getElementById("error-vencimiento").textContent = "";
  limpiarErroresDeCampos(document.getElementById("form-vencimiento"));
  abrirDialogo("modal-bg", e.currentTarget);
});

document.getElementById("form-vencimiento").addEventListener("submit", async (e) => {
  e.preventDefault();
  const errorBox = document.getElementById("error-vencimiento");
  errorBox.textContent = "";
  if (!validarFormulario(e.target)) return;
  try {
    await conBotonOcupado(e.target.querySelector("[type=submit]"), "Guardando…", () =>
      apiFetch("/vencimientos", {
        method: "POST",
        body: JSON.stringify({
          id_cliente: document.getElementById("v_id_cliente").value,
          tipo_obligacion: document.getElementById("v_tipo_obligacion").value,
          fecha_vencimiento: document.getElementById("v_fecha_vencimiento").value,
          dias_anticipacion_alerta: document.getElementById("v_dias_anticipacion").value,
          observaciones: document.getElementById("v_observaciones").value,
        }),
      }),
    );
    mostrarAviso("Vencimiento registrado.", "exito");
    cerrarDialogo("modal-bg");
    e.target.reset();
    document.getElementById("v_dias_anticipacion").value = 5;
    cargar();
  } catch (err) {
    errorBox.textContent = err.message;
  }
});

cargarClientesEnSelect();
cargar();
