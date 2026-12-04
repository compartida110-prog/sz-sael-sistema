// Recuperar la contrasena por correo (pages/recuperar.html). Pagina publica. Requiere api.js y ui.js.
// Dos pasos en la misma pagina: 1) pedir el enlace con el correo del usuario; 2) con el enlace del correo (#codigo=...), elegir la nueva.
// El codigo viaja en el fragmento de la direccion (lo que va despues de #): el navegador no lo envia al servidor. Aqui se guarda en una
// variable y se borra de la barra de direcciones para que no quede en el historial ni al compartir pantalla.
document.getElementById("logo-marca").innerHTML = MARCA.logo;
document.getElementById("nombre-producto").textContent = MARCA.producto;
document.getElementById("nombre-estudio").textContent = MARCA.estudio;
document.title = MARCA.titulo("Recuperar contraseña");

const paso = (id) => document.getElementById(id);
function mostrarPaso(cual) {
  ["paso-sin-correo", "paso-pedir", "paso-elegir"].forEach((id) => (paso(id).hidden = id !== cual));
}

function leerCodigo() {
  const m = /^#codigo=([0-9a-f]{64})$/.exec(window.location.hash);
  if (m && window.history && window.history.replaceState) {
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }
  return m ? m[1] : null;
}
const codigo = leerCodigo();

async function iniciar() {
  let correoHabilitado = false;
  try {
    correoHabilitado = Boolean((await apiFetch("/auth/opciones")).correo);
  } catch (e) {
    correoHabilitado = false;
  }
  if (!correoHabilitado) return mostrarPaso("paso-sin-correo");
  mostrarPaso(codigo ? "paso-elegir" : "paso-pedir");
  const primero = paso(codigo ? "password_nueva" : "correo");
  if (window.matchMedia && window.matchMedia("(pointer: fine)").matches) primero.focus();
}

// ---------- Paso 1: pedir el enlace ----------
paso("form-pedir").addEventListener("submit", async (e) => {
  e.preventDefault();
  const error = paso("error-pedir");
  error.textContent = "";
  const correo = paso("correo").value.trim();
  if (!correo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
    error.textContent = "Escriba un correo electrónico válido, por ejemplo nombre@estudio.pe.";
    paso("correo").setAttribute("aria-invalid", "true");
    paso("correo").focus();
    return;
  }
  paso("correo").removeAttribute("aria-invalid");
  try {
    const r = await conBotonOcupado(paso("btn-pedir"), "Enviando…", () =>
      apiFetch("/auth/recuperar", { method: "POST", body: JSON.stringify({ correo }) }),
    );
    const resultado = paso("resultado-pedir");
    resultado.textContent = r.mensaje;
    resultado.hidden = false;
    paso("form-pedir").hidden = true;
    resultado.focus();
  } catch (err) {
    error.textContent = err.message;
  }
});

// ---------- Paso 2: elegir la contrasena ----------
paso("ver-passwords").addEventListener("change", (e) => {
  ["password_nueva", "password_repetida"].forEach((id) => (paso(id).type = e.target.checked ? "text" : "password"));
});

const reglas = {
  password_nueva: (v) => (v.length < 8 ? "Use al menos 8 caracteres." : v.length > 72 ? "Use como máximo 72 caracteres." : ""),
  password_repetida: (v) => (v === paso("password_nueva").value ? "" : "No coincide con la contraseña nueva."),
};

paso("form-elegir").addEventListener("submit", async (e) => {
  e.preventDefault();
  const error = paso("error-elegir");
  error.textContent = "";
  if (!validarFormulario(e.target, reglas)) return;
  try {
    await conBotonOcupado(paso("btn-elegir"), "Guardando…", () =>
      apiFetch("/auth/restablecer", { method: "POST", body: JSON.stringify({ codigo, password_nueva: paso("password_nueva").value }) }),
    );
  } catch (err) {
    error.textContent = err.message;
    // Un enlace vencido o ya usado no se arregla reintentando: se ofrece pedir otro.
    if (/enlace no es v/i.test(err.message)) paso("enlace-nuevo").hidden = false;
    return;
  }
  try {
    sessionStorage.setItem("sz_aviso", "Contraseña actualizada. Ingrese con la nueva.");
  } catch (e2) {
    /* sin almacenamiento: se omite el aviso */
  }
  window.location.href = "../index.html";
});

iniciar();
