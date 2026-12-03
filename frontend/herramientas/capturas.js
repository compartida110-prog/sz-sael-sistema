// Genera capturas de todas las pantallas (1440 px y 390 px) iniciando sesion por la interfaz.
// Requiere la API y el frontend encendidos. La clave se lee de variables de entorno (no se guarda).
//   $env:CAPTURAS_USUARIO="admin_prueba"; $env:CAPTURAS_CLAVE="<clave>"; npm run capturas
// Opcionales: FRONT_URL (http://localhost:5500), CAPTURAS_DIR (carpeta de salida), NAVEGADOR (msedge | chrome | chromium)
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require("playwright");

const FRONT = process.env.FRONT_URL || "http://localhost:5500";
const SALIDA = process.env.CAPTURAS_DIR || path.join(__dirname, "..", "capturas");
const USUARIO = process.env.CAPTURAS_USUARIO;
const CLAVE = process.env.CAPTURAS_CLAVE;
const TAMANOS = [
  { nombre: "1440", width: 1440, height: 900 },
  { nombre: "390", width: 390, height: 844 },
];
const PAGINAS = [
  ["dashboard", "pages/dashboard.html"],
  ["clientes", "pages/clientes.html"],
  ["documentos", "pages/documentos.html"],
  ["vencimientos", "pages/vencimientos.html"],
  ["cronograma", "pages/cronograma.html"],
  ["reportes", "pages/reportes.html"],
  ["usuarios", "pages/usuarios.html"],
  ["bitacora", "pages/bitacora.html"],
  ["cuenta", "pages/cuenta.html"],
];

async function abrirNavegador() {
  const canal = process.env.NAVEGADOR || "msedge";
  try {
    return await chromium.launch({ channel: canal === "chromium" ? undefined : canal });
  } catch (e) {
    console.error(`No se pudo abrir ${canal}: ${e.message.split("\n")[0]}`);
    process.exit(2);
  }
}

(async () => {
  if (!USUARIO || !CLAVE) {
    console.error("Defina CAPTURAS_USUARIO y CAPTURAS_CLAVE.");
    process.exit(2);
  }
  fs.mkdirSync(SALIDA, { recursive: true });
  const navegador = await abrirNavegador();
  for (const t of TAMANOS) {
    const contexto = await navegador.newContext({ viewport: { width: t.width, height: t.height } });
    const pagina = await contexto.newPage();
    await pagina.goto(`${FRONT}/index.html`);
    await pagina.screenshot({ path: path.join(SALIDA, `login-${t.nombre}.png`), fullPage: true });
    await pagina.fill("#usuario", USUARIO);
    await pagina.fill("#password", CLAVE);
    await pagina.click("#btn-login");
    await pagina.waitForURL("**/dashboard.html");
    for (const [nombre, ruta] of PAGINAS) {
      await pagina.goto(`${FRONT}/${ruta}`);
      await pagina.waitForLoadState("networkidle");
      await pagina.waitForTimeout(300); // deja asentar tipografias y filas
      await pagina.screenshot({ path: path.join(SALIDA, `${nombre}-${t.nombre}.png`), fullPage: true });
      console.log(`captura ${nombre}-${t.nombre}.png`);
    }
    // Vistas Semana y Mes del calendario y ficha del primer cliente
    await pagina.goto(`${FRONT}/pages/vencimientos.html`);
    await pagina.waitForLoadState("networkidle");
    for (const vista of ["semana", "mes"]) {
      await pagina.click(`[data-vista="${vista}"]`);
      await pagina.waitForTimeout(300);
      await pagina.screenshot({ path: path.join(SALIDA, `calendario-${vista}-${t.nombre}.png`), fullPage: true });
      console.log(`captura calendario-${vista}-${t.nombre}.png`);
    }
    const idCliente = await pagina.evaluate(async () => (await apiFetch("/clientes"))[0].id_cliente);
    await pagina.goto(`${FRONT}/pages/cliente.html?id=${idCliente}`);
    await pagina.waitForSelector("#lista-ficha:not([hidden])");
    await pagina.waitForLoadState("networkidle");
    await pagina.waitForTimeout(300);
    await pagina.screenshot({ path: path.join(SALIDA, `ficha-${t.nombre}.png`), fullPage: true });
    console.log(`captura ficha-${t.nombre}.png`);
    await contexto.close();
  }
  await navegador.close();
})();
