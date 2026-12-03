// Barra superior + menu lateral comunes a las paginas internas.
// Todo dato dinamico (nombre del usuario, rol) pasa por escapeHtml. La marca viene de js/marca.js.
// Requiere js/marca.js, js/iconos.js y js/api.js.
const NAVEGACION = [
  ["dashboard.html", "Panel principal", "panel"],
  ["clientes.html", "Clientes", "clientes"],
  ["documentos.html", "Expedientes y documentos", "expedientes"],
  ["vencimientos.html", "Calendario tributario", "calendario"],
  ["cronograma.html", "Cronograma de obligaciones", "cronograma"],
  ["reportes.html", "Reportes", "reportes"],
  ["usuarios.html", "Usuarios", "usuarios", "Administrador"], // el ultimo dato: rol que lo ve (sin dato, todos)
  ["bitacora.html", "Bitácora", "bitacora", "Administrador"],
  ["cuenta.html", "Mi cuenta", "cuenta"],
];

// Con la contrasena inicial pendiente solo se puede ir a Mi cuenta: el resto del menu no se muestra.
function opcionesDeNavegacion(usuario) {
  if (usuario && usuario.debe_cambiar_password === true) return NAVEGACION.filter(([href]) => href === "cuenta.html");
  return NAVEGACION.filter(([, , , rol]) => !rol || (usuario && usuario.rol === rol));
}

function renderLayout(activo, tituloPagina) {
  const usuario = getUsuario();
  if (tituloPagina) document.title = MARCA.titulo(tituloPagina);

  document.getElementById("topbar").innerHTML = `
    <button type="button" class="btn-icono topbar__menu" id="btn-menu" aria-label="Abrir menu de navegacion"
            aria-expanded="false" aria-controls="sidebar">${icono("menu")}</button>
    <a class="marca" href="dashboard.html">
      <span class="marca__logo" aria-hidden="true">${MARCA.logo}</span>
      <span class="marca__nombre" translate="no"><strong>${escapeHtml(MARCA.producto)}</strong><small>${escapeHtml(MARCA.estudio)}</small></span>
    </a>
    <div class="espaciador"></div>
    <div class="usuario">
      <strong>${escapeHtml(usuario ? usuario.nombres_apellidos : "")}</strong>
      <span>${escapeHtml(usuario ? usuario.rol : "")}</span>
    </div>
    <button type="button" class="btn btn--secundario btn--sm" id="btn-salir">${icono("salir")}Salir</button>
  `;

  document.getElementById("sidebar").innerHTML =
    opcionesDeNavegacion(usuario)
      .map(([href, etiqueta, ic]) => {
        const activa = href === activo;
        return `<a class="item${activa ? " active" : ""}" href="${href}"${activa ? ' aria-current="page"' : ""}>${icono(ic)}<span>${escapeHtml(etiqueta)}</span></a>`;
      })
      .join("") +
    `<div class="sidebar__usuario"><strong>${escapeHtml(usuario ? usuario.nombres_apellidos : "")}</strong><span>${escapeHtml(usuario ? usuario.rol : "")}</span></div>`;

  document.getElementById("btn-salir").addEventListener("click", cerrarSesion);
  configurarMenuMovil();
}

// En pantallas angostas el menu lateral es un panel desplegable.
function configurarMenuMovil() {
  const boton = document.getElementById("btn-menu");
  const menu = document.getElementById("sidebar");
  const fondo = document.createElement("div");
  fondo.className = "fondo-menu";
  document.body.appendChild(fondo);

  function alternar(abrir) {
    document.body.classList.toggle("menu-abierto", abrir);
    boton.setAttribute("aria-expanded", String(abrir));
    boton.setAttribute("aria-label", abrir ? "Cerrar menu de navegacion" : "Abrir menu de navegacion");
    if (abrir) {
      const primero = menu.querySelector("a");
      if (primero) primero.focus();
    } else {
      boton.focus();
    }
  }
  boton.addEventListener("click", () => alternar(!document.body.classList.contains("menu-abierto")));
  fondo.addEventListener("click", () => alternar(false));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && document.body.classList.contains("menu-abierto") && !document.body.classList.contains("modal-abierto")) {
      alternar(false);
    }
  });
}
