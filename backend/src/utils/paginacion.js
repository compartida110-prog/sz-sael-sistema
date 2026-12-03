// Paginacion y orden de los listados (GET /api/clientes y GET /api/vencimientos).
// Sin ?pagina ni ?limite la API responde como siempre (un arreglo con todo); con alguno de los dos responde un objeto
// { datos, total, pagina, limite, paginas }. Asi las pantallas que necesitan todo (calendario, listas desplegables,
// exportacion) siguen igual y las listas largas piden de a poco.
const { validarEntero, aEntero } = require("./validaciones");

const LIMITE_POR_DEFECTO = 25;
const LIMITE_MAXIMO = 100;
const MAX_PAGINA = 1000000;

// Devuelve { error } o { paginar: false } o { paginar: true, pagina, limite, desplazamiento }
function leerPaginacion(query) {
  const { pagina, limite } = query;
  const error =
    validarEntero(pagina, "pagina", { max: MAX_PAGINA, obligatorio: false }) ||
    validarEntero(limite, "limite", { max: LIMITE_MAXIMO, obligatorio: false });
  if (error) return { error };
  const hayPagina = pagina !== undefined && pagina !== "";
  const hayLimite = limite !== undefined && limite !== "";
  if (!hayPagina && !hayLimite) return { paginar: false };
  const p = hayPagina ? aEntero(pagina) : 1;
  const l = hayLimite ? aEntero(limite) : LIMITE_POR_DEFECTO;
  return { paginar: true, pagina: p, limite: l, desplazamiento: (p - 1) * l };
}

function respuestaPaginada(datos, total, { pagina, limite }) {
  return { datos, total, pagina, limite, paginas: Math.max(1, Math.ceil(total / limite)) };
}

// El orden llega como un identificador ("nombre-asc") y se traduce con una lista cerrada: nunca se arma SQL con lo que escribe el usuario.
// Devuelve { error } o { clausula } (la clausula ya incluye un desempate estable para que las paginas no repitan filas).
function leerOrden(valor, opciones, { porDefecto }) {
  if (valor === undefined || valor === "") return { clausula: opciones[porDefecto] };
  if (typeof valor !== "string" || !Object.prototype.hasOwnProperty.call(opciones, valor)) {
    return { error: `orden debe ser uno de: ${Object.keys(opciones).join(", ")}` };
  }
  return { clausula: opciones[valor] };
}

module.exports = { LIMITE_POR_DEFECTO, LIMITE_MAXIMO, leerPaginacion, respuestaPaginada, leerOrden };
