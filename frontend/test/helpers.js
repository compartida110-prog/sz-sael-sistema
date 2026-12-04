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

// Los listados de clientes, vencimientos, alertas y usuarios los filtran, ordenan y paginan en el servidor. Para no repetir ese trabajo en cada prueba,
// una ruta que devuelve un arreglo se responde "como el servidor": aplica buscar, estado, desde, hasta y orden, y si la
// consulta trae pagina o limite devuelve { datos, total, pagina, limite, paginas }. Una ruta que ya devuelve ese objeto se deja tal cual.
// El orden "urgencia" y "reciente" respetan el orden del arreglo de la prueba (el servidor los resuelve con su propia regla).
function comoServidor(ruta, params, filas) {
  if (ruta === "/bitacora") return comoServidorBitacora(params, filas);
  if (ruta !== "/clientes" && ruta !== "/vencimientos" && ruta !== "/alertas" && ruta !== "/usuarios") return filas;
  let r = [...filas];
  const buscar = (params.get("buscar") || "").toLowerCase();
  if (buscar) {
    r = r.filter((c) =>
      `${c.razon_social_nombres || c.nombres_apellidos} ${c.numero_documento || ""} ${c.usuario || ""} ${c.correo || ""}`
        .toLowerCase()
        .includes(buscar),
    );
  }
  if (params.get("rol")) r = r.filter((u) => u.rol === params.get("rol"));
  if (params.get("estado")) r = r.filter((f) => f.estado === params.get("estado"));
  if (params.get("id_cliente")) r = r.filter((v) => String(v.id_cliente) === params.get("id_cliente"));
  if (params.get("desde")) r = r.filter((v) => String(v.fecha_vencimiento).slice(0, 10) >= params.get("desde"));
  if (params.get("hasta")) r = r.filter((v) => String(v.fecha_vencimiento).slice(0, 10) <= params.get("hasta"));
  const campos = {
    nombre: (f) => f.razon_social_nombres || f.nombres_apellidos,
    usuario: (f) => f.usuario,
    cliente: (f) => f.razon_social_nombres,
    documento: (f) => f.numero_documento,
    obligacion: (f) => f.tipo_obligacion,
    vence: (f) => String(f.fecha_vencimiento),
  };
  const [campo, sentido] = (params.get("orden") || "").split("-");
  if (campos[campo] && sentido) {
    const signo = sentido === "desc" ? -1 : 1;
    r.sort((a, b) => signo * String(campos[campo](a)).localeCompare(String(campos[campo](b)), "es"));
  }
  if (!params.has("pagina") && !params.has("limite")) return r;
  const limite = Number(params.get("limite") || 25);
  const pagina = Number(params.get("pagina") || 1);
  const paginas = Math.max(1, Math.ceil(r.length / limite));
  return { datos: r.slice((pagina - 1) * limite, pagina * limite), total: r.length, pagina, limite, paginas };
}

// La bitacora siempre responde paginada (como GET /api/bitacora): filtra por buscar, id_usuario, entidad, desde y hasta (el dia
// completo) y ordena por fecha (fecha-desc por defecto); sin pagina ni limite entrega la primera pagina de 25.
function comoServidorBitacora(params, filas) {
  let r = [...filas];
  const buscar = (params.get("buscar") || "").toLowerCase();
  if (buscar) {
    r = r.filter((f) => `${f.accion} ${f.entidad_afectada} ${f.nombres_apellidos} ${f.usuario}`.toLowerCase().includes(buscar));
  }
  if (params.get("id_usuario")) r = r.filter((f) => String(f.id_usuario) === params.get("id_usuario"));
  if (params.get("entidad")) r = r.filter((f) => String(f.entidad_afectada).startsWith(`${params.get("entidad")}:`));
  if (params.get("desde")) r = r.filter((f) => f.fecha_hora.slice(0, 10) >= params.get("desde"));
  if (params.get("hasta")) r = r.filter((f) => f.fecha_hora.slice(0, 10) <= params.get("hasta"));
  const signo = params.get("orden") === "fecha-asc" ? 1 : -1;
  r.sort((a, b) => signo * (a.fecha_hora.localeCompare(b.fecha_hora) || a.id_bitacora - b.id_bitacora));
  const limite = Number(params.get("limite") || 25);
  const pagina = Number(params.get("pagina") || 1);
  const paginas = Math.max(1, Math.ceil(r.length / limite));
  return { datos: r.slice((pagina - 1) * limite, pagina * limite), total: r.length, pagina, limite, paginas };
}

// Las cifras de GET /vencimientos/resumen y GET /alertas/resumen se sacan de las listas de la prueba cuando la prueba no define la ruta:
// los vencimientos se cuentan por estado (con los filtros estado, desde y hasta) y los "proximos 7 dias" son los Pendientes que
// vencen entre hoy y dentro de 7 dias; la lista de alertas de la prueba se toma como las activas.
function resumenComoServidor(ruta, params, rutas) {
  const definida = rutas[`GET ${ruta === "/vencimientos/resumen" ? "/vencimientos" : "/alertas"}`];
  const lista = typeof definida === "function" ? definida({}, params) : definida;
  if (!Array.isArray(lista)) return undefined;
  if (ruta === "/alertas/resumen") {
    const vencidas = lista.filter((a) => a.dias_restantes < 0).length;
    return { activas: lista.length, por_vencer: lista.length - vencidas, vencidas };
  }
  const filas = comoServidor("/vencimientos", params, lista);
  const hoy = new Date();
  const inicio = Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  const dias = (v) => (Date.parse(String(v.fecha_vencimiento).slice(0, 10)) - inicio) / 86400000;
  const cuenta = (estado) => filas.filter((v) => v.estado === estado).length;
  return {
    total: filas.length,
    pendientes: cuenta("Pendiente"),
    cumplidos: cuenta("Cumplido"),
    vencidos: cuenta("Vencido"),
    proximos_7_dias: filas.filter((v) => v.estado === "Pendiente" && dias(v) >= 0 && dias(v) <= 7).length,
  };
}

// GET /vencimientos/calendario se arma desde la lista de vencimientos de la prueba (como el servidor): por cada dia con vencimientos,
// sus cifras y los primeros `por_dia` en el orden de la lista (la prueba los entrega ya en orden de urgencia).
function calendarioComoServidor(params, rutas) {
  const definida = rutas["GET /vencimientos"];
  const lista = typeof definida === "function" ? definida({}, params) : definida;
  if (!Array.isArray(lista)) return undefined;
  const filas = comoServidor("/vencimientos", params, lista).filter((v) => {
    const dia = String(v.fecha_vencimiento).slice(0, 10);
    return dia >= params.get("desde") && dia <= params.get("hasta");
  });
  const porDia = Number(params.get("por_dia") || 3);
  const dias = new Map();
  filas.forEach((v) => {
    const fecha = String(v.fecha_vencimiento).slice(0, 10);
    if (!dias.has(fecha)) dias.set(fecha, { fecha, total: 0, pendientes: 0, vencidos: 0, cumplidos: 0, items: [] });
    const d = dias.get(fecha);
    d.total += 1;
    if (v.estado === "Pendiente") d.pendientes += 1;
    if (v.estado === "Vencido") d.vencidos += 1;
    if (v.estado === "Cumplido") d.cumplidos += 1;
    if (d.items.length < porDia)
      d.items.push({
        id_vencimiento: v.id_vencimiento,
        id_cliente: v.id_cliente,
        tipo_obligacion: v.tipo_obligacion,
        estado: v.estado,
        razon_social_nombres: v.razon_social_nombres,
      });
  });
  return { dias: [...dias.values()].sort((a, b) => a.fecha.localeCompare(b.fecha)) };
}

// Los documentos de un cliente (GET /clientes/N/documentos) siempre responden paginados, como el servidor.
function documentosDeClienteComoServidor(params, filas) {
  const limite = Number(params.get("limite") || 25);
  const pagina = Number(params.get("pagina") || 1);
  const paginas = Math.max(1, Math.ceil(filas.length / limite));
  return { datos: filas.slice((pagina - 1) * limite, pagina * limite), total: filas.length, pagina, limite, paginas };
}

// rutas: { "GET /clientes": datos | (opts, consulta) => datos, ... }  (la ruta es la que recibe apiFetch, sin /api)
// Responde 404 a lo que no este definido. Cada llamada queda registrada en `llamadas`.
function backendFalso(rutas) {
  const llamadas = [];
  async function fetchFalso(url, opts = {}) {
    const metodo = (opts.method || "GET").toUpperCase();
    const ruta = new URL(url, "http://localhost").pathname.replace(/^\/api/, "") + (url.includes("?") ? "?" + url.split("?")[1] : "");
    llamadas.push({
      metodo,
      ruta,
      body: typeof opts.body === "string" ? JSON.parse(opts.body) : opts.body, // un archivo (File) llega tal cual
      headers: opts.headers,
      credentials: opts.credentials,
    });
    const clave = `${metodo} ${ruta}`;
    const sinQuery = `${metodo} ${ruta.split("?")[0]}`;
    let handler = rutas[clave] !== undefined ? rutas[clave] : rutas[sinQuery];
    if (handler === undefined && metodo === "GET" && /^\/(vencimientos|alertas)\/resumen$/.test(ruta.split("?")[0])) {
      handler = resumenComoServidor(ruta.split("?")[0], new URLSearchParams(ruta.split("?")[1] || ""), rutas);
    }
    if (handler === undefined && metodo === "GET" && ruta.split("?")[0] === "/vencimientos/calendario") {
      handler = calendarioComoServidor(new URLSearchParams(ruta.split("?")[1] || ""), rutas);
    }
    if (handler === undefined) {
      return { status: 404, ok: false, json: async () => ({ mensaje: "Recurso no encontrado" }) };
    }
    let data = typeof handler === "function" ? handler(opts, new URLSearchParams(ruta.split("?")[1] || "")) : handler;
    if (metodo === "GET" && Array.isArray(data) && /^\/clientes\/\d+\/(documentos|expedientes)$/.test(sinQuery.slice(4)))
      data = documentosDeClienteComoServidor(new URLSearchParams(ruta.split("?")[1] || ""), data);
    else if (metodo === "GET" && Array.isArray(data))
      data = comoServidor(sinQuery.slice(4), new URLSearchParams(ruta.split("?")[1] || ""), data);
    if (data && data.__red) throw new TypeError("Failed to fetch"); // servidor inalcanzable
    if (data && data.__status) {
      return { status: data.__status, ok: data.__status < 400, json: async () => data.cuerpo };
    }
    return { status: 200, ok: true, json: async () => data, blob: async () => new Blob([JSON.stringify(data)]) };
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

// ventana: { emitido_en, expira_en } de la sesion (segundos desde 1970); por defecto recien emitida y de 8 horas.
// restos: otras claves de localStorage que ya existian antes de cargar la pagina (por ejemplo, las de una version anterior).
async function abrirPagina(
  archivo,
  { rol, rutas = {}, sinSesion = false, usuario, avisoSesion, consulta = "", ventana, restos = {} } = {},
) {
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
      Object.entries(restos).forEach(([clave, valor]) => window.localStorage.setItem(clave, valor));
      if (avisoSesion) window.sessionStorage.setItem("sz_aviso", avisoSesion);
      if (!sinSesion && rol) {
        const ahora = Math.floor(Date.now() / 1000);
        const { emitido_en, expira_en } = ventana || { emitido_en: ahora, expira_en: ahora + 8 * 3600 };
        window.localStorage.setItem("sz_ventana", JSON.stringify({ emitido: emitido_en, expira: expira_en }));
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

// Contesta el cuadro "Marcar como cumplido": cambia la fecha si se da una y pulsa Marcar cumplido (o Cancelar con cancelar: true).
async function responderFecha(p, { fecha, cancelar = false } = {}) {
  await esperarHasta(() => p.document.getElementById("dialogo-fecha")?.classList.contains("open"));
  if (fecha !== undefined) p.document.getElementById("dialogo-fecha-campo").value = fecha;
  if (cancelar) p.document.querySelector("#dialogo-fecha [data-cerrar-dialogo]").click();
  else p.document.getElementById("dialogo-fecha-ok").click();
}

module.exports = { abrirPagina, esperarHasta, filas, botonesCon, responderFecha };
