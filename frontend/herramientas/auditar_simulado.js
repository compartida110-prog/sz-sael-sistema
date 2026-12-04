// Auditoria axe de las pantallas que dependen de datos que la base de pruebas casi nunca tiene (sesiones abiertas, paginadores de la
// ficha y de Documentos, lista con Descargar, recuperar contrasena), con la API SIMULADA en el navegador: no hace falta usuario,
// clave ni base de datos. Complementa a auditar.js (que usa la API real). Falla (codigo 1) si hay violaciones o errores de consola.
//   npm start (en otra terminal)   y luego   npm run auditar:simulado
// Opcionales: FRONT_URL (http://localhost:5500), NAVEGADOR (msedge | chrome | chromium)
const { chromium } = require("playwright");
const AxeBuilder = require("@axe-core/playwright").default;
const FRONT = process.env.FRONT_URL || "http://localhost:5500";

const USUARIO = { id_usuario: 1, usuario: "demo", rol: "Administrador", nombre_completo: "Demo Admin", correo: "demo@estudio.pe" };
const cliente = {
  id_cliente: 1,
  tipo_cliente: "Juridica",
  razon_social_nombres: "Andinas SAC",
  numero_documento: "20123456789",
  telefono: "900111222",
  correo: "a@b.pe",
  direccion: "Av. Uno 123",
  estado: "Activo",
  fecha_registro: "2026-01-10",
};
const pag = (filas, total, pagina, limite) => ({ datos: filas, total, pagina, limite, paginas: Math.ceil(total / limite) });

function responder(url, metodo) {
  const p = url.pathname.replace(/^\/api/, "");
  const q = url.searchParams;
  const pagina = Number(q.get("pagina") || 1);
  const limite = Number(q.get("limite") || 25);
  if (p === "/auth/opciones") return { correo: true };
  if (p === "/auth/sesiones")
    return [
      {
        id_sesion: "a",
        actual: true,
        equipo: "Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537",
        ip: "127.0.0.1",
        creada_en: "2026-12-01 09:00:00",
        ultima_actividad: "2026-12-04 10:00:00",
      },
      {
        id_sesion: "b",
        actual: false,
        equipo: "Mozilla/5.0 (iPhone; CPU iPhone OS 17) Safari/604",
        ip: "10.0.0.8",
        creada_en: "2026-11-30 08:00:00",
        ultima_actividad: "2026-12-03 18:00:00",
      },
    ];
  if (p === "/auth/yo") return USUARIO;
  if (p === "/clientes/1") return cliente;
  if (p === "/clientes") return q.get("pagina") ? pag([cliente], 1, 1, limite) : [cliente];
  if (p === "/clientes/1/expedientes")
    return q.get("pagina") || q.get("limite")
      ? pag(
          Array.from({ length: Math.min(limite, 60 - (pagina - 1) * limite) }, (_, i) => ({
            id_expediente: i + 1,
            id_cliente: 1,
            nombre: `Expediente ${i + 1}`,
            descripcion: "Declaraciones",
            fecha_creacion: "2026-02-01",
            total_documentos: 2,
          })),
          60,
          pagina,
          limite,
        )
      : [
          {
            id_expediente: 1,
            id_cliente: 1,
            nombre: "Expediente 1",
            descripcion: "Declaraciones",
            fecha_creacion: "2026-02-01",
            total_documentos: 2,
          },
        ];
  if (p === "/clientes/1/documentos")
    return pag(
      Array.from({ length: Math.min(limite, 60 - (pagina - 1) * limite) }, (_, i) => ({
        id_documento: i + 1,
        id_expediente: 1,
        nombre_archivo: `doc${i + 1}.pdf`,
        tipo_documento: "Declaracion",
        fecha_subida: "2026-03-01",
        tamano_bytes: i % 2 ? 2048 : null,
        expediente: "Expediente 1",
      })),
      60,
      pagina,
      limite,
    );
  if (p === "/expedientes/1/documentos")
    return [
      {
        id_documento: 1,
        id_expediente: 1,
        nombre_archivo: "doc1.pdf",
        tipo_documento: "Declaracion",
        fecha_subida: "2026-03-01",
        tamano_bytes: 2048,
      },
    ];
  if (p === "/vencimientos/resumen") return { total: 0, pendientes: 0, vencidos: 0, cumplidos: 0, proximos: 0 };
  if (p === "/vencimientos") return q.get("pagina") ? pag([], 0, 1, limite) : [];
  if (p === "/cronograma")
    return [
      { id_cronograma: 1, obligacion: "IGV", periodo: "2026-12", ultimo_digito: 9, fecha_vencimiento: "2027-01-19", aplica_a: "Juridica" },
      { id_cronograma: 2, obligacion: "IGV", periodo: "2026-12", ultimo_digito: 9, fecha_vencimiento: "2027-01-20", aplica_a: "Natural" },
    ];
  return [];
}

const hallazgos = [];
const resumen = [];
async function axe(pagina, etiqueta) {
  const r = await new AxeBuilder({ page: pagina })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  resumen.push({ pantalla: etiqueta, violaciones: r.violations.length, reglas_ok: r.passes.length });
  for (const v of r.violations) {
    console.log(`  [${v.impact}] ${etiqueta}: ${v.id} - ${v.help}`);
    v.nodes.slice(0, 3).forEach((n) => console.log(`      ${n.target.join(" ")}  ${(n.failureSummary || "").split("\n")[1] || ""}`));
  }
}

(async () => {
  const navegador = await chromium.launch({
    channel: (process.env.NAVEGADOR || "msedge") === "chromium" ? undefined : process.env.NAVEGADOR || "msedge",
  });
  for (const vp of [
    { n: "escritorio", w: 1440, h: 900 },
    { n: "movil", w: 390, h: 844 },
  ]) {
    const ctx = await navegador.newContext({ viewport: { width: vp.w, height: vp.h } });
    await ctx.route("http://localhost:4000/**", async (ruta) => {
      const req = ruta.request();
      const cors = {
        "Access-Control-Allow-Origin": FRONT,
        "Access-Control-Allow-Credentials": "true",
        "Access-Control-Allow-Headers": "content-type,x-cliente,authorization",
        "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
      };
      if (req.method() === "OPTIONS") return ruta.fulfill({ status: 204, headers: cors });
      const cuerpo = responder(new URL(req.url()), req.method());
      await ruta.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(cuerpo) });
    });
    const pagina = await ctx.newPage();
    pagina.on("console", (m) => {
      if (["error", "warning"].includes(m.type())) hallazgos.push(`${vp.n} consola ${m.type()}: ${m.text()}`);
    });
    pagina.on("pageerror", (e) => hallazgos.push(`${vp.n} error de pagina: ${e.message}`));

    // recuperar.html (publica): paso pedir, paso elegir y paso sin correo
    await pagina.goto(`${FRONT}/pages/recuperar.html`);
    await pagina.waitForSelector("#paso-pedir:not([hidden])");
    await axe(pagina, `recuperar: pedir enlace (${vp.n})`);
    await pagina.fill("#correo", "no-es-correo");
    await pagina.click("#btn-pedir");
    await pagina.waitForFunction(() => document.getElementById("error-pedir").textContent.length > 0);
    await axe(pagina, `recuperar: error de correo (${vp.n})`);
    await pagina.goto("about:blank");
    await pagina.goto(`${FRONT}/pages/recuperar.html#codigo=${"a".repeat(64)}`);
    await pagina.waitForSelector("#paso-elegir:not([hidden])");
    await axe(pagina, `recuperar: elegir contrasena (${vp.n})`);

    // sesion simulada para las demas
    await pagina.goto(`${FRONT}/index.html`);
    await pagina.evaluate((u) => {
      localStorage.setItem("sz_usuario", JSON.stringify(u));
      localStorage.setItem("sz_ventana", JSON.stringify({ emitido: Date.now(), expira: Date.now() + 3600000 }));
    }, USUARIO);

    const ir = async (ruta, espera) => {
      await pagina.goto(`${FRONT}/${ruta}`);
      if (espera) await pagina.waitForSelector(espera);
      await pagina.waitForLoadState("networkidle");
      await pagina.waitForTimeout(250);
    };

    await ir("pages/cuenta.html", "#sesiones-items li");
    await axe(pagina, `mi cuenta con sesiones (${vp.n})`);
    await pagina.click("#btn-cerrar-otras");
    await pagina.waitForSelector(".modal.open, dialog[open], [role=dialog]:not([hidden])", { timeout: 3000 }).catch(() => {});
    await pagina.waitForTimeout(350);
    await axe(pagina, `mi cuenta: confirmar cerrar otras sesiones (${vp.n})`);
    await pagina.keyboard.press("Escape");

    await ir("pages/cliente.html?id=1", "#lista-ficha:not([hidden])");
    await axe(pagina, `ficha con paginadores (${vp.n})`);
    const sig = pagina.locator("[data-paginador=siguiente]:visible").first();
    if (await sig.count()) {
      await sig.focus();
      await pagina.keyboard.press("Enter");
      await pagina.waitForTimeout(400);
      await axe(pagina, `ficha pagina 2 (${vp.n})`);
    }

    await ir("pages/documentos.html", "#select-cliente");
    await axe(pagina, `documentos (${vp.n})`);
    await pagina.selectOption("#select-cliente", { index: 1 });
    await pagina.waitForSelector("#tabla-expedientes tbody tr");
    await axe(pagina, `documentos: expedientes con paginador (${vp.n})`);
    await pagina.click("#tabla-expedientes tbody tr .enlace-fila");
    await pagina.waitForSelector("#tabla-documentos tbody tr");
    await axe(pagina, `documentos: lista con Descargar (${vp.n})`);
    await pagina.click("#btn-nuevo-documento");
    await pagina.waitForTimeout(350);
    await axe(pagina, `documentos: modal con archivo (${vp.n})`);
    await pagina.keyboard.press("Escape");

    await ir("pages/cronograma.html", "#btn-cargar");
    await axe(pagina, `cronograma (${vp.n})`);
    await pagina.click("#btn-cargar");
    await pagina.waitForTimeout(350);
    await axe(pagina, `cronograma: modal "Se aplica a" (${vp.n})`);
    await ctx.close();
  }
  await navegador.close();
  console.table(resumen);
  const unicos = [...new Set(hallazgos)];
  if (unicos.length) {
    console.log("\nConsola:");
    unicos.forEach((h) => console.log("  " + h));
  }
  const total = resumen.reduce((s, r) => s + r.violaciones, 0);
  const bien = total === 0 && !unicos.length;
  console.log(bien ? "OK: 0 violaciones, consola limpia" : `CON HALLAZGOS: ${total} violaciones, ${unicos.length} de consola`);
  process.exit(bien ? 0 : 1);
})();
