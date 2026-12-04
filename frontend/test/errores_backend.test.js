// Como reacciona el frontend a los errores que devuelve el backend: 400 (datos invalidos),
// 401 (credenciales o sesion vencida), 429 (demasiados intentos) y servidor inalcanzable.
const test = require("node:test");
const assert = require("node:assert/strict");
const { abrirPagina, esperarHasta } = require("./helpers");

function enviarLogin(p, usuario = "admin", clave = "x") {
  p.document.getElementById("usuario").value = usuario;
  p.document.getElementById("password").value = clave;
  p.document.getElementById("form-login").dispatchEvent(new p.window.Event("submit", { cancelable: true }));
}

test("login: un 429 muestra 'Demasiados intentos, intente más tarde' y no guarda sesión", async () => {
  const p = await abrirPagina("index.html", {
    rutas: { "POST /auth/login": { __status: 429, cuerpo: { mensaje: "Too many requests" } } },
  });
  enviarLogin(p);
  await esperarHasta(() => p.document.getElementById("error-msg").textContent !== "");
  assert.equal(p.document.getElementById("error-msg").textContent, "Demasiados intentos, intente más tarde");
  assert.equal(p.window.localStorage.getItem("sz_usuario"), null);
  // el botón vuelve a quedar disponible para reintentar
  assert.equal(p.document.getElementById("btn-login").disabled, false);
});

test("login: un 401 muestra 'Credenciales inválidas' (sin cerrar sesión ni avisar de expiración)", async () => {
  const p = await abrirPagina("index.html", {
    rutas: { "POST /auth/login": { __status: 401, cuerpo: { mensaje: "Credenciales invalidas" } } },
  });
  enviarLogin(p);
  await esperarHasta(() => p.document.getElementById("error-msg").textContent !== "");
  assert.equal(p.document.getElementById("error-msg").textContent, "Credenciales inválidas");
  assert.equal(p.document.getElementById("usuario").getAttribute("aria-invalid"), "true");
  assert.equal(p.window.sessionStorage.getItem("sz_aviso"), null);
});

test("formulario: un 400 muestra el mensaje de la API junto al formulario y deja el diálogo abierto", async () => {
  const p = await abrirPagina("pages/clientes.html", {
    rol: "Administrador",
    rutas: {
      "GET /clientes": [],
      "POST /clientes": { __status: 400, cuerpo: { mensaje: "El numero de documento ya esta registrado" } },
    },
  });
  p.document.getElementById("btn-nuevo-cliente").click();
  p.document.getElementById("razon_social_nombres").value = "Prueba";
  p.document.getElementById("numero_documento").value = "12345678";
  p.document.getElementById("form-cliente").dispatchEvent(new p.window.Event("submit", { cancelable: true }));
  await esperarHasta(() => p.document.getElementById("error-cliente").textContent !== "");
  assert.equal(p.document.getElementById("error-cliente").textContent, "El numero de documento ya esta registrado");
  assert.ok(p.document.getElementById("modal-bg").classList.contains("open"), "el diálogo sigue abierto para corregir");
  assert.equal(p.document.getElementById("btn-guardar-cliente").disabled, false);
});

test("sesión: un 401 con la sesión iniciada la cierra y deja un aviso para la pantalla de ingreso", async () => {
  const p = await abrirPagina("pages/vencimientos.html", {
    rol: "Administrador",
    rutas: {
      "GET /vencimientos": { __status: 401, cuerpo: { mensaje: "Token invalido o expirado" } },
      "GET /clientes": [],
    },
  });
  await esperarHasta(() => p.window.localStorage.getItem("sz_usuario") === null);
  assert.equal(p.window.localStorage.getItem("sz_usuario"), null);
  assert.equal(p.window.sessionStorage.getItem("sz_aviso"), "Su sesión expiró. Inicie sesión de nuevo.");
});

test("sesión: si el usuario ya no está activo el aviso lo dice", async () => {
  const p = await abrirPagina("pages/vencimientos.html", {
    rol: "Contador",
    rutas: {
      "GET /vencimientos": { __status: 401, cuerpo: { mensaje: "Sesion no valida: el usuario ya no esta activo" } },
      "GET /clientes": [],
    },
  });
  await esperarHasta(() => p.window.localStorage.getItem("sz_usuario") === null);
  assert.match(p.window.sessionStorage.getItem("sz_aviso"), /ya no está activo/);
});

test("ingreso: muestra el aviso de sesión expirada una sola vez", async () => {
  const p = await abrirPagina("index.html", { avisoSesion: "Su sesión expiró. Inicie sesión de nuevo." });
  const avisos = () => [...p.document.querySelectorAll("#avisos .aviso")];
  assert.equal(avisos().length, 1);
  assert.equal(avisos()[0].textContent.includes("Su sesión expiró"), true);
  assert.equal(p.window.sessionStorage.getItem("sz_aviso"), null, "el aviso se consume al mostrarse");
});

test("red: si el servidor no responde se explica en lenguaje claro", async () => {
  const p = await abrirPagina("index.html", { rutas: { "POST /auth/login": { __red: true } } });
  enviarLogin(p);
  await esperarHasta(() => p.document.getElementById("error-msg").textContent !== "");
  assert.match(p.document.getElementById("error-msg").textContent, /No se pudo conectar con el servidor/);
});

test("un 429 fuera del login se informa igual en la lista afectada", async () => {
  const p = await abrirPagina("pages/vencimientos.html", {
    rol: "Contador",
    rutas: { "GET /vencimientos": { __status: 429, cuerpo: {} }, "GET /clientes": [] },
  });
  await esperarHasta(() => /Demasiados/.test(p.document.getElementById("estado-vencimientos").textContent));
  assert.match(p.document.getElementById("estado-vencimientos").textContent, /Demasiados intentos, intente más tarde/);
});
