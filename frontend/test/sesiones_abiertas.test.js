// Sesiones abiertas en Mi cuenta (ver y cerrar una o las demas) y renovacion automatica del token.
const test = require("node:test");
const assert = require("node:assert/strict");
const { abrirPagina, esperarHasta } = require("./helpers");

const texto = (el) => el.textContent.replace(/\s+/g, " ").trim();

const ID_ACTUAL = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
const ID_OTRA = "0123456789abcdef0123456789abcdef";
const sesiones = () => [
  {
    id_sesion: ID_ACTUAL,
    creada_en: "2026-12-04T09:00:00.000Z",
    ultima_actividad: "2026-12-04T11:30:00.000Z",
    expira_en: "2026-12-07T09:00:00.000Z",
    ip: "10.0.0.9",
    equipo: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
    actual: true,
  },
  {
    id_sesion: ID_OTRA,
    creada_en: "2026-12-03T18:00:00.000Z",
    ultima_actividad: "2026-12-03T19:15:00.000Z",
    expira_en: "2026-12-06T18:00:00.000Z",
    ip: "10.0.0.5",
    equipo: "Mozilla/5.0 (Android 14; Mobile; rv:130.0) Gecko/130.0 Firefox/130.0",
    actual: false,
  },
];

test("mi cuenta: lista las sesiones abiertas, marca este equipo y solo ofrece cerrar las demas", async () => {
  const p = await abrirPagina("pages/cuenta.html", { rol: "Contador", rutas: { "GET /auth/sesiones": sesiones() } });
  await esperarHasta(() => p.document.querySelectorAll("#sesiones-items li").length === 2);
  const [actual, otra] = [...p.document.querySelectorAll("#sesiones-items li")];
  assert.match(texto(actual), /Chrome en Windows/);
  assert.match(texto(actual), /Este equipo/);
  assert.match(texto(actual), /IP 10\.0\.0\.9/);
  assert.match(texto(actual), /ingresó 4 dic\.? 2026, 09:00/);
  assert.match(texto(actual), /última actividad 4 dic\.? 2026, 11:30/);
  assert.equal(actual.querySelector("button"), null, "la de este equipo se cierra con Salir");
  assert.match(texto(otra), /Firefox en Android/);
  assert.doesNotMatch(texto(otra), /Este equipo/);
  const cerrar = otra.querySelector("button");
  assert.equal(cerrar.getAttribute("aria-label"), "Cerrar la sesión de Firefox en Android");
  assert.equal(p.document.getElementById("btn-cerrar-otras").hidden, false);
  assert.equal(p.document.getElementById("lista-sesiones").hidden, false);
});

test("mi cuenta: con una sola sesion no ofrece cerrar las demas", async () => {
  const p = await abrirPagina("pages/cuenta.html", { rol: "Contador", rutas: { "GET /auth/sesiones": [sesiones()[0]] } });
  await esperarHasta(() => p.document.querySelectorAll("#sesiones-items li").length === 1);
  assert.equal(p.document.getElementById("btn-cerrar-otras").hidden, true);
});

test("mi cuenta: cerrar una sesion pide confirmacion, llama a la API con su id y recarga la lista", async () => {
  let lista = sesiones();
  const p = await abrirPagina("pages/cuenta.html", {
    rol: "Contador",
    rutas: {
      "GET /auth/sesiones": () => lista,
      [`DELETE /auth/sesiones/${ID_OTRA}`]: () => {
        lista = [sesiones()[0]];
        return { mensaje: "Sesion cerrada" };
      },
    },
  });
  await esperarHasta(() => p.document.querySelectorAll("#sesiones-items li").length === 2);
  p.document.querySelector("#sesiones-items [data-cerrar-sesion]").click();
  await esperarHasta(() => p.document.getElementById("dialogo-confirmar")?.classList.contains("open"));
  assert.match(texto(p.document.getElementById("dialogo-confirmar-texto")), /Se cerrará la sesión de Firefox en Android/);
  p.document.getElementById("dialogo-confirmar-ok").click();
  await esperarHasta(() => p.document.querySelectorAll("#sesiones-items li").length === 1);
  assert.equal(p.llamadas.filter((l) => l.metodo === "DELETE").length, 1);
  assert.match(texto(p.document.getElementById("avisos")), /Sesión cerrada/);
  assert.ok(p.window.localStorage.getItem("sz_usuario"), "esta sesion sigue abierta");
});

test("mi cuenta: si se cancela la confirmacion no se cierra nada", async () => {
  const p = await abrirPagina("pages/cuenta.html", { rol: "Contador", rutas: { "GET /auth/sesiones": sesiones() } });
  await esperarHasta(() => p.document.querySelectorAll("#sesiones-items li").length === 2);
  p.document.querySelector("#sesiones-items [data-cerrar-sesion]").click();
  await esperarHasta(() => p.document.getElementById("dialogo-confirmar")?.classList.contains("open"));
  p.document.querySelector("#dialogo-confirmar [data-cerrar-dialogo]").click();
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(p.llamadas.filter((l) => l.metodo === "DELETE").length, 0);
});

test("mi cuenta: Cerrar las demas llama a DELETE /auth/sesiones y avisa cuantas se cerraron", async () => {
  let lista = sesiones();
  const p = await abrirPagina("pages/cuenta.html", {
    rol: "Contador",
    rutas: {
      "GET /auth/sesiones": () => lista,
      "DELETE /auth/sesiones": () => {
        lista = [sesiones()[0]];
        return { mensaje: "Sesiones cerradas", cerradas: 1 };
      },
    },
  });
  await esperarHasta(() => !p.document.getElementById("btn-cerrar-otras").hidden);
  p.document.getElementById("btn-cerrar-otras").click();
  await esperarHasta(() => p.document.getElementById("dialogo-confirmar")?.classList.contains("open"));
  p.document.getElementById("dialogo-confirmar-ok").click();
  await esperarHasta(() => p.document.getElementById("btn-cerrar-otras").hidden);
  assert.match(texto(p.document.getElementById("avisos")), /Se cerró 1 sesión/);
  assert.equal(p.llamadas.filter((l) => l.metodo === "DELETE").length, 1);
});

test("mi cuenta: si no se pueden cargar las sesiones lo dice en su cuadro y el resto de la pantalla sigue", async () => {
  const p = await abrirPagina("pages/cuenta.html", { rol: "Contador", rutas: {} });
  await esperarHasta(() => /No se pudo cargar la información/.test(texto(p.document.getElementById("estado-sesiones"))));
  assert.equal(p.document.getElementById("btn-cerrar-otras").hidden, true);
  assert.ok(p.document.getElementById("form-password"), "el cambio de contraseña sigue disponible");
});

test("resumirEquipo reconoce los navegadores y sistemas comunes y no falla con datos raros", async () => {
  const p = await abrirPagina("pages/cuenta.html", { rol: "Contador", rutas: { "GET /auth/sesiones": [] } });
  const { resumirEquipo } = p.window;
  const casos = [
    ["Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36 Edg/130.0", "Edge en Windows"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/17.0 Safari/605.1.15", "Safari en macOS"],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Version/17.0 Mobile Safari/604.1", "Safari en iOS"],
    ["Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0", "Firefox en Linux"],
    ["curl/8.0", "Equipo desconocido"],
    ["", "Equipo desconocido"],
    [null, "Equipo desconocido"],
  ];
  for (const [ua, esperado] of casos) assert.equal(resumirEquipo(ua), esperado, String(ua));
});

// ---------- Renovacion automatica de la sesion (cookie) ----------
// El navegador no puede leer la cookie: solo guarda cuando se emitio y cuando vence (segundos desde 1970); la validez la decide el servidor.
const ahora = () => Math.floor(Date.now() / 1000);
const ventanaDe = (emitido, expira) => ({ emitido_en: emitido, expira_en: expira });
const guardada = (p) => JSON.parse(p.window.localStorage.getItem("sz_ventana"));
const renovaciones = (p) => p.llamadas.filter((l) => l.metodo === "POST" && l.ruta === "/auth/renovar");

// Abre la pantalla con una sesion recien emitida y luego le pone la ventana pedida (asi la renovacion del arranque no se adelanta a la prueba).
async function paginaConVentana(ventana, rutas) {
  const p = await abrirPagina("pages/clientes.html", { rol: "Contador", rutas: { "GET /clientes": [], ...rutas } });
  if (ventana) p.window.localStorage.setItem("sz_ventana", JSON.stringify({ emitido: ventana.emitido_en, expira: ventana.expira_en }));
  else p.window.localStorage.removeItem("sz_ventana");
  return p;
}
const respuestaNueva = () => ({ emitido_en: ahora(), expira_en: ahora() + 8 * 3600 });

test("renovacion: una sesion en la primera mitad de su vida no se renueva", async () => {
  const ventana = ventanaDe(ahora() - 60, ahora() + 8 * 3600 - 60);
  const p = await paginaConVentana(ventana, { "POST /auth/renovar": respuestaNueva() });
  assert.equal(await p.window.renovarSiHaceFalta(), false);
  assert.equal(renovaciones(p).length, 0);
  assert.deepEqual(guardada(p), { emitido: ventana.emitido_en, expira: ventana.expira_en });
});

test("renovacion: pasada la mitad de su vida se pide otra cookie y se guarda su nuevo vencimiento", async () => {
  const p = await paginaConVentana(ventanaDe(ahora() - 5 * 3600, ahora() + 3 * 3600), { "POST /auth/renovar": respuestaNueva() });
  assert.equal(await p.window.renovarSiHaceFalta(), true);
  assert.equal(renovaciones(p).length, 1);
  assert.ok(guardada(p).expira >= ahora() + 8 * 3600 - 5);
});

test("renovacion: la peticion viaja con la cookie (credentials) y la cabecera de cliente, sin Authorization ni token guardado", async () => {
  const p = await paginaConVentana(ventanaDe(ahora() - 5 * 3600, ahora() + 3 * 3600), { "POST /auth/renovar": respuestaNueva() });
  await p.window.renovarSiHaceFalta();
  const [llamada] = renovaciones(p);
  assert.equal(llamada.credentials, "include");
  assert.equal(llamada.headers["X-Cliente"], "web");
  assert.equal(llamada.headers.Authorization, undefined);
  assert.equal(p.window.localStorage.getItem("sz_token"), null);
});

test("renovacion: dos avisos seguidos piden una sola renovacion", async () => {
  const p = await paginaConVentana(ventanaDe(ahora() - 5 * 3600, ahora() + 3 * 3600), { "POST /auth/renovar": respuestaNueva() });
  await Promise.all([p.window.renovarSiHaceFalta(), p.window.renovarSiHaceFalta()]);
  assert.equal(renovaciones(p).length, 1);
});

test("renovacion: una sesion vencida o sin datos de vencimiento no se renueva (el servidor decide)", async () => {
  for (const ventana of [ventanaDe(ahora() - 9 * 3600, ahora() - 3600), null]) {
    const p = await paginaConVentana(ventana, { "POST /auth/renovar": respuestaNueva() });
    assert.equal(await p.window.renovarSiHaceFalta(), false);
    assert.equal(renovaciones(p).length, 0);
  }
});

test("renovacion: si no hay conexion se conserva la sesion y se reintenta despues", async () => {
  const ventana = ventanaDe(ahora() - 5 * 3600, ahora() + 3 * 3600);
  const p = await paginaConVentana(ventana, { "POST /auth/renovar": { __red: true } });
  assert.equal(await p.window.renovarSiHaceFalta(), false);
  assert.deepEqual(guardada(p), { emitido: ventana.emitido_en, expira: ventana.expira_en });
  assert.ok(p.window.localStorage.getItem("sz_usuario"));
});

test("renovacion: si la sesion llego a su limite se vuelve al ingreso con el motivo", async () => {
  const p = await paginaConVentana(ventanaDe(ahora() - 5 * 3600, ahora() + 3 * 3600), {
    "POST /auth/renovar": { __status: 401, cuerpo: { mensaje: "Sesion vencida: vuelva a iniciar sesion", codigo: "SESION_VENCIDA" } },
  });
  await p.window.renovarSiHaceFalta();
  assert.equal(p.window.localStorage.getItem("sz_usuario"), null);
  assert.equal(p.window.localStorage.getItem("sz_ventana"), null);
  assert.match(p.window.sessionStorage.getItem("sz_aviso"), /Su sesión llegó a su duración máxima/);
});

test("al abrir una pantalla con la sesion pasada su mitad de vida se renueva sola", async () => {
  const vieja = ventanaDe(ahora() - 5 * 3600, ahora() + 3 * 3600);
  const p = await abrirPagina("pages/clientes.html", {
    rol: "Contador",
    rutas: { "GET /clientes": [], "POST /auth/renovar": respuestaNueva() },
    ventana: vieja,
  });
  await esperarHasta(() => guardada(p).expira >= ahora() + 8 * 3600 - 5);
  assert.equal(renovaciones(p).length, 1);
});

test("una sesion de la version anterior (token en localStorage) se descarta: hay que ingresar de nuevo", async () => {
  const p = await abrirPagina("pages/clientes.html", {
    rol: "Contador",
    rutas: { "GET /clientes": [] },
    restos: { sz_token: "token-viejo" },
  });
  assert.equal(p.window.localStorage.getItem("sz_token"), null);
  assert.equal(p.window.localStorage.getItem("sz_usuario"), null);
});
