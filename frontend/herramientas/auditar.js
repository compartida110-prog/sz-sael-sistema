// Auditoria automatica con Playwright + axe-core: accesibilidad (WCAG 2.1 A/AA), consola del navegador,
// violaciones de CSP y peticiones a hosts externos, en cada pantalla (escritorio y movil) y con los modales abiertos.
// Falla (codigo 1) si hay violaciones serias/criticas de axe, errores de consola o peticiones externas.
//   $env:AUDIT_USUARIO="admin_prueba"; $env:AUDIT_CLAVE="<clave>"; npm run auditar
// Opcionales: FRONT_URL (http://localhost:5500), NAVEGADOR (msedge | chrome | chromium)
const { chromium } = require("playwright");
const AxeBuilder = require("@axe-core/playwright").default;

const FRONT = process.env.FRONT_URL || "http://localhost:5500";
const USUARIO = process.env.AUDIT_USUARIO;
const CLAVE = process.env.AUDIT_CLAVE;
const HOSTS_PERMITIDOS = new Set([new URL(FRONT).host, "localhost:4000"]);
const PAGINAS = [
  "pages/dashboard.html",
  "pages/clientes.html",
  "pages/documentos.html",
  "pages/vencimientos.html",
  "pages/cronograma.html",
  "pages/reportes.html",
  "pages/usuarios.html",
  "pages/bitacora.html",
  "pages/cuenta.html",
];
// [pagina, boton que abre un modal]
const MODALES = [
  ["pages/clientes.html", "#btn-nuevo-cliente"],
  ["pages/documentos.html", null], // requiere elegir cliente y expediente primero (se hace en el codigo)
  ["pages/vencimientos.html", "#btn-nuevo-vencimiento"],
  ["pages/cronograma.html", "#btn-cargar"],
  ["pages/usuarios.html", "#btn-nuevo-usuario"],
];
const VIEWPORTS = [
  { nombre: "escritorio", width: 1440, height: 900 },
  { nombre: "movil", width: 390, height: 844 },
];

let problemas = 0;
const resumen = [];

function observarPagina(pagina) {
  const hallazgos = [];
  pagina.on("console", (m) => {
    if (pagina.ignorarConsola) return; // la visita a una ruta inexistente (prueba de la pagina 404) genera su propio error 404
    if (["error", "warning"].includes(m.type())) hallazgos.push(`consola ${m.type()}: ${m.text()}`);
  });
  pagina.on("pageerror", (e) => hallazgos.push(`error de pagina: ${e.message}`));
  pagina.on("request", (r) => {
    const u = new URL(r.url());
    if (u.protocol.startsWith("http") && !HOSTS_PERMITIDOS.has(u.host)) hallazgos.push(`peticion externa: ${r.url()}`);
  });
  return hallazgos;
}

async function auditarAxe(pagina, etiqueta, extra = {}) {
  const r = await new AxeBuilder({ page: pagina })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  const graves = r.violations.filter((v) => ["serious", "critical"].includes(v.impact));
  const otras = r.violations.filter((v) => !["serious", "critical"].includes(v.impact));
  resumen.push({ pantalla: etiqueta, serias_criticas: graves.length, menores: otras.length, reglas_ok: r.passes.length, ...extra });
  for (const v of graves) {
    problemas++;
    console.log(`  [${v.impact}] ${etiqueta}: ${v.id} - ${v.help}`);
    v.nodes.slice(0, 3).forEach((n) => console.log(`      ${n.target.join(" ")}  ${n.failureSummary.split("\n")[1] || ""}`));
  }
  for (const v of otras) console.log(`  [${v.impact}] (menor) ${etiqueta}: ${v.id} - ${v.help} (${v.nodes.length})`);
}

(async () => {
  if (!USUARIO || !CLAVE) {
    console.error("Defina AUDIT_USUARIO y AUDIT_CLAVE.");
    process.exit(2);
  }
  const canal = process.env.NAVEGADOR || "msedge";
  const navegador = await chromium.launch({ channel: canal === "chromium" ? undefined : canal });

  for (const vp of VIEWPORTS) {
    const contexto = await navegador.newContext({ viewport: { width: vp.width, height: vp.height } });
    const pagina = await contexto.newPage();
    const hallazgos = observarPagina(pagina);

    // Acceso (sin sesion)
    await pagina.goto(`${FRONT}/index.html`);
    await pagina.waitForLoadState("networkidle");
    await auditarAxe(pagina, `acceso (${vp.nombre})`);
    pagina.ignorarConsola = true;
    await pagina.goto(`${FRONT}/ruta-que-no-existe`);
    await auditarAxe(pagina, `404 (${vp.nombre})`);
    pagina.ignorarConsola = false;

    await pagina.goto(`${FRONT}/index.html`);
    await pagina.fill("#usuario", USUARIO);
    await pagina.fill("#password", CLAVE);
    await pagina.click("#btn-login");
    await pagina.waitForURL("**/dashboard.html");

    for (const ruta of PAGINAS) {
      await pagina.goto(`${FRONT}/${ruta}`);
      await pagina.waitForLoadState("networkidle");
      await pagina.waitForTimeout(250);
      await auditarAxe(pagina, `${ruta.replace("pages/", "").replace(".html", "")} (${vp.nombre})`);
    }

    // Vistas Semana y Mes del calendario (con el dia de hoy elegido) y la ficha de un cliente
    await pagina.goto(`${FRONT}/pages/vencimientos.html`);
    await pagina.waitForLoadState("networkidle");
    for (const vista of ["semana", "mes"]) {
      await pagina.click(`[data-vista="${vista}"]`);
      await pagina.waitForTimeout(250);
      await auditarAxe(pagina, `calendario ${vista} (${vp.nombre})`);
    }
    const idCliente = await pagina.evaluate(async () => (await apiFetch("/clientes"))[0].id_cliente);
    await pagina.goto(`${FRONT}/pages/cliente.html?id=${idCliente}`);
    await pagina.waitForSelector("#lista-ficha:not([hidden])");
    await pagina.waitForLoadState("networkidle");
    await pagina.waitForTimeout(250);
    await auditarAxe(pagina, `ficha del cliente (${vp.nombre})`);

    // Mi cuenta con la contrasena provisional pendiente: el aviso y el menu reducido (solo se simula la marca en el navegador)
    await pagina.goto(`${FRONT}/pages/cuenta.html`);
    await pagina.evaluate(() => marcarCambioDePassword(true));
    await pagina.reload();
    await pagina.waitForSelector("#aviso-clave-inicial:not([hidden])");
    await auditarAxe(pagina, `mi cuenta con clave provisional (${vp.nombre})`);
    await pagina.evaluate(() => marcarCambioDePassword(false));

    // Control de paginas: la base de pruebas tiene pocas filas, asi que se sirve una respuesta paginada de ejemplo (60 filas)
    // para auditar el paginador dibujado y su uso con el teclado.
    await pagina.route(/\/api\/(clientes|vencimientos)\?.*pagina=/, async (ruta) => {
      const url = new URL(ruta.request().url());
      const esClientes = url.pathname.endsWith("/clientes");
      const limite = Number(url.searchParams.get("limite") || 25);
      const numero = Number(url.searchParams.get("pagina") || 1);
      const filas = Array.from({ length: 60 }, (_, i) =>
        esClientes
          ? {
              id_cliente: i + 1,
              tipo_cliente: "Natural",
              razon_social_nombres: `Cliente de ejemplo ${i + 1}`,
              numero_documento: String(70000000 + i),
              estado: "Activo",
            }
          : {
              id_vencimiento: i + 1,
              id_cliente: i + 1,
              razon_social_nombres: `Cliente de ejemplo ${i + 1}`,
              tipo_obligacion: "IGV",
              fecha_vencimiento: `2027-0${(i % 9) + 1}-15`,
              estado: "Pendiente",
            },
      );
      await ruta.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "Access-Control-Allow-Origin": FRONT },
        body: JSON.stringify({
          datos: filas.slice((numero - 1) * limite, numero * limite),
          total: 60,
          pagina: numero,
          limite,
          paginas: Math.ceil(60 / limite),
        }),
      });
    });
    for (const [ruta, id] of [
      ["pages/clientes.html", "paginador-clientes"],
      ["pages/vencimientos.html", "paginador-vencimientos"],
    ]) {
      await pagina.goto(`${FRONT}/${ruta}`);
      await pagina.waitForSelector(`#${id}:not([hidden])`);
      await auditarAxe(pagina, `${ruta.replace("pages/", "").replace(".html", "")} con paginador (${vp.nombre})`);
      await pagina.focus(`#${id} [data-paginador="siguiente"]`);
      await pagina.keyboard.press("Enter");
      await pagina.waitForFunction((i) => /Página 2 de 3/.test(document.getElementById(i + "-limite-pagina").textContent), id);
      await auditarAxe(pagina, `${ruta.replace("pages/", "").replace(".html", "")} pagina 2 (${vp.nombre})`);
    }
    await pagina.unroute(/\/api\/(clientes|vencimientos)\?.*pagina=/);

    // Modales abiertos
    for (const [ruta, boton] of MODALES) {
      await pagina.goto(`${FRONT}/${ruta}`);
      await pagina.waitForLoadState("networkidle");
      if (boton) {
        await pagina.click(boton);
      } else {
        // el primer cliente de la lista puede no tener expedientes: se prueba con cada uno hasta encontrar uno que si
        const opciones = await pagina.locator("#select-cliente option").count();
        for (let i = 1; i < opciones; i++) {
          await pagina.selectOption("#select-cliente", { index: i });
          const hay = await pagina
            .waitForSelector("#tabla-expedientes tbody tr", { timeout: 2000 })
            .then(() => true)
            .catch(() => false);
          if (hay) break;
        }
        await pagina.waitForSelector("#tabla-expedientes tbody tr");
        await pagina.click("#tabla-expedientes tbody tr .enlace-fila");
        await pagina.waitForSelector("#tabla-documentos tbody tr, #estado-documentos:not([hidden])");
        await pagina.click("#btn-nuevo-documento");
      }
      await pagina.waitForTimeout(350);
      await auditarAxe(pagina, `modal de ${ruta.replace("pages/", "").replace(".html", "")} (${vp.nombre})`);
      await pagina.keyboard.press("Escape");
    }

    // Cuadro "Marcar como cumplido" (necesita algun vencimiento abierto en la lista)
    await pagina.goto(`${FRONT}/pages/vencimientos.html`);
    await pagina.waitForLoadState("networkidle");
    const marcar = pagina.getByRole("button", { name: "Marcar cumplido" }).first();
    if ((await marcar.count()) > 0) {
      await marcar.click();
      await pagina.waitForSelector("#dialogo-fecha.open");
      await pagina.waitForTimeout(350);
      await auditarAxe(pagina, `modal de fecha de cumplimiento (${vp.nombre})`);
      await pagina.keyboard.press("Escape");
    } else {
      console.log(`Aviso: sin vencimientos abiertos, no se audito el cuadro de fecha de cumplimiento (${vp.nombre}).`);
    }

    // Menu movil abierto
    if (vp.nombre === "movil") {
      await pagina.goto(`${FRONT}/pages/dashboard.html`);
      await pagina.waitForLoadState("networkidle");
      await pagina.click("#btn-menu");
      await pagina.waitForTimeout(350);
      await auditarAxe(pagina, "menu movil abierto");
    }

    const unicos = [...new Set(hallazgos)];
    if (unicos.length) {
      problemas += unicos.length;
      console.log(`\nConsola / red (${vp.nombre}):`);
      unicos.forEach((h) => console.log(`  ${h}`));
    }
    await contexto.close();
  }
  await navegador.close();

  console.log("");
  console.table(resumen);
  console.log(
    problemas === 0
      ? "AUDITORIA OK: 0 violaciones serias/criticas, consola limpia, sin peticiones externas."
      : `AUDITORIA CON ${problemas} PROBLEMA(S).`,
  );
  process.exit(problemas === 0 ? 0 : 1);
})();
