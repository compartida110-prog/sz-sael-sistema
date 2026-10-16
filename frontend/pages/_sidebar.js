// Genera el topbar + sidebar comunes a las paginas internas.
function renderLayout(activo) {
  const usuario = getUsuario();
  const items = [
    ["dashboard.html", "Panel principal"],
    ["clientes.html", "Clientes"],
    ["documentos.html", "Expedientes y documentos"],
    ["vencimientos.html", "Calendario tributario"],
    ["reportes.html", "Reportes"],
  ];

  const sidebarHtml = items.map(([href, label]) =>
    `<a class="item${href === activo ? " active" : ""}" href="${href}">${label}</a>`
  ).join("");

  document.getElementById("topbar").innerHTML = `
    GRUPO S&amp;Z SAEL SAC
    <div class="spacer"></div>
    <div class="user">${usuario ? usuario.nombres_apellidos + " · " + usuario.rol : ""}</div>
    <div style="margin-left:14px; cursor:pointer; font-size:12px;" onclick="cerrarSesion()">Salir</div>
  `;
  document.getElementById("sidebar").innerHTML = sidebarHtml;
}
