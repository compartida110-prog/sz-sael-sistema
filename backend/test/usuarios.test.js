const test = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");
const { crearUsuario } = require("../src/utils/usuarios");

const datosValidos = {
  nombres_apellidos: "Administrador del Sistema",
  correo: "admin@empresa.com",
  usuario: "admin",
  password: "clave-segura-123",
  rol: "Administrador",
};

function poolFalso({ roles = [{ id_rol: 1 }], onInsert } = {}) {
  const llamadas = [];
  return {
    llamadas,
    async query(sql, params) {
      llamadas.push({ sql, params });
      if (sql.startsWith("SELECT id_rol")) return [roles];
      if (sql.startsWith("INSERT INTO usuarios")) {
        if (onInsert) return onInsert(params);
        return [{ insertId: 5 }];
      }
      throw new Error("consulta inesperada: " + sql);
    },
  };
}

test("crearUsuario exige todos los campos", async () => {
  await assert.rejects(() => crearUsuario(poolFalso(), { ...datosValidos, password: "" }), /obligatorios/);
});

test("crearUsuario rechaza un rol que no existe", async () => {
  await assert.rejects(() => crearUsuario(poolFalso(), { ...datosValidos, rol: "Superusuario" }), /Rol invalido/);
});

test("crearUsuario rechaza correo invalido y contrasena corta", async () => {
  await assert.rejects(() => crearUsuario(poolFalso(), { ...datosValidos, correo: "no-es-correo" }), /correo/);
  await assert.rejects(() => crearUsuario(poolFalso(), { ...datosValidos, password: "corta" }), /8 caracteres/);
});

test("crearUsuario guarda solo el hash de la contrasena, nunca el texto plano", async () => {
  const pool = poolFalso();
  const r = await crearUsuario(pool, datosValidos);
  assert.equal(r.id_usuario, 5);
  const insert = pool.llamadas.find((c) => c.sql.startsWith("INSERT INTO usuarios"));
  const hash = insert.params[3];
  assert.notEqual(hash, datosValidos.password);
  assert.equal(await bcrypt.compare(datosValidos.password, hash), true);
  assert.equal(insert.params[4], 1); // id_rol resuelto desde la tabla roles
});

test("crearUsuario avisa si el usuario o correo ya existen", async () => {
  const pool = poolFalso({ onInsert: () => { const e = new Error("dup"); e.code = "ER_DUP_ENTRY"; throw e; } });
  await assert.rejects(() => crearUsuario(pool, datosValidos), /Ya existe/);
});

test("crearUsuario avisa si la tabla roles esta vacia (falta ejecutar el script SQL)", async () => {
  await assert.rejects(() => crearUsuario(poolFalso({ roles: [] }), datosValidos), /no existe en la base de datos/);
});

test("el costo de bcrypt es 12 en uso real y 4 en pruebas, y crearUsuario lo aplica", async () => {
  const { costoBcrypt } = require("../src/utils/usuarios");
  const previo = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = "production";
    assert.equal(costoBcrypt(), 12);
    delete process.env.NODE_ENV;
    assert.equal(costoBcrypt(), 12);
    process.env.NODE_ENV = "test";
    assert.equal(costoBcrypt(), 4);

    const pool = poolFalso();
    await crearUsuario(pool, datosValidos);
    const hash = pool.llamadas.find((c) => c.sql.startsWith("INSERT INTO usuarios")).params[3];
    assert.equal(bcrypt.getRounds(hash), 4);
  } finally {
    if (previo === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previo;
  }
});
