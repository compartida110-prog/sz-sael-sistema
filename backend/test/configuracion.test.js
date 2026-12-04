const test = require("node:test");
const assert = require("node:assert/strict");
const { validarConfiguracion, JWT_SECRET_EJEMPLO } = require("../src/config/validarConfiguracion");
const { origenesPermitidos, ORIGENES_POR_DEFECTO } = require("../src/config/cors");

const buena = { JWT_SECRET: "a".repeat(48), DB_USER: "sz_sael", DB_NAME: "sz_sael_gestion", DB_PASSWORD: "clave" };
const conteniendo = (errores, texto) => errores.some((e) => e.includes(texto));

test("validarConfiguracion acepta una configuracion correcta", () => {
  assert.deepEqual(validarConfiguracion(buena), []);
  assert.deepEqual(validarConfiguracion({ ...buena, DB_PASSWORD: "" }), []); // fuera de produccion la clave puede ir vacia
});

test("JWT_SECRET: obligatorio, no el de ejemplo y de al menos 16 caracteres", () => {
  assert.ok(conteniendo(validarConfiguracion({ ...buena, JWT_SECRET: undefined }), "JWT_SECRET es obligatorio"));
  assert.ok(conteniendo(validarConfiguracion({ ...buena, JWT_SECRET: "  " }), "JWT_SECRET es obligatorio"));
  assert.ok(conteniendo(validarConfiguracion({ ...buena, JWT_SECRET: JWT_SECRET_EJEMPLO }), "valor de ejemplo"));
  assert.ok(conteniendo(validarConfiguracion({ ...buena, JWT_SECRET: "corta" }), "demasiado corto"));
  assert.deepEqual(validarConfiguracion({ ...buena, JWT_SECRET: "a".repeat(16) }), []);
  assert.ok(conteniendo(validarConfiguracion({ ...buena, JWT_SECRET: "a".repeat(15) }), "demasiado corto"));
  assert.equal(JWT_SECRET_EJEMPLO, "cambia_esta_clave_por_una_segura");
});

test("exigirJwt:false (scripts que solo usan la base) no pide JWT_SECRET", () => {
  assert.deepEqual(validarConfiguracion({ DB_USER: "u", DB_NAME: "n" }, { exigirJwt: false }), []);
});

test("DB_USER y DB_NAME son obligatorios (ya no hay valores por defecto root ni sz_sael_gestion)", () => {
  const errores = validarConfiguracion({ JWT_SECRET: buena.JWT_SECRET });
  assert.ok(conteniendo(errores, "DB_USER es obligatorio"));
  assert.ok(conteniendo(errores, "DB_NAME es obligatorio"));
});

test("en produccion se rechaza DB_USER=root y DB_PASSWORD vacio", () => {
  const prod = { ...buena, NODE_ENV: "production" };
  assert.deepEqual(validarConfiguracion(prod), []);
  assert.ok(conteniendo(validarConfiguracion({ ...prod, DB_USER: "root" }), "no puede ser root"));
  assert.ok(conteniendo(validarConfiguracion({ ...prod, DB_USER: "ROOT" }), "no puede ser root"));
  assert.ok(conteniendo(validarConfiguracion({ ...prod, DB_PASSWORD: "" }), "DB_PASSWORD no puede estar vacio"));
  assert.ok(conteniendo(validarConfiguracion({ ...prod, DB_PASSWORD: undefined }), "DB_PASSWORD no puede estar vacio"));
  // Fuera de produccion root con clave vacia no se bloquea aqui (solo se exigen DB_USER y DB_NAME).
  assert.deepEqual(validarConfiguracion({ ...buena, DB_USER: "root", DB_PASSWORD: "" }), []);
});

test("PORT debe estar entre 1 y 65535", () => {
  assert.deepEqual(validarConfiguracion({ ...buena, PORT: "65535" }), []);
  for (const malo of ["0", "65536", "70000", "abc", "-1", "40.5"]) {
    assert.ok(conteniendo(validarConfiguracion({ ...buena, PORT: malo }), "PORT"), `PORT=${malo}`);
  }
});

test("los limites de intentos de ingreso y sus minutos deben ser enteros positivos", () => {
  assert.deepEqual(validarConfiguracion({ ...buena, LOGIN_MAX_INTENTOS: "10", LOGIN_VENTANA_MIN: "15", LOGIN_USUARIO_MAX_INTENTOS: "5", LOGIN_USUARIO_MAX_INTENTOS_TOTAL: "25", LOGIN_USUARIO_BLOQUEO_MIN: "15" }), []);
  for (const nombre of ["LOGIN_MAX_INTENTOS", "LOGIN_VENTANA_MIN", "LOGIN_USUARIO_MAX_INTENTOS", "LOGIN_USUARIO_MAX_INTENTOS_TOTAL", "LOGIN_USUARIO_BLOQUEO_MIN"]) {
    for (const malo of ["abc", "0", "-5", "1.5"]) {
      assert.ok(conteniendo(validarConfiguracion({ ...buena, [nombre]: malo }), nombre), `${nombre}=${malo}`);
    }
  }
});

test("EXIGIR_MIGRACIONES solo admite true o false", () => {
  for (const bueno of ["true", "false", "", undefined]) {
    assert.deepEqual(validarConfiguracion({ ...buena, EXIGIR_MIGRACIONES: bueno }), [], String(bueno));
  }
  for (const malo of ["si", "1", "TRUE", "yes"]) {
    assert.ok(conteniendo(validarConfiguracion({ ...buena, EXIGIR_MIGRACIONES: malo }), "EXIGIR_MIGRACIONES"), malo);
  }
});

test("PASSWORD_MAX_DIAS: entero de 0 en adelante (0 = no caduca)", () => {
  for (const bueno of ["0", "90", "365", "", undefined]) {
    assert.deepEqual(validarConfiguracion({ ...buena, PASSWORD_MAX_DIAS: bueno }), [], String(bueno));
  }
  for (const malo of ["abc", "-5", "1.5", "90 dias"]) {
    assert.ok(conteniendo(validarConfiguracion({ ...buena, PASSWORD_MAX_DIAS: malo }), "PASSWORD_MAX_DIAS"), malo);
  }
});

test("CORS_ORIGIN: nunca '*' y solo origenes http(s) sin ruta", () => {
  assert.deepEqual(validarConfiguracion({ ...buena, CORS_ORIGIN: "https://sistema.ejemplo.com, http://localhost:5500" }), []);
  assert.ok(conteniendo(validarConfiguracion({ ...buena, CORS_ORIGIN: "*" }), '"*"'));
  assert.ok(conteniendo(validarConfiguracion({ ...buena, CORS_ORIGIN: "http://a.com,*" }), '"*"'));
  assert.ok(conteniendo(validarConfiguracion({ ...buena, CORS_ORIGIN: "https://a.com/" }), "origen valido"));
  assert.ok(conteniendo(validarConfiguracion({ ...buena, CORS_ORIGIN: "a.com" }), "origen valido"));
});

test("origenesPermitidos: por defecto solo el frontend en :8080; lee CORS_ORIGIN y descarta '*'", () => {
  assert.deepEqual(origenesPermitidos({}), ["http://localhost:8080", "http://127.0.0.1:8080"]);
  assert.deepEqual(origenesPermitidos({ CORS_ORIGIN: "" }), ORIGENES_POR_DEFECTO);
  assert.deepEqual(origenesPermitidos({ CORS_ORIGIN: "https://a.com, http://localhost:5500" }), ["https://a.com", "http://localhost:5500"]);
  assert.deepEqual(origenesPermitidos({ CORS_ORIGIN: "*" }), ORIGENES_POR_DEFECTO);
  assert.deepEqual(origenesPermitidos({ CORS_ORIGIN: "*,https://a.com" }), ["https://a.com"]);
  assert.ok(!origenesPermitidos({ CORS_ORIGIN: "*" }).includes("*"));
});
