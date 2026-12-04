// Configuracion base del cliente API
// Orden de prioridad: window.API_BASE_URL (si la pagina la define) -> desarrollo local
// (archivo abierto directo o localhost) apunta al backend en :4000 -> en un servidor real
// se asume el mismo origen con el proxy /api (ver docs/Guia_de_Despliegue.md).
const API_BASE_URL =
  window.API_BASE_URL || (["", "localhost", "127.0.0.1"].includes(window.location.hostname) ? "http://localhost:4000/api" : "/api");

function getToken() {
  return localStorage.getItem("sz_token");
}

function setSesion(token, usuario) {
  localStorage.setItem("sz_token", token);
  localStorage.setItem("sz_usuario", JSON.stringify(usuario));
}

// Solo el token: al cambiar la contrasena el servidor entrega uno nuevo (el anterior ya no vale) y los datos de la persona siguen igual.
function setToken(token) {
  localStorage.setItem("sz_token", token);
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

// Quien entra con una contrasena provisional (usuario nuevo o contrasena restablecida) debe elegir la suya antes de
// usar el sistema: la API lo exige (403 CAMBIO_PASSWORD_OBLIGATORIO) y el navegador lo lleva a la pantalla Mi cuenta.
function rutaDeCuenta(pathname) {
  return /\/pages\/[^/]*$/.test(pathname) ? "cuenta.html" : "pages/cuenta.html";
}

function enPantallaDeCuenta() {
  return /\/cuenta\.html$/.test(window.location.pathname);
}

function debeCambiarPassword() {
  const u = getUsuario();
  return !!u && u.debe_cambiar_password === true;
}

// Deja guardado en la sesion si falta cambiar la contrasena inicial (al cambiarla, o cuando la API avisa que falta).
// `vencida`: el motivo es que la contrasena caduco (PASSWORD_MAX_DIAS) y no que sea la provisional; solo cambia el texto del aviso.
function marcarCambioDePassword(pendiente, vencida = false) {
  const u = getUsuario();
  if (!u) return;
  u.debe_cambiar_password = pendiente;
  u.password_vencida = pendiente && vencida;
  localStorage.setItem("sz_usuario", JSON.stringify(u));
}

function irACuenta() {
  window.location.href = rutaDeCuenta(window.location.pathname);
}

// Salir: primero se le avisa al servidor para que el token deje de valer de verdad (no solo se borre del navegador); si no
// responde en 3 segundos o falla, se sale igual. Efecto: se cierra la sesion de ESTE equipo; las de otros equipos siguen abiertas
// (se cierran desde Mi cuenta).
async function cerrarSesion() {
  const token = getToken();
  if (token) {
    const control = typeof AbortController === "function" ? new AbortController() : null;
    const espera = setTimeout(() => control && control.abort(), 3000);
    try {
      await fetch(`${API_BASE_URL}/auth/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        signal: control ? control.signal : undefined,
      });
    } catch (e) {
      /* sin conexion: igual se sale de este navegador */
    }
    clearTimeout(espera);
  }
  localStorage.removeItem("sz_token");
  localStorage.removeItem("sz_usuario");
  irAIngreso();
}

// Datos del token (solo para saber cuando vence; la validez la decide siempre el servidor). null si no tiene forma de token.
function leerToken(token) {
  try {
    const parte = String(token || "").split(".")[1];
    if (!parte) return null;
    const binario = atob(parte.replace(/-/g, "+").replace(/_/g, "/"));
    const datos = JSON.parse(binario);
    return datos && typeof datos === "object" ? datos : null;
  } catch (e) {
    return null;
  }
}

// El token dura unas horas y se renueva solo mientras se usa el sistema: al pasar la mitad de su vida se pide uno nuevo de la misma
// sesion (POST /auth/renovar). Asi quien trabaja todo el dia no es sacado a mitad de una tarea; la sesion tiene un limite absoluto
// en el servidor (SESION_MAX_HORAS) y, al llegar, vuelve a pedir la contrasena. Un fallo de red no cierra nada: se reintenta luego.
let renovando = false;
async function renovarSiHaceFalta() {
  const token = getToken();
  const datos = leerToken(token);
  if (renovando || !datos || !datos.exp || !datos.iat) return false;
  const restante = datos.exp * 1000 - Date.now();
  if (restante <= 0 || restante > ((datos.exp - datos.iat) * 1000) / 2) return false;
  renovando = true;
  try {
    const respuesta = await apiFetch("/auth/renovar", { method: "POST" });
    if (respuesta && respuesta.token && getToken() === token) setToken(respuesta.token);
    return true;
  } catch (e) {
    return false;
  } finally {
    renovando = false;
  }
}

const MINUTOS_ENTRE_RENOVACIONES = 5;
function vigilarRenovacion() {
  if (!leerToken(getToken())) return;
  renovarSiHaceFalta();
  setInterval(renovarSiHaceFalta, MINUTOS_ENTRE_RENOVACIONES * 60 * 1000);
}

function requiereSesion() {
  if (!getToken()) {
    irAIngreso();
  } else if (debeCambiarPassword() && !enPantallaDeCuenta()) {
    irACuenta();
  } else {
    vigilarRenovacion();
  }
}

// Error de la API con el codigo HTTP en .status (para que cada pantalla decida que mostrar).
// Los mensajes de la API van sin tildes ("contrasena"): se muestran con ellas (textoVisible, de ui.js, corrige una lista corta de palabras).
function errorApi(mensaje, status) {
  const err = new Error(typeof textoVisible === "function" ? textoVisible(mensaje) : mensaje);
  err.status = status;
  return err;
}

// Una sesion que el servidor ya no acepta (token vencido o usuario dado de baja): se limpia, se deja un
// aviso para la pantalla de ingreso (sessionStorage, solo dura esta pestana) y se vuelve a ella.
function expirarSesion(mensaje) {
  localStorage.removeItem("sz_token");
  localStorage.removeItem("sz_usuario");
  try {
    sessionStorage.setItem("sz_aviso", mensaje);
  } catch (e) {
    /* sin almacenamiento: se omite el aviso */
  }
  irAIngreso();
}

// Devuelve (y borra) el aviso que dejo expirarSesion, o "" si no hay.
function tomarAvisoDeSesion() {
  let mensaje = "";
  try {
    mensaje = sessionStorage.getItem("sz_aviso") || "";
    sessionStorage.removeItem("sz_aviso");
  } catch (e) {
    /* ignorado */
  }
  return mensaje;
}

async function apiFetch(path, options = {}) {
  const token = getToken();
  const headers = Object.assign(
    { "Content-Type": "application/json" },
    token ? { Authorization: `Bearer ${token}` } : {},
    options.headers || {},
  );

  let resp;
  try {
    resp = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  } catch (e) {
    throw errorApi("No se pudo conectar con el servidor. Revise su conexión e intente de nuevo.", 0);
  }
  const data = await resp.json().catch(() => ({}));

  if (resp.ok) return data;

  // 401 con sesion iniciada: el token ya no vale (vencio o el usuario fue dado de baja) -> volver al ingreso.
  // 401 sin token (el login): credenciales incorrectas; el mensaje de la API es siempre el mismo a proposito.
  if (resp.status === 401) {
    if (token) {
      const baja = /activo/i.test(data.mensaje || "");
      const cerrada = data.codigo === "SESION_REVOCADA";
      const vencida = data.codigo === "SESION_VENCIDA";
      expirarSesion(
        baja
          ? "Su usuario ya no está activo. Consulte con el administrador del estudio."
          : cerrada
            ? "Su sesión se cerró (cambió la contraseña o salió desde otro equipo). Inicie sesión de nuevo."
            : vencida
              ? "Su sesión llegó a su duración máxima. Inicie sesión de nuevo."
              : "Su sesión expiró. Inicie sesión de nuevo.",
      );
      throw errorApi("Sesión expirada", 401);
    }
    throw errorApi("Credenciales inválidas", 401);
  }
  // 403 con CAMBIO_PASSWORD_OBLIGATORIO: la sesion es valida pero falta elegir la contrasena propia.
  if (resp.status === 403 && data.codigo === "CAMBIO_PASSWORD_OBLIGATORIO") {
    marcarCambioDePassword(true, data.motivo === "vencida");
    if (!enPantallaDeCuenta()) irACuenta();
    throw errorApi(data.mensaje || "Debe cambiar su contraseña inicial antes de continuar.", 403);
  }
  // 429: limite de intentos del login por IP, o bloqueo temporal de ese usuario (su mensaje dice cuanto falta y que hacer)
  if (resp.status === 429) {
    throw errorApi(data.codigo === "USUARIO_BLOQUEADO" && data.mensaje ? data.mensaje : "Demasiados intentos, intente más tarde", 429);
  }
  // 400 y 403/404/409: el mensaje que explica la API (se muestra junto al formulario o en un aviso)
  if (resp.status >= 500) throw errorApi(data.mensaje || "El servidor tuvo un problema. Intente de nuevo en unos minutos.", resp.status);
  throw errorApi(data.mensaje || "No se pudo completar la solicitud.", resp.status);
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
  return String(valor).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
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
  tabla.querySelectorAll("tr").forEach((tr) => {
    if (!tr.querySelector("th")) tr.remove();
  });
}
