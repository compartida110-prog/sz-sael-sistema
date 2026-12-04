// Sesiones revocables y bloqueo por usuario vistos desde la pantalla: Salir avisa al servidor, una sesion cerrada se explica,
// el cambio de contrasena guarda el token nuevo y el administrador ve y levanta los bloqueos.
const test = require("node:test");
const assert = require("node:assert/strict");
const { abrirPagina, esperarHasta, filas } = require("./helpers");

const texto = (el) => el.textContent.replace(/\s+/g, " ").trim();
const cambiar = (p, id, valor) => {
  const el = p.document.getElementById(id);
  el.value = valor;
  el.dispatchEvent(new p.window.Event("input", { bubbles: true }));
};

test("Salir avisa al servidor y borra la sesion del navegador", async () => {
  const p = await abrirPagina("pages/clientes.html", {
    rol: "Contador",
    rutas: { "GET /clientes": [], "POST /auth/logout": { mensaje: "ok" } },
  });
  p.document.getElementById("btn-salir").click();
  await esperarHasta(() => p.window.localStorage.getItem("sz_usuario") === null);
  assert.equal(p.llamadas.filter((l) => l.metodo === "POST" && l.ruta === "/auth/logout").length, 1);
  assert.equal(p.window.localStorage.getItem("sz_usuario"), null);
});

test("Salir sale igual si el servidor no responde", async () => {
  const p = await abrirPagina("pages/clientes.html", {
    rol: "Contador",
    rutas: { "GET /clientes": [], "POST /auth/logout": { __red: true } },
  });
  p.document.getElementById("btn-salir").click();
  await esperarHasta(() => p.window.localStorage.getItem("sz_usuario") === null);
});

test("una sesion cerrada desde otro equipo o por cambio de contrasena se explica al volver al ingreso", async () => {
  const p = await abrirPagina("pages/clientes.html", {
    rol: "Contador",
    rutas: {
      "GET /clientes": { __status: 401, cuerpo: { mensaje: "Sesion cerrada: vuelva a iniciar sesion", codigo: "SESION_REVOCADA" } },
    },
  });
  await esperarHasta(() => p.window.localStorage.getItem("sz_usuario") === null);
  assert.match(p.window.sessionStorage.getItem("sz_aviso"), /Su sesión se cerró \(cambió la contraseña o salió desde otro equipo\)/);
});

test("login: un usuario bloqueado ve el mensaje del servidor; el limite por IP sigue con el mensaje general", async () => {
  const mensaje =
    "Usuario bloqueado por demasiados intentos fallidos. Intente de nuevo en 12 minutos o pida a un administrador que restablezca su contrasena.";
  const p = await abrirPagina("index.html", {
    rutas: { "POST /auth/login": { __status: 429, cuerpo: { mensaje, codigo: "USUARIO_BLOQUEADO" } } },
  });
  cambiar(p, "usuario", "pepe");
  cambiar(p, "password", "clave");
  p.document.getElementById("form-login").dispatchEvent(new p.window.Event("submit", { bubbles: true, cancelable: true }));
  await esperarHasta(() => p.document.getElementById("error-msg").textContent !== "");
  assert.equal(p.document.getElementById("error-msg").textContent, mensaje.replace("contrasena", "contraseña"), "se muestra con tilde");

  const q = await abrirPagina("index.html", {
    rutas: { "POST /auth/login": { __status: 429, cuerpo: { mensaje: "Demasiados intentos, intente mas tarde" } } },
  });
  cambiar(q, "usuario", "pepe");
  cambiar(q, "password", "clave");
  q.document.getElementById("form-login").dispatchEvent(new q.window.Event("submit", { bubbles: true, cancelable: true }));
  await esperarHasta(() => q.document.getElementById("error-msg").textContent !== "");
  assert.equal(q.document.getElementById("error-msg").textContent, "Demasiados intentos, intente más tarde");
});

test("mi cuenta: al cambiar la contrasena se guarda el vencimiento de la sesion nueva que entrega el servidor", async () => {
  const ahora = Math.floor(Date.now() / 1000);
  const p = await abrirPagina("pages/cuenta.html", {
    rol: "Contador",
    rutas: { "PATCH /usuarios/yo/password": { mensaje: "ok", emitido_en: ahora + 10, expira_en: ahora + 10 + 8 * 3600 } },
  });
  assert.equal(JSON.parse(p.window.localStorage.getItem("sz_ventana")).emitido, ahora, "la de antes");
  cambiar(p, "password_actual", "actual-123");
  cambiar(p, "password_nueva", "nueva-clave-456");
  cambiar(p, "password_repetida", "nueva-clave-456");
  p.document.getElementById("form-password").dispatchEvent(new p.window.Event("submit", { bubbles: true, cancelable: true }));
  await esperarHasta(() => JSON.parse(p.window.localStorage.getItem("sz_ventana")).emitido === ahora + 10);
});

const usuarios = [
  {
    id_usuario: 2,
    nombres_apellidos: "Maria Quispe",
    correo: "m@e.pe",
    usuario: "mquispe",
    rol: "Contador",
    estado: "Activo",
    debe_cambiar_password: false,
    bloqueado: true,
  },
  {
    id_usuario: 1,
    nombres_apellidos: "Usuario de Prueba",
    correo: "y@e.pe",
    usuario: "prueba",
    rol: "Administrador",
    estado: "Activo",
    debe_cambiar_password: false,
    bloqueado: false,
  },
];

test("usuarios: un usuario bloqueado se marca y ofrece Desbloquear; el administrador lo levanta", async () => {
  let lista = usuarios;
  const p = await abrirPagina("pages/usuarios.html", {
    rol: "Administrador",
    rutas: {
      "GET /usuarios": () => lista,
      "POST /usuarios/2/desbloquear": () => {
        lista = usuarios.map((u) => ({ ...u, bloqueado: false }));
        return { mensaje: "Usuario desbloqueado" };
      },
    },
  });
  await esperarHasta(() => filas(p.document, "tabla-usuarios").length === 2);
  const fs = filas(p.document, "tabla-usuarios");
  assert.match(texto(fs[0].children[3]), /Bloqueado por intentos fallidos/);
  assert.doesNotMatch(texto(fs[1].children[3]), /Bloqueado/);
  assert.deepEqual(
    [...fs[0].querySelectorAll("button")].map((b) => b.textContent),
    ["Editar", "Restablecer contraseña", "Desbloquear", "Dar de baja"],
  );
  assert.equal(
    [...fs[1].querySelectorAll("button")].some((b) => b.textContent === "Desbloquear"),
    false,
  );

  [...fs[0].querySelectorAll("button")].find((b) => b.textContent === "Desbloquear").click();
  await esperarHasta(() => p.llamadas.some((l) => l.metodo === "POST" && l.ruta === "/usuarios/2/desbloquear"));
  await esperarHasta(() => !/Bloqueado/.test(texto(p.document.getElementById("tabla-usuarios"))));
  assert.match(texto(p.document.getElementById("avisos")), /Usuario desbloqueado/);
});
