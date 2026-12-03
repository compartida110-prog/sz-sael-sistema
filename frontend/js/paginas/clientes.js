// Clientes (pages/clientes.html). Requiere api.js, ui.js, layout.js.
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
  document.getElementById("error-cliente").textContent = "";
  abrirDialogo("modal-bg", disparador);
}

async function darDeBaja(id, nombre) {
  if (!confirm(`¿Dar de baja a "${nombre}"? El cliente quedará como inactivo y no podrá elegirse al registrar nuevos vencimientos.`))
    return;
  try {
    await apiFetch(`/clientes/${id}`, { method: "DELETE" });
    mostrarAviso("Cliente dado de baja.", "exito");
    cargarClientes();
  } catch (err) {
    mostrarAviso(err.message, "error");
  }
}

function filaCliente(c) {
  const puedeBaja = c.estado === "Activo" && esAdministrador();
  const acciones = [
    puedeEscribir()
      ? `<button type="button" class="btn btn--secundario btn--sm" data-accion="editar" data-id="${Number(c.id_cliente)}">Editar</button>`
      : "",
    puedeBaja
      ? `<button type="button" class="btn btn--peligro-suave btn--sm" data-accion="baja" data-id="${Number(c.id_cliente)}">Dar de baja</button>`
      : "",
  ].join("");
  return `<tr>
    <td class="celda-principal">${escapeHtml(c.razon_social_nombres)}</td>
    <td>${c.tipo_cliente === "Juridica" ? "Jurídica" : "Natural"}</td>
    <td class="fecha">${escapeHtml(c.numero_documento)}</td>
    <td>${insignia(c.estado)}</td>
    <td class="acciones">${acciones}</td>
  </tr>`;
}

function filtrarPorEstado(clientes) {
  const estado = document.getElementById("f-estado").value;
  return estado ? clientes.filter((c) => c.estado === estado) : clientes;
}

function pintarClientes() {
  const visibles = filtrarPorEstado(clientesActuales);
  if (visibles.length === 0) {
    const hayFiltro = document.getElementById("buscar").value.trim() || document.getElementById("f-estado").value;
    estadoLista(
      "clientes",
      "vacio",
      hayFiltro ? "No se encontraron clientes" : "Aún no hay clientes registrados",
      hayFiltro ? "Pruebe con otro nombre, documento o filtro." : puedeEscribir() ? "Registre el primero con el botón Nuevo cliente." : "",
    );
    return;
  }
  reemplazarFilas("tabla-clientes", visibles.map(filaCliente));
  estadoLista("clientes", null);
}

async function cargarClientes() {
  const filtro = document.getElementById("buscar").value;
  const esta = ++numeroDeCarga;
  if (clientesActuales.length === 0) estadoLista("clientes", "cargando", "Cargando clientes…");
  try {
    const query = filtro ? `?buscar=${encodeURIComponent(filtro)}` : "";
    const clientes = await apiFetch(`/clientes${query}`);
    if (esta !== numeroDeCarga) return;
    clientesActuales = clientes;
    pintarClientes();
  } catch (err) {
    if (esta === numeroDeCarga) mostrarErrorLista("clientes", err);
  }
}

delegarAcciones(document.getElementById("tabla-clientes"), {
  editar: (id, el) => {
    const c = buscarClientePorId(id);
    if (c) editarCliente(c, el);
  },
  baja: (id) => {
    const c = buscarClientePorId(id);
    if (c) darDeBaja(id, c.razon_social_nombres);
  },
});

document.getElementById("btn-nuevo-cliente").addEventListener("click", (e) => abrirModal(e.currentTarget));
document.getElementById("buscar").addEventListener("input", cargarClientes);
document.getElementById("f-estado").addEventListener("change", pintarClientes);

document.getElementById("form-cliente").addEventListener("submit", async (e) => {
  e.preventDefault();
  const errorCliente = document.getElementById("error-cliente");
  errorCliente.textContent = "";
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
    errorCliente.textContent = err.message;
  }
});

cargarClientes();
