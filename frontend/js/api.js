// Configuracion base del cliente API
const API_BASE_URL = window.API_BASE_URL || "http://localhost:4000/api";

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

function cerrarSesion() {
  localStorage.removeItem("sz_token");
  localStorage.removeItem("sz_usuario");
  window.location.href = "index.html";
}

function requiereSesion() {
  if (!getToken()) {
    window.location.href = "index.html";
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

  if (resp.status === 401) {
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
