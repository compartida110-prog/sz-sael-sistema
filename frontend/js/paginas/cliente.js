// Ficha del cliente (pages/cliente.html?id=N): datos, vencimientos, expedientes y documentos juntos.
// Los vencimientos y los documentos se piden de a una pagina (un cliente puede tener cientos); las cifras de arriba salen de
// GET /vencimientos/resumen?id_cliente=N, que cuenta en la base. Requiere api.js, ui.js, tablas.js, paginador.js, layout.js.
requiereSesion();
renderLayout("clientes.html", "Ficha del cliente"); // la ficha cuelga de Clientes en el menu

const idCliente = /^\d+$/.test(new URLSearchParams(location.search).get("id") || "")
  ? Number(new URLSearchParams(location.search).get("id"))
  : null;
let vencimientosDelCliente = [];
let resumenDelCliente = null; // { pendientes, vencidos, cumplidos, ... } de TODOS los vencimientos del cliente
let numeroDeCargaVenc = 0; // descarta respuestas viejas si se cambia de pagina rapido

function dato(etiqueta, valor) {
  return `<div><dt>${escapeHtml(etiqueta)}</dt><dd>${valor ? escapeHtml(valor) : '<span class="texto-suave">No registrado</span>'}</dd></div>`;
}

function pintarDatos(c) {
  const nombre = textoVisible(c.razon_social_nombres);
  const juridica = c.tipo_cliente === "Juridica";
  document.getElementById("ficha-nombre").textContent = nombre;
  document.getElementById("ficha-estado").innerHTML = insignia(c.estado);
  document.getElementById("ficha-datos").innerHTML = [
    dato("Tipo de cliente", juridica ? "Persona jurídica" : "Persona natural"),
    dato(juridica ? "RUC" : "DNI", c.numero_documento),
    dato("Teléfono", c.telefono),
    dato("Correo", c.correo),
    dato("Dirección", c.direccion && textoVisible(c.direccion)),
  ].join("");
  document.title = MARCA.titulo(`Ficha de ${nombre}`);
}

function cifra(clase, numero, etiqueta) {
  return `<div class="stat-card ${clase}"><span class="num">${Number(numero)}</span><span class="label">${escapeHtml(etiqueta)}</span></div>`;
}

function pintarCifras(totalExpedientes) {
  const r = resumenDelCliente || {};
  document.getElementById("ficha-cifras").innerHTML = [
    cifra("warn", r.pendientes || 0, "Pendientes"),
    cifra("bad", r.vencidos || 0, "Vencidos"),
    cifra("ok", r.cumplidos || 0, "Cumplidos"),
    cifra("neutro", totalExpedientes === null ? 0 : totalExpedientes, "Expedientes"),
  ].join("");
}

function filaVencimiento(v) {
  const accion =
    v.estado !== "Cumplido" && puedeEscribir()
      ? `<button type="button" class="btn btn--secundario btn--sm" data-accion="cumplir" data-id="${Number(v.id_vencimiento)}">Marcar cumplido</button>`
      : "";
  const plazo = v.estado === "Cumplido" ? textoCumplimiento(v) : textoPlazo(v);
  return `<tr>
    <td class="celda-principal">${escapeHtml(textoVisible(v.tipo_obligacion))}</td>
    <td class="fecha"><span class="fecha__valor">${escapeHtml(formatearFecha(v.fecha_vencimiento))}${plazo ? `<span class="fecha__plazo">${escapeHtml(plazo)}</span>` : ""}</span></td>
    <td>${insignia(v.estado)}</td>
    <td>${escapeHtml(v.observaciones || "")}</td>
    <td class="acciones">${accion}</td>
  </tr>`;
}

const paginadorVenc = crearPaginador({
  contenedor: "paginador-ficha-venc",
  etiqueta: "vencimientos",
  alCambiar: () => cargarVencimientos(),
  limiteInicial: 10,
});
const paginadorDoc = crearPaginador({
  contenedor: "paginador-ficha-doc",
  etiqueta: "documentos",
  alCambiar: () => cargarDocumentos(),
  limiteInicial: 10,
});

function pintarVencimientos(r) {
  const lista = vencimientosDelCliente;
  if (lista.length === 0) {
    paginadorVenc.ocultar();
    estadoLista(
      "ficha-venc",
      "vacio",
      "Este cliente no tiene vencimientos",
      puedeEscribir() ? "Regístrelos en el Calendario tributario o cargue el Cronograma de obligaciones." : "",
    );
    return;
  }
  reemplazarFilas("tabla-ficha-venc", lista.map(filaVencimiento));
  estadoLista("ficha-venc", null);
  paginadorVenc.mostrar(r);
}

// Una pagina de vencimientos (lo mas urgente primero) y, aparte, las cifras de todos.
async function cargarVencimientos() {
  const esta = ++numeroDeCargaVenc;
  try {
    const params = new URLSearchParams({
      id_cliente: idCliente,
      orden: "urgencia",
      pagina: paginadorVenc.pagina,
      limite: paginadorVenc.limite,
    });
    const [r, resumen] = await Promise.all([
      apiFetch(`/vencimientos?${params}`),
      apiFetch(`/vencimientos/resumen?id_cliente=${idCliente}`),
    ]);
    if (esta !== numeroDeCargaVenc) return;
    // Si la pagina pedida ya no existe (se marcaron cumplidos o hubo cambios), se pide la ultima que si.
    const ultima = r.datos.length === 0 && r.total > 0 ? paginadorVenc.ajustar(r.paginas) : null;
    if (ultima) {
      paginadorVenc.irA(ultima);
      return cargarVencimientos();
    }
    vencimientosDelCliente = r.datos;
    resumenDelCliente = resumen;
    pintarVencimientos(r);
    pintarCifras(totalExpedientes);
  } catch (err) {
    if (esta === numeroDeCargaVenc) mostrarErrorLista("ficha-venc", err);
  }
}

async function marcarCumplido(id, disparador) {
  const fecha = await pedirFechaDeCumplimiento(disparador);
  if (fecha === null) return;
  try {
    await apiFetch(`/vencimientos/${id}/estado`, {
      method: "PATCH",
      body: JSON.stringify({ estado: "Cumplido", fecha_cumplimiento: fecha }),
    });
    mostrarAviso("Vencimiento marcado como cumplido.", "exito");
    await cargarVencimientos();
  } catch (err) {
    mostrarAviso(err.message, "error");
  }
}

let totalExpedientes = null; // cuantos expedientes tiene el cliente (todos, no solo los de la pagina en pantalla)
let documentosDeLaPagina = [];

// Documentos de todos los expedientes del cliente: una pagina del servidor, el mas reciente primero.
async function cargarDocumentos() {
  try {
    const params = new URLSearchParams({ pagina: paginadorDoc.pagina, limite: paginadorDoc.limite });
    const r = await apiFetch(`/clientes/${idCliente}/documentos?${params}`);
    if (r.datos.length === 0 && r.total > 0) {
      const ultima = paginadorDoc.ajustar(r.paginas);
      if (ultima) {
        paginadorDoc.irA(ultima);
        return cargarDocumentos();
      }
    }
    if (r.total === 0) {
      paginadorDoc.ocultar();
      estadoLista("ficha-doc", "vacio", "Este cliente no tiene documentos", "");
      return;
    }
    documentosDeLaPagina = r.datos;
    reemplazarFilas(
      "tabla-ficha-doc",
      r.datos.map((d, i) => {
        // Solo los documentos con archivo guardado en el servidor (tamano_bytes) se pueden descargar; los demas son una referencia.
        const descargar =
          d.tamano_bytes !== null && d.tamano_bytes !== undefined
            ? `<button type="button" class="btn btn--secundario btn--sm" data-accion="descargar" data-id="${i}" aria-label="Descargar ${escapeHtml(d.nombre_archivo)}">Descargar</button>`
            : "";
        return `<tr>
          <td class="celda-principal">${escapeHtml(d.nombre_archivo)}</td>
          <td>${escapeHtml(textoVisible(d.tipo_documento))}</td>
          <td>${escapeHtml(textoVisible(d.expediente))}</td>
          <td class="fecha">${escapeHtml(formatearFecha(d.fecha_subida))}</td>
          <td class="acciones">${descargar}</td>
        </tr>`;
      }),
    );
    estadoLista("ficha-doc", null);
    paginadorDoc.mostrar(r);
  } catch (err) {
    mostrarErrorLista("ficha-doc", err);
  }
}

delegarAcciones(document.getElementById("tabla-ficha-doc"), {
  descargar: async (i, boton) => {
    const d = documentosDeLaPagina[i];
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

const paginadorExp = crearPaginador({
  contenedor: "paginador-ficha-exp",
  etiqueta: "expedientes",
  alCambiar: () => cargarExpedientes({ conDocumentos: false }),
  limiteInicial: 10,
});

// Expedientes de a una pagina (cada uno con su cantidad de documentos, en la misma consulta) y, aparte, los documentos del cliente.
// Al pasar de pagina solo se vuelven a pedir los expedientes.
async function cargarExpedientes({ conDocumentos = true } = {}) {
  try {
    const params = new URLSearchParams({ pagina: paginadorExp.pagina, limite: paginadorExp.limite });
    const r = await apiFetch(`/clientes/${idCliente}/expedientes?${params}`);
    if (r.datos.length === 0 && r.total > 0) {
      const ultima = paginadorExp.ajustar(r.paginas);
      if (ultima) {
        paginadorExp.irA(ultima);
        return cargarExpedientes({ conDocumentos });
      }
    }
    totalExpedientes = r.total;
    pintarCifras(totalExpedientes);
    if (r.total === 0) {
      paginadorExp.ocultar();
      estadoLista("ficha-exp", "vacio", "Este cliente no tiene expedientes", "");
      estadoLista("ficha-doc", "vacio", "Este cliente no tiene documentos", "");
      return;
    }
    reemplazarFilas(
      "tabla-ficha-exp",
      r.datos.map(
        (e) => `<tr>
          <td class="celda-principal">${escapeHtml(textoVisible(e.nombre))}</td>
          <td>${insignia(e.estado)}</td>
          <td>${escapeHtml(String(Number(e.total_documentos) || 0))}</td>
          <td class="fecha">${escapeHtml(formatearFecha(e.fecha_creacion))}</td>
        </tr>`,
      ),
    );
    estadoLista("ficha-exp", null);
    paginadorExp.mostrar(r);
    if (conDocumentos) cargarDocumentos();
  } catch (err) {
    mostrarErrorLista("ficha-exp", err);
    if (conDocumentos) mostrarErrorLista("ficha-doc", err);
    pintarCifras(null);
  }
}

async function cargarFicha() {
  if (idCliente === null) {
    estadoLista("ficha", "vacio", "No se indicó qué cliente abrir", "Elija uno en la lista de Clientes.");
    return;
  }
  estadoLista("ficha", "cargando", "Cargando la ficha…");
  try {
    const cliente = await apiFetch(`/clientes/${idCliente}`);
    pintarDatos(cliente);
    estadoLista("ficha", null);
  } catch (err) {
    estadoLista(
      "ficha",
      "error",
      err.status === 404 ? "No se encontró al cliente" : "No se pudo cargar la información",
      err.status === 404 ? "Puede que se haya eliminado. Vuelva a la lista de Clientes." : err.message,
    );
    return;
  }
  pintarCifras(null);
  estadoLista("ficha-venc", "cargando", "Cargando vencimientos…");
  estadoLista("ficha-exp", "cargando", "Cargando expedientes…");
  estadoLista("ficha-doc", "cargando", "Cargando documentos…");
  cargarVencimientos();
  cargarExpedientes();
}

delegarAcciones(document.getElementById("tabla-ficha-venc"), { cumplir: (id, boton) => marcarCumplido(id, boton) });
cargarFicha();
