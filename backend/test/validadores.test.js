const test = require("node:test");
const assert = require("node:assert/strict");
const { esCorreoValido, esNumeroDocumentoValido, esFechaValida } = require("../src/utils/validadores");

test("esCorreoValido acepta vacio/null/undefined (el correo es opcional)", () => {
  assert.equal(esCorreoValido(""), true);
  assert.equal(esCorreoValido(null), true);
  assert.equal(esCorreoValido(undefined), true);
});

test("esCorreoValido valida el formato basico de un correo", () => {
  assert.equal(esCorreoValido("contacto@szsael.com"), true);
  assert.equal(esCorreoValido("correo-sin-arroba"), false);
  assert.equal(esCorreoValido("falta@dominio"), false);
  assert.equal(esCorreoValido("@sinusuario.com"), false);
});

test("esNumeroDocumentoValido exige 8 digitos para clientes Natural (DNI)", () => {
  assert.equal(esNumeroDocumentoValido("Natural", "75490717"), true);
  assert.equal(esNumeroDocumentoValido("Natural", "123"), false);
  assert.equal(esNumeroDocumentoValido("Natural", "123456789"), false);
  assert.equal(esNumeroDocumentoValido("Natural", ""), false);
});

test("esNumeroDocumentoValido exige 11 digitos para clientes Juridica (RUC)", () => {
  assert.equal(esNumeroDocumentoValido("Juridica", "20602219250"), true);
  assert.equal(esNumeroDocumentoValido("Juridica", "123"), false);
  assert.equal(esNumeroDocumentoValido("Juridica", "75490717"), false);
});

test("esFechaValida exige el formato YYYY-MM-DD", () => {
  assert.equal(esFechaValida("2026-12-15"), true);
  assert.equal(esFechaValida("15/12/2026"), false);
  assert.equal(esFechaValida("2026-12-15T00:00:00"), false);
  assert.equal(esFechaValida(""), false);
  assert.equal(esFechaValida(null), false);
});
