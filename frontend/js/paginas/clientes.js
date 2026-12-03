// Clientes (pages/clientes.html). Requiere api.js, ui.js, tablas.js, layout.js.
requiereSesion();
renderLayout("clientes.html", "Clientes");
if (!puedeEscribir()) document.getElementById("btn-nuevo-cliente").style.display = "none";

let editandoId = null;
let clientesActuales = [];
let numeroDeCarga = 0; // descarta respuestas viejas si se escribe rapido en el buscador

function buscarClientePorId(id) {
  return clientesActuales.find((c) => c.id_cliente === id);
}

function abrirModal(disparador) {
  editandoId = null;
  document.getElementById("titulo-modal-cliente").textContent = "Nuevo cliente";
  document.getElementById("btn-guardar-cliente").textContent = "Guardar";
  document.getElementById("tipo_cliente").disabled = false;
  document.getElementById("numero_documento").disabled = false;
  document.getElementById("form-cliente").reset();
  limpiarErroresDeCampos(document.getElementById("form-cliente"));
  document.getElementById("error-cliente").textContent = "";
  abrirDialogo("modal-bg", disparador);
}

function cerrarModal() {
  cerrarDialogo("modal-bg");
}

function editarCliente(c, disparador) {
  editandoId = c.id_cliente;
  document.getElementById("titulo-modal-cliente").textContent = "Editar cliente";
  document.getElementById("btn-guardar-cliente").textContent = "Guardar cambios";
  document.getElementById("tipo_cliente").value = c.tipo_cliente;
  document.getElementById("tipo_cliente").disabled = true; // el tipo no se cambia una vez creado
  document.getElementById("razon_social_nombres").value = c.razon_social_nombres;
  document.getElementById("numero_documento").value = c.numero_documento;
  document.getElementById("numero_documento").disabled = true; // el documento no se edita, solo se registra
  document.getElementById("telefono").value = c.telefono || "";
  document.getElementById("correo").value = c.correo || "";
  document.getElementById("direccion").value = c.direccion || "";
  limpiarErroresDeCampos(document.getElementById("form-cliente"));
  document.getElementById("error-cliente").textContent = "";
  abrirDialogo("modal-bg", disparador);
}

async function darDeBaja(id, nombre, disparador) {
  const acepto = await confirmar({
    titulo: "¿Dar de baja al cliente?",
    mensaje: `"${nombre}" quedará como inactivo y no podrá elegirse al registrar nuevos vencimientos. Podrá reactivarlo después.`,
    confirmar: "Dar de baja",
    peligro: true,
    disparador,
  });
  if (!acepto) return;
  try {
    await apiFetch(`/clientes/${id}`, { method: "DELETE" });
    mostrarAviso("Cliente dado de baja.", "exito");
    cargarClientes();
  } catch (err) {
    mostrarAviso(err.message, "error");
  }
}

async function reactivarCliente(id, nombre, disparador) {
  const acepto = await confirmar({
    titulo: "¿Reactivar al cliente?",
    mensaje: `"${nombre}" volverá a estar activo y podrá elegirse al registrar vencimientos.`,
    confirmar: "Reactivar",
    disparador,
  });
  if (!acepto) return;
  try {
    await apiFetch(`/clientes/${id}`, { method: "PUT", body: JSON.stringify({ estado: "Activo" }) });
    mostrarAviso("Cliente reactivado.", "exito");
    cargarClientes();
  } catch (err) {
    mostrarAviso(err.message, "error");
  }
}

function filaCliente(c) {
  const puedeBaja = c.estado === "Activo" && esAdministrador();
  const puedeReactivar = c.estado === "Inactivo" && esAdministrador();
  const acciones = [
    puedeEscribir()
      ? `<button type="button" class="btn btn--secundario btn--sm" data-accion="editar" data-id="${Number(c.id_cliente)}">Editar</button>`
      : "",
    puedeBaja
      ? `<button type="button" class="btn btn--peligro-suave btn--sm" data-accion="baja" data-id="${Number(c.id_cliente)}">Dar de baja</button>`
      : "",
    puedeReactivar
      ? `<button type="button" class="btn btn--secundario btn--sm" data-accion="reactivar" data-id="${Number(c.id_cliente)}">Reactivar</button>`
      : "",
  ].join("");
  return `<tr>
    <td class="celda-principal"><a class="enlace-cliente" href="cliente.html?id=${Number(c.id_cliente)}">${escapeHtml(textoVisible(c.razon_social_nombres))}</a></td>
    <td>${c.tipo_cliente === "Juridica" ? "Jurídica" : "Natural"}</td>
    <td class="fecha">${escapeHtml(c.numero_documento)}</td>
    <td>${insignia(c.estado)}</td>
    <td class="acciones">${acciones}</td>
  </tr>`;
}

// Buscar, filtrar por estado, ordenar y paginar lo hace el servidor (GET /clientes?buscar&estado&orden&pagina&limite):
// la pagina solo trae las filas que se ven, aunque el estudio tenga cientos de clientes.
const orden = activarOrden({
  select: "orden",
  tabla: "tabla-clientes",
  inicial: "reciente",
  alCambiar: () => recargarDesdeLaPrimera(),
  opciones: [
    { id: "reciente", texto: "Más recientes" },
    { id: "nombre-asc", texto: "Nombre (A–Z)", columna: "cliente" },
    { id: "nombre-desc", texto: "Nombre (Z–A)", columna: "cliente" },
    { id: "documento-asc", texto: "RUC / DNI (menor a mayor)", columna: "documento" },
    { id: "documento-desc", texto: "RUC / DNI (mayor a menor)", columna: "documento" },
  ],
});

const paginador = crearPaginador({ contenedor: "paginador-clientes", etiqueta: "clientes", alCambiar: () => cargarClientes() });

// Filtros activos como parametros de la consulta (sin pagina ni limite).
function filtrosDeClientes() {
  const params = new URLSearchParams();
  const buscar = document.getElementById("buscar").value.trim();
  const estado = document.getElementById("f-estado").value;
  if (buscar) params.set("buscar", buscar);
  if (estado) params.set("estado", estado);
  params.set("orden", orden.actual().id);
  return params;
}

function hayFiltroActivo() {
  return Boolean(document.getElementById("buscar").value.trim() || document.getElementById("f-estado").value);
}

function pintarClientes(total) {
  document.getElementById("btn-exportar").hidden = total === 0;
  if (clientesActuales.length === 0) {
    paginador.ocultar();
    estadoLista(
      "clientes",
      "vacio",
      hayFiltroActivo() ? "No se encontraron clientes" : "Aún no hay clientes registrados",
      hayFiltroActivo()
        ? "Pruebe con otro nombre, documento o filtro."
        : puedeEscribir()
          ? "Registre el primero con el botón Nuevo cliente."
          : "",
    );
    return;
  }
  reemplazarFilas("tabla-clientes", clientesActuales.map(filaCliente));
  estadoLista("clientes", null);
}

async function cargarClientes() {
  const esta = ++numeroDeCarga;
  if (clientesActuales.length === 0) estadoLista("clientes", "cargando", "Cargando clientes…");
  try {
    const params = filtrosDeClientes();
    params.set("pagina", paginador.pagina);
    params.set("limite", paginador.limite);
    const r = await apiFetch(`/clientes?${params}`);
    if (esta !== numeroDeCarga) return;
    // Si tras filtrar o dar de baja la pagina pedida ya no existe, se pide la ultima que si.
    const ultima = r.datos.length === 0 && r.total > 0 ? paginador.ajustar(r.paginas) : null;
    if (ultima) {
      paginador.irA(ultima);
      return cargarClientes();
    }
    clientesActuales = r.datos;
    pintarClientes(r.total);
    if (r.total > 0) paginador.mostrar(r);
  } catch (err) {
    if (esta === numeroDeCarga) mostrarErrorLista("clientes", err);
  }
}

// Cambiar un filtro, la busqueda o el orden vuelve a la primera pagina.
function recargarDesdeLaPrimera() {
  paginador.primera();
  return cargarClientes();
}

delegarAcciones(document.getElementById("tabla-clientes"), {
  editar: (id, el) => {
    const c = buscarClientePorId(id);
    if (c) editarCliente(c, el);
  },
  baja: (id, el) => {
    const c = buscarClientePorId(id);
    if (c) darDeBaja(id, textoVisible(c.razon_social_nombres), el);
  },
  reactivar: (id, el) => {
    const c = buscarClientePorId(id);
    if (c) reactivarCliente(id, textoVisible(c.razon_social_nombres), el);
  },
});

document.getElementById("btn-nuevo-cliente").addEventListener("click", (e) => abrirModal(e.currentTarget));
document.getElementById("buscar").addEventListener("input", recargarDesdeLaPrimera);
document.getElementById("f-estado").addEventListener("change", recargarDesdeLaPrimera);

document.getElementById("btn-exportar").addEventListener("click", async (e) => {
  // El archivo lleva todos los clientes que cumplen los filtros, no solo la pagina que se ve.
  let todos;
  try {
    todos = await conBotonOcupado(e.currentTarget, "Exportando…", () => traerTodasLasPaginas("/clientes", filtrosDeClientes()));
  } catch (err) {
    mostrarAviso(err.message, "error");
    return;
  }
  exportarCsv(
    "clientes",
    [
      { titulo: "Cliente", valor: (c) => textoVisible(c.razon_social_nombres) },
      { titulo: "Tipo", valor: (c) => (c.tipo_cliente === "Juridica" ? "Jurídica" : "Natural") },
      { titulo: "RUC / DNI", valor: (c) => c.numero_documento },
      { titulo: "Teléfono", valor: (c) => c.telefono },
      { titulo: "Correo", valor: (c) => c.correo },
      { titulo: "Dirección", valor: (c) => c.direccion },
      { titulo: "Estado", valor: (c) => c.estado },
    ],
    todos,
  );
  mostrarAviso(`Se exportaron ${todos.length} clientes.`, "exito");
});

// Reglas por campo (ui.js: validarFormulario). Los mensajes salen junto al campo, no en un cuadro aparte.
const reglasCliente = {
  numero_documento: (v) => {
    const esJuridica = document.getElementById("tipo_cliente").value === "Juridica";
    if (!/^\d+$/.test(v)) return "Use solo números, sin espacios ni guiones.";
    if (esJuridica && v.length !== 11) return "El RUC debe tener 11 dígitos.";
    if (!esJuridica && v.length !== 8) return "El DNI debe tener 8 dígitos.";
    return "";
  },
  correo: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? "" : "Escriba un correo válido, por ejemplo nombre@empresa.com."),
};

document.getElementById("form-cliente").addEventListener("submit", async (e) => {
  e.preventDefault();
  const errorCliente = document.getElementById("error-cliente");
  errorCliente.textContent = "";
  if (!validarFormulario(e.target, reglasCliente)) return;
  const boton = document.getElementById("btn-guardar-cliente");
  try {
    await conBotonOcupado(boton, "Guardando…", async () => {
      if (editandoId) {
        await apiFetch(`/clientes/${editandoId}`, {
          method: "PUT",
          body: JSON.stringify({
            razon_social_nombres: document.getElementById("razon_social_nombres").value,
            telefono: document.getElementById("telefono").value,
            correo: document.getElementById("correo").value,
            direccion: document.getElementById("direccion").value,
          }),
        });
      } else {
        await apiFetch("/clientes", {
          method: "POST",
          body: JSON.stringify({
            tipo_cliente: document.getElementById("tipo_cliente").value,
            razon_social_nombres: document.getElementById("razon_social_nombres").value,
            numero_documento: document.getElementById("numero_documento").value,
            telefono: document.getElementById("telefono").value,
            correo: document.getElementById("correo").value,
            direccion: document.getElementById("direccion").value,
          }),
        });
      }
    });
    mostrarAviso(editandoId ? "Cambios guardados." : "Cliente registrado.", "exito");
    cerrarModal();
    cargarClientes();
  } catch (err) {
    // Un documento repetido es un problema de ese campo; el resto va en el cuadro general del formulario.
    if (err.status === 409 && marcarCampo("numero_documento", err.message)) document.getElementById("numero_documento").focus();
    else errorCliente.textContent = err.message;
  }
});

// Cambiar el tipo vuelve a evaluar el documento; el aviso viejo ya no aplica.
document.getElementById("tipo_cliente").addEventListener("change", () => limpiarErroresDeCampos(document.getElementById("form-cliente")));

cargarClientes();
