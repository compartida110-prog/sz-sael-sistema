// Usuarios (pages/usuarios.html), solo Administrador. Requiere api.js, ui.js, tablas.js, paginador.js, layout.js.
// Buscar, filtrar, ordenar y paginar lo hace el servidor (GET /usuarios?buscar&rol&estado&orden&pagina&limite).
requiereSesion();
renderLayout("usuarios.html", "Usuarios");

let editandoId = null;
let usuariosActuales = [];
let numeroDeCarga = 0; // descarta respuestas viejas si se escribe rapido en el buscador
let restableciendoId = null;

// Solo el Administrador ve esta pantalla; si otro rol llega por una direccion escrita a mano, se le explica.
if (!esAdministrador()) {
  document.getElementById("btn-nuevo-usuario").style.display = "none";
  document.querySelector(".herramientas").style.display = "none";
  estadoLista(
    "usuarios",
    "error",
    "Esta pantalla es solo para el Administrador",
    "Si necesita un cambio en los usuarios, pídaselo a un administrador del estudio.",
  );
}

const orden = activarOrden({
  select: "orden",
  tabla: "tabla-usuarios",
  inicial: "nombre-asc",
  alCambiar: () => recargarDesdeLaPrimera(),
  opciones: [
    { id: "nombre-asc", texto: "Nombre (A–Z)", columna: "nombre" },
    { id: "nombre-desc", texto: "Nombre (Z–A)", columna: "nombre" },
    { id: "usuario-asc", texto: "Usuario (A–Z)", columna: "usuario" },
    { id: "usuario-desc", texto: "Usuario (Z–A)", columna: "usuario" },
    { id: "reciente", texto: "Más recientes" },
  ],
});

const paginador = crearPaginador({ contenedor: "paginador-usuarios", etiqueta: "usuarios", alCambiar: () => cargarUsuarios() });

function esYoMismo(id) {
  const u = getUsuario();
  return !!u && u.id_usuario === id;
}

function buscarUsuarioPorId(id) {
  return usuariosActuales.find((u) => u.id_usuario === id);
}

function filaUsuario(u) {
  const yo = esYoMismo(u.id_usuario);
  const acciones = [
    `<button type="button" class="btn btn--secundario btn--sm" data-accion="editar" data-id="${Number(u.id_usuario)}">Editar</button>`,
    yo
      ? ""
      : `<button type="button" class="btn btn--secundario btn--sm" data-accion="restablecer" data-id="${Number(u.id_usuario)}">Restablecer contraseña</button>`,
    u.bloqueado
      ? `<button type="button" class="btn btn--secundario btn--sm" data-accion="desbloquear" data-id="${Number(u.id_usuario)}">Desbloquear</button>`
      : "",
    !yo && u.estado === "Activo"
      ? `<button type="button" class="btn btn--peligro-suave btn--sm" data-accion="baja" data-id="${Number(u.id_usuario)}">Dar de baja</button>`
      : "",
    !yo && u.estado === "Inactivo"
      ? `<button type="button" class="btn btn--secundario btn--sm" data-accion="reactivar" data-id="${Number(u.id_usuario)}">Reactivar</button>`
      : "",
  ].join("");
  return `<tr>
    <td class="celda-principal celda-doble">${escapeHtml(u.nombres_apellidos)}${yo ? ' <span class="fecha__plazo">Usted</span>' : ""}<span class="fecha__plazo fecha__plazo--correo">${escapeHtml(u.correo)}</span></td>
    <td class="fecha">${escapeHtml(u.usuario)}</td>
    <td>${escapeHtml(u.rol)}</td>
    <td>${insignia(u.estado)}${u.bloqueado ? '<span class="fecha__plazo fecha__plazo--alerta">Bloqueado por intentos fallidos</span>' : ""}${u.debe_cambiar_password ? '<span class="fecha__plazo">Contraseña provisional</span>' : ""}</td>
    <td class="acciones">${acciones}</td>
  </tr>`;
}

function filtrosDeUsuarios() {
  const params = new URLSearchParams();
  const buscar = document.getElementById("buscar").value.trim();
  if (buscar) params.set("buscar", buscar);
  if (document.getElementById("f-rol").value) params.set("rol", document.getElementById("f-rol").value);
  if (document.getElementById("f-estado").value) params.set("estado", document.getElementById("f-estado").value);
  params.set("orden", orden.actual().id);
  return params;
}

function hayFiltroActivo() {
  return Boolean(
    document.getElementById("buscar").value.trim() || document.getElementById("f-rol").value || document.getElementById("f-estado").value,
  );
}

function pintarUsuarios() {
  if (usuariosActuales.length === 0) {
    paginador.ocultar();
    estadoLista(
      "usuarios",
      "vacio",
      hayFiltroActivo() ? "No se encontraron usuarios" : "Aún no hay usuarios registrados",
      hayFiltroActivo() ? "Pruebe con otro nombre, usuario o filtro." : "Registre el primero con el botón Nuevo usuario.",
    );
    return;
  }
  reemplazarFilas("tabla-usuarios", usuariosActuales.map(filaUsuario));
  estadoLista("usuarios", null);
}

async function cargarUsuarios() {
  if (!esAdministrador()) return;
  const esta = ++numeroDeCarga;
  if (usuariosActuales.length === 0) estadoLista("usuarios", "cargando", "Cargando usuarios…");
  try {
    const params = filtrosDeUsuarios();
    params.set("pagina", paginador.pagina);
    params.set("limite", paginador.limite);
    const r = await apiFetch(`/usuarios?${params}`);
    if (esta !== numeroDeCarga) return;
    // Si la pagina pedida ya no existe, se pide la ultima que si.
    const ultima = r.datos.length === 0 && r.total > 0 ? paginador.ajustar(r.paginas) : null;
    if (ultima) {
      paginador.irA(ultima);
      return cargarUsuarios();
    }
    usuariosActuales = r.datos;
    pintarUsuarios();
    if (r.total > 0) paginador.mostrar(r);
  } catch (err) {
    if (esta === numeroDeCarga) mostrarErrorLista("usuarios", err);
  }
}

function recargarDesdeLaPrimera() {
  paginador.primera();
  return cargarUsuarios();
}

// El servidor rechaza una clave nueva demasiado comun, simple o que contiene el usuario: se muestra junto al campo.
const esErrorDeClave = (err) => err.status === 400 && /^La contraseña (es demasiado|no puede (contener|ser igual))/.test(err.message);

// ---------- Contrasena provisional: generar y mostrar ----------
// Sin caracteres que se confunden al leerlos (0/O, 1/l/I). Siempre lleva letras y numeros.
function generarContrasena(largo = 12) {
  const letras = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz";
  const numeros = "23456789";
  const todos = letras + numeros;
  const azar = (n) => {
    const v = new Uint32Array(1);
    // sin sesgo: se descartan los valores que no caben en un numero exacto de vueltas
    const limite = Math.floor(0x100000000 / n) * n;
    do crypto.getRandomValues(v);
    while (v[0] >= limite);
    return v[0] % n;
  };
  const chars = [letras[azar(letras.length)], numeros[azar(numeros.length)]];
  while (chars.length < largo) chars.push(todos[azar(todos.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = azar(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

function conectarGenerador(botonId, campoId, casillaId) {
  const campo = document.getElementById(campoId);
  document.getElementById(botonId).addEventListener("click", () => {
    campo.value = generarContrasena();
    campo.type = "text"; // quien la genera necesita verla para entregarla
    document.getElementById(casillaId).checked = true;
    campo.dispatchEvent(new Event("input", { bubbles: true }));
    campo.focus();
  });
  document.getElementById(casillaId).addEventListener("change", (e) => {
    campo.type = e.target.checked ? "text" : "password";
  });
}
conectarGenerador("btn-generar", "password", "ver-password");
conectarGenerador("btn-generar-nueva", "password-nueva", "ver-password-nueva");

function ocultarContrasena(campoId, casillaId) {
  document.getElementById(campoId).type = "password";
  document.getElementById(casillaId).checked = false;
}

// ---------- Nuevo / editar ----------
function abrirNuevo(disparador) {
  editandoId = null;
  document.getElementById("titulo-modal-usuario").textContent = "Nuevo usuario";
  document.getElementById("btn-guardar-usuario").textContent = "Guardar";
  document.getElementById("form-usuario").reset();
  document.getElementById("usuario").disabled = false;
  document.getElementById("campo-password-nuevo").hidden = false;
  document.getElementById("password").required = true;
  ocultarContrasena("password", "ver-password");
  limpiarErroresDeCampos(document.getElementById("form-usuario"));
  document.getElementById("error-usuario").textContent = "";
  abrirDialogo("modal-bg", disparador);
}

function abrirEdicion(u, disparador) {
  editandoId = u.id_usuario;
  document.getElementById("titulo-modal-usuario").textContent = "Editar usuario";
  document.getElementById("btn-guardar-usuario").textContent = "Guardar cambios";
  document.getElementById("nombres_apellidos").value = u.nombres_apellidos;
  document.getElementById("correo").value = u.correo;
  document.getElementById("usuario").value = u.usuario;
  document.getElementById("usuario").disabled = true; // el nombre de usuario no se cambia: es lo que escribe la persona al ingresar
  document.getElementById("rol").value = u.rol;
  // Nadie se quita a si mismo el rol de Administrador (la API tambien lo impide)
  document.getElementById("rol").disabled = esYoMismo(u.id_usuario);
  document.getElementById("campo-password-nuevo").hidden = true;
  document.getElementById("password").required = false;
  ocultarContrasena("password", "ver-password");
  document.getElementById("password").value = "";
  limpiarErroresDeCampos(document.getElementById("form-usuario"));
  document.getElementById("error-usuario").textContent = "";
  abrirDialogo("modal-bg", disparador);
}

const reglasUsuario = {
  correo: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? "" : "Escriba un correo válido, por ejemplo nombre@estudio.com."),
  usuario: (v) =>
    /^[A-Za-z0-9._-]{3,50}$/.test(v) ? "" : "Use de 3 a 50 caracteres: letras, números, punto, guion o guion bajo, sin espacios.",
  password: (v) => (v.length < 8 ? "Use al menos 8 caracteres." : v.length > 72 ? "Use como máximo 72 caracteres." : ""),
};

document.getElementById("form-usuario").addEventListener("submit", async (e) => {
  e.preventDefault();
  const errorBox = document.getElementById("error-usuario");
  errorBox.textContent = "";
  if (!validarFormulario(e.target, reglasUsuario)) return;
  const boton = document.getElementById("btn-guardar-usuario");
  const nombres = document.getElementById("nombres_apellidos").value.trim();
  const correo = document.getElementById("correo").value.trim();
  const rol = document.getElementById("rol").value;
  try {
    await conBotonOcupado(boton, "Guardando…", () =>
      editandoId
        ? apiFetch(`/usuarios/${editandoId}`, {
            method: "PATCH",
            // Si el rol esta deshabilitado (es uno mismo) no se envia: la API no lo necesita
            body: JSON.stringify(
              document.getElementById("rol").disabled
                ? { nombres_apellidos: nombres, correo }
                : { nombres_apellidos: nombres, correo, rol },
            ),
          })
        : apiFetch("/usuarios", {
            method: "POST",
            body: JSON.stringify({
              nombres_apellidos: nombres,
              correo,
              usuario: document.getElementById("usuario").value.trim(),
              rol,
              password: document.getElementById("password").value,
            }),
          }),
    );
    mostrarAviso(
      editandoId ? "Cambios guardados." : "Usuario creado. Entregue la contraseña provisional por un medio seguro.",
      "exito",
      editandoId ? undefined : 9000,
    );
    cerrarDialogo("modal-bg");
    document.getElementById("password").value = "";
    cargarUsuarios();
  } catch (err) {
    // Al editar, un 409 solo puede ser el correo; al crear, el mensaje habla de usuario o correo y va en el cuadro general
    if (err.status === 409 && editandoId && marcarCampo("correo", err.message)) {
      document.getElementById("correo").focus();
      return;
    }
    // La clave rechazada por ser comun, simple o contener el usuario es un problema de ese campo
    if (esErrorDeClave(err) && marcarCampo("password", err.message)) {
      document.getElementById("password").focus();
      return;
    }
    errorBox.textContent = err.message;
  }
});

// ---------- Baja y reactivacion ----------
async function cambiarEstado(u, estado, disparador) {
  const baja = estado === "Inactivo";
  const acepto = await confirmar({
    titulo: baja ? "¿Dar de baja al usuario?" : "¿Reactivar al usuario?",
    mensaje: baja
      ? `"${u.nombres_apellidos}" ya no podrá ingresar al sistema; su sesión actual se corta en su próxima acción. Podrá reactivarlo después.`
      : `"${u.nombres_apellidos}" volverá a poder ingresar con su usuario y contraseña.`,
    confirmar: baja ? "Dar de baja" : "Reactivar",
    peligro: baja,
    disparador,
  });
  if (!acepto) return;
  try {
    await apiFetch(`/usuarios/${u.id_usuario}`, { method: "PATCH", body: JSON.stringify({ estado }) });
    mostrarAviso(baja ? "Usuario dado de baja." : "Usuario reactivado.", "exito");
    cargarUsuarios();
  } catch (err) {
    mostrarAviso(err.message, "error");
  }
}

// ---------- Restablecer contrasena ----------
function abrirRestablecer(u, disparador) {
  restableciendoId = u.id_usuario;
  document.getElementById("texto-restablecer").textContent =
    `Elija una contraseña provisional para ${u.nombres_apellidos}. Al ingresar con ella, tendrá que elegir una propia.`;
  document.getElementById("form-restablecer").reset();
  ocultarContrasena("password-nueva", "ver-password-nueva");
  limpiarErroresDeCampos(document.getElementById("form-restablecer"));
  document.getElementById("error-restablecer").textContent = "";
  abrirDialogo("modal-restablecer", disparador);
}

document.getElementById("form-restablecer").addEventListener("submit", async (e) => {
  e.preventDefault();
  const errorBox = document.getElementById("error-restablecer");
  errorBox.textContent = "";
  if (!validarFormulario(e.target, { "password-nueva": reglasUsuario.password })) return;
  try {
    await conBotonOcupado(document.getElementById("btn-guardar-restablecer"), "Guardando…", () =>
      apiFetch(`/usuarios/${restableciendoId}/restablecer-password`, {
        method: "POST",
        body: JSON.stringify({ password: document.getElementById("password-nueva").value }),
      }),
    );
    mostrarAviso("Contraseña restablecida. Entréguela por un medio seguro.", "exito", 9000);
    cerrarDialogo("modal-restablecer");
    document.getElementById("password-nueva").value = "";
    cargarUsuarios();
  } catch (err) {
    if (esErrorDeClave(err) && marcarCampo("password-nueva", err.message)) {
      document.getElementById("password-nueva").focus();
      return;
    }
    errorBox.textContent = err.message;
  }
});

async function desbloquear(u, boton) {
  try {
    await conBotonOcupado(boton, "Desbloqueando…", () => apiFetch(`/usuarios/${u.id_usuario}/desbloquear`, { method: "POST" }));
    mostrarAviso("Usuario desbloqueado.", "exito");
    cargarUsuarios();
  } catch (err) {
    mostrarAviso(err.message, "error");
  }
}

delegarAcciones(document.getElementById("tabla-usuarios"), {
  desbloquear: (id, el) => {
    const u = buscarUsuarioPorId(id);
    if (u) desbloquear(u, el);
  },
  editar: (id, el) => {
    const u = buscarUsuarioPorId(id);
    if (u) abrirEdicion(u, el);
  },
  restablecer: (id, el) => {
    const u = buscarUsuarioPorId(id);
    if (u) abrirRestablecer(u, el);
  },
  baja: (id, el) => {
    const u = buscarUsuarioPorId(id);
    if (u) cambiarEstado(u, "Inactivo", el);
  },
  reactivar: (id, el) => {
    const u = buscarUsuarioPorId(id);
    if (u) cambiarEstado(u, "Activo", el);
  },
});

document.getElementById("btn-nuevo-usuario").addEventListener("click", (e) => abrirNuevo(e.currentTarget));
document.getElementById("buscar").addEventListener("input", recargarDesdeLaPrimera);
document.getElementById("f-rol").addEventListener("change", recargarDesdeLaPrimera);
document.getElementById("f-estado").addEventListener("change", recargarDesdeLaPrimera);

cargarUsuarios();
