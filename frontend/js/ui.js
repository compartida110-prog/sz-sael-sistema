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

// ---------- Tildes en datos antiguos ----------
// Parte de los datos (por ejemplo los de ejemplo) se registro sin tildes. Al mostrarlos se corrigen solo estas palabras
// del oficio contable, completas y respetando mayusculas; lo guardado no cambia y los formularios de edicion muestran el valor original.
const PALABRAS_CON_TILDE = {
  declaracion: "declaración",
  categoria: "categoría",
  merceria: "mercería",
  economica: "económica",
  economico: "económico",
  electronica: "electrónica",
  electronico: "electrónico",
  presentacion: "presentación",
  retencion: "retención",
  percepcion: "percepción",
  rectificacion: "rectificación",
  liquidacion: "liquidación",
  inscripcion: "inscripción",
  modificacion: "modificación",
  contribucion: "contribución",
  regimen: "régimen",
  agricola: "agrícola",
  ultimo: "último",
  digito: "dígito",
  generacion: "generación",
  exportacion: "exportación",
  actualizacion: "actualización",
  sesion: "sesión",
  contrasena: "contraseña",
  comun: "común",
};
const LETRA = "A-Za-zÁÉÍÓÚÜÑáéíóúüñ";
const PATRON_TILDES = new RegExp(`(^|[^${LETRA}])(${Object.keys(PALABRAS_CON_TILDE).join("|")})(?![${LETRA}])`, "gi");

function textoVisible(valor) {
  if (valor === null || valor === undefined) return "";
  return String(valor).replace(PATRON_TILDES, (_, antes, palabra) => {
    const buena = PALABRAS_CON_TILDE[palabra.toLowerCase()];
    if (palabra === palabra.toUpperCase() && palabra.length > 1) return antes + buena.toUpperCase();
    return antes + (palabra[0] === palabra[0].toUpperCase() ? buena[0].toUpperCase() + buena.slice(1) : buena);
  });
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
  if (fondo._alCerrar) fondo._alCerrar();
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
  etiquetarCeldas(tabla);
}

// Cada celda recibe el nombre de su columna (data-etiqueta): en pantallas angostas la tabla se apila como tarjetas
// y la etiqueta se muestra delante del valor (ver css/componentes.css).
function etiquetarCeldas(tabla) {
  if (!tabla.tHead || !tabla.tHead.rows[0]) return;
  const nombres = [...tabla.tHead.rows[0].cells].map((th) => th.textContent.trim());
  tabla.querySelectorAll("tbody tr:not(.fila-grupo)").forEach((tr) => {
    [...tr.cells].forEach((td, i) => {
      if (nombres[i] && !td.classList.contains("acciones")) td.dataset.etiqueta = nombres[i];
    });
  });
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

// ---------- Confirmacion propia (reemplaza a confirm()) ----------
// Devuelve una promesa: true si la persona confirma, false si cancela, pulsa Escape o hace clic fuera.
//   if (await confirmar({ titulo: "Dar de baja a Perez", mensaje: "...", confirmar: "Dar de baja", peligro: true })) { ... }
// El foco inicial queda en "Cancelar": una accion destructiva nunca se confirma con un Enter distraido.
function confirmar({ titulo, mensaje, confirmar: textoOk = "Confirmar", peligro = false, disparador }) {
  return new Promise((resolver) => {
    let fondo = document.getElementById("dialogo-confirmar");
    if (!fondo) {
      fondo = document.createElement("div");
      fondo.className = "modal-bg";
      fondo.id = "dialogo-confirmar";
      fondo.innerHTML = `
        <div class="modal modal--confirmar" role="alertdialog" aria-modal="true" aria-labelledby="dialogo-confirmar-titulo" aria-describedby="dialogo-confirmar-texto">
          <h2 class="modal__titulo" id="dialogo-confirmar-titulo"></h2>
          <p class="modal__texto" id="dialogo-confirmar-texto"></p>
          <div class="modal__acciones">
            <button type="button" class="btn btn--secundario" data-cerrar-dialogo data-foco-inicial>Cancelar</button>
            <button type="button" class="btn" id="dialogo-confirmar-ok"></button>
          </div>
        </div>`;
      document.body.appendChild(fondo);
      prepararDialogo(fondo);
    }
    fondo.querySelector("#dialogo-confirmar-titulo").textContent = titulo;
    fondo.querySelector("#dialogo-confirmar-texto").textContent = mensaje;
    const ok = fondo.querySelector("#dialogo-confirmar-ok");
    ok.textContent = textoOk;
    ok.className = `btn${peligro ? " btn--peligro" : ""}`;
    // Cerrar de cualquier otra forma (Cancelar, Escape, clic fuera) equivale a cancelar.
    ok.onclick = () => {
      fondo._alCerrar = null;
      cerrarDialogo(fondo.id);
      resolver(true);
    };
    fondo._alCerrar = () => {
      fondo._alCerrar = null;
      resolver(false);
    };
    abrirDialogo(fondo.id, disparador);
  });
}

// ---------- Pedir una fecha con un cuadro propio ----------
// Devuelve una promesa: la fecha "AAAA-MM-DD" que se eligio, o null si se cancela, se pulsa Escape o se hace clic fuera.
//   const dia = await pedirFecha({ titulo: "Marcar como cumplido", mensaje: "...", etiqueta: "Fecha", valor: hoy, max: hoy, errorMax: "..." });
// valor es la fecha de partida y max la mayor que se acepta (el aviso errorMax sale si se pasa). El foco inicial queda en la fecha.
function pedirFecha({ titulo, mensaje, etiqueta, valor, max, errorMax, confirmar: textoOk = "Aceptar", disparador }) {
  return new Promise((resolver) => {
    let fondo = document.getElementById("dialogo-fecha");
    if (!fondo) {
      fondo = document.createElement("div");
      fondo.className = "modal-bg";
      fondo.id = "dialogo-fecha";
      fondo.innerHTML = `
        <div class="modal modal--confirmar" role="dialog" aria-modal="true" aria-labelledby="dialogo-fecha-titulo" aria-describedby="dialogo-fecha-texto">
          <h2 class="modal__titulo" id="dialogo-fecha-titulo"></h2>
          <p class="modal__texto" id="dialogo-fecha-texto"></p>
          <form id="dialogo-fecha-form" novalidate>
            <div class="campo">
              <label for="dialogo-fecha-campo" id="dialogo-fecha-etiqueta"></label>
              <input id="dialogo-fecha-campo" type="date" required data-foco-inicial aria-describedby="dialogo-fecha-error">
            </div>
            <div class="error-msg" id="dialogo-fecha-error" role="alert"></div>
            <div class="modal__acciones">
              <button type="button" class="btn btn--secundario" data-cerrar-dialogo>Cancelar</button>
              <button type="submit" class="btn" id="dialogo-fecha-ok"></button>
            </div>
          </form>
        </div>`;
      document.body.appendChild(fondo);
      prepararDialogo(fondo);
    }
    const campo = fondo.querySelector("#dialogo-fecha-campo");
    const error = fondo.querySelector("#dialogo-fecha-error");
    fondo.querySelector("#dialogo-fecha-titulo").textContent = titulo;
    fondo.querySelector("#dialogo-fecha-texto").textContent = mensaje || "";
    fondo.querySelector("#dialogo-fecha-etiqueta").textContent = etiqueta;
    fondo.querySelector("#dialogo-fecha-ok").textContent = textoOk;
    campo.value = valor || "";
    if (max) campo.max = max;
    else campo.removeAttribute("max");
    campo.removeAttribute("aria-invalid");
    error.textContent = "";
    fondo.querySelector("#dialogo-fecha-form").onsubmit = (e) => {
      e.preventDefault();
      const dia = campo.value;
      const problema = !/^\d{4}-\d{2}-\d{2}$/.test(dia)
        ? "Elija la fecha."
        : max && dia > max
          ? errorMax || "La fecha elegida no es válida."
          : "";
      if (problema) {
        error.textContent = problema;
        campo.setAttribute("aria-invalid", "true");
        campo.focus();
        return;
      }
      fondo._alCerrar = null;
      cerrarDialogo(fondo.id);
      resolver(dia);
    };
    fondo._alCerrar = () => {
      fondo._alCerrar = null;
      resolver(null);
    };
    abrirDialogo(fondo.id, disparador);
  });
}

// ---------- Errores por campo en formularios ----------
// El mensaje aparece justo debajo del campo, el campo se marca con aria-invalid y queda unido a su mensaje con aria-describedby;
// al enviar, el foco va al primer campo con error. Los formularios usan "novalidate" para que el aviso sea siempre el propio.
function marcarCampo(idCampo, mensaje) {
  const campo = document.getElementById(idCampo);
  if (!campo) return false;
  let aviso = document.getElementById(`error-campo-${idCampo}`);
  if (!aviso) {
    aviso = document.createElement("span");
    aviso.className = "campo__error";
    aviso.id = `error-campo-${idCampo}`;
    // Un campo con boton al lado (.campo__fila, como la clave con "Generar") lleva el aviso debajo de la fila, no dentro de ella
    (campo.closest(".campo__fila") || campo).insertAdjacentElement("afterend", aviso);
  }
  aviso.textContent = mensaje;
  campo.setAttribute("aria-invalid", "true");
  const ids = new Set((campo.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean));
  ids.add(aviso.id);
  campo.setAttribute("aria-describedby", [...ids].join(" "));
  return true;
}

function limpiarErroresDeCampos(formulario) {
  formulario.querySelectorAll(".campo__error").forEach((e) => e.remove());
  formulario.querySelectorAll("[aria-invalid]").forEach((c) => {
    c.removeAttribute("aria-invalid");
    const ids = (c.getAttribute("aria-describedby") || "").split(/\s+/).filter((id) => id && !id.startsWith("error-campo-"));
    if (ids.length) c.setAttribute("aria-describedby", ids.join(" "));
    else c.removeAttribute("aria-describedby");
  });
}

// El error de un campo se quita en cuanto la persona lo corrige: dejarlo visible contradice lo que acaba de hacer.
document.addEventListener("input", (e) => {
  const campo = e.target;
  if (!campo || !campo.hasAttribute || !campo.hasAttribute("aria-invalid")) return;
  const aviso = campo.id ? document.getElementById(`error-campo-${campo.id}`) : null;
  if (aviso) aviso.remove();
  campo.removeAttribute("aria-invalid");
  const ids = (campo.getAttribute("aria-describedby") || "").split(/\s+/).filter((id) => id && !id.startsWith("error-campo-"));
  if (ids.length) campo.setAttribute("aria-describedby", ids.join(" "));
  else campo.removeAttribute("aria-describedby");
});

// Revisa los campos obligatorios y las reglas propias { idCampo: (valor) => "mensaje" | "" }.
// Devuelve true si todo esta bien; si no, marca los errores y enfoca el primero.
function validarFormulario(formulario, reglas = {}) {
  limpiarErroresDeCampos(formulario);
  let primero = null;
  [...formulario.elements].forEach((c) => {
    if (!c.id || c.disabled || c.type === "submit" || c.type === "button") return;
    const valor = String(c.value || "").trim();
    let mensaje = "";
    if (c.required && valor === "") mensaje = "Complete este campo.";
    else if (valor !== "" && reglas[c.id]) mensaje = reglas[c.id](valor) || "";
    else if (valor === "" && reglas[c.id] && reglas[c.id].tambienVacio) mensaje = reglas[c.id](valor) || "";
    if (mensaje) {
      marcarCampo(c.id, mensaje);
      if (!primero) primero = c;
    }
  });
  if (primero) primero.focus();
  return !primero;
}
