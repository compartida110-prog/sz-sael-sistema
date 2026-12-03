// Prueba de humo: recorre la API ya levantada (npm start) con peticiones reales y dice OK / FALLO en cada paso.
//
// USAR SOLO CONTRA UNA BASE DE PRUEBA: crea un cliente, un vencimiento y una alerta de mentira
// (y al final da de baja al cliente). No borra filas.
//
// Uso (PowerShell):
//   $env:SMOKE_USUARIO = "admin"; $env:SMOKE_PASSWORD = "<clave>"; npm run prueba-humo
// Uso (bash):
//   SMOKE_USUARIO=admin SMOKE_PASSWORD='<clave>' npm run prueba-humo
// Opcional: API_URL (por defecto http://localhost:4000/api). El usuario debe tener rol Administrador.
// La clave se lee de la variable de entorno: no se escribe en ningun archivo ni se imprime.
const API_URL = (process.env.API_URL || "http://localhost:4000/api").replace(/\/$/, "");
const USUARIO = process.env.SMOKE_USUARIO;
const PASSWORD = process.env.SMOKE_PASSWORD;

let fallos = 0;
let token = null;

function resultado(ok, descripcion, detalle) {
  if (!ok) fallos++;
  console.log(`${ok ? "OK   " : "FALLO"} ${descripcion}${!ok && detalle ? `  -> ${detalle}` : ""}`);
}

async function llamar(metodo, ruta, { cuerpo, conToken = true, textoCrudo } = {}) {
  const cabeceras = {};
  if (cuerpo !== undefined || textoCrudo !== undefined) cabeceras["Content-Type"] = "application/json";
  if (conToken && token) cabeceras.Authorization = `Bearer ${token}`;
  const r = await fetch(`${API_URL}${ruta}`, {
    method: metodo,
    headers: cabeceras,
    body: textoCrudo !== undefined ? textoCrudo : cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
  });
  let datos = null;
  try { datos = await r.json(); } catch { /* respuesta sin JSON */ }
  return { estado: r.status, datos, cabeceras: r.headers };
}

const esperar = async (descripcion, promesa, estadoEsperado, extra) => {
  const r = await promesa;
  const ok = r.estado === estadoEsperado && (extra ? extra(r) : true);
  resultado(ok, descripcion, `estado ${r.estado}: ${JSON.stringify(r.datos)}`);
  return r;
};

const fechaISO = (diasDesdeHoy) => {
  const f = new Date();
  f.setDate(f.getDate() + diasDesdeHoy);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}-${String(f.getDate()).padStart(2, "0")}`;
};

async function main() {
  if (!USUARIO || !PASSWORD) {
    console.error("Defina SMOKE_USUARIO y SMOKE_PASSWORD (ver el encabezado de scripts/prueba_humo.js).");
    process.exit(2);
  }
  console.log(`Prueba de humo contra ${API_URL}\n`);

  // --- Salud y cabeceras de seguridad ---
  const salud = await esperar("GET /salud responde 200 con la base de datos conectada", llamar("GET", "/salud", { conToken: false }), 200,
    (r) => r.datos && r.datos.estado === "ok" && r.datos.bd === "ok");
  resultado(!salud.cabeceras.get("x-powered-by"), "No se anuncia X-Powered-By");
  resultado(Boolean(salud.cabeceras.get("x-content-type-options")), "Cabeceras de seguridad (helmet) presentes");

  // --- Login ---
  await esperar("Login con clave incorrecta -> 401", llamar("POST", "/auth/login", { cuerpo: { usuario: USUARIO, password: "clave-incorrecta-xyz" }, conToken: false }), 401);
  const malo = await llamar("POST", "/auth/login", { cuerpo: { usuario: "usuario_que_no_existe_zz", password: "clave-incorrecta-xyz" }, conToken: false });
  resultado(malo.estado === 401 && JSON.stringify(malo.datos) === JSON.stringify((await llamar("POST", "/auth/login", { cuerpo: { usuario: USUARIO, password: "otra-incorrecta" }, conToken: false })).datos),
    "Usuario inexistente y clave incorrecta dan la misma respuesta 401");
  const login = await esperar("Login correcto -> 200 con token", llamar("POST", "/auth/login", { cuerpo: { usuario: USUARIO, password: PASSWORD }, conToken: false }), 200,
    (r) => r.datos && typeof r.datos.token === "string");
  if (!login.datos || !login.datos.token) {
    console.log("\nNo se pudo iniciar sesion: se cancela el resto de la prueba.");
    process.exit(1);
  }
  token = login.datos.token;
  resultado(login.datos.usuario && login.datos.usuario.rol === "Administrador", "El usuario de la prueba tiene rol Administrador", `rol: ${login.datos.usuario && login.datos.usuario.rol}`);

  // --- Acceso y validaciones ---
  await esperar("Sin token -> 401", llamar("GET", "/clientes", { conToken: false }), 401);
  await esperar("Token falso -> 401", (async () => { const t = token; token = "token.falso.123"; const r = await llamar("GET", "/clientes"); token = t; return r; })(), 401);
  await esperar("JSON malformado -> 400 (no 500)", llamar("POST", "/clientes", { textoCrudo: "{esto no es json" }), 400);
  await esperar("Id con texto (/clientes/abc) -> 400", llamar("GET", "/clientes/abc"), 400);
  await esperar("Cliente inexistente (/clientes/2000000000) -> 404", llamar("GET", "/clientes/2000000000"), 404);
  await esperar("Cliente con campos de mas largo del permitido -> 400", llamar("POST", "/clientes", { cuerpo: { tipo_cliente: "Natural", razon_social_nombres: "x".repeat(300), numero_documento: "12345678" } }), 400);
  await esperar("Consulta con parametro repetido (?buscar=a&buscar=b) -> 400", llamar("GET", "/clientes?buscar=a&buscar=b"), 400);

  // --- Cliente ---
  const dni = String(10000000 + Math.floor(Math.random() * 89999999));
  const cliente = await esperar("Crear cliente -> 201", llamar("POST", "/clientes", { cuerpo: { tipo_cliente: "Natural", razon_social_nombres: "Cliente de prueba de humo", numero_documento: dni } }), 201,
    (r) => Number.isInteger(r.datos && r.datos.id_cliente));
  if (!cliente.datos || !cliente.datos.id_cliente) { console.log("\nSin cliente no se puede seguir."); process.exit(1); }
  const idCliente = cliente.datos.id_cliente;
  await esperar("Crear el mismo documento otra vez -> 409", llamar("POST", "/clientes", { cuerpo: { tipo_cliente: "Natural", razon_social_nombres: "Repetido", numero_documento: dni } }), 409);
  await esperar("Buscar el cliente por su documento", llamar("GET", `/clientes?buscar=${dni}`), 200, (r) => Array.isArray(r.datos) && r.datos.some((c) => c.id_cliente === idCliente));
  await esperar("Actualizar cliente (telefono) -> 200", llamar("PUT", `/clientes/${idCliente}`, { cuerpo: { telefono: "999888777" } }), 200);
  await esperar("Vaciar el telefono -> 200 y queda null", llamar("PUT", `/clientes/${idCliente}`, { cuerpo: { telefono: "" } }), 200);
  await esperar("El telefono quedo vacio (null)", llamar("GET", `/clientes/${idCliente}`), 200, (r) => r.datos.telefono === null);

  // --- Expediente y documento ---
  const exp = await esperar("Crear expediente -> 201", llamar("POST", `/clientes/${idCliente}/expedientes`, { cuerpo: { nombre: "Expediente de prueba" } }), 201);
  if (exp.datos && exp.datos.id_expediente) {
    await esperar("Registrar documento -> 201", llamar("POST", `/expedientes/${exp.datos.id_expediente}/documentos`, { cuerpo: { nombre_archivo: "prueba.pdf", tipo_documento: "Otro", ruta_archivo: "/prueba/prueba.pdf" } }), 201);
    await esperar("Documento con tipo invalido -> 400", llamar("POST", `/expedientes/${exp.datos.id_expediente}/documentos`, { cuerpo: { nombre_archivo: "x.pdf", tipo_documento: "DDJJ", ruta_archivo: "/x" } }), 400);
    await esperar("Listar documentos del expediente", llamar("GET", `/expedientes/${exp.datos.id_expediente}/documentos`), 200, (r) => r.datos.length === 1);
  }

  // --- Vencidos: el estado se calcula al leer ---
  await esperar("Fecha imposible (2026-02-31) -> 400", llamar("POST", "/vencimientos", { cuerpo: { id_cliente: idCliente, tipo_obligacion: "IGV", fecha_vencimiento: "2026-02-31" } }), 400);
  const atrasado = await esperar("Crear vencimiento con fecha pasada -> 201", llamar("POST", "/vencimientos", { cuerpo: { id_cliente: idCliente, tipo_obligacion: "IGV atrasado", fecha_vencimiento: fechaISO(-10), dias_anticipacion_alerta: 5 } }), 201);
  const proximo = await esperar("Crear vencimiento proximo -> 201", llamar("POST", "/vencimientos", { cuerpo: { id_cliente: idCliente, tipo_obligacion: "Renta proxima", fecha_vencimiento: fechaISO(3), dias_anticipacion_alerta: 5 } }), 201);
  const idAtrasado = atrasado.datos && atrasado.datos.id_vencimiento;
  const idProximo = proximo.datos && proximo.datos.id_vencimiento;

  const lista = await esperar("Listar vencimientos", llamar("GET", "/vencimientos"), 200, (r) => Array.isArray(r.datos));
  const filaAtrasada = lista.datos && lista.datos.find((v) => v.id_vencimiento === idAtrasado);
  resultado(filaAtrasada && filaAtrasada.estado === "Vencido", "El pendiente con fecha pasada se muestra como Vencido", `estado: ${filaAtrasada && filaAtrasada.estado}`);
  const filaProxima = lista.datos && lista.datos.find((v) => v.id_vencimiento === idProximo);
  resultado(filaProxima && filaProxima.estado === "Pendiente", "El pendiente con fecha futura sigue Pendiente", `estado: ${filaProxima && filaProxima.estado}`);

  await esperar("Filtro ?estado=Vencido incluye el atrasado y no el proximo", llamar("GET", "/vencimientos?estado=Vencido"), 200,
    (r) => r.datos.some((v) => v.id_vencimiento === idAtrasado) && !r.datos.some((v) => v.id_vencimiento === idProximo));
  await esperar("Filtro ?estado=Pendiente incluye el proximo y no el atrasado", llamar("GET", "/vencimientos?estado=Pendiente"), 200,
    (r) => r.datos.some((v) => v.id_vencimiento === idProximo) && !r.datos.some((v) => v.id_vencimiento === idAtrasado));
  await esperar("Filtro con estado invalido -> 400", llamar("GET", "/vencimientos?estado=Cancelado"), 400);

  // --- Alertas ---
  const alertas = await esperar("Listar alertas activas", llamar("GET", "/alertas?activas=true"), 200, (r) => Array.isArray(r.datos));
  const alertaAtrasada = alertas.datos && alertas.datos.find((a) => a.id_vencimiento === idAtrasado);
  resultado(alertaAtrasada && alertaAtrasada.estado_vencimiento === "Vencido", "La alerta del atrasado muestra estado_vencimiento Vencido", `estado_vencimiento: ${alertaAtrasada && alertaAtrasada.estado_vencimiento}`);
  if (alertaAtrasada) await esperar("Marcar la alerta como enviada -> 200", llamar("PATCH", `/alertas/${alertaAtrasada.id_alerta}/enviar`), 200);

  // --- Cumplido sale de las alertas activas ---
  await esperar("Marcar el atrasado como Cumplido -> 200", llamar("PATCH", `/vencimientos/${idAtrasado}/estado`, { cuerpo: { estado: "Cumplido" } }), 200);
  await esperar("Estado invalido al cambiar -> 400", llamar("PATCH", `/vencimientos/${idAtrasado}/estado`, { cuerpo: { estado: "Cancelado" } }), 400);
  await esperar("Un Cumplido ya no cuenta como alerta activa", llamar("GET", "/alertas?activas=true"), 200, (r) => !r.datos.some((a) => a.id_vencimiento === idAtrasado));
  await esperar("Un Cumplido se muestra Cumplido", llamar("GET", "/vencimientos?estado=Cumplido"), 200, (r) => r.datos.some((v) => v.id_vencimiento === idAtrasado));

  // --- Limpieza logica ---
  await esperar("Dar de baja al cliente de prueba -> 200", llamar("DELETE", `/clientes/${idCliente}`), 200);

  console.log(`\n${fallos === 0 ? "TODO OK" : `${fallos} FALLO(S)`}`);
  process.exit(fallos === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("\nNo se pudo completar la prueba (¿esta encendida la API?):", err.message);
  process.exit(1);
});
