// Estructura segura: base para una CSP estricta (sin scripts, manejadores ni estilos en linea) y escape de datos.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { abrirPagina, esperarHasta } = require("./helpers");

const RAIZ = path.join(__dirname, "..");
const PAGINAS = [
  "index.html",
  "404.html",
  ...fs
    .readdirSync(path.join(RAIZ, "pages"))
    .filter((f) => f.endsWith(".html"))
    .map((f) => `pages/${f}`),
];

for (const archivo of PAGINAS) {
  const html = fs.readFileSync(path.join(RAIZ, archivo), "utf8");

  test(`${archivo}: CSP restrictiva, sin scripts ni estilos en linea y sin manejadores onclick`, () => {
    const csp = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/);
    assert.ok(csp, "falta la meta Content-Security-Policy");
    const directivas = Object.fromEntries(
      csp[1]
        .split(";")
        .map((d) => d.trim().split(/\s+/))
        .map(([k, ...v]) => [k, v.join(" ")]),
    );
    assert.equal(directivas["default-src"], "'self'");
    assert.equal(directivas["script-src"], "'self'", "script-src solo 'self' (nada de 'unsafe-inline')");
    assert.equal(directivas["style-src"], "'self'", "style-src solo 'self' (nada de 'unsafe-inline')");
    assert.equal(directivas["object-src"], "'none'");
    assert.doesNotMatch(csp[1], /unsafe-inline|unsafe-eval|\*/);

    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
    for (const [, atributos, cuerpo] of scripts) {
      assert.match(atributos, /\bsrc="[^"]+"/, "todo <script> debe ser un archivo externo");
      assert.equal(cuerpo.trim(), "", "no debe haber codigo dentro de <script>");
    }
    assert.doesNotMatch(html, /<style\b/i, "sin bloques <style>");
    assert.doesNotMatch(html, /\sstyle="/i, "sin atributos style");
    assert.doesNotMatch(html, /\son[a-z]+="/i, "sin manejadores onclick/oninput/... en linea");
    assert.doesNotMatch(html, /https?:\/\/(?!localhost)/i.source ? /(?:src|href)="https?:\/\//i : /x/, "sin recursos externos (CDN)");
  });

  test(`${archivo}: lang, viewport, titulo y favicon`, () => {
    assert.match(html, /<html lang="es">/);
    assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
    assert.match(html, /<title>[^<]+<\/title>/);
    assert.match(html, /<link rel="icon" type="image\/svg\+xml" href="[^"]*favicon\.svg">/);
  });
}

test("barra superior: el nombre del usuario se escapa (no se interpreta como HTML)", async () => {
  const usuario = { id_usuario: 1, nombres_apellidos: `<img src=x onerror="alert(1)"> Ana`, usuario: "ana", rol: `Contador<script>` };
  const p = await abrirPagina("pages/dashboard.html", { rol: "Contador", usuario, rutas: { "GET /vencimientos": [], "GET /alertas": [] } });
  await esperarHasta(() => p.document.querySelector("#topbar .usuario strong"));
  const topbar = p.document.getElementById("topbar");
  assert.equal(topbar.querySelector("img"), null);
  assert.equal(topbar.querySelector("script"), null);
  assert.equal(topbar.querySelector(".usuario strong").textContent, usuario.nombres_apellidos);
  assert.equal(p.document.getElementById("sidebar").querySelector("img"), null);
});

test("las tablas usan delegacion de eventos: los botones llevan data-accion y data-id, no onclick", async () => {
  const clientes = [
    { id_cliente: 5, tipo_cliente: "Natural", razon_social_nombres: "Ana", numero_documento: "75490717", estado: "Activo" },
  ];
  const p = await abrirPagina("pages/clientes.html", { rol: "Administrador", rutas: { "GET /clientes": clientes } });
  await esperarHasta(() => p.document.querySelector("#tabla-clientes tbody tr"));
  const botones = [...p.document.querySelectorAll("#tabla-clientes tbody button")];
  assert.deepEqual(
    botones.map((b) => [b.dataset.accion, b.dataset.id]),
    [
      ["editar", "5"],
      ["baja", "5"],
    ],
  );
  assert.ok(botones.every((b) => !b.hasAttribute("onclick")));
});
