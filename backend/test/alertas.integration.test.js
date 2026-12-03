// Pruebas de integracion de /api/alertas: listado (con el calculo de
// "alerta_activa" y el filtro ?activas=true) y marcar una alerta como enviada.
const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = process.env.JWT_SECRET || "clave_de_prueba";

const pool = require("../src/config/db");
const app = require("../src/app");
const { iniciarServidor } = require("./helpers");

function tokenPara(rol) {
  return jwt.sign({ id_usuario: 1, usuario: "prueba", rol }, process.env.JWT_SECRET);
}

function filaAlerta(overrides = {}) {
  return {
    id_alerta: 1,
    dias_anticipacion: 5,
    fecha_envio: null,
    estado: "Programada",
    id_vencimiento: 10,
    tipo_obligacion: "IGV",
    fecha_vencimiento: "2026-12-10",
    estado_vencimiento: "Pendiente",
    id_cliente: 1,
    razon_social_nombres: "Juan Perez",
    dias_restantes: 3,
    ...overrides,
  };
}

test("GET /api/alertas", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  await t.test("rechaza peticiones sin token (401)", async () => {
    const resp = await fetch(`${baseUrl}/api/alertas`);
    assert.equal(resp.status, 401);
  });

  await t.test("marca alerta_activa=true cuando faltan menos dias que el margen de anticipacion", async (t) => {
    t.mock.method(pool, "query", async () => [[filaAlerta({ dias_restantes: 3, dias_anticipacion: 5 })]]);
    const resp = await fetch(`${baseUrl}/api/alertas`, {
      headers: { Authorization: `Bearer ${tokenPara("Asistente")}` },
    });
    assert.equal(resp.status, 200);
    const data = await resp.json();
    assert.equal(data[0].alerta_activa, true);
  });

  await t.test("marca alerta_activa=false cuando aun falta mas que el margen de anticipacion", async (t) => {
    t.mock.method(pool, "query", async () => [[filaAlerta({ dias_restantes: 20, dias_anticipacion: 5 })]]);
    const resp = await fetch(`${baseUrl}/api/alertas`, {
      headers: { Authorization: `Bearer ${tokenPara("Asistente")}` },
    });
    assert.equal(resp.status, 200);
    const data = await resp.json();
    assert.equal(data[0].alerta_activa, false);
  });

  await t.test("marca alerta_activa=false si el vencimiento ya esta Cumplido, aunque este dentro de la ventana", async (t) => {
    t.mock.method(pool, "query", async () => [[
      filaAlerta({ id_alerta: 1, dias_restantes: -20, dias_anticipacion: 5, estado_vencimiento: "Cumplido" }),
      filaAlerta({ id_alerta: 2, dias_restantes: -3, dias_anticipacion: 5, estado_vencimiento: "Vencido" }),
    ]]);
    const resp = await fetch(`${baseUrl}/api/alertas?activas=true`, {
      headers: { Authorization: `Bearer ${tokenPara("Asistente")}` },
    });
    assert.equal(resp.status, 200);
    const data = await resp.json();
    assert.deepEqual(data.map((a) => a.id_alerta), [2]); // el vencido sigue activo; el cumplido no
  });

  await t.test("marca alerta_activa=false si la alerta ya fue enviada, aunque este dentro de la ventana", async (t) => {
    t.mock.method(pool, "query", async () => [[filaAlerta({ estado: "Enviada", fecha_envio: "2026-12-03T10:00:00Z", dias_restantes: 3, dias_anticipacion: 5 })]]);
    const resp = await fetch(`${baseUrl}/api/alertas`, {
      headers: { Authorization: `Bearer ${tokenPara("Asistente")}` },
    });
    const data = await resp.json();
    assert.equal(data[0].alerta_activa, false);
  });

  await t.test("?activas=true no incluye las alertas ya enviadas", async (t) => {
    t.mock.method(pool, "query", async () => [[
      filaAlerta({ id_alerta: 1, estado: "Enviada", dias_restantes: 3 }),
      filaAlerta({ id_alerta: 2, estado: "Programada", dias_restantes: 3 }),
    ]]);
    const resp = await fetch(`${baseUrl}/api/alertas?activas=true`, {
      headers: { Authorization: `Bearer ${tokenPara("Asistente")}` },
    });
    const data = await resp.json();
    assert.deepEqual(data.map((a) => a.id_alerta), [2]);
  });

  await t.test("?activas=true deja solo las alertas activas", async (t) => {
    t.mock.method(pool, "query", async () => [[
      filaAlerta({ id_alerta: 1, dias_restantes: 3, dias_anticipacion: 5 }),
      filaAlerta({ id_alerta: 2, dias_restantes: 20, dias_anticipacion: 5 }),
    ]]);
    const resp = await fetch(`${baseUrl}/api/alertas?activas=true`, {
      headers: { Authorization: `Bearer ${tokenPara("Asistente")}` },
    });
    assert.equal(resp.status, 200);
    const data = await resp.json();
    assert.equal(data.length, 1);
    assert.equal(data[0].id_alerta, 1);
  });
});

test("PATCH /api/alertas/:id/enviar", async (t) => {
  const { server, baseUrl } = await iniciarServidor(app);
  t.after(() => server.close());

  await t.test("bloquea a un rol sin permiso (Asistente) con 403", async () => {
    const resp = await fetch(`${baseUrl}/api/alertas/1/enviar`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${tokenPara("Asistente")}` },
    });
    assert.equal(resp.status, 403);
  });

  await t.test("responde 404 si la alerta no existe", async (t) => {
    t.mock.method(pool, "query", async () => [{ affectedRows: 0 }]);
    const resp = await fetch(`${baseUrl}/api/alertas/999/enviar`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${tokenPara("Administrador")}` },
    });
    assert.equal(resp.status, 404);
  });

  await t.test("marca la alerta como enviada (200)", async (t) => {
    t.mock.method(pool, "query", async () => [{ affectedRows: 1 }]);
    const resp = await fetch(`${baseUrl}/api/alertas/1/enviar`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${tokenPara("Contador")}` },
    });
    assert.equal(resp.status, 200);
  });
});
