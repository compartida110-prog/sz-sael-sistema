// =========================================================================
// UI compartida: avisos (toasts), dialogos accesibles, estados de lista, insignias y
// delegacion de eventos. Sin dependencias. Requiere js/iconos.js y js/api.js (escapeHtml).
// Los datos de usuario o de la API nunca se insertan sin pasar por escapeHtml o textContent.
// =========================================================================

// Fecha legible ("12 dic 2026") a partir de "2026-12-12" o de una marca ISO. Se trabaja en UTC a proposito: un dia
// calendario no debe correrse por la zona horaria del equipo. Si el valor no tiene forma de fecha, se muestra tal cual.
function formatearFecha(valor) {
  if (valor === null || valor === undefined || valor === "") return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(valor));
  if (!m) return String(valor);
  const fecha = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(fecha);
}

// ---------- Avisos (reemplazan a alert()) ----------
// tipo: "exito" | "error" | "info". Los errores usan role="alert" (se leen de inmediato); el resto role="status".
function mostrarAviso(mensaje, tipo = "info", duracionMs) {
  let caja = document.getElementById("avisos");
  if (!caja) {
    caja = document.createElement("div");
    caja.id = "avisos";
    caja.className = "avisos";
    document.body.appendChild(caja);
  }
  const aviso = document.createElement("div");
  aviso.className = `aviso aviso--${tipo}`;
  aviso.setAttribute("role", tipo === "error" ? "alert" : "status");

  const texto = document.createElement("div");
  texto.className = "aviso__texto";
  texto.textContent = mensaje;

  const cerrar = document.createElement("button");
  cerrar.type = "button";
  cerrar.className = "aviso__cerrar";
  cerrar.setAttribute("aria-label", "Cerrar aviso");
  cerrar.innerHTML = icono("cerrar");

  aviso.append(texto, cerrar);
  caja.appendChild(aviso);

  const quitar = () => {
    aviso.classList.add("saliendo");
    setTimeout(() => aviso.remove(), 200);
  };
  cerrar.addEventListener("click", quitar);
  setTimeout(quitar, duracionMs || (tipo === "error" ? 8000 : 5000));
  return aviso;
}

// ---------- Dialogos (modales) ----------
// Cada modal es <div class="modal-bg" id="..."><div class="modal" role="dialog" aria-modal="true" aria-labelledby="...">.
// Al abrir: el foco pasa al dialogo y queda atrapado; Escape o clic fuera lo cierran; al cerrar el foco vuelve al boton que lo abrio.
const DIALOGOS_ABIERTOS = [];
const SELECTOR_FOCO =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const ZONAS_DE_FONDO = ["topbar", "sidebar", "contenido"];

function enfocables(contenedor) {
  return [...contenedor.querySelectorAll(SELECTOR_FOCO)].filter((el) => !el.hidden && !el.closest("[hidden]"));
}

function abrirDialogo(id, disparador) {
  const fondo = document.getElementById(id);
  if (!fondo) return;
  fondo._disparador = disparador || document.activeElement;
  fondo.classList.add("open");
  document.body.classList.add("modal-abierto");
  ZONAS_DE_FONDO.forEach((z) => {
    const el = document.getElementById(z);
    if (el) el.setAttribute("inert", "");
  });
  DIALOGOS_ABIERTOS.push(fondo);
  const caja = fondo.querySelector(".modal");
  const inicial = caja.querySelector("[data-foco-inicial]") || enfocables(caja)[0];
  if (inicial) inicial.focus();
}

function cerrarDialogo(id) {
  const fondo = document.getElementById(id);
  if (!fondo || !fondo.classList.contains("open")) return;
  fondo.classList.remove("open");
  const i = DIALOGOS_ABIERTOS.indexOf(fondo);
  if (i >= 0) DIALOGOS_ABIERTOS.splice(i, 1);
  if (DIALOGOS_ABIERTOS.length === 0) {
    document.body.classList.remove("modal-abierto");
    ZONAS_DE_FONDO.forEach((z) => {
      const el = document.getElementById(z);
      if (el) el.removeAttribute("inert");
    });
  }
  // Devolver el foco al boton que abrio el dialogo; si la tabla se redibujo y ya no existe, al contenido.
  const volver = fondo._disparador && document.body.contains(fondo._disparador) ? fondo._disparador : document.getElementById("contenido");
  if (volver && volver.focus) volver.focus();
}

function prepararDialogo(fondo) {
  fondo.addEventListener("click", (e) => {
    if (e.target === fondo) cerrarDialogo(fondo.id);
    if (e.target.closest("[data-cerrar-dialogo]")) cerrarDialogo(fondo.id);
  });
}

document.addEventListener("keydown", (e) => {
  const fondo = DIALOGOS_ABIERTOS[DIALOGOS_ABIERTOS.length - 1];
  if (!fondo) return;
  if (e.key === "Escape") {
    e.preventDefault();
    cerrarDialogo(fondo.id);
  } else if (e.key === "Tab") {
    const lista = enfocables(fondo.querySelector(".modal"));
    if (lista.length === 0) return;
    const primero = lista[0];
    const ultimo = lista[lista.length - 1];
    if (e.shiftKey && document.activeElement === primero) {
      e.preventDefault();
      ultimo.focus();
    } else if (!e.shiftKey && document.activeElement === ultimo) {
      e.preventDefault();
      primero.focus();
    } else if (!fondo.contains(document.activeElement)) {
      e.preventDefault();
      primero.focus();
    }
  }
});
document.querySelectorAll(".modal-bg").forEach(prepararDialogo);
// Iconos del HTML estatico: <span data-icono="mas" aria-hidden="true"></span>
document.querySelectorAll("[data-icono]").forEach((el) => {
  el.innerHTML = icono(el.dataset.icono);
});

// ---------- Estados de lista: cargando / vacio / error ----------
// Cada lista tiene <div id="estado-NOMBRE" class="estado-lista" hidden> y su contenedor <div id="lista-NOMBRE">.
// estadoLista("clientes", null) muestra la tabla; con un tipo muestra el mensaje y oculta la tabla.
// Los estados viven FUERA de la tabla para que las filas de la tabla sean siempre datos reales.
function estadoLista(nombre, tipo, mensaje, detalle) {
  const estado = document.getElementById(`estado-${nombre}`);
  const lista = document.getElementById(`lista-${nombre}`);
  if (!estado || !lista) return;
  if (!tipo) {
    estado.hidden = true;
    lista.hidden = false;
    return;
  }
  const icono_ = { cargando: "cargando", vacio: "vacio", error: "alerta" }[tipo] || "vacio";
  estado.className = `estado-lista estado-lista--${tipo}`;
  estado.setAttribute("role", tipo === "error" ? "alert" : "status");
  estado.replaceChildren();
  const marca = document.createElement("span");
  marca.className = "estado-lista__icono";
  marca.innerHTML = icono(icono_);
  const titulo = document.createElement("p");
  titulo.className = "estado-lista__titulo";
  titulo.textContent = mensaje;
  estado.append(marca, titulo);
  if (detalle) {
    const d = document.createElement("p");
    d.textContent = detalle;
    estado.appendChild(d);
  }
  estado.hidden = false;
  lista.hidden = true;
}

// Mensaje de error de una lista: no se muestra el texto tecnico del servidor tal cual si es de red.
function mostrarErrorLista(nombre, err) {
  estadoLista(nombre, "error", "No se pudo cargar la información", err && err.message);
}

// Reemplaza las filas del <tbody> de una tabla (filasHtml: lista de <tr> ya escapados).
function reemplazarFilas(idTabla, filasHtml) {
  const tabla = document.getElementById(idTabla);
  let cuerpo = tabla.tBodies[0];
  if (!cuerpo) cuerpo = tabla.appendChild(document.createElement("tbody"));
  cuerpo.innerHTML = filasHtml.join("");
}

// ---------- Insignias de estado: punto de color + texto ----------
// texto (opcional): lo que se muestra, si no es el propio estado (por ejemplo "Faltan 3 dias")
function insignia(estado, texto) {
  const clave = String(estado || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z]+/g, "-");
  return `<span class="insignia insignia--${escapeHtml(clave)}">${escapeHtml(texto === undefined ? estado : texto)}</span>`;
}

// "Faltan 3 dias" / "Hoy" / "Hace 5 dias" segun los dias restantes de una alerta
function textoDias(dias) {
  if (dias === 0) return "Vence hoy";
  if (dias === 1) return "Falta 1 día";
  if (dias === -1) return "Hace 1 día";
  return dias > 0 ? `Faltan ${dias} días` : `Hace ${Math.abs(dias)} días`;
}

// ---------- Delegacion de eventos ----------
// En vez de onclick en cada boton, un solo escuchador por tabla: los botones llevan data-accion y data-id.
//   delegarAcciones(tabla, { editar: (id, elemento) => ... })
function delegarAcciones(contenedor, acciones) {
  contenedor.addEventListener("click", (e) => {
    const el = e.target.closest("[data-accion]");
    if (!el || !contenedor.contains(el)) return;
    const accion = acciones[el.dataset.accion];
    if (accion) accion(Number(el.dataset.id), el);
  });
}

// Marca un boton como "trabajando" mientras dura una operacion (evita doble envio).
async function conBotonOcupado(boton, textoOcupado, operacion) {
  const original = boton.textContent;
  boton.disabled = true;
  boton.setAttribute("aria-busy", "true");
  if (textoOcupado) boton.textContent = textoOcupado;
  try {
    return await operacion();
  } finally {
    boton.disabled = false;
    boton.removeAttribute("aria-busy");
    boton.textContent = original;
  }
}
