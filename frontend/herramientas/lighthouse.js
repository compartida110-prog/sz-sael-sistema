// Lighthouse (accesibilidad, buenas practicas, SEO) sobre cada pantalla, con sesion iniciada.
// Usa Microsoft Edge (o el navegador de CHROME_PATH): no descarga ningun navegador.
// Umbrales: accesibilidad >= 95 y buenas practicas >= 90. Falla (codigo 1) si alguno no se cumple.
//   $env:AUDIT_USUARIO="admin_prueba"; $env:AUDIT_CLAVE="<clave>"; npm run lighthouse
// Opcionales: FRONT_URL (http://localhost:5500), CHROME_PATH, LH_DIR (carpeta donde guardar los informes .json)
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const FRONT = process.env.FRONT_URL || "http://localhost:5500";
const USUARIO = process.env.AUDIT_USUARIO;
const CLAVE = process.env.AUDIT_CLAVE;
const MIN_ACCESIBILIDAD = 95;
const MIN_BUENAS_PRACTICAS = 90;
const PAGINAS = [
  "index.html",
  "pages/dashboard.html",
  "pages/clientes.html",
  "pages/documentos.html",
  "pages/vencimientos.html",
  "pages/cronograma.html",
  "pages/reportes.html",
  "pages/usuarios.html",
  "pages/bitacora.html",
  "pages/cuenta.html",
  "pages/cliente.html", // la ficha: se le agrega ?id= del primer cliente al iniciar sesion
];

function rutaDelNavegador() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const candidatos = [
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
  ];
  return candidatos.find((c) => fs.existsSync(c));
}

(async () => {
  if (!USUARIO || !CLAVE) {
    console.error("Defina AUDIT_USUARIO y AUDIT_CLAVE.");
    process.exit(2);
  }
  const { default: lighthouse } = await import("lighthouse");
  const chromeLauncher = require("chrome-launcher");
  const chrome = await chromeLauncher.launch({
    port: Number(process.env.LH_PUERTO || 9333),
    chromePath: rutaDelNavegador(),
    chromeFlags: ["--headless=new", "--disable-gpu"],
  });
  const resultados = [];
  let fallos = 0;
  try {
    // Se inicia sesion una vez (el token queda en localStorage del mismo perfil que usa Lighthouse)
    const navegador = await chromium.connectOverCDP(`http://127.0.0.1:${chrome.port}`);
    const contexto = navegador.contexts()[0] || (await navegador.newContext());
    const pagina = await contexto.newPage();
    await pagina.goto(`${FRONT}/index.html`);
    await pagina.fill("#usuario", USUARIO);
    await pagina.fill("#password", CLAVE);
    await pagina.click("#btn-login");
    await pagina.waitForURL("**/dashboard.html");
    const idCliente = await pagina.evaluate(async () => (await apiFetch("/clientes"))[0].id_cliente);
    await pagina.close();

    for (const ruta of PAGINAS) {
      // index.html se mide sin sesion: con sesion tambien funciona, pero asi es como la ve quien llega por primera vez
      const url = `${FRONT}/${ruta}${ruta === "pages/cliente.html" ? `?id=${idCliente}` : ""}`;
      for (const [nombre, formFactor] of [
        ["escritorio", "desktop"],
        ["movil", "mobile"],
      ]) {
        const flags = {
          port: chrome.port,
          output: "json",
          logLevel: "error",
          onlyCategories: ["accessibility", "best-practices", "seo"],
          disableStorageReset: true,
        };
        const config =
          formFactor === "desktop"
            ? {
                extends: "lighthouse:default",
                settings: {
                  formFactor: "desktop",
                  screenEmulation: { mobile: false, width: 1350, height: 940, deviceScaleFactor: 1, disabled: false },
                  throttlingMethod: "provided",
                },
              }
            : { extends: "lighthouse:default", settings: { throttlingMethod: "provided" } };
        const r = await lighthouse(url, flags, config);
        const c = r.lhr.categories;
        const fila = {
          pantalla: `${ruta} (${nombre})`,
          accesibilidad: Math.round(c.accessibility.score * 100),
          buenas_practicas: Math.round(c["best-practices"].score * 100),
          seo: Math.round(c.seo.score * 100),
        };
        resultados.push(fila);
        if (fila.accesibilidad < MIN_ACCESIBILIDAD || fila.buenas_practicas < MIN_BUENAS_PRACTICAS) {
          fallos++;
          for (const cat of [c.accessibility, c["best-practices"]]) {
            for (const ref of cat.auditRefs) {
              const a = r.lhr.audits[ref.id];
              if (a.score !== null && a.score < 1 && a.scoreDisplayMode !== "notApplicable" && a.scoreDisplayMode !== "informative")
                console.log(`  ${fila.pantalla}: ${a.id} - ${a.title}`);
            }
          }
        }
        if (process.env.LH_DIR) {
          fs.mkdirSync(process.env.LH_DIR, { recursive: true });
          fs.writeFileSync(path.join(process.env.LH_DIR, `${ruta.replace(/[\/]/g, "_")}.${nombre}.json`), r.report);
        }
      }
    }
    await navegador.close().catch(() => {});
  } finally {
    await chrome.kill();
  }
  console.table(resultados);
  console.log(
    fallos === 0
      ? `LIGHTHOUSE OK: accesibilidad >= ${MIN_ACCESIBILIDAD} y buenas practicas >= ${MIN_BUENAS_PRACTICAS} en todas las pantallas.`
      : `LIGHTHOUSE CON ${fallos} PANTALLA(S) BAJO EL UMBRAL.`,
  );
  process.exit(fallos === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
