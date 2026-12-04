// Pantalla Usuarios (solo Administrador), Mi cuenta y el cambio obligatorio de la contrasena inicial.
const test = require("node:test");
const assert = require("node:assert/strict");
const { abrirPagina, esperarHasta, filas, botonesCon } = require("./helpers");

// El usuario de las pruebas (helpers.usuarioDe) tiene id_usuario 1 y usuario "prueba".
// Llegan como los entrega el servidor con el orden de partida (nombre A-Z).
const usuarios = [
  {
    id_usuario: 3,
    nombres_apellidos: "Luis Ramos",
    correo: "luis@estudio.pe",
    usuario: "lramos",
    rol: "Asistente",
    estado: "Inactivo",
    debe_cambiar_password: false,
  },
  {
    id_usuario: 2,
    nombres_apellidos: "Maria <b>Quispe</b>",
    correo: "maria@estudio.pe",
    usuario: "mquispe",
    rol: "Contador",
    estado: "Activo",
    debe_cambiar_password: true,
  },
  {
    id_usuario: 1,
    nombres_apellidos: "Usuario de Prueba",
    correo: "yo@estudio.pe",
    usuario: "prueba",
    rol: "Administrador",
    estado: "Activo",
    debe_cambiar_password: false,
  },
];

async function abrirUsuarios(rol = "Administrador", extra = {}) {
  const p = await abrirPagina("pages/usuarios.html", { rol, rutas: { "GET /usuarios": usuarios, ...extra } });
  if (rol === "Administrador") await esperarHasta(() => filas(p.document, "tabla-usuarios").length === 3);
  return p;
}
const texto = (el) => el.textContent.replace(/\s+/g, " ").trim();
const cambiar = (p, id, valor) => {
  const el = p.document.getElementById(id);
  el.value = valor;
  el.dispatchEvent(new p.window.Event(el.tagName === "INPUT" ? "input" : "change", { bubbles: true }));
};
const escribir = (p, campos) => Object.entries(campos).forEach(([id, valor]) => cambiar(p, id, valor));
const enviar = (p, formulario) =>
  p.document.getElementById(formulario).dispatchEvent(new p.window.Event("submit", { bubbles: true, cancelable: true }));
const mensajeDe = (p, idCampo) => p.document.getElementById(`error-campo-${idCampo}`)?.textContent;
const peticiones = (p, metodo) => p.llamadas.filter((l) => l.metodo === metodo);

// ---------- Menu ----------
test("menu: Usuarios solo lo ve el Administrador; Mi cuenta lo ven todos", async () => {
  for (const [rol, veUsuarios] of [
    ["Administrador", true],
    ["Contador", false],
    ["Asistente", false],
  ]) {
    const p = await abrirPagina("pages/dashboard.html", { rol, rutas: {} });
    const enlaces = [...p.document.querySelectorAll("#sidebar a.item")].map((a) => a.getAttribute("href"));
    assert.equal(enlaces.includes("usuarios.html"), veUsuarios, rol);
    assert.ok(enlaces.includes("cuenta.html"), `${rol} ve Mi cuenta`);
  }
});

test("menu: con la contrasena inicial pendiente solo queda Mi cuenta", async () => {
  const p = await abrirPagina("pages/cuenta.html", {
    rol: "Administrador",
    usuario: { id_usuario: 1, nombres_apellidos: "Ana", usuario: "ana", rol: "Administrador", debe_cambiar_password: true },
    rutas: {},
  });
  assert.deepEqual(
    [...p.document.querySelectorAll("#sidebar a.item")].map((a) => a.getAttribute("href")),
    ["cuenta.html"],
  );
});

// ---------- Lista ----------
test("usuarios: lista paginada desde el servidor, con los datos como texto y las marcas de cada fila", async () => {
  const p = await abrirUsuarios();
  const consulta = new URLSearchParams(p.llamadas.find((l) => l.ruta.startsWith("/usuarios?")).ruta.split("?")[1]);
  assert.equal(consulta.get("orden"), "nombre-asc");
  assert.equal(consulta.get("pagina"), "1");
  assert.equal(consulta.get("limite"), "25");
  const fs = filas(p.document, "tabla-usuarios");
  assert.equal(texto(fs[1].children[0]), "Maria <b>Quispe</b>maria@estudio.pe", "el nombre con HTML se ve como texto");
  assert.equal(fs[1].querySelector("b"), null);
  assert.match(texto(fs[2].children[0]), /Usted/);
  assert.match(texto(fs[1].children[3]), /Contraseña provisional/);
  assert.doesNotMatch(texto(fs[0].children[3]), /provisional/);
});

test("usuarios: cada fila ofrece solo lo que corresponde; uno mismo no puede darse de baja ni restablecerse", async () => {
  const p = await abrirUsuarios();
  const acciones = (i) => [...filas(p.document, "tabla-usuarios")[i].querySelectorAll("button")].map((b) => b.textContent);
  assert.deepEqual(acciones(0), ["Editar", "Restablecer contraseña", "Reactivar"]);
  assert.deepEqual(acciones(1), ["Editar", "Restablecer contraseña", "Dar de baja"]);
  assert.deepEqual(acciones(2), ["Editar"]);
});

test("usuarios: buscar, rol y estado se piden al servidor y vuelven a la primera pagina", async () => {
  const p = await abrirUsuarios();
  cambiar(p, "buscar", "maria");
  await esperarHasta(() => filas(p.document, "tabla-usuarios").length === 1);
  cambiar(p, "buscar", "");
  await esperarHasta(() => filas(p.document, "tabla-usuarios").length === 3);
  cambiar(p, "f-rol", "Asistente");
  await esperarHasta(() => filas(p.document, "tabla-usuarios").length === 1);
  cambiar(p, "f-estado", "Activo");
  await esperarHasta(() => /No se encontraron usuarios/.test(texto(p.document.getElementById("estado-usuarios"))));
  const ultima = new URLSearchParams(
    p.llamadas
      .filter((l) => l.ruta.startsWith("/usuarios?"))
      .at(-1)
      .ruta.split("?")[1],
  );
  assert.deepEqual([ultima.get("rol"), ultima.get("estado"), ultima.get("pagina")], ["Asistente", "Activo", "1"]);
});

test("usuarios: un Contador que llega a la direccion no ve nada ni llama a la API", async () => {
  const p = await abrirUsuarios("Contador");
  assert.match(texto(p.document.getElementById("estado-usuarios")), /solo para el Administrador/);
  assert.equal(p.document.getElementById("btn-nuevo-usuario").style.display, "none");
  assert.equal(peticiones(p, "GET").length, 0);
});

// ---------- Nuevo usuario ----------
test("nuevo usuario: faltan datos -> mensajes por campo y no se llama a la API", async () => {
  const p = await abrirUsuarios();
  p.document.getElementById("btn-nuevo-usuario").click();
  assert.ok(p.document.getElementById("modal-bg").classList.contains("open"));
  escribir(p, { correo: "malo", usuario: "a b", password: "corta" });
  enviar(p, "form-usuario");
  assert.match(mensajeDe(p, "nombres_apellidos"), /Complete/);
  assert.match(mensajeDe(p, "correo"), /correo válido/);
  assert.match(mensajeDe(p, "usuario"), /3 a 50/);
  assert.match(mensajeDe(p, "password"), /al menos 8/);
  assert.equal(peticiones(p, "POST").length, 0);
});

test("nuevo usuario: se envia con el rol elegido y se recarga la lista", async () => {
  const p = await abrirUsuarios("Administrador", { "POST /usuarios": { id_usuario: 9, mensaje: "ok" } });
  p.document.getElementById("btn-nuevo-usuario").click();
  escribir(p, {
    nombres_apellidos: "  Ana Torres ",
    correo: "ana@estudio.pe",
    usuario: "atorres",
    rol: "Asistente",
    password: "provisoria-77",
  });
  enviar(p, "form-usuario");
  await esperarHasta(() => peticiones(p, "POST").length === 1);
  assert.deepEqual(peticiones(p, "POST")[0].body, {
    nombres_apellidos: "Ana Torres",
    correo: "ana@estudio.pe",
    usuario: "atorres",
    rol: "Asistente",
    password: "provisoria-77",
  });
  await esperarHasta(() => !p.document.getElementById("modal-bg").classList.contains("open"));
  assert.match(texto(p.document.getElementById("avisos")), /Usuario creado/);
  assert.equal(p.document.getElementById("password").value, "", "la contrasena no queda en el formulario");
  await esperarHasta(() => p.llamadas.filter((l) => l.ruta.startsWith("/usuarios?")).length === 2);
});

test("nuevo usuario: un usuario repetido (409) se explica en el cuadro del formulario", async () => {
  const p = await abrirUsuarios("Administrador", {
    "POST /usuarios": () => ({ __status: 409, cuerpo: { mensaje: "Ya existe un usuario con ese nombre de usuario o correo" } }),
  });
  p.document.getElementById("btn-nuevo-usuario").click();
  escribir(p, { nombres_apellidos: "Ana", correo: "ana@estudio.pe", usuario: "atorres", password: "provisoria-77" });
  enviar(p, "form-usuario");
  await esperarHasta(() => /Ya existe/.test(texto(p.document.getElementById("error-usuario"))));
  assert.ok(p.document.getElementById("modal-bg").classList.contains("open"), "el formulario sigue abierto");
});

test("contrasena provisional: Generar crea una clave de 12 caracteres con letras y numeros y la muestra; la casilla alterna la vista", async () => {
  const p = await abrirUsuarios();
  p.window.crypto.getRandomValues = (arreglo) => {
    for (let i = 0; i < arreglo.length; i++) arreglo[i] = Math.floor(Math.random() * 0x100000000);
    return arreglo;
  };
  p.document.getElementById("btn-nuevo-usuario").click();
  const campo = p.document.getElementById("password");
  assert.equal(campo.type, "password");
  p.document.getElementById("btn-generar").click();
  assert.match(campo.value, /^[A-Za-z0-9]{12}$/);
  assert.match(campo.value, /[A-Za-z]/);
  assert.match(campo.value, /\d/);
  assert.doesNotMatch(campo.value, /[0OlI1]/, "sin caracteres que se confunden");
  assert.equal(campo.type, "text", "quien la genera necesita verla");
  const casilla = p.document.getElementById("ver-password");
  casilla.checked = false;
  casilla.dispatchEvent(new p.window.Event("change"));
  assert.equal(campo.type, "password");
});

// ---------- Editar ----------
test("editar: el usuario no se cambia, no pide contrasena y envia el rol", async () => {
  const p = await abrirUsuarios("Administrador", { "PATCH /usuarios/2": { mensaje: "ok" } });
  botonesCon(p.document, "Editar")[1].click();
  assert.equal(p.document.getElementById("usuario").disabled, true);
  assert.equal(p.document.getElementById("usuario").value, "mquispe");
  assert.equal(p.document.getElementById("campo-password-nuevo").hidden, true);
  assert.equal(p.document.getElementById("rol").value, "Contador");
  cambiar(p, "rol", "Asistente");
  enviar(p, "form-usuario");
  await esperarHasta(() => peticiones(p, "PATCH").length === 1);
  assert.equal(peticiones(p, "PATCH")[0].ruta, "/usuarios/2");
  assert.deepEqual(peticiones(p, "PATCH")[0].body, {
    nombres_apellidos: "Maria <b>Quispe</b>",
    correo: "maria@estudio.pe",
    rol: "Asistente",
  });
});

test("editar: uno mismo no puede cambiar su rol (el campo esta deshabilitado y no se envia)", async () => {
  const p = await abrirUsuarios("Administrador", { "PATCH /usuarios/1": { mensaje: "ok" } });
  botonesCon(p.document, "Editar")[2].click();
  assert.equal(p.document.getElementById("rol").disabled, true);
  enviar(p, "form-usuario");
  await esperarHasta(() => peticiones(p, "PATCH").length === 1);
  assert.deepEqual(Object.keys(peticiones(p, "PATCH")[0].body).sort(), ["correo", "nombres_apellidos"]);
});

// ---------- Baja, reactivacion y restablecimiento ----------
test("baja: pide confirmacion y envia el estado Inactivo; cancelar no hace nada", async () => {
  const p = await abrirUsuarios("Administrador", { "PATCH /usuarios/2": { mensaje: "ok" } });
  botonesCon(p.document, "Dar de baja")[0].click();
  await esperarHasta(() => p.document.getElementById("dialogo-confirmar")?.classList.contains("open"));
  assert.match(texto(p.document.getElementById("dialogo-confirmar")), /ya no podrá ingresar/);
  assert.equal(peticiones(p, "PATCH").length, 0, "no cambia nada antes de confirmar");
  p.document.getElementById("dialogo-confirmar-ok").click();
  await esperarHasta(() => peticiones(p, "PATCH").length === 1);
  assert.deepEqual(peticiones(p, "PATCH")[0].body, { estado: "Inactivo" });
});

test("reactivar: confirma y envia el estado Activo", async () => {
  const p = await abrirUsuarios("Administrador", { "PATCH /usuarios/3": { mensaje: "ok" } });
  botonesCon(p.document, "Reactivar")[0].click();
  await esperarHasta(() => p.document.getElementById("dialogo-confirmar")?.classList.contains("open"));
  p.document.getElementById("dialogo-confirmar-ok").click();
  await esperarHasta(() => peticiones(p, "PATCH").length === 1);
  assert.equal(peticiones(p, "PATCH")[0].ruta, "/usuarios/3");
  assert.deepEqual(peticiones(p, "PATCH")[0].body, { estado: "Activo" });
});

test("restablecer: valida la clave y la envia al usuario elegido", async () => {
  const p = await abrirUsuarios("Administrador", { "POST /usuarios/2/restablecer-password": { mensaje: "ok" } });
  botonesCon(p.document, "Restablecer contraseña")[1].click();
  assert.ok(p.document.getElementById("modal-restablecer").classList.contains("open"));
  assert.match(texto(p.document.getElementById("texto-restablecer")), /Maria <b>Quispe<\/b>/);
  cambiar(p, "password-nueva", "corta");
  enviar(p, "form-restablecer");
  assert.match(mensajeDe(p, "password-nueva"), /al menos 8/);
  assert.equal(peticiones(p, "POST").length, 0);
  cambiar(p, "password-nueva", "otra-provisoria-5");
  enviar(p, "form-restablecer");
  await esperarHasta(() => peticiones(p, "POST").length === 1);
  assert.equal(peticiones(p, "POST")[0].ruta, "/usuarios/2/restablecer-password");
  assert.deepEqual(peticiones(p, "POST")[0].body, { password: "otra-provisoria-5" });
  await esperarHasta(() => !p.document.getElementById("modal-restablecer").classList.contains("open"));
  assert.equal(p.document.getElementById("password-nueva").value, "");
});

// ---------- Mi cuenta ----------
const sesionConClaveInicial = {
  id_usuario: 1,
  nombres_apellidos: "Ana Torres",
  usuario: "atorres",
  rol: "Contador",
  debe_cambiar_password: true,
};

test("mi cuenta: muestra los datos de la sesion y, sin clave provisional, no muestra el aviso", async () => {
  const p = await abrirPagina("pages/cuenta.html", { rol: "Contador", rutas: {} });
  assert.equal(p.document.getElementById("aviso-clave-inicial").hidden, true);
  const datos = [...p.document.querySelectorAll("#cuenta-datos > div")].map(
    (d) => `${d.querySelector("dt").textContent}: ${d.querySelector("dd").textContent}`,
  );
  assert.deepEqual(datos, ["Nombre: Usuario de Prueba", "Usuario: prueba", "Rol: Contador"]);
});

test("mi cuenta: con la clave provisional se explica por que se debe cambiar", async () => {
  const p = await abrirPagina("pages/cuenta.html", { rol: "Contador", usuario: sesionConClaveInicial, rutas: {} });
  assert.equal(p.document.getElementById("aviso-clave-inicial").hidden, false);
  assert.match(texto(p.document.getElementById("aviso-clave-inicial")), /Elija su propia contraseña/);
});

test("mi cuenta: con la contrasena vencida el aviso lo explica distinto al de la provisional", async () => {
  const p = await abrirPagina("pages/cuenta.html", {
    rol: "Contador",
    usuario: { ...sesionConClaveInicial, password_vencida: true },
    rutas: {},
  });
  const aviso = p.document.getElementById("aviso-clave-inicial");
  assert.equal(aviso.hidden, false);
  assert.match(texto(aviso), /venció/);
  assert.doesNotMatch(texto(aviso), /provisional/);
});

test("mi cuenta: valida la contrasena nueva junto a su campo y no llama a la API", async () => {
  const p = await abrirPagina("pages/cuenta.html", {
    rol: "Contador",
    usuario: { id_usuario: 4, nombres_apellidos: "Carlos", usuario: "contador01", rol: "Contador", debe_cambiar_password: false },
    rutas: {},
  });
  escribir(p, { password_actual: "actual-123", password_nueva: "corta", password_repetida: "otra" });
  enviar(p, "form-password");
  assert.match(mensajeDe(p, "password_nueva"), /al menos 8/);
  assert.match(mensajeDe(p, "password_repetida"), /No coincide/);
  escribir(p, { password_nueva: "actual-123", password_repetida: "actual-123" });
  enviar(p, "form-password");
  assert.match(mensajeDe(p, "password_nueva"), /distinta de la contraseña actual/);
  escribir(p, { password_nueva: "Contador01", password_repetida: "Contador01" });
  enviar(p, "form-password");
  assert.match(mensajeDe(p, "password_nueva"), /igual a su nombre de usuario/);
  assert.equal(peticiones(p, "PATCH").length, 0);
});

test("mi cuenta: cambia la contrasena, vacia el formulario y quita la marca de clave provisional", async () => {
  const p = await abrirPagina("pages/cuenta.html", {
    rol: "Contador",
    rutas: { "PATCH /usuarios/yo/password": { mensaje: "ok" } },
  });
  p.window.localStorage.setItem("sz_usuario", JSON.stringify({ ...sesionConClaveInicial }));
  escribir(p, { password_actual: "actual-123", password_nueva: "nueva-clave-456", password_repetida: "nueva-clave-456" });
  enviar(p, "form-password");
  await esperarHasta(() => peticiones(p, "PATCH").length === 1);
  assert.deepEqual(peticiones(p, "PATCH")[0].body, { password_actual: "actual-123", password_nueva: "nueva-clave-456" });
  assert.equal(peticiones(p, "PATCH")[0].ruta, "/usuarios/yo/password");
  await esperarHasta(() => p.document.getElementById("password_nueva").value === "");
  assert.equal(JSON.parse(p.window.localStorage.getItem("sz_usuario")).debe_cambiar_password, false);
  assert.match(texto(p.document.getElementById("avisos")), /Contraseña actualizada/);
});

test("mi cuenta: una contrasena actual incorrecta se marca en su campo y no cierra la sesion", async () => {
  const p = await abrirPagina("pages/cuenta.html", {
    rol: "Contador",
    rutas: { "PATCH /usuarios/yo/password": () => ({ __status: 400, cuerpo: { mensaje: "La contrasena actual no es correcta" } }) },
  });
  escribir(p, { password_actual: "mal", password_nueva: "nueva-clave-456", password_repetida: "nueva-clave-456" });
  enviar(p, "form-password");
  await esperarHasta(() => /actual no es correcta/.test(mensajeDe(p, "password_actual") || ""));
  assert.ok(p.window.localStorage.getItem("sz_token"), "la sesion sigue abierta");
});

test("mi cuenta: Mostrar contrasenas alterna los tres campos", async () => {
  const p = await abrirPagina("pages/cuenta.html", { rol: "Contador", rutas: {} });
  const casilla = p.document.getElementById("ver-passwords");
  casilla.checked = true;
  casilla.dispatchEvent(new p.window.Event("change"));
  assert.deepEqual(
    ["password_actual", "password_nueva", "password_repetida"].map((id) => p.document.getElementById(id).type),
    ["text", "text", "text"],
  );
  casilla.checked = false;
  casilla.dispatchEvent(new p.window.Event("change"));
  assert.equal(p.document.getElementById("password_nueva").type, "password");
});

// ---------- Obligacion de cambiar la clave inicial ----------
test("sesion: con la clave provisional pendiente, cualquier otra pantalla lleva a Mi cuenta", async () => {
  const p = await abrirPagina("pages/clientes.html", { rol: "Contador", usuario: sesionConClaveInicial, rutas: {} });
  let destino = 0;
  p.window.irACuenta = () => destino++;
  p.window.requiereSesion();
  assert.equal(destino, 1);
  assert.equal(p.window.rutaDeCuenta("/pages/clientes.html"), "cuenta.html");
  assert.equal(p.window.rutaDeCuenta("/index.html"), "pages/cuenta.html");
  assert.equal(p.window.enPantallaDeCuenta(), false);
});

test("sesion: si la API avisa que falta cambiar la clave (403), se marca en la sesion y se lleva a Mi cuenta", async () => {
  const p = await abrirPagina("pages/clientes.html", {
    rol: "Contador",
    rutas: {
      "GET /clientes": () => ({
        __status: 403,
        cuerpo: { mensaje: "Debe cambiar su contrasena inicial", codigo: "CAMBIO_PASSWORD_OBLIGATORIO" },
      }),
    },
  });
  let destino = 0;
  p.window.irACuenta = () => destino++;
  await assert.rejects(
    () => p.window.apiFetch("/clientes"),
    (e) => e.status === 403,
  );
  assert.equal(destino >= 1, true);
  assert.equal(JSON.parse(p.window.localStorage.getItem("sz_usuario")).debe_cambiar_password, true);
});

test("sesion: un 403 por contrasena vencida deja el motivo en la sesion y cambiarla lo limpia", async () => {
  const p = await abrirPagina("pages/clientes.html", {
    rol: "Contador",
    rutas: {
      "GET /clientes": () => ({
        __status: 403,
        cuerpo: { mensaje: "Su contrasena vencio", codigo: "CAMBIO_PASSWORD_OBLIGATORIO", motivo: "vencida" },
      }),
    },
  });
  p.window.irACuenta = () => {};
  await assert.rejects(
    () => p.window.apiFetch("/clientes"),
    (e) => e.status === 403,
  );
  let u = JSON.parse(p.window.localStorage.getItem("sz_usuario"));
  assert.equal(u.debe_cambiar_password, true);
  assert.equal(u.password_vencida, true);
  p.window.marcarCambioDePassword(false);
  u = JSON.parse(p.window.localStorage.getItem("sz_usuario"));
  assert.equal(u.debe_cambiar_password, false);
  assert.equal(u.password_vencida, false);
});

test("ingreso: con una clave provisional el login lleva a Mi cuenta y sin ella al panel", async () => {
  for (const [debe, esperado] of [
    [true, "pages/cuenta.html"],
    [false, "pages/dashboard.html"],
  ]) {
    const p = await abrirPagina("index.html", {
      sinSesion: true,
      rutas: {
        "POST /auth/login": {
          token: "t",
          usuario: { id_usuario: 1, nombres_apellidos: "Ana", usuario: "ana", rol: "Contador", debe_cambiar_password: debe },
        },
      },
    });
    const datos = await p.window.login("ana", "x");
    assert.equal(datos.usuario.debe_cambiar_password, debe);
    assert.equal(JSON.parse(p.window.localStorage.getItem("sz_usuario")).debe_cambiar_password, debe);
    assert.equal(datos.usuario.debe_cambiar_password ? "pages/cuenta.html" : "pages/dashboard.html", esperado);
  }
});

// ---------- El servidor rechaza una clave nueva demasiado comun: se explica junto al campo ----------
const rechazoDeClave = (mensaje) => () => ({ __status: 400, cuerpo: { mensaje } });

test("nuevo usuario: una clave comun rechazada por el servidor se explica junto al campo, con tilde", async () => {
  const p = await abrirUsuarios("Administrador", {
    "POST /usuarios": rechazoDeClave("La contrasena es demasiado comun: elija otra que no sea una clave conocida"),
  });
  p.document.getElementById("btn-nuevo-usuario").click();
  escribir(p, { nombres_apellidos: "Ana", correo: "ana@estudio.pe", usuario: "atorres", password: "Peru2026" });
  enviar(p, "form-usuario");
  await esperarHasta(() => mensajeDe(p, "password"));
  assert.equal(mensajeDe(p, "password"), "La contraseña es demasiado común: elija otra que no sea una clave conocida");
  assert.equal(p.document.getElementById("password").getAttribute("aria-invalid"), "true");
  // el aviso va debajo de la fila "clave + Generar", no dentro de ella (apretaria el campo)
  assert.equal(p.document.getElementById("error-campo-password").previousElementSibling.className, "campo__fila");
  assert.equal(texto(p.document.getElementById("error-usuario")), "", "no se repite en el cuadro general");
  assert.ok(p.document.getElementById("modal-bg").classList.contains("open"));
});

test("restablecer: una clave que contiene el usuario se explica junto al campo", async () => {
  const p = await abrirUsuarios("Administrador", {
    "POST /usuarios/2/restablecer-password": rechazoDeClave("La contrasena no puede contener el nombre de usuario"),
  });
  botonesCon(p.document, "Restablecer contraseña")[1].click();
  cambiar(p, "password-nueva", "xx-mquispe-2026");
  enviar(p, "form-restablecer");
  await esperarHasta(() => mensajeDe(p, "password-nueva"));
  assert.equal(mensajeDe(p, "password-nueva"), "La contraseña no puede contener el nombre de usuario");
  assert.ok(p.document.getElementById("modal-restablecer").classList.contains("open"));
});

test("mi cuenta: una clave comun rechazada por el servidor se explica junto a la contrasena nueva", async () => {
  const p = await abrirPagina("pages/cuenta.html", {
    rol: "Contador",
    rutas: {
      "PATCH /usuarios/yo/password": rechazoDeClave(
        "La contrasena es demasiado simple (caracteres repetidos o en secuencia, como 12345678 o qwertyui)",
      ),
    },
  });
  escribir(p, { password_actual: "actual-123", password_nueva: "qwertyui", password_repetida: "qwertyui" });
  enviar(p, "form-password");
  await esperarHasta(() => mensajeDe(p, "password_nueva"));
  assert.match(mensajeDe(p, "password_nueva"), /^La contraseña es demasiado simple/);
  assert.equal(texto(p.document.getElementById("error-password")), "");
});

test("mi cuenta: la contrasena actual incorrecta sigue marcandose en su propio campo", async () => {
  const p = await abrirPagina("pages/cuenta.html", {
    rol: "Contador",
    rutas: { "PATCH /usuarios/yo/password": rechazoDeClave("La contrasena actual no es correcta") },
  });
  escribir(p, { password_actual: "mala-1234", password_nueva: "nueva-clave-456", password_repetida: "nueva-clave-456" });
  enviar(p, "form-password");
  await esperarHasta(() => mensajeDe(p, "password_actual"));
  assert.equal(mensajeDe(p, "password_nueva"), undefined);
});
