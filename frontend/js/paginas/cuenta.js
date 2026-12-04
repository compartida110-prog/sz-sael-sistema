// Mi cuenta (pages/cuenta.html): datos del usuario y cambio de contrasena. Requiere api.js, ui.js, layout.js.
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
