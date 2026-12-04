// Bitacora (pages/bitacora.html), solo Administrador y solo lectura. Requiere api.js, ui.js, tablas.js, paginador.js, layout.js.
// Buscar, filtrar, ordenar y paginar lo hace el servidor (GET /bitacora?buscar&id_usuario&entidad&desde&hasta&orden&pagina&limite).
requiereSesion();
renderLayout("bitacora.html", "Bitácora");

let registros = [];
let numeroDeCarga = 0; // descarta respuestas viejas si se escribe rapido en el buscador

// Tipos de registro: prefijo de entidad_afectada ("cliente:12") y como se nombra en pantalla.
const ENTIDADES = {
  cliente: "Cliente",
  vencimiento: "Vencimiento",
  alerta: "Alerta",
  cronograma: "Cronograma",
  usuario: "Usuario",
  expediente: "Expediente",
  exportacion: "Exportación",
};

// Solo el Administrador ve esta pantalla; si otro rol llega por una direccion escrita a mano, se le explica.
if (!esAdministrador()) {
  document.querySelector(".herramientas").style.display = "none";
  estadoLista(
    "bitacora",
    "error",
    "Esta pantalla es solo para el Administrador",
    "Si necesita saber quién hizo un cambio, pídaselo a un administrador del estudio.",
  );
}

const orden = activarOrden({
  select: "orden",
  tabla: "tabla-bitacora",
  inicial: "fecha-desc",
  alCambiar: () => recargarDesdeLaPrimera(),
  opciones: [
    { id: "fecha-desc", texto: "Más recientes primero", columna: "fecha" },
    { id: "fecha-asc", texto: "Más antiguos primero", columna: "fecha" },
  ],
});

const paginador = crearPaginador({ contenedor: "paginador-bitacora", etiqueta: "registros", alCambiar: () => cargarBitacora() });

// "2026-12-03 09:15:02" -> "3 dic 2026, 09:15". La hora ya viene en la hora de la base de datos; no se convierte de zona.
function fechaHora(valor) {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(String(valor || ""));
  return m ? `${formatearFecha(m[1])}, ${m[2]}` : String(valor || "");
}

// "cliente:12" -> { tipo: "cliente", etiqueta: "Cliente", detalle: "12" }; "usuario:ana Asistente->Contador" se lee "Asistente → Contador".
function describirEntidad(entidad) {
  const texto = String(entidad || "");
  const i = texto.indexOf(":");
  const tipo = i === -1 ? "" : texto.slice(0, i);
  if (!Object.prototype.hasOwnProperty.call(ENTIDADES, tipo)) return { tipo: "", etiqueta: "", detalle: texto };
  const detalle = texto
    .slice(i + 1)
    .replace(/->/g, " → ")
    .replace(/\brol:/g, "rol ");
  return { tipo, etiqueta: ENTIDADES[tipo], detalle };
}

// Nombre en pantalla de cada campo que puede traer el detalle de un cambio.
const CAMPOS = {
  razon_social_nombres: "Nombre",
  nombres_apellidos: "Nombre",
  telefono: "Teléfono",
  correo: "Correo",
  direccion: "Dirección",
  estado: "Estado",
  fecha_cumplimiento: "Fecha de cumplimiento",
  rol: "Rol",
  tipo_cliente: "Tipo de cliente",
  numero_documento: "RUC / DNI",
  id_cliente: "Cliente n.º",
  tipo_obligacion: "Obligación",
  fecha_vencimiento: "Fecha de vencimiento",
  nombre: "Nombre",
  nombre_archivo: "Archivo",
  tipo_documento: "Tipo de documento",
  documentos: "Documentos",
  filas: "Filas",
  obligacion: "Obligación",
  fecha: "Fecha",
  fechas_cargadas: "Fechas cargadas",
  digitos_quitados: "Dígitos quitados",
  creados: "Vencimientos creados",
  ya_existian: "Ya existían",
  clientes_sin_fecha: "Clientes sin fecha en el cronograma",
};

// Dos formas de detalle:
//   cambio:  { antes: {telefono: "900"}, despues: {telefono: "911"} } -> ["Teléfono: 900 → 911"]. Sin valor se lee "(vacío)".
//   datos:   { datos: {tipo_obligacion: "IGV", fecha_vencimiento: "2030-01-15"} } (altas, descargas, cronograma) -> ["Obligación: IGV", ...]
// Los registros anteriores a esta columna (o las acciones sin datos que mostrar) no traen detalle: no hay lineas.
function lineasDeDetalle(detalle) {
  if (!detalle || typeof detalle !== "object") return [];
  const valor = (v) => (v === null || v === undefined || v === "" ? "(vacío)" : String(v));
  const nombreDe = (campo) => (Object.prototype.hasOwnProperty.call(CAMPOS, campo) ? CAMPOS[campo] : campo);
  if (detalle.datos && typeof detalle.datos === "object") {
    return Object.keys(detalle.datos).map((campo) => `${nombreDe(campo)}: ${valor(detalle.datos[campo])}`);
  }
  if (!detalle.despues || typeof detalle.despues !== "object") return [];
  const antes = detalle.antes && typeof detalle.antes === "object" ? detalle.antes : {};
  return Object.keys(detalle.despues).map((campo) => `${nombreDe(campo)}: ${valor(antes[campo])} → ${valor(detalle.despues[campo])}`);
}

function celdaSobre(entidad) {
  const d = describirEntidad(entidad);
  const texto = escapeHtml(`${d.etiqueta} ${d.detalle}`.trim());
  // Un cliente tiene ficha: el numero lleva a ella.
  if (d.tipo === "cliente" && /^\d+$/.test(d.detalle)) {
    return `<a class="enlace-cliente" href="cliente.html?id=${Number(d.detalle)}">${texto}</a>`;
  }
  return texto;
}

function cambiosDe(r) {
  const lineas = lineasDeDetalle(r.detalle);
  if (lineas.length === 0) return "";
  return `<ul class="bitacora-cambios" aria-label="Cambios">${lineas.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>`;
}

function filaRegistro(r) {
  return `<tr>
    <td class="fecha">${escapeHtml(fechaHora(r.fecha_hora))}</td>
    <td class="celda-principal">${escapeHtml(textoVisible(r.accion))}${cambiosDe(r)}</td>
    <td class="celda-doble">${escapeHtml(r.nombres_apellidos)}<span class="fecha__plazo fecha__plazo--correo">${escapeHtml(r.usuario)}</span></td>
    <td>${celdaSobre(r.entidad_afectada)}</td>
  </tr>`;
}

function filtrosDeBitacora() {
  const params = new URLSearchParams();
  const buscar = document.getElementById("buscar").value.trim();
  if (buscar) params.set("buscar", buscar);
  [
    ["f-persona", "id_usuario"],
    ["f-entidad", "entidad"],
    ["f-desde", "desde"],
    ["f-hasta", "hasta"],
  ].forEach(([id, nombre]) => {
    const valor = document.getElementById(id).value;
    if (valor) params.set(nombre, valor);
  });
  params.set("orden", orden.actual().id);
  return params;
}

function hayFiltroActivo() {
  return [...filtrosDeBitacora().keys()].some((k) => k !== "orden");
}

// Un rango al reves no tiene resultados posibles: se avisa en vez de pedirlo al servidor (que lo rechazaria).
function rangoValido() {
  const desde = document.getElementById("f-desde").value;
  const hasta = document.getElementById("f-hasta").value;
  if (desde && hasta && desde > hasta) {
    mostrarAviso("La fecha «Desde» no puede ser posterior a «Hasta».", "error");
    return false;
  }
  return true;
}

function pintarRegistros(total) {
  document.getElementById("btn-exportar").hidden = total === 0;
  if (registros.length === 0) {
    paginador.ocultar();
    estadoLista(
      "bitacora",
      "vacio",
      hayFiltroActivo() ? "No hay registros con esos filtros" : "Aún no hay acciones registradas",
      hayFiltroActivo()
        ? "Pruebe con otra persona, otro tipo o un rango de fechas más amplio."
        : "Aquí aparecerá cada ingreso y cada cambio que se haga en el sistema.",
    );
    return;
  }
  reemplazarFilas("tabla-bitacora", registros.map(filaRegistro));
  estadoLista("bitacora", null);
}

async function cargarBitacora() {
  if (!esAdministrador() || !rangoValido()) return;
  const esta = ++numeroDeCarga;
  if (registros.length === 0) estadoLista("bitacora", "cargando", "Cargando registros…");
  try {
    const params = filtrosDeBitacora();
    params.set("pagina", paginador.pagina);
    params.set("limite", paginador.limite);
    const r = await apiFetch(`/bitacora?${params}`);
    if (esta !== numeroDeCarga) return;
    // Si la pagina pedida ya no existe, se pide la ultima que si.
    const ultima = r.datos.length === 0 && r.total > 0 ? paginador.ajustar(r.paginas) : null;
    if (ultima) {
      paginador.irA(ultima);
      return cargarBitacora();
    }
    registros = r.datos;
    pintarRegistros(r.total);
    if (r.total > 0) paginador.mostrar(r);
  } catch (err) {
    if (esta === numeroDeCarga) mostrarErrorLista("bitacora", err);
  }
}

function recargarDesdeLaPrimera() {
  paginador.primera();
  return cargarBitacora();
}

// La lista de personas sale de /usuarios (tambien solo Administrador). Si falla, el filtro queda en "Todas".
async function cargarPersonas() {
  if (!esAdministrador()) return;
  try {
    // De a 100 por consulta (el maximo del servidor), hasta traerlas todas: son las personas del estudio, no miles.
    const usuarios = await traerTodasLasPaginas("/usuarios", new URLSearchParams({ orden: "nombre-asc" }));
    const lista = document.getElementById("f-persona");
    usuarios.forEach((u) => {
      const opt = document.createElement("option");
      opt.value = String(u.id_usuario);
      opt.textContent = `${u.nombres_apellidos} (${u.usuario})`;
      lista.appendChild(opt);
    });
  } catch {
    /* sin la lista de personas igual se puede consultar todo */
  }
}

document.getElementById("buscar").addEventListener("input", recargarDesdeLaPrimera);
["f-persona", "f-entidad", "f-desde", "f-hasta"].forEach((id) =>
  document.getElementById(id).addEventListener("change", recargarDesdeLaPrimera),
);

document.getElementById("btn-exportar").addEventListener("click", async (e) => {
  if (!rangoValido()) return;
  // El archivo lleva todos los registros que cumplen los filtros, no solo la pagina que se ve.
  let todos;
  try {
    todos = await conBotonOcupado(e.currentTarget, "Exportando…", () => traerTodasLasPaginas("/bitacora", filtrosDeBitacora()));
  } catch (err) {
    mostrarAviso(err.message, "error");
    return;
  }
  exportarCsv(
    "bitacora",
    [
      { titulo: "Fecha y hora", valor: (r) => r.fecha_hora },
      { titulo: "Acción", valor: (r) => textoVisible(r.accion) },
      { titulo: "Persona", valor: (r) => r.nombres_apellidos },
      { titulo: "Usuario", valor: (r) => r.usuario },
      {
        titulo: "Sobre",
        valor: (r) => `${describirEntidad(r.entidad_afectada).etiqueta} ${describirEntidad(r.entidad_afectada).detalle}`.trim(),
      },
      { titulo: "Cambios", valor: (r) => lineasDeDetalle(r.detalle).join("; ") },
    ],
    todos,
  );
  mostrarAviso(`Se exportaron ${todos.length} registros.`, "exito");
});

cargarPersonas();
cargarBitacora();
