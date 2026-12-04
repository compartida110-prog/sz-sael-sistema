const test = require("node:test");
const assert = require("node:assert/strict");
const { diasDeCaducidad, sqlPasswordVencida } = require("../src/utils/caducidad");
const { esClaveComun } = require("../src/utils/clavesComunes");

test("diasDeCaducidad: sin valor, 0 o texto invalido = no caduca; un entero positivo = esos dias", () => {
  for (const v of [undefined, "", "0", "abc", "-3", "1.5", " "]) assert.equal(diasDeCaducidad({ PASSWORD_MAX_DIAS: v }), 0, String(v));
  assert.equal(diasDeCaducidad({ PASSWORD_MAX_DIAS: "90" }), 90);
  assert.equal(diasDeCaducidad({ PASSWORD_MAX_DIAS: " 30 " }), 30);
});

test("sqlPasswordVencida: apagada vale 0 y no toca la columna; encendida compara con NOW() y el alias dado", () => {
  assert.equal(sqlPasswordVencida("u", {}), "0");
  assert.equal(sqlPasswordVencida("u", { PASSWORD_MAX_DIAS: "0" }), "0");
  assert.equal(sqlPasswordVencida("u", { PASSWORD_MAX_DIAS: "90" }), "(u.password_cambiada_en < DATE_SUB(NOW(), INTERVAL 90 DAY))");
  assert.match(sqlPasswordVencida("x", { PASSWORD_MAX_DIAS: "7" }), /x\.password_cambiada_en .* INTERVAL 7 DAY/);
});

test("sqlPasswordVencida: un valor con texto nunca llega a la consulta", () => {
  assert.equal(sqlPasswordVencida("u", { PASSWORD_MAX_DIAS: "1; DROP TABLE usuarios" }), "0");
});

test("clavesComunes: palabras del entorno del estudio y secuencias de teclado ampliadas", () => {
  for (const clave of ["Perucontable2026!", "Impuesto-2027", "Qweasdzxc#9", "Gerente123", "147258369", "Banco2026"]) {
    assert.equal(esClaveComun(clave), true, clave);
  }
  for (const clave of ["Tulipan-Azul-Mesa-7", "Zq7f3k9x2m!a"]) assert.equal(esClaveComun(clave), false, clave);
});
