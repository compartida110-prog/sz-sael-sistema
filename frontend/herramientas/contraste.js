// Verifica el contraste WCAG de los pares texto/fondo del sistema de diseno.
// Lee los colores de css/marca.css y css/tokens.css (no hay valores copiados aqui) y falla (codigo 1)
// si algun par no cumple. Uso:  cd frontend && npm run contraste
const fs = require("node:fs");
const path = require("node:path");

const css = ["marca.css", "tokens.css"]
  .map((f) => fs.readFileSync(path.join(__dirname, "..", "css", f), "utf8"))
  .join("\n");

const vars = {};
for (const [, nombre, valor] of css.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) vars[nombre] = valor.trim();

function resolver(nombre, profundidad = 0) {
  let v = vars[nombre];
  if (v === undefined || profundidad > 8) throw new Error(`Variable no definida: ${nombre}`);
  const ref = v.match(/^var\((--[\w-]+)\)$/);
  return ref ? resolver(ref[1], profundidad + 1) : v;
}

const aRgb = (hex) => {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
};
const lineal = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminancia = (hex) => {
  const [r, g, b] = aRgb(hex).map(lineal);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
function razon(a, b) {
  const [l1, l2] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

// [descripcion, color de texto, fondo, minimo]  (4.5 texto normal; 3 texto grande y componentes de interfaz)
const pares = [
  ["Texto principal sobre fondo", "--color-texto", "--color-fondo", 4.5],
  ["Texto principal sobre superficie", "--color-texto", "--color-superficie", 4.5],
  ["Tinta (titulos) sobre fondo", "--color-tinta", "--color-fondo", 4.5],
  ["Tinta (titulos) sobre superficie", "--color-tinta", "--color-superficie", 4.5],
  ["Texto suave sobre fondo", "--color-texto-suave", "--color-fondo", 4.5],
  ["Texto suave sobre superficie", "--color-texto-suave", "--color-superficie", 4.5],
  ["Texto suave sobre superficie-2", "--color-texto-suave", "--color-superficie-2", 4.5],
  ["Texto sobre boton primario", "--color-sobre-primario", "--color-primario", 4.5],
  ["Texto sobre boton primario (hover)", "--color-sobre-primario", "--color-primario-hover", 4.5],
  ["Texto sobre boton de peligro", "--color-superficie", "--color-error", 4.5],
  ["Texto sobre boton de peligro (hover)", "--color-superficie", "--color-error-hover", 4.5],
  ["Acento texto sobre fondo", "--color-acento-texto", "--color-fondo", 4.5],
  ["Acento texto sobre superficie", "--color-acento-texto", "--color-superficie", 4.5],
  ["Acento texto sobre acento-suave", "--color-acento-texto", "--color-acento-suave", 4.5],
  ["Acento (cursiva de titulos, texto grande) sobre fondo", "--color-acento", "--color-fondo", 3],
  ["Ambar texto sobre ambar-fondo (insignia pendiente)", "--color-ambar-texto", "--color-ambar-fondo", 4.5],
  ["Ambar texto sobre superficie", "--color-ambar-texto", "--color-superficie", 4.5],
  ["Error sobre error-fondo (insignia vencido)", "--color-error", "--color-error-fondo", 4.5],
  ["Error sobre superficie (mensajes de campo)", "--color-error", "--color-superficie", 4.5],
  ["Error sobre fondo", "--color-error", "--color-fondo", 4.5],
  ["Exito sobre exito-fondo (insignia cumplido)", "--color-exito", "--color-exito-fondo", 4.5],
  ["Exito sobre superficie", "--color-exito", "--color-superficie", 4.5],
  ["Texto sobre info-fondo", "--color-texto", "--color-info-fondo", 4.5],
  // Componentes de interfaz y elementos no textuales (>= 3:1)
  ["Borde de campos sobre superficie", "--color-borde-campo", "--color-superficie", 3],
  ["Punto ambar sobre ambar-fondo", "--color-ambar-punto", "--color-ambar-fondo", 3],
  ["Punto ambar sobre superficie", "--color-ambar-punto", "--color-superficie", 3],
  ["Anillo de foco sobre fondo", "--color-primario", "--color-fondo", 3],
];

let fallos = 0;
console.log("Contraste WCAG (minimo 4.5 texto normal, 3 texto grande y componentes)\n");
for (const [desc, fg, bg, minimo] of pares) {
  const r = razon(resolver(fg), resolver(bg));
  const ok = r >= minimo;
  if (!ok) fallos++;
  console.log(`${ok ? "OK   " : "FALLO"} ${r.toFixed(2).padStart(5)}:1  (min ${minimo})  ${desc}  [${resolver(fg)} / ${resolver(bg)}]`);
}
console.log(fallos === 0 ? "\nTodos los pares cumplen." : `\n${fallos} par(es) NO cumplen.`);
process.exit(fallos === 0 ? 0 : 1);
