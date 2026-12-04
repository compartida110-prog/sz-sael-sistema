// Recuperar la contrasena por correo (pages/recuperar.html), el enlace del acceso y el boton "Enviar por correo" de las alertas.
const test = require("node:test");
const assert = require("node:assert/strict");
const { abrirPagina, esperarHasta, filas, botonesCon } = require("./helpers");

const CODIGO = "ab12".repeat(16);
const cambiar = (p, id, valor) => {
  const el = p.document.getElementById(id);
  el.value = valor;
  el.dispatchEvent(new p.window.Event("input", { bubbles: true }));
};
const enviarForm = (p, id) =>
  p.document.getElementById(id).dispatchEvent(new p.window.Event("submit", { bubbles: true, cancelable: true }));
const visible = (p, id) => !p.document.getElementById(id).hidden;
const textoAvisos = (p) => (p.document.getElementById("avisos") ? p.document.getElementById("avisos").textContent : "");
const llamadasA = (p, metodo, ruta) => p.llamadas.filter((l) => l.metodo === metodo && l.ruta === ruta);

const abrirRecuperar = (opciones, extra = {}) =>
  abrirPagina("pages/recuperar.html", {
    sinSesion: true,
    rutas: { "GET /auth/opciones": opciones, ...extra.rutas },
    consulta: extra.consulta || "",
  });

test("recuperar: sin correo configurado en el servidor lo explica y manda al administrador", async () => {
  const p = await abrirRecuperar({ correo: false });
  await esperarHasta(() => visible(p, "paso-sin-correo"));
  assert.match(p.document.getElementById("paso-sin-correo").textContent, /Pida al administrador/);
  assert.equal(visible(p, "paso-pedir"), false);
  assert.equal(visible(p, "paso-elegir"), false);
});

test("recuperar: si no se puede saber si hay correo, se trata como no disponible (nunca deja un formulario que no funciona)", async () => {
  const p = await abrirPagina("pages/recuperar.html", { sinSesion: true, rutas: {} });
  await esperarHasta(() => visible(p, "paso-sin-correo"));
});

test("recuperar: pedir el enlace valida el correo, lo envia y muestra la respuesta sin revelar si existe", async () => {
  const mensaje = "Si el correo corresponde a un usuario activo, recibira en unos minutos un enlace.";
  const p = await abrirRecuperar({ correo: true }, { rutas: { "POST /auth/recuperar": { mensaje } } });
  await esperarHasta(() => visible(p, "paso-pedir"));

  cambiar(p, "correo", "sin-arroba");
  enviarForm(p, "form-pedir");
  assert.match(p.document.getElementById("error-pedir").textContent, /correo electrónico válido/);
  assert.equal(p.document.getElementById("correo").getAttribute("aria-invalid"), "true");
  assert.equal(llamadasA(p, "POST", "/auth/recuperar").length, 0);

  cambiar(p, "correo", "  pepe@estudio.pe ");
  enviarForm(p, "form-pedir");
  await esperarHasta(() => visible(p, "resultado-pedir"));
  assert.deepEqual(llamadasA(p, "POST", "/auth/recuperar")[0].body, { correo: "pepe@estudio.pe" });
  assert.equal(p.document.getElementById("resultado-pedir").textContent, mensaje);
  assert.equal(p.document.getElementById("form-pedir").hidden, true);
  assert.equal(p.document.getElementById("error-pedir").textContent, "");
});

test("recuperar: un error del servidor (por ejemplo demasiados intentos) se muestra junto al formulario", async () => {
  const p = await abrirRecuperar({ correo: true }, { rutas: { "POST /auth/recuperar": { __status: 429, cuerpo: { mensaje: "x" } } } });
  await esperarHasta(() => visible(p, "paso-pedir"));
  cambiar(p, "correo", "pepe@estudio.pe");
  enviarForm(p, "form-pedir");
  await esperarHasta(() => p.document.getElementById("error-pedir").textContent !== "");
  assert.equal(p.document.getElementById("error-pedir").textContent, "Demasiados intentos, intente más tarde");
  assert.equal(p.document.getElementById("form-pedir").hidden, false);
});

test("recuperar: con el codigo del enlace se elige la contrasena; el codigo se borra de la barra de direcciones y no se ve en la pagina", async () => {
  const p = await abrirRecuperar(
    { correo: true },
    { consulta: `#codigo=${CODIGO}`, rutas: { "POST /auth/restablecer": { mensaje: "ok" } } },
  );
  await esperarHasta(() => visible(p, "paso-elegir"));
  assert.equal(p.window.location.hash, "", "el codigo ya no esta en la direccion");
  assert.ok(!p.document.body.innerHTML.includes(CODIGO), "ni en la pagina");
  assert.equal(visible(p, "paso-pedir"), false);

  cambiar(p, "password_nueva", "corta");
  cambiar(p, "password_repetida", "corta");
  enviarForm(p, "form-elegir");
  assert.match(p.document.getElementById("error-campo-password_nueva").textContent, /al menos 8 caracteres/);
  cambiar(p, "password_nueva", "Clave-nueva-2026");
  cambiar(p, "password_repetida", "Clave-nueva-2027");
  enviarForm(p, "form-elegir");
  assert.match(p.document.getElementById("error-campo-password_repetida").textContent, /No coincide/);
  assert.equal(llamadasA(p, "POST", "/auth/restablecer").length, 0);

  cambiar(p, "password_repetida", "Clave-nueva-2026");
  enviarForm(p, "form-elegir");
  await esperarHasta(() => llamadasA(p, "POST", "/auth/restablecer").length === 1);
  assert.deepEqual(llamadasA(p, "POST", "/auth/restablecer")[0].body, { codigo: CODIGO, password_nueva: "Clave-nueva-2026" });
  await esperarHasta(() => p.window.sessionStorage.getItem("sz_aviso"));
  assert.equal(p.window.sessionStorage.getItem("sz_aviso"), "Contraseña actualizada. Ingrese con la nueva.");
});

test("recuperar: un enlace vencido o ya usado se explica y ofrece pedir otro; una clave rechazada deja reintentar", async () => {
  const invalido = {
    __status: 400,
    cuerpo: { mensaje: "El enlace no es válido o ya venció. Pida uno nuevo desde la pantalla de ingreso." },
  };
  const p = await abrirRecuperar({ correo: true }, { consulta: `#codigo=${CODIGO}`, rutas: { "POST /auth/restablecer": invalido } });
  await esperarHasta(() => visible(p, "paso-elegir"));
  cambiar(p, "password_nueva", "Clave-nueva-2026");
  cambiar(p, "password_repetida", "Clave-nueva-2026");
  enviarForm(p, "form-elegir");
  await esperarHasta(() => p.document.getElementById("error-elegir").textContent !== "");
  assert.match(p.document.getElementById("error-elegir").textContent, /El enlace no es válido o ya venció/);
  assert.equal(visible(p, "enlace-nuevo"), true);
  assert.equal(p.window.sessionStorage.getItem("sz_aviso"), null);

  const q = await abrirRecuperar(
    { correo: true },
    {
      consulta: `#codigo=${CODIGO}`,
      rutas: { "POST /auth/restablecer": { __status: 400, cuerpo: { mensaje: "La contrasena es demasiado comun: elija otra" } } },
    },
  );
  await esperarHasta(() => visible(q, "paso-elegir"));
  cambiar(q, "password_nueva", "Password1234");
  cambiar(q, "password_repetida", "Password1234");
  enviarForm(q, "form-elegir");
  await esperarHasta(() => q.document.getElementById("error-elegir").textContent !== "");
  assert.equal(visible(q, "enlace-nuevo"), false, "con el enlace todavia vigente basta corregir la clave");
});

test("recuperar: un fragmento que no es un codigo valido se ignora y se ofrece pedir el enlace", async () => {
  for (const consulta of ["#codigo=corto", `#codigo=${CODIGO}&x=1`, "#otra=1", `#codigo=${CODIGO.toUpperCase()}`]) {
    const p = await abrirRecuperar({ correo: true }, { consulta });
    await esperarHasta(() => visible(p, "paso-pedir"));
    assert.equal(visible(p, "paso-elegir"), false, consulta);
  }
});

test("acceso: el enlace '¿Olvido su contraseña?' solo aparece si el servidor tiene correo", async () => {
  const con = await abrirPagina("index.html", { sinSesion: true, rutas: { "GET /auth/opciones": { correo: true } } });
  await esperarHasta(() => visible(con, "nota-recuperar"));
  assert.equal(con.document.querySelector("#nota-recuperar a").getAttribute("href"), "pages/recuperar.html");
  const sin = await abrirPagina("index.html", { sinSesion: true, rutas: { "GET /auth/opciones": { correo: false } } });
  await esperarHasta(() => llamadasA(sin, "GET", "/auth/opciones").length === 1);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(visible(sin, "nota-recuperar"), false);
  const falla = await abrirPagina("index.html", { sinSesion: true, rutas: {} });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(visible(falla, "nota-recuperar"), false);
});

// ---------- Alertas por correo ----------
const alertas = [
  {
    id_alerta: 1,
    dias_anticipacion: 5,
    estado: "Programada",
    fecha_envio: null,
    id_vencimiento: 1,
    tipo_obligacion: "IGV",
    fecha_vencimiento: "2026-12-15",
    estado_vencimiento: "Pendiente",
    id_cliente: 1,
    razon_social_nombres: "Alfa SAC",
    dias_restantes: 3,
    alerta_activa: true,
  },
  {
    id_alerta: 2,
    dias_anticipacion: 5,
    estado: "Enviada",
    fecha_envio: "2026-12-01 10:00:00",
    id_vencimiento: 2,
    tipo_obligacion: "Renta",
    fecha_vencimiento: "2026-12-20",
    estado_vencimiento: "Pendiente",
    id_cliente: 2,
    razon_social_nombres: "Beta SAC",
    dias_restantes: 8,
    alerta_activa: false,
  },
];
const rutasReportes = (correo) => ({
  "GET /alertas": alertas,
  "GET /vencimientos": [],
  "GET /auth/opciones": { correo },
});

test("reportes: con correo configurado las alertas programadas tienen 'Enviar por correo' (solo para quien puede escribir)", async () => {
  const contador = await abrirPagina("pages/reportes.html", { rol: "Contador", rutas: rutasReportes(true) });
  await esperarHasta(() => filas(contador.document, "tabla-alertas").length === 2);
  assert.equal(botonesCon(contador.document, "Enviar por correo").length, 1, "solo la Programada");
  assert.equal(botonesCon(contador.document, "Marcar enviada").length, 1, "marcar a mano sigue disponible");

  const asistente = await abrirPagina("pages/reportes.html", { rol: "Asistente", rutas: rutasReportes(true) });
  await esperarHasta(() => filas(asistente.document, "tabla-alertas").length === 2);
  assert.equal(botonesCon(asistente.document, "Enviar por correo").length, 0);
});

test("reportes: sin correo configurado no se ofrece 'Enviar por correo'", async () => {
  const p = await abrirPagina("pages/reportes.html", { rol: "Contador", rutas: rutasReportes(false) });
  await esperarHasta(() => filas(p.document, "tabla-alertas").length === 2);
  assert.equal(botonesCon(p.document, "Enviar por correo").length, 0);
  assert.equal(botonesCon(p.document, "Marcar enviada").length, 1);
});

test("reportes: 'Enviar por correo' pide el envio de esa alerta, avisa a quien se envio y recarga la lista", async () => {
  const p = await abrirPagina("pages/reportes.html", {
    rol: "Contador",
    rutas: {
      ...rutasReportes(true),
      "POST /alertas/1/enviar-correo": { mensaje: "Aviso enviado a contabilidad@alfa.pe", destinatario: "contabilidad@alfa.pe" },
    },
  });
  await esperarHasta(() => botonesCon(p.document, "Enviar por correo").length === 1);
  const antes = p.llamadas.filter((l) => l.metodo === "GET" && l.ruta.startsWith("/alertas?")).length;
  botonesCon(p.document, "Enviar por correo")[0].click();
  await esperarHasta(() => /Aviso enviado a contabilidad@alfa\.pe/.test(textoAvisos(p)));
  await esperarHasta(() => p.llamadas.filter((l) => l.metodo === "GET" && l.ruta.startsWith("/alertas?")).length === antes + 1);
});

test("reportes: si el envio falla se muestra el motivo y la alerta sigue programada", async () => {
  const motivo =
    "No se pudo enviar el correo: no se pudo conectar con el servidor de correo. La alerta sigue programada; puede intentar de nuevo.";
  const p = await abrirPagina("pages/reportes.html", {
    rol: "Contador",
    rutas: {
      ...rutasReportes(true),
      "POST /alertas/1/enviar-correo": { __status: 502, cuerpo: { mensaje: motivo, codigo: "FALLO_ENVIO" } },
    },
  });
  await esperarHasta(() => botonesCon(p.document, "Enviar por correo").length === 1);
  botonesCon(p.document, "Enviar por correo")[0].click();
  await esperarHasta(() => /no se pudo conectar con el servidor de correo/.test(textoAvisos(p)));
  assert.equal(botonesCon(p.document, "Enviar por correo").length, 1, "se puede reintentar");
});
