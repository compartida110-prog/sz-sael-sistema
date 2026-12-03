// Expedientes y documentos (pages/documentos.html). Requiere api.js, ui.js, layout.js.
requiereSesion();
renderLayout("documentos.html", "Expedientes y documentos");
if (!puedeEscribir()) {
  document.getElementById("btn-nuevo-expediente").style.display = "none";
  document.getElementById("btn-nuevo-documento").style.display = "none";
}

let clienteActual = null;
let expedienteActual = null;
let expedienteNombre = "";
let expedientesActuales = [];

async function cargarClientes() {
  const select = document.getElementById("select-cliente");
  try {
    const clientes = await apiFetch("/clientes");
    clientes.forEach((c) => {
      const opt = document.createElement("option");
      opt.value = c.id_cliente;
      opt.textContent = `${textoVisible(c.razon_social_nombres)} (${c.numero_documento})`;
      select.appendChild(opt);
    });
  } catch (err) {
    mostrarAviso(`No se pudo cargar la lista de clientes: ${err.message}`, "error");
  }
}

// El nombre del expediente va dentro de un boton (accesible con teclado); toda la fila tambien responde al clic.
function filaExpediente(e) {
  const seleccionada = e.id_expediente === expedienteActual;
  return `<tr class="fila-clic${seleccionada ? " seleccionada" : ""}" data-accion="abrir" data-id="${Number(e.id_expediente)}">
    <td><button type="button" class="enlace-fila"${seleccionada ? ' aria-current="true"' : ""}>${escapeHtml(textoVisible(e.nombre))}</button></td>
    <td>${insignia(e.estado)}</td>
  </tr>`;
}

function filaDocumento(d) {
  const fecha = d.fecha_subida ? formatearFecha(d.fecha_subida) : "";
  return `<tr>
    <td class="celda-principal">${escapeHtml(d.nombre_archivo)}</td>
    <td>${escapeHtml(textoVisible(d.tipo_documento))}</td>
    <td class="fecha">${escapeHtml(fecha)}</td>
  </tr>`;
}

function pintarExpedientes() {
  reemplazarFilas("tabla-expedientes", expedientesActuales.map(filaExpediente));
}

async function cargarExpedientes(idCliente) {
  limpiarDocumentos();
  estadoLista("expedientes", "cargando", "Cargando expedientes…");
  try {
    const expedientes = await apiFetch(`/clientes/${idCliente}/expedientes`);
    expedientesActuales = expedientes;
    if (expedientes.length === 0) {
      estadoLista(
        "expedientes",
        "vacio",
        "Este cliente aun no tiene expedientes",
        puedeEscribir() ? "Cree el primero con el botón Nuevo expediente." : "",
      );
      return;
    }
    pintarExpedientes();
    estadoLista("expedientes", null);
  } catch (err) {
    mostrarErrorLista("expedientes", err);
  }
}

function limpiarDocumentos() {
  expedienteActual = null;
  expedienteNombre = "";
  document.getElementById("titulo-documentos").textContent = "Documentos";
  document.getElementById("btn-nuevo-documento").disabled = true;
  estadoLista("documentos", "vacio", "Seleccione un expediente", "Sus documentos se muestran aquí.");
}

async function seleccionarExpediente(idExpediente, nombre) {
  expedienteActual = idExpediente;
  expedienteNombre = nombre;
  document.getElementById("titulo-documentos").textContent = `Documentos — ${nombre}`;
  document.getElementById("btn-nuevo-documento").disabled = false;
  pintarExpedientes(); // marca la fila elegida
  estadoLista("documentos", "cargando", "Cargando documentos…");
  try {
    const documentos = await apiFetch(`/expedientes/${idExpediente}/documentos`);
    if (documentos.length === 0) {
      estadoLista(
        "documentos",
        "vacio",
        "Sin documentos registrados",
        puedeEscribir() ? "Registre uno con el botón Registrar documento." : "",
      );
      return;
    }
    reemplazarFilas("tabla-documentos", documentos.map(filaDocumento));
    estadoLista("documentos", null);
  } catch (err) {
    mostrarErrorLista("documentos", err);
  }
}

delegarAcciones(document.getElementById("tabla-expedientes"), {
  abrir: (id) => {
    const e = expedientesActuales.find((x) => x.id_expediente === id);
    if (e) seleccionarExpediente(id, textoVisible(e.nombre));
  },
});

document.getElementById("select-cliente").addEventListener("change", (e) => {
  clienteActual = e.target.value || null;
  document.getElementById("btn-nuevo-expediente").disabled = !clienteActual;
  if (clienteActual) {
    cargarExpedientes(clienteActual);
  } else {
    expedientesActuales = [];
    limpiarDocumentos();
    estadoLista("expedientes", "vacio", "Seleccione un cliente", "Sus expedientes se muestran aquí.");
  }
});

document.getElementById("btn-nuevo-expediente").addEventListener("click", (e) => {
  document.getElementById("error-expediente").textContent = "";
  limpiarErroresDeCampos(document.getElementById("form-expediente"));
  abrirDialogo("modal-bg-expediente", e.currentTarget);
});
document.getElementById("btn-nuevo-documento").addEventListener("click", (e) => {
  document.getElementById("error-documento").textContent = "";
  limpiarErroresDeCampos(document.getElementById("form-documento"));
  abrirDialogo("modal-bg-documento", e.currentTarget);
});

document.getElementById("form-expediente").addEventListener("submit", async (e) => {
  e.preventDefault();
  const errorBox = document.getElementById("error-expediente");
  errorBox.textContent = "";
  if (!validarFormulario(e.target)) return;
  try {
    await conBotonOcupado(e.target.querySelector("[type=submit]"), "Guardando…", () =>
      apiFetch(`/clientes/${clienteActual}/expedientes`, {
        method: "POST",
        body: JSON.stringify({
          nombre: document.getElementById("exp_nombre").value,
          descripcion: document.getElementById("exp_descripcion").value,
        }),
      }),
    );
    mostrarAviso("Expediente creado.", "exito");
    cerrarDialogo("modal-bg-expediente");
    e.target.reset();
    cargarExpedientes(clienteActual);
  } catch (err) {
    errorBox.textContent = err.message;
  }
});

document.getElementById("form-documento").addEventListener("submit", async (e) => {
  e.preventDefault();
  const errorBox = document.getElementById("error-documento");
  errorBox.textContent = "";
  if (!validarFormulario(e.target)) return;
  try {
    await conBotonOcupado(e.target.querySelector("[type=submit]"), "Guardando…", () =>
      apiFetch(`/expedientes/${expedienteActual}/documentos`, {
        method: "POST",
        body: JSON.stringify({
          nombre_archivo: document.getElementById("doc_nombre").value,
          tipo_documento: document.getElementById("doc_tipo").value,
          ruta_archivo: document.getElementById("doc_ruta").value,
        }),
      }),
    );
    mostrarAviso("Documento registrado.", "exito");
    cerrarDialogo("modal-bg-documento");
    e.target.reset();
    seleccionarExpediente(expedienteActual, expedienteNombre);
  } catch (err) {
    errorBox.textContent = err.message;
  }
});

limpiarDocumentos();
estadoLista("expedientes", "vacio", "Seleccione un cliente", "Sus expedientes se muestran aquí.");
cargarClientes();
