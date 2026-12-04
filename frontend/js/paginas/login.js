// Pantalla de ingreso (index.html). Requiere marca.js, iconos.js, api.js y ui.js.
document.getElementById("logo-marca").innerHTML = MARCA.logo;
document.getElementById("nombre-producto").textContent = MARCA.producto;
document.getElementById("nombre-estudio").textContent = MARCA.estudio;
document.title = MARCA.titulo("Iniciar sesion");

// Aviso que deja api.js cuando la sesion expiro o el usuario ya no esta activo
const avisoDeSesion = tomarAvisoDeSesion();
if (avisoDeSesion) mostrarAviso(avisoDeSesion, "info", 12000);

// "¿Olvido su contrasena?" solo se ofrece si el servidor puede enviar correo; si la consulta falla, simplemente no aparece.
apiFetch("/auth/opciones")
  .then((o) => {
    document.getElementById("nota-recuperar").hidden = !(o && o.correo);
  })
  .catch(() => {});

// Foco inicial solo con puntero preciso (escritorio): en el movil abriria el teclado antes de que se vea la pantalla.
if (window.matchMedia && window.matchMedia("(pointer: fine)").matches) document.getElementById("usuario").focus();

document.getElementById("form-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const usuario = document.getElementById("usuario").value.trim();
  const password = document.getElementById("password").value;
  const errorMsg = document.getElementById("error-msg");
  const boton = document.getElementById("btn-login");
  errorMsg.textContent = "";
  document.getElementById("usuario").removeAttribute("aria-invalid");
  document.getElementById("password").removeAttribute("aria-invalid");
  try {
    const datos = await conBotonOcupado(boton, "Ingresando…", () => login(usuario, password));
    // Con una contrasena provisional, lo primero es elegir la propia.
    window.location.href = datos.usuario.debe_cambiar_password ? "pages/cuenta.html" : "pages/dashboard.html";
  } catch (err) {
    errorMsg.textContent = err.message;
    document.getElementById("usuario").setAttribute("aria-invalid", "true");
    document.getElementById("password").setAttribute("aria-invalid", "true");
  }
});
