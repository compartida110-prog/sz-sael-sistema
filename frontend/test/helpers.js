// Carga una pagina real del frontend en un navegador simulado (jsdom), con una sesion
// y un "backend" falso (fetch simulado). Permite probar lo que ve y hace el usuario
// sin necesitar servidor ni base de datos.
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const RAIZ = path.join(__dirname, "..");

// jsdom deja temporizadores abiertos; por eso `npm test` usa --test-force-exit para que el
// proceso termine una vez pasadas las pruebas.
const ventanasAbiertas = [];

function usuarioDe(rol) {
  return { id_usuario: 1, nombres_apellidos: "Usuario de Prueba", usuario: "prueba", rol };
}

// rutas: { "GET /clientes": datos | (opts) => datos, ... }  (la ruta es la que recibe apiFetch, sin /api)
// Responde 404 a lo que no este definido. Cada llamada queda registrada en `llamadas`.
function backendFalso(rutas) {
  const llamadas = [];
  async function fetchFalso(url, opts = {}) {
    const metodo = (opts.method || "GET").toUpperCase();
    const ruta = new URL(url, "http://localhost").pathname.replace(/^\/api/, "") + (url.includes("?") ? "?" + url.split("?")[1] : "");
    llamadas.push({ metodo, ruta, body: opts.body ? JSON.parse(opts.body) : undefined });
    const clave = `${metodo} ${ruta}`;
    const sinQuery = `${metodo} ${ruta.split("?")[0]}`;
    const handler = rutas[clave] !== undefined ? rutas[clave] : rutas[sinQuery];
    if (handler === undefined) {
      return { status: 404, ok: false, json: async () => ({ mensaje: "Recurso no encontrado" }) };
    }
    const data = typeof handler === "function" ? handler(opts) : handler;
    if (data && data.__red) throw new TypeError("Failed to fetch"); // servidor inalcanzable
    if (data && data.__status) {
      return { status: data.__status, ok: data.__status < 400, json: async () => data.cuerpo };
    }
    return { status: 200, ok: true, json: async () => data };
  }
  return { fetchFalso, llamadas };
}

// Inserta el contenido de los <script src="..."> directamente en el HTML (evita cargar archivos por red).
function inlinearScripts(html, archivoHtml) {
  return html.replace(/<script src="([^"]+)"><\/script>/g, (_, src) => {
    const ruta = path.resolve(path.dirname(archivoHtml), src);
    return `<script>${fs.readFileSync(ruta, "utf8")}</script>`;
  });
}

async function abrirPagina(archivo, { rol, rutas = {}, sinSesion = false, usuario, avisoSesion, consulta = "" } = {}) {
  const archivoHtml = path.join(RAIZ, archivo);
  const html = inlinearScripts(fs.readFileSync(archivoHtml, "utf8"), archivoHtml);
  const { fetchFalso, llamadas } = backendFalso(rutas);
  const alertas = [];
  const confirmaciones = [];

  const dom = new JSDOM(html, {
    url: `http://localhost/${archivo}${consulta}`,
    runScripts: "dangerously",
    beforeParse(window) {
      window.fetch = fetchFalso;
      window.alert = (m) => alertas.push(m);
      window.confirm = (m) => {
        confirmaciones.push(m);
        return true;
      };
      if (avisoSesion) window.sessionStorage.setItem("sz_aviso", avisoSesion);
      if (!sinSesion && rol) {
        window.localStorage.setItem("sz_token", "token-de-prueba");
        window.localStorage.setItem("sz_usuario", JSON.stringify(usuario || usuarioDe(rol)));
      }
    },
  });
  ventanasAbiertas.push(dom.window);
  return { window: dom.window, document: dom.window.document, llamadas, alertas, confirmaciones };
}

async function esperarHasta(condicion, { intentos = 100, ms = 10 } = {}) {
  for (let i = 0; i < intentos; i++) {
    if (condicion()) return;
    await new Promise((r) => setTimeout(r, ms));
  }
  throw new Error("La condicion esperada no se cumplio a tiempo");
}

// Filas de datos: sin el encabezado ni los encabezados de grupo ("Vencidos", "Próximos 7 días"...)
const filas = (document, idTabla) =>
  [...document.querySelectorAll(`#${idTabla} tr`)].slice(1).filter((tr) => !tr.classList.contains("fila-grupo"));

const botonesCon = (document, texto) => [...document.querySelectorAll("button")].filter((b) => b.textContent.trim() === texto);

module.exports = { abrirPagina, esperarHasta, filas, botonesCon };
