const test = require("node:test");
const assert = require("node:assert/strict");
const {
  validarTexto, validarEntero, validarEnum, validarFecha, leerIdParam, aEntero, primerError, esObjetoPlano,
} = require("../src/utils/validaciones");
const { esFechaValida } = require("../src/utils/validadores");

test("esFechaValida rechaza dias que no existen (antes 2026-02-31 pasaba)", () => {
  assert.equal(esFechaValida("2026-02-31"), false);
  assert.equal(esFechaValida("2026-04-31"), false);
  assert.equal(esFechaValida("2026-02-29"), false); // 2026 no es bisiesto
  assert.equal(esFechaValida("2024-02-29"), true); // 2024 si
  assert.equal(esFechaValida("2026-13-01"), false);
  assert.equal(esFechaValida("2026-00-10"), false);
  assert.equal(esFechaValida("2026-12-31"), true);
  assert.equal(esFechaValida({}), false);
  assert.equal(esFechaValida(["2026-12-10"]), false);
});

test("validarTexto: largo maximo, obligatorio y rechazo de numeros, arreglos y objetos", () => {
  assert.equal(validarTexto("hola", "campo", { max: 10 }), null);
  assert.match(validarTexto("x".repeat(11), "campo", { max: 10 }), /no puede superar 10/);
  assert.equal(validarTexto("  ", "campo", { max: 10 }), null); // vacio y opcional
  assert.match(validarTexto("  ", "campo", { max: 10, obligatorio: true }), /obligatorio/);
  assert.match(validarTexto(undefined, "campo", { max: 10, obligatorio: true }), /obligatorio/);
  assert.match(validarTexto({ a: 1 }, "campo", { max: 10 }), /debe ser texto/);
  assert.match(validarTexto(["a"], "campo", { max: 10 }), /debe ser texto/);
  assert.match(validarTexto(123, "campo", { max: 10 }), /debe ser texto/);
});

test("validarEntero y aEntero aceptan numeros y textos de digitos, y rechazan lo demas", () => {
  assert.equal(aEntero("12"), 12);
  assert.equal(aEntero(7), 7);
  assert.equal(aEntero(" 5 "), 5);
  assert.equal(aEntero("abc"), null);
  assert.equal(aEntero(1.5), null);
  assert.equal(aEntero({}), null);
  assert.equal(aEntero(""), null);
  assert.equal(validarEntero("12", "id"), null);
  assert.match(validarEntero("abc", "id"), /entero/);
  assert.match(validarEntero(0, "id"), /entre 1/);
  assert.match(validarEntero(3000000000, "id"), /entre/);
  assert.equal(validarEntero(0, "dias", { min: 0, max: 365 }), null);
  assert.match(validarEntero(366, "dias", { min: 0, max: 365 }), /entre 0 y 365/);
  assert.equal(validarEntero(undefined, "dias", { obligatorio: false }), null);
  assert.match(validarEntero(undefined, "id"), /obligatorio/);
});

test("validarEnum y validarFecha", () => {
  assert.equal(validarEnum("Natural", "t", ["Natural", "Juridica"]), null);
  assert.match(validarEnum("Otro", "t", ["Natural", "Juridica"]), /uno de/);
  assert.match(validarEnum(["Natural"], "t", ["Natural"]), /uno de/);
  assert.equal(validarEnum(undefined, "t", ["Natural"], { obligatorio: false }), null);
  assert.equal(validarFecha("2026-12-10", "f"), null);
  assert.match(validarFecha("2026-02-31", "f"), /fecha real/);
  assert.match(validarFecha({ a: 1 }, "f"), /fecha real/);
  assert.equal(validarFecha(undefined, "f", { obligatorio: false }), null);
});

test("leerIdParam, primerError y esObjetoPlano", () => {
  assert.deepEqual(leerIdParam("15"), { id: 15 });
  assert.ok(leerIdParam("abc").error);
  assert.ok(leerIdParam("-3").error);
  assert.equal(primerError(null, "uno", "dos"), "uno");
  assert.equal(primerError(null, null), null);
  assert.equal(esObjetoPlano({}), true);
  assert.equal(esObjetoPlano([]), false);
  assert.equal(esObjetoPlano(null), false);
});
