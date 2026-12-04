// Errores que solo aparecieron al probar con una base MySQL/MariaDB real (las pruebas con la
// base simulada no los detectaban). Quedan aqui como pruebas de regresion.
const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = process.env.JWT_SECRET || "clave_de_prueba";

const pool = require("../src/config/db");
const app = require("../src/app");
const { iniciarServidor } = require("./helpers");

const auth = (rol) => ({
  "Content-Type": "application/json",
  Authorization: `Bearer ${jwt.sign({ id_usuario: 1, usuario: "prueba", rol }, process.env.JWT_SECRET)}`,
});

function errorFk() {
  const e = new Error("fk");
  e.code = "ER_NO_REFERENCED_ROW_2";
  return e;
}

test("clientes: editar o dar de baja un cliente que no existe responde 404 (antes decia que todo salio bien)", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  await t.test("PUT inexistente -> 404 (ya al leer lo que habia, sin llegar a modificar)", async (t) => {
    const espia = t.mock.method(pool, "query", async (sql) => (sql.startsWith("SELECT") ? [[]] : [{ affectedRows: 0 }]));
    const r = await fetch(`${baseUrl}/api/clientes/999`, { method: "PUT", headers: auth("Contador"), body: JSON.stringify({ telefono: "1" }) });
    assert.equal(r.status, 404);
    assert.ok(!espia.mock.calls.some((c) => c.arguments[0].startsWith("UPDATE")), "no se modifica nada");
  });
  await t.test("PUT existente -> 200", async (t) => {
    t.mock.method(pool, "query", async (sql) => (sql.startsWith("SELECT") ? [[{ telefono: "9" }]] : [{ affectedRows: 1 }]));
    const r = await fetch(`${baseUrl}/api/clientes/1`, { method: "PUT", headers: auth("Contador"), body: JSON.stringify({ telefono: "1" }) });
    assert.equal(r.status, 200);
  });
  await t.test("DELETE inexistente -> 404", async (t) => {
    t.mock.method(pool, "query", async () => [{ affectedRows: 0 }]);
    const r = await fetch(`${baseUrl}/api/clientes/999`, { method: "DELETE", headers: auth("Administrador") });
    assert.equal(r.status, 404);
  });
  await t.test("DELETE existente -> 200", async (t) => {
    t.mock.method(pool, "query", async () => [{ affectedRows: 1 }]);
    const r = await fetch(`${baseUrl}/api/clientes/1`, { method: "DELETE", headers: auth("Administrador") });
    assert.equal(r.status, 200);
  });
});

test("crear algo para un padre que no existe responde 404/400 claro, no 500", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  await t.test("expediente de un cliente inexistente -> 404", async (t) => {
    t.mock.method(pool, "query", async () => { throw errorFk(); });
    const r = await fetch(`${baseUrl}/api/clientes/999/expedientes`, { method: "POST", headers: auth("Contador"), body: JSON.stringify({ nombre: "x" }) });
    assert.equal(r.status, 404);
  });
  await t.test("documento de un expediente inexistente -> 404", async (t) => {
    t.mock.method(pool, "query", async () => { throw errorFk(); });
    const r = await fetch(`${baseUrl}/api/expedientes/999/documentos`, {
      method: "POST", headers: auth("Contador"),
      body: JSON.stringify({ nombre_archivo: "a", tipo_documento: "Otro", ruta_archivo: "/a" }),
    });
    assert.equal(r.status, 404);
  });
  await t.test("vencimiento de un cliente inexistente -> 400 y se revierte la transaccion", async (t) => {
    let revertida = false;
    t.mock.method(pool, "getConnection", async () => ({
      beginTransaction: async () => {},
      query: async () => { throw errorFk(); },
      commit: async () => {},
      rollback: async () => { revertida = true; },
      release: () => {},
    }));
    const r = await fetch(`${baseUrl}/api/vencimientos`, {
      method: "POST", headers: auth("Contador"),
      body: JSON.stringify({ id_cliente: 999, tipo_obligacion: "IGV", fecha_vencimiento: "2026-12-10" }),
    });
    assert.equal(r.status, 400);
    assert.equal(revertida, true);
  });
});
