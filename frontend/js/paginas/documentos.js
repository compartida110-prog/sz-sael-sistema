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

// La lista de clientes no trae a todos: los primeros 50 y el resto se busca escribiendo.
const selectorClientes = crearSelectorDeClientes({ select: "select-cliente", buscador: "buscar-cliente", ayuda: "ayuda-cliente-doc" });

// El nombre del expediente va dentro de un boton (accesible con teclado); toda la fila tambien responde al clic.
function filaExpediente(e) {
  const seleccionada = e.id_expediente === expedienteActual;
  return `<tr class="fila-clic${seleccionada ? " seleccionada" : ""}" data-accion="abrir" data-id="${Number(e.id_expediente)}">
    <td><button type="button" class="enlace-fila"${seleccionada ? ' aria-current="true"' : ""}>${escapeHtml(textoVisible(e.nombre))}</button></td>
    <td>${insignia(e.estado)}</td>
  </tr>`;
}

let documentosActuales = [];

// Los documentos con archivo guardado en el servidor (tamano_bytes) tienen boton Descargar; los demas son solo una referencia.
function filaDocumento(d, i) {
  const fecha = d.fecha_subida ? formatearFecha(d.fecha_subida) : "";
  const descargar =
    d.tamano_bytes !== null && d.tamano_bytes !== undefined
      ? `<button type="button" class="btn btn--secundario btn--sm" data-accion="descargar" data-id="${i}" aria-label="Descargar ${escapeHtml(d.nombre_archivo)}">Descargar</button>`
      : "";
  return `<tr>
    <td class="celda-principal">${escapeHtml(d.nombre_archivo)}</td>
    <td>${escapeHtml(textoVisible(d.tipo_documento))}</td>
    <td class="fecha">${escapeHtml(fecha)}</td>
    <td class="acciones">${descargar}</td>
  </tr>`;
}

function pintarExpedientes() {
  reemplazarFilas("tabla-expedientes", expedientesActuales.map(filaExpediente));
}

const paginadorExp = crearPaginador({
  contenedor: "paginador-expedientes",
  etiqueta: "expedientes",
  alCambiar: () => cargarExpedientes(clienteActual, { reiniciar: false }),
  limiteInicial: 10,
});

// Expedientes del cliente, de a una pagina. Al elegir otro cliente (o crear un expediente) se vuelve a la primera pagina y se limpian los
// documentos; al pasar de pagina se conserva el expediente que estaba abierto.
async function cargarExpedientes(idCliente, { reiniciar = true } = {}) {
  if (reiniciar) {
    paginadorExp.primera();
    limpiarDocumentos();
  }
  estadoLista("expedientes", "cargando", "Cargando expedientes…");
  try {
    const params = new URLSearchParams({ pagina: paginadorExp.pagina, limite: paginadorExp.limite });
    const r = await apiFetch(`/clientes/${idCliente}/expedientes?${params}`);
    if (idCliente !== clienteActual) return; // se eligio otro cliente mientras llegaba la respuesta
    if (r.datos.length === 0 && r.total > 0) {
      const ultima = paginadorExp.ajustar(r.paginas);
      if (ultima) {
        paginadorExp.irA(ultima);
        return cargarExpedientes(idCliente, { reiniciar: false });
      }
    }
    expedientesActuales = r.datos;
    if (r.total === 0) {
      paginadorExp.ocultar();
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
    paginadorExp.mostrar(r);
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
    documentosActuales = documentos;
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

delegarAcciones(document.getElementById("tabla-documentos"), {
  descargar: async (i, boton) => {
    const d = documentosActuales[i];
    if (!d) return;
    boton.disabled = true;
    try {
      await apiDescargar(`/documentos/${Number(d.id_documento)}/archivo`, d.nombre_archivo);
    } catch (err) {
      mostrarAviso(err.message, "error");
    } finally {
      boton.disabled = false;
    }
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

// Al elegir un archivo, su nombre pasa al campo Nombre (si esta vacio) y la ruta deja de ser obligatoria.
const campoArchivo = document.getElementById("doc_archivo");
campoArchivo.addEventListener("change", () => {
  const archivo = campoArchivo.files[0];
  document.getElementById("ruta-opcional").hidden = !archivo;
  if (archivo && !document.getElementById("doc_nombre").value.trim()) document.getElementById("doc_nombre").value = archivo.name;
});

document.getElementById("form-documento").addEventListener("submit", async (e) => {
  e.preventDefault();
  const errorBox = document.getElementById("error-documento");
  errorBox.textContent = "";
  const archivo = campoArchivo.files[0];
  if (!validarFormulario(e.target)) return;
  if (!archivo && !document.getElementById("doc_ruta").value.trim()) {
    marcarCampo("doc_ruta", "Indique la ruta o seleccione un archivo.");
    document.getElementById("doc_ruta").focus();
    return;
  }
  const nombre = document.getElementById("doc_nombre").value;
  const tipo = document.getElementById("doc_tipo").value;
  try {
    await conBotonOcupado(e.target.querySelector("[type=submit]"), archivo ? "Subiendo…" : "Guardando…", () =>
      archivo
        ? apiSubirArchivo(
            `/expedientes/${expedienteActual}/archivos?nombre=${encodeURIComponent(nombre)}&tipo_documento=${encodeURIComponent(tipo)}`,
            archivo,
          )
        : apiFetch(`/expedientes/${expedienteActual}/documentos`, {
            method: "POST",
            body: JSON.stringify({ nombre_archivo: nombre, tipo_documento: tipo, ruta_archivo: document.getElementById("doc_ruta").value }),
          }),
    );
    mostrarAviso(archivo ? "Archivo subido." : "Documento registrado.", "exito");
    cerrarDialogo("modal-bg-documento");
    e.target.reset();
    document.getElementById("ruta-opcional").hidden = true;
    seleccionarExpediente(expedienteActual, expedienteNombre);
  } catch (err) {
    errorBox.textContent = err.message;
  }
});

limpiarDocumentos();
estadoLista("expedientes", "vacio", "Seleccione un cliente", "Sus expedientes se muestran aquí.");
selectorClientes.cargar();
