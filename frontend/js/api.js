// Configuracion base del cliente API
// Orden de prioridad: window.API_BASE_URL (si la pagina la define) -> desarrollo local
// (archivo abierto directo o localhost) apunta al backend en :4000 -> en un servidor real
// se asume el mismo origen con el proxy /api (ver docs/Guia_de_Despliegue.md).
const API_BASE_URL = window.API_BASE_URL || (
  ["", "localhost", "127.0.0.1"].includes(window.location.hostname)
    ? "http://localhost:4000/api"
    : "/api"
);

function getToken() {
  return localStorage.getItem("sz_token");
}

function setSesion(token, usuario) {
  localStorage.setItem("sz_token", token);
  localStorage.setItem("sz_usuario", JSON.stringify(usuario));
}

function getUsuario() {
  const raw = localStorage.getItem("sz_usuario");
  return raw ? JSON.parse(raw) : null;
}

// La pantalla de ingreso (index.html) esta en la raiz del frontend y las demas en /pages/,
// asi que desde /pages/ hay que subir un nivel o la redireccion da 404.
function rutaDeIngreso(pathname) {
  return /\/pages\/[^/]*$/.test(pathname) ? "../index.html" : "index.html";
}

function irAIngreso() {
  window.location.href = rutaDeIngreso(window.location.pathname);
}

function cerrarSesion() {
  localStorage.removeItem("sz_token");
  localStorage.removeItem("sz_usuario");
  irAIngreso();
}

function requiereSesion() {
  if (!getToken()) {
    irAIngreso();
  }
}

async function apiFetch(path, options = {}) {
  const token = getToken();
  const headers = Object.assign(
    { "Content-Type": "application/json" },
    token ? { Authorization: `Bearer ${token}` } : {},
    options.headers || {}
  );

  const resp = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  const data = await resp.json().catch(() => ({}));

  // Un 401 con sesion iniciada significa token vencido. Sin token (por ejemplo en el login)
  // es solo "credenciales invalidas": se deja pasar para mostrar el mensaje de la API.
  if (resp.status === 401 && token) {
    cerrarSesion();
    throw new Error("Sesion expirada");
  }
  if (!resp.ok) {
    throw new Error(data.mensaje || "Error en la solicitud");
  }
  return data;
}

async function login(usuario, password) {
  const data = await apiFetch("/auth/login", {
    method: "POST",
    body: JSON.stringify({ usuario, password }),
  });
  setSesion(data.token, data.usuario);
  return data;
}

// Escapa texto antes de insertarlo en HTML (las tablas de la app insertan datos
// del usuario -nombres, observaciones, nombres de archivo- con insertAdjacentHTML;
// sin esto, un dato con < > " ' se interpretaria como HTML/atributo en vez de texto).
function escapeHtml(valor) {
  if (valor === null || valor === undefined) return "";
  return String(valor)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Permisos por rol (espejo de las reglas del backend, solo para mostrar u ocultar botones;
// la validacion real siempre la hace la API con el middleware `autorizar`).
function puedeEscribir() {
  const u = getUsuario();
  return !!u && (u.rol === "Administrador" || u.rol === "Contador");
}

function esAdministrador() {
  const u = getUsuario();
  return !!u && u.rol === "Administrador";
}

// Borra las filas de datos de una tabla y deja solo el encabezado (la fila con <th>).
// Importante: al insertar <tr> con insertAdjacentHTML sobre un <table>, el navegador crea un
// <tbody> nuevo por cada fila, asi que "tr:not(:first-child)" no encontraba nada que borrar y
// las filas viejas se acumulaban (la busqueda de clientes y los refrescos mostraban duplicados).
function limpiarFilas(tabla) {
  tabla.querySelectorAll("tr").forEach((tr) => { if (!tr.querySelector("th")) tr.remove(); });
}
