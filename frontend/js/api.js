// Configuracion base del cliente API
// Orden de prioridad: window.API_BASE_URL (si la pagina la define) -> desarrollo local
// (archivo abierto directo o localhost) apunta al backend en :4000 -> en un servidor real
// se asume el mismo origen con el proxy /api (ver docs/Guia_de_Despliegue.md).
const API_BASE_URL =
  window.API_BASE_URL || (["", "localhost", "127.0.0.1"].includes(window.location.hostname) ? "http://localhost:4000/api" : "/api");

// La sesion vive en una cookie HttpOnly que pone el servidor: el JavaScript de la pagina no la puede leer (ni robar con un fallo de XSS).
// En el navegador solo se guardan datos que no son secretos: la persona (nombre y rol, para mostrar u ocultar botones) y la "ventana" del
// token (cuando se emitio y cuando vence, en segundos desde 1970) para saber cuando renovarlo. Quien manda es siempre el servidor.
const CABECERA_CLIENTE = { "X-Cliente": "web" }; // pide la sesion en cookie y es la defensa contra CSRF (ver backend/src/middleware/csrf.js)

// Version anterior: guardaba el token en localStorage. Se borra y esa sesion queda cerrada (hay que ingresar de nuevo una vez).
if (localStorage.getItem("sz_token") !== null) {
  localStorage.removeItem("sz_token");
  localStorage.removeItem("sz_usuario");
}

function haySesion() {
  return getUsuario() !== null;
}

function setVentana(datos) {
  if (datos && Number.isFinite(datos.emitido_en) && Number.isFinite(datos.expira_en)) {
    localStorage.setItem("sz_ventana", JSON.stringify({ emitido: datos.emitido_en, expira: datos.expira_en }));
  }
}

function getVentana() {
  try {
    const v = JSON.parse(localStorage.getItem("sz_ventana"));
    return v && Number.isFinite(v.emitido) && Number.isFinite(v.expira) ? v : null;
  } catch (e) {
    return null;
  }
}

function setSesion(usuario, ventana) {
  localStorage.setItem("sz_usuario", JSON.stringify(usuario));
  setVentana(ventana);
}

function borrarSesionLocal() {
  localStorage.removeItem("sz_usuario");
  localStorage.removeItem("sz_ventana");
}

function getUsuario() {
  try {
    return JSON.parse(localStorage.getItem("sz_usuario"));
  } catch (e) {
    return null;
  }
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

// Salir: primero se le avisa al servidor para que la sesion deje de valer de verdad (y borre la cookie, que el navegador no deja tocar
// desde JavaScript); si no responde en 3 segundos o falla, se sale igual. Efecto: se cierra la sesion de ESTE equipo; las de otros
// equipos siguen abiertas (se cierran desde Mi cuenta).
async function cerrarSesion() {
  if (haySesion()) {
    const control = typeof AbortController === "function" ? new AbortController() : null;
    const espera = setTimeout(() => control && control.abort(), 3000);
    try {
      await fetch(`${API_BASE_URL}/auth/logout`, {
        method: "POST",
        headers: CABECERA_CLIENTE,
        credentials: "include",
        signal: control ? control.signal : undefined,
      });
    } catch (e) {
      /* sin conexion: igual se sale de este navegador */
    }
    clearTimeout(espera);
  }
  borrarSesionLocal();
  irAIngreso();
}

// La sesion dura unas horas y se renueva sola mientras se usa el sistema: al pasar la mitad de su vida se pide otra cookie de la misma
// sesion (POST /auth/renovar). Asi quien trabaja todo el dia no es sacado a mitad de una tarea; la sesion tiene un limite absoluto
// en el servidor (SESION_MAX_HORAS) y, al llegar, vuelve a pedir la contrasena. Un fallo de red no cierra nada: se reintenta luego.
let renovando = false;
async function renovarSiHaceFalta() {
  const ventana = getVentana();
  if (renovando || !ventana || !haySesion()) return false;
  const restante = ventana.expira * 1000 - Date.now();
  if (restante <= 0 || restante > ((ventana.expira - ventana.emitido) * 1000) / 2) return false;
  renovando = true;
  try {
    const respuesta = await apiFetch("/auth/renovar", { method: "POST" });
    setVentana(respuesta);
    return true;
  } catch (e) {
    return false;
  } finally {
    renovando = false;
  }
}

const MINUTOS_ENTRE_RENOVACIONES = 5;
function vigilarRenovacion() {
  if (!getVentana()) return;
  renovarSiHaceFalta();
  setInterval(renovarSiHaceFalta, MINUTOS_ENTRE_RENOVACIONES * 60 * 1000);
}

function requiereSesion() {
  if (!haySesion()) {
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

// Una sesion que el servidor ya no acepta (vencida o usuario dado de baja): se limpia, se deja un
// aviso para la pantalla de ingreso (sessionStorage, solo dura esta pestana) y se vuelve a ella.
function expirarSesion(mensaje) {
  borrarSesionLocal();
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
  const conSesion = haySesion();
  const headers = Object.assign({ "Content-Type": "application/json" }, CABECERA_CLIENTE, options.headers || {});

  let resp;
  try {
    // credentials: "include" envia la cookie de sesion tambien cuando el frontend y la API estan en puertos distintos (desarrollo).
    resp = await fetch(`${API_BASE_URL}${path}`, { ...options, headers, credentials: "include" });
  } catch (e) {
    throw errorApi("No se pudo conectar con el servidor. Revise su conexión e intente de nuevo.", 0);
  }
  const data = await resp.json().catch(() => ({}));

  if (resp.ok) return data;

  // 401 con sesion iniciada: la sesion ya no vale (vencio o el usuario fue dado de baja) -> volver al ingreso.
  // 401 sin sesion (el login): credenciales incorrectas; el mensaje de la API es siempre el mismo a proposito.
  if (resp.status === 401) {
    if (conSesion) {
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

// Sube un archivo (File) como cuerpo binario de la peticion; la API lo revisa (tipo por contenido, tamano, antivirus) antes de guardarlo.
function apiSubirArchivo(path, archivo) {
  return apiFetch(path, { method: "POST", headers: { "Content-Type": archivo.type || "application/octet-stream" }, body: archivo });
}

// Entrega un archivo que ya esta en memoria como descarga del navegador (aparte para poder probarlo sin navegador real).
function guardarBlob(blob, nombre) {
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// Descarga un archivo de la API (la sesion va en la cookie, asi que no basta con un enlace: se pide con fetch y se entrega como descarga).
async function apiDescargar(path, nombre) {
  let resp;
  try {
    resp = await fetch(`${API_BASE_URL}${path}`, { headers: CABECERA_CLIENTE, credentials: "include" });
  } catch (e) {
    throw errorApi("No se pudo conectar con el servidor. Revise su conexión e intente de nuevo.", 0);
  }
  if (!resp.ok) {
    const data = await resp.json().catch(() => ({}));
    if (resp.status === 401 && haySesion()) {
      expirarSesion("Su sesión expiró. Inicie sesión de nuevo.");
      throw errorApi("Sesión expirada", 401);
    }
    throw errorApi(data.mensaje || "No se pudo descargar el archivo.", resp.status);
  }
  guardarBlob(await resp.blob(), nombre);
}

async function login(usuario, password) {
  borrarSesionLocal(); // restos de una sesion anterior: un 401 aqui son credenciales incorrectas, no una sesion vencida
  const data = await apiFetch("/auth/login", {
    method: "POST",
    body: JSON.stringify({ usuario, password }),
  });
  setSesion(data.usuario, data);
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
