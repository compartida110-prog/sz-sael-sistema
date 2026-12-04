// Calendario tributario (pages/vencimientos.html). Requiere api.js, ui.js, tablas.js, layout.js.
requiereSesion();
renderLayout("vencimientos.html", "Calendario tributario");
if (!puedeEscribir()) document.getElementById("btn-nuevo-vencimiento").style.display = "none";

let vencimientosActuales = [];
let diasActuales = new Map(); // vistas Semana y Mes: cifras y primeros vencimientos de cada dia (GET /vencimientos/calendario)
let numeroDeCarga = 0; // descarta respuestas viejas si se cambia de filtro, pagina o semana rapido

// La lista de clientes del formulario no trae a todos: los primeros 50 y el resto se busca escribiendo.
const selectorClientes = crearSelectorDeClientes({
  select: "v_id_cliente",
  buscador: "v_buscar_cliente",
  ayuda: "ayuda-cliente-venc",
  soloActivos: true,
});

// Pregunta el dia en que se cumplio (hoy por defecto, nunca posterior a hoy) y lo guarda junto con el estado.
async function marcarCumplido(id, disparador) {
  const fecha = await pedirFechaDeCumplimiento(disparador);
  if (fecha === null) return;
  try {
    await apiFetch(`/vencimientos/${id}/estado`, {
      method: "PATCH",
      body: JSON.stringify({ estado: "Cumplido", fecha_cumplimiento: fecha }),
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

// La cantidad solo se muestra cuando la lista cabe en una pagina: con varias, contaria solo las filas de esta pagina.
function filaGrupo(grupo, cantidad) {
  const n = cantidad === null ? "" : ` <span class="fila-grupo__n">(${cantidad})</span>`;
  return `<tr class="fila-grupo"><th scope="colgroup" colspan="6">${escapeHtml(grupo.titulo)}${n}</th></tr>`;
}

// Con el orden por urgencia, la lista se parte en bloques con su encabezado (Vencidos, Vencen hoy, Próximos 7 días...).
function filasConGrupos(visibles, conCantidad) {
  if (orden.actual().id !== "urgencia") return visibles.map(filaVencimiento);
  const filas = [];
  let anterior = null;
  visibles.forEach((v) => {
    const id = grupoDePlazo(v);
    if (id !== anterior) {
      filas.push(
        filaGrupo(
          GRUPOS_PLAZO.find((g) => g.id === id),
          conCantidad ? visibles.filter((x) => grupoDePlazo(x) === id).length : null,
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
  const plazo = v.estado === "Cumplido" ? textoCumplimiento(v) : textoPlazo(v);
  return `<tr>
    <td class="celda-principal">${enlaceCliente(v)}</td>
    <td>${escapeHtml(textoVisible(v.tipo_obligacion))}</td>
    <td class="fecha"><span class="fecha__valor">${escapeHtml(formatearFecha(v.fecha_vencimiento))}${plazo ? `<span class="fecha__plazo">${escapeHtml(plazo)}</span>` : ""}</span></td>
    <td>${insignia(v.estado)}</td>
    <td>${escapeHtml(v.observaciones || "")}</td>
    <td class="acciones">${accion}</td>
  </tr>`;
}

// El orden, el filtro de estado y de plazo y la paginacion los resuelve el servidor (GET /vencimientos).
// Por defecto lo mas urgente primero (vencido, luego lo pendiente mas cercano y al final lo cumplido).
const orden = activarOrden({
  select: "orden",
  tabla: "tabla-vencimientos",
  inicial: "urgencia",
  alCambiar: () => recargarDesdeLaPrimera(),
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

const paginador = crearPaginador({ contenedor: "paginador-vencimientos", etiqueta: "vencimientos", alCambiar: () => cargar() });

// El plazo se convierte en un rango de fechas (desde / hasta) para el servidor; los cumplidos tambien se filtran por su fecha.
function rangoDePlazo(periodo) {
  const hoy = hoyIso();
  if (periodo === "semana") return { desde: hoy, hasta: sumarDias(hoy, 7) };
  if (periodo === "mes") return { desde: primerDiaDelMes(hoy), hasta: ultimoDiaDelMes(hoy) };
  if (periodo === "mes-siguiente") {
    const siguiente = sumarMeses(primerDiaDelMes(hoy), 1);
    return { desde: siguiente, hasta: ultimoDiaDelMes(siguiente) };
  }
  return null;
}

// Filtros de la lista como parametros de consulta (sin pagina ni limite).
function filtrosDeLista() {
  const params = new URLSearchParams();
  const estado = document.getElementById("f-estado").value;
  const plazo = rangoDePlazo(document.getElementById("f-periodo").value);
  if (estado) params.set("estado", estado);
  if (plazo) {
    params.set("desde", plazo.desde);
    params.set("hasta", plazo.hasta);
  }
  params.set("orden", orden.actual().id);
  return params;
}

function pintarLista(r) {
  document.getElementById("btn-exportar").hidden = r.total === 0;
  if (vencimientosActuales.length === 0) {
    paginador.ocultar();
    const hayFiltro = document.getElementById("f-estado").value || document.getElementById("f-periodo").value;
    estadoLista(
      "vencimientos",
      "vacio",
      hayFiltro ? "No hay vencimientos con esos filtros" : "No hay vencimientos registrados",
      hayFiltro ? "Pruebe con otro estado o plazo." : puedeEscribir() ? "Registre el primero con el botón Nuevo vencimiento." : "",
    );
    return;
  }
  reemplazarFilas("tabla-vencimientos", filasConGrupos(vencimientosActuales, r.paginas === 1));
  estadoLista("vencimientos", null);
  paginador.mostrar(r);
}

// Lista: una pagina del servidor. Semana y Mes: las cifras de cada dia del rango y sus primeros vencimientos; el detalle completo de un
// dia se pide aparte, de a una pagina (cargarDetalle).
async function cargar({ enfocar } = {}) {
  const esta = ++numeroDeCarga;
  const enLista = vista === "lista";
  const bloque = enLista ? "vencimientos" : "calendario";
  if (vencimientosActuales.length === 0) estadoLista(bloque, "cargando", "Cargando vencimientos…");
  try {
    if (enLista) {
      const params = filtrosDeLista();
      params.set("pagina", paginador.pagina);
      params.set("limite", paginador.limite);
      const r = await apiFetch(`/vencimientos?${params}`);
      if (esta !== numeroDeCarga) return;
      // Si la pagina pedida ya no existe (se filtro o se marcaron cumplidos), se pide la ultima que si.
      const ultima = r.datos.length === 0 && r.total > 0 ? paginador.ajustar(r.paginas) : null;
      if (ultima) {
        paginador.irA(ultima);
        return cargar();
      }
      vencimientosActuales = r.datos;
      pintarLista(r);
    } else {
      const { desde, hasta } = rangoDeVista(vista, ancla);
      const params = new URLSearchParams({ desde, hasta, por_dia: vista === "semana" ? 6 : 3 });
      const estado = document.getElementById("f-estado").value;
      if (estado) params.set("estado", estado);
      const r = await apiFetch(`/vencimientos/calendario?${params}`);
      if (esta !== numeroDeCarga) return;
      vencimientosActuales = r.dias;
      diasActuales = indexarDias(r.dias);
      pintarCalendario(enfocar);
    }
  } catch (err) {
    if (esta === numeroDeCarga) mostrarErrorLista(bloque, err);
  }
}

// Cambiar un filtro o el orden vuelve a la primera pagina.
function recargarDesdeLaPrimera() {
  paginador.primera();
  return cargar();
}

delegarAcciones(document.getElementById("tabla-vencimientos"), {
  cumplir: (id, boton) => marcarCumplido(id, boton),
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
  const plazo = v.estado === "Cumplido" ? textoCumplimiento(v) : textoPlazo(v);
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

const paginadorDetalle = crearPaginador({
  contenedor: "paginador-detalle",
  etiqueta: "vencimientos del día",
  alCambiar: () => cargarDetalle(),
  limiteInicial: 10,
});
let numeroDeDetalle = 0;
let detalleDe = null; // el dia al que corresponde la pagina que muestra el paginador

// El detalle del dia elegido: una pagina del servidor (lo mas urgente primero). Si el calendario ya sabe que ese dia no tiene
// vencimientos, no pregunta.
async function cargarDetalle() {
  const titulo = document.getElementById("titulo-detalle-dia");
  const cuerpo = document.getElementById("detalle-dia");
  const esta = ++numeroDeDetalle;
  if (!seleccion) {
    titulo.textContent = "Vencimientos del día";
    cuerpo.innerHTML = '<p class="card__nota">Elija un día del calendario para ver sus vencimientos.</p>';
    paginadorDetalle.ocultar();
    return;
  }
  titulo.textContent = `Vencimientos del ${etiquetaDeDia(seleccion)}`;
  if (!diasActuales.has(seleccion)) {
    cuerpo.innerHTML = '<p class="card__nota">No hay vencimientos ese día.</p>';
    paginadorDetalle.ocultar();
    return;
  }
  if (detalleDe !== seleccion) {
    paginadorDetalle.primera();
    detalleDe = seleccion;
  }
  const params = new URLSearchParams({ desde: seleccion, hasta: seleccion, orden: "urgencia" });
  const estado = document.getElementById("f-estado").value;
  if (estado) params.set("estado", estado);
  params.set("pagina", paginadorDetalle.pagina);
  params.set("limite", paginadorDetalle.limite);
  try {
    const r = await apiFetch(`/vencimientos?${params}`);
    if (esta !== numeroDeDetalle) return;
    const ultima = r.datos.length === 0 && r.total > 0 ? paginadorDetalle.ajustar(r.paginas) : null;
    if (ultima) {
      paginadorDetalle.irA(ultima);
      return cargarDetalle();
    }
    if (r.datos.length === 0) {
      cuerpo.innerHTML = '<p class="card__nota">No hay vencimientos ese día.</p>';
      paginadorDetalle.ocultar();
      return;
    }
    cuerpo.innerHTML = `<ul class="lista-venc">${r.datos.map(itemDetalle).join("")}</ul>`;
    paginadorDetalle.mostrar(r);
  } catch (err) {
    if (esta !== numeroDeDetalle) return;
    cuerpo.innerHTML = `<p class="card__nota" role="alert">No se pudo cargar el detalle del día: ${escapeHtml(err.message)}</p>`;
    paginadorDetalle.ocultar();
  }
}

function pintarCalendario(enfocar) {
  document.getElementById("btn-exportar").hidden = true;
  const porDia = diasActuales;
  document.getElementById("titulo-calendario").textContent = tituloDeVista(vista, ancla);
  document.getElementById("tabla-calendario").className = `calendario calendario--${vista}`;
  document.getElementById("tabla-calendario").innerHTML = htmlCalendario({ vista, ancla, porDia, seleccion, hoy: hoyIso() });
  estadoLista("calendario", null);
  cargarDetalle();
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
  vencimientosActuales = []; // cada vista trae sus propios datos: no se muestran los de la otra mientras carga
  cargar();
}

function moverCalendario(nuevaAncla, enfocar) {
  ancla = nuevaAncla;
  const { desde, hasta } = rangoDeVista(vista, ancla);
  if (seleccion && (seleccion < desde || seleccion > hasta)) seleccion = null;
  return cargar({ enfocar });
}

document.querySelectorAll("[data-vista]").forEach((b) => b.addEventListener("click", () => cambiarVista(b.dataset.vista)));
document.getElementById("cal-anterior").addEventListener("click", () => moverCalendario(moverAncla(vista, ancla, -1)));
document.getElementById("cal-siguiente").addEventListener("click", () => moverCalendario(moverAncla(vista, ancla, 1)));
document.getElementById("cal-hoy").addEventListener("click", () => {
  seleccion = hoyIso();
  moverCalendario(seleccion, seleccion);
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
    moverCalendario(destino, destino); // otra semana o mes: se traen sus vencimientos y el foco pasa al dia destino
  }
});
delegarAcciones(document.getElementById("detalle-dia"), {
  cumplir: (id, boton) => marcarCumplido(id, boton),
});

document.getElementById("f-estado").addEventListener("change", recargarDesdeLaPrimera);
document.getElementById("f-periodo").addEventListener("change", recargarDesdeLaPrimera);
document.getElementById("btn-exportar").addEventListener("click", async (e) => {
  // El archivo lleva todos los vencimientos que cumplen los filtros, no solo la pagina que se ve.
  let todos;
  try {
    todos = await conBotonOcupado(e.currentTarget, "Exportando…", () => traerTodasLasPaginas("/vencimientos", filtrosDeLista()));
  } catch (err) {
    mostrarAviso(err.message, "error");
    return;
  }
  exportarCsv(
    "vencimientos",
    [
      { titulo: "Cliente", valor: (v) => textoVisible(v.razon_social_nombres) },
      { titulo: "Obligación", valor: (v) => textoVisible(v.tipo_obligacion) },
      { titulo: "Fecha de vencimiento", valor: (v) => String(v.fecha_vencimiento).slice(0, 10) },
      { titulo: "Plazo", valor: (v) => textoPlazo(v) },
      { titulo: "Estado", valor: (v) => v.estado },
      { titulo: "Fecha de cumplimiento", valor: (v) => (v.fecha_cumplimiento ? String(v.fecha_cumplimiento).slice(0, 10) : "") },
      { titulo: "Observaciones", valor: (v) => v.observaciones },
    ],
    todos,
  );
  mostrarAviso(`Se exportaron ${todos.length} vencimientos.`, "exito");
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

selectorClientes.cargar();
cargar();
