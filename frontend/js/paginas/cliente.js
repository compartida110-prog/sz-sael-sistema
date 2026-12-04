// Ficha del cliente (pages/cliente.html?id=N): datos, vencimientos, expedientes y documentos juntos.
// Requiere api.js, ui.js, tablas.js, layout.js.
requiereSesion();
renderLayout("clientes.html", "Ficha del cliente"); // la ficha cuelga de Clientes en el menu

const idCliente = /^\d+$/.test(new URLSearchParams(location.search).get("id") || "")
  ? Number(new URLSearchParams(location.search).get("id"))
  : null;
let vencimientosDelCliente = [];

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

function pintarCifras(expedientes) {
  const cuenta = (estado) => vencimientosDelCliente.filter((v) => v.estado === estado).length;
  document.getElementById("ficha-cifras").innerHTML = [
    cifra("warn", cuenta("Pendiente"), "Pendientes"),
    cifra("bad", cuenta("Vencido"), "Vencidos"),
    cifra("ok", cuenta("Cumplido"), "Cumplidos"),
    cifra("neutro", expedientes === null ? 0 : expedientes.length, "Expedientes"),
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

function pintarVencimientos() {
  const lista = [...vencimientosDelCliente].sort(compararUrgencia);
  if (lista.length === 0) {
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
}

async function cargarVencimientos() {
  try {
    vencimientosDelCliente = await apiFetch(`/vencimientos?id_cliente=${idCliente}`);
    pintarVencimientos();
  } catch (err) {
    mostrarErrorLista("ficha-venc", err);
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
    pintarCifras(expedientesActuales);
  } catch (err) {
    mostrarAviso(err.message, "error");
  }
}

let expedientesActuales = null;

// Expedientes y, con una peticion por expediente, todos sus documentos
async function cargarExpedientes() {
  try {
    const expedientes = await apiFetch(`/clientes/${idCliente}/expedientes`);
    expedientesActuales = expedientes;
    pintarCifras(expedientes);
    if (expedientes.length === 0) {
      estadoLista("ficha-exp", "vacio", "Este cliente no tiene expedientes", "");
      estadoLista("ficha-doc", "vacio", "Este cliente no tiene documentos", "");
      return;
    }
    const resultados = await Promise.allSettled(expedientes.map((e) => apiFetch(`/expedientes/${e.id_expediente}/documentos`)));
    const documentos = [];
    let fallaron = 0;
    resultados.forEach((r, i) => {
      if (r.status === "fulfilled") r.value.forEach((d) => documentos.push({ ...d, expediente: expedientes[i].nombre }));
      else fallaron++;
    });
    reemplazarFilas(
      "tabla-ficha-exp",
      expedientes.map((e, i) => {
        const n = resultados[i].status === "fulfilled" ? resultados[i].value.length : "—";
        return `<tr>
          <td class="celda-principal">${escapeHtml(textoVisible(e.nombre))}</td>
          <td>${insignia(e.estado)}</td>
          <td>${escapeHtml(String(n))}</td>
          <td class="fecha">${escapeHtml(formatearFecha(e.fecha_creacion))}</td>
        </tr>`;
      }),
    );
    estadoLista("ficha-exp", null);
    if (fallaron) mostrarAviso("No se pudieron leer los documentos de algunos expedientes.", "error");
    if (documentos.length === 0) {
      estadoLista("ficha-doc", "vacio", "Este cliente no tiene documentos", "");
      return;
    }
    documentos.sort((a, b) => String(b.fecha_subida || "").localeCompare(String(a.fecha_subida || "")));
    reemplazarFilas(
      "tabla-ficha-doc",
      documentos.map(
        (d) => `<tr>
          <td class="celda-principal">${escapeHtml(d.nombre_archivo)}</td>
          <td>${escapeHtml(textoVisible(d.tipo_documento))}</td>
          <td>${escapeHtml(textoVisible(d.expediente))}</td>
          <td class="fecha">${escapeHtml(formatearFecha(d.fecha_subida))}</td>
        </tr>`,
      ),
    );
    estadoLista("ficha-doc", null);
  } catch (err) {
    mostrarErrorLista("ficha-exp", err);
    mostrarErrorLista("ficha-doc", err);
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
  cargarVencimientos().then(() => pintarCifras(expedientesActuales));
  cargarExpedientes();
}

delegarAcciones(document.getElementById("tabla-ficha-venc"), { cumplir: (id, boton) => marcarCumplido(id, boton) });
cargarFicha();
