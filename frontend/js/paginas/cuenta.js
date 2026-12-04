// Mi cuenta (pages/cuenta.html): datos del usuario, cambio de contrasena y sesiones abiertas. Requiere api.js, ui.js, layout.js.
requiereSesion();
renderLayout("cuenta.html", "Mi cuenta");

const usuario = getUsuario();
const obligatorio = debeCambiarPassword();

document.getElementById("aviso-clave-inicial").hidden = !obligatorio;
if (obligatorio && usuario && usuario.password_vencida) {
  document.getElementById("aviso-clave-titulo").textContent = "Su contraseña venció: elija una nueva para continuar.";
  document.getElementById("aviso-clave-detalle").textContent =
    "Por seguridad las contraseñas se renuevan cada cierto tiempo. Hasta que la cambie, el resto del sistema permanece cerrado.";
}

// Los datos salen de la sesion (los dio la API al ingresar), no de un formulario
document.getElementById("cuenta-datos").innerHTML = [
  ["Nombre", usuario ? usuario.nombres_apellidos : ""],
  ["Usuario", usuario ? usuario.usuario : ""],
  ["Rol", usuario ? usuario.rol : ""],
]
  .map(([dt, dd]) => `<div><dt>${escapeHtml(dt)}</dt><dd>${escapeHtml(dd)}</dd></div>`)
  .join("");

document.getElementById("ver-passwords").addEventListener("change", (e) => {
  ["password_actual", "password_nueva", "password_repetida"].forEach((id) => {
    document.getElementById(id).type = e.target.checked ? "text" : "password";
  });
});

const reglasPassword = {
  password_nueva: (v) => {
    if (v.length < 8) return "Use al menos 8 caracteres.";
    if (v.length > 72) return "Use como máximo 72 caracteres.";
    if (usuario && v.toLowerCase() === String(usuario.usuario).toLowerCase()) return "No puede ser igual a su nombre de usuario.";
    if (v === document.getElementById("password_actual").value) return "Debe ser distinta de la contraseña actual.";
    return "";
  },
  password_repetida: (v) => (v === document.getElementById("password_nueva").value ? "" : "No coincide con la contraseña nueva."),
};

document.getElementById("form-password").addEventListener("submit", async (e) => {
  e.preventDefault();
  const errorBox = document.getElementById("error-password");
  errorBox.textContent = "";
  if (!validarFormulario(e.target, reglasPassword)) return;
  let respuesta;
  try {
    respuesta = await conBotonOcupado(document.getElementById("btn-cambiar-password"), "Guardando…", () =>
      apiFetch("/usuarios/yo/password", {
        method: "PATCH",
        body: JSON.stringify({
          password_actual: document.getElementById("password_actual").value,
          password_nueva: document.getElementById("password_nueva").value,
        }),
      }),
    );
  } catch (err) {
    // La contrasena actual incorrecta es un problema de ese campo; el resto va en el cuadro general
    if (/actual no es correcta/i.test(err.message) && marcarCampo("password_actual", err.message))
      document.getElementById("password_actual").focus();
    else if (/^La contraseña (es demasiado|no puede (contener|ser igual))/.test(err.message) && marcarCampo("password_nueva", err.message))
      document.getElementById("password_nueva").focus();
    else errorBox.textContent = err.message;
    return;
  }
  // El servidor cierra las demas sesiones al cambiar la contrasena y entrega un token nuevo para esta
  if (respuesta && respuesta.token) setToken(respuesta.token);
  marcarCambioDePassword(false);
  e.target.reset();
  ["password_actual", "password_nueva", "password_repetida"].forEach((id) => (document.getElementById(id).type = "password"));
  if (obligatorio) {
    // Ya puede usar el sistema: se le lleva al panel
    mostrarAviso("Contraseña actualizada. Ya puede usar el sistema.", "exito");
    setTimeout(() => (window.location.href = "dashboard.html"), 900);
  } else {
    mostrarAviso("Contraseña actualizada.", "exito");
  }
});

// ---------- Sesiones abiertas ----------
// "Chrome en Windows" a partir del User-Agent que guardo el servidor al ingresar (solo para que la persona reconozca el equipo).
function resumirEquipo(agente) {
  const ua = String(agente || "");
  if (!ua) return "Equipo desconocido";
  const navegador = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\/|CriOS/.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : "";
  const sistema = /Windows/.test(ua)
    ? "Windows"
    : /Android/.test(ua)
      ? "Android"
      : /iPhone|iPad|iPod/.test(ua)
        ? "iOS"
        : /Mac OS X|Macintosh/.test(ua)
          ? "macOS"
          : /Linux|X11/.test(ua)
            ? "Linux"
            : "";
  if (navegador && sistema) return `${navegador} en ${sistema}`;
  return navegador || sistema || "Equipo desconocido";
}

// "4 dic 2026, 09:30" a partir de la marca que entrega la API (se muestra como viene, igual que la Bitacora)
function fechaHoraDeSesion(valor) {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(String(valor || ""));
  return m ? `${formatearFecha(m[1])}, ${m[2]}` : String(valor || "");
}

function filaDeSesion(s) {
  const equipo = resumirEquipo(s.equipo);
  const detalle = [
    s.ip ? `IP ${s.ip}` : "",
    `ingresó ${fechaHoraDeSesion(s.creada_en)}`,
    `última actividad ${fechaHoraDeSesion(s.ultima_actividad)}`,
  ]
    .filter(Boolean)
    .join(", ");
  return `<li class="lista-venc__item">
    <div class="lista-venc__texto"><strong>${escapeHtml(equipo)}</strong><span class="lista-venc__obs">${escapeHtml(detalle)}</span></div>
    <span class="lista-venc__estado">${s.actual ? insignia("Activo", "Este equipo") : ""}</span>
    ${
      s.actual
        ? "<span></span>"
        : `<button type="button" class="btn btn--secundario btn--sm" data-cerrar-sesion="${escapeHtml(s.id_sesion)}" data-equipo="${escapeHtml(equipo)}" aria-label="Cerrar la sesión de ${escapeHtml(equipo)}">Cerrar</button>`
    }
  </li>`;
}

async function cargarSesiones() {
  estadoLista("sesiones", "cargando", "Cargando sesiones…");
  try {
    const sesiones = await apiFetch("/auth/sesiones");
    document.getElementById("btn-cerrar-otras").hidden = !sesiones.some((s) => !s.actual);
    if (sesiones.length === 0) {
      estadoLista("sesiones", "vacio", "No hay sesiones abiertas");
      return;
    }
    document.getElementById("sesiones-items").innerHTML = sesiones.map(filaDeSesion).join("");
    estadoLista("sesiones", null);
  } catch (err) {
    document.getElementById("btn-cerrar-otras").hidden = true;
    mostrarErrorLista("sesiones", err);
  }
}

document.getElementById("sesiones-items").addEventListener("click", async (e) => {
  const boton = e.target.closest("[data-cerrar-sesion]");
  if (!boton) return;
  const ok = await confirmar({
    titulo: "Cerrar sesión",
    mensaje: `Se cerrará la sesión de ${boton.dataset.equipo}. Quien la use tendrá que ingresar de nuevo.`,
    confirmar: "Cerrar sesión",
    disparador: boton,
  });
  if (!ok) return;
  try {
    await conBotonOcupado(boton, "Cerrando…", () =>
      apiFetch(`/auth/sesiones/${encodeURIComponent(boton.dataset.cerrarSesion)}`, { method: "DELETE" }),
    );
    mostrarAviso("Sesión cerrada.", "exito");
  } catch (err) {
    mostrarAviso(err.message, "error");
  }
  cargarSesiones();
});

document.getElementById("btn-cerrar-otras").addEventListener("click", async (e) => {
  const boton = e.currentTarget; // despues de un await el evento ya no lo trae
  const ok = await confirmar({
    titulo: "Cerrar las demás sesiones",
    mensaje: "Se cerrarán las sesiones de todos sus otros equipos. La de este equipo sigue abierta.",
    confirmar: "Cerrar las demás",
    disparador: boton,
  });
  if (!ok) return;
  try {
    const r = await conBotonOcupado(boton, "Cerrando…", () => apiFetch("/auth/sesiones", { method: "DELETE" }));
    mostrarAviso(r && r.cerradas === 1 ? "Se cerró 1 sesión." : `Se cerraron ${(r && r.cerradas) || 0} sesiones.`, "exito");
  } catch (err) {
    mostrarAviso(err.message, "error");
  }
  cargarSesiones();
});

cargarSesiones();
