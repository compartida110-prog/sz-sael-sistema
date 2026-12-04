// Generacion automatica del cronograma: argumentos del script y el nucleo compartido con la pantalla (con un pool de mentira).
const test = require("node:test");
const assert = require("node:assert/strict");
const { leerArgumentos, periodoDe } = require("../scripts/generar_cronograma");
const { simularGeneracion, generarVencimientos } = require("../src/utils/generacionCronograma");

test("periodoDe: mes en curso y siguiente, cruzando el fin de ano", () => {
  assert.equal(periodoDe(new Date(2026, 11, 4)), "2026-12");
  assert.equal(periodoDe(new Date(2026, 11, 4), 1), "2027-01");
  assert.equal(periodoDe(new Date(2026, 0, 31), 1), "2026-02");
});

test("leerArgumentos: por defecto el mes en curso, 5 dias y generar de verdad", () => {
  assert.deepEqual(leerArgumentos([], new Date(2026, 11, 4)), { periodo: "2026-12", dias: 5, simular: false });
  assert.equal(leerArgumentos(["--siguiente"], new Date(2026, 11, 4)).periodo, "2027-01");
  assert.deepEqual(leerArgumentos(["--periodo=2026-03", "--dias=0", "--simular"]), { periodo: "2026-03", dias: 0, simular: true });
  for (const mala of ["--periodo=2026-13", "--periodo=abc", "--dias=366", "--dias=x", "--otra"]) assert.ok(leerArgumentos([mala]).error, mala);
});

function poolFalso({ candidatos, sinFecha = [], falla = false }) {
  const llamadas = { insertVenc: 0, insertAlerta: [], commit: 0, rollback: 0, liberada: 0, consultasDirectas: 0 };
  const conn = {
    beginTransaction: async () => {},
    commit: async () => (llamadas.commit += 1),
    rollback: async () => (llamadas.rollback += 1),
    release: () => (llamadas.liberada += 1),
    query: async (sql, p) => {
      if (sql.includes("FROM cronograma_obligaciones cr") && sql.includes("JOIN clientes")) return [candidatos];
      if (sql.includes("NOT EXISTS (SELECT 1 FROM cronograma_obligaciones")) return [sinFecha];
      if (sql.startsWith("INSERT INTO vencimientos_tributarios")) {
        if (falla) throw new Error("se cayo la base");
        llamadas.insertVenc += 1;
        return [{ affectedRows: 1, insertId: 100 + llamadas.insertVenc }];
      }
      if (sql.startsWith("INSERT INTO alertas")) {
        llamadas.insertAlerta.push(p);
        return [{ affectedRows: 1 }];
      }
      throw new Error(`consulta inesperada: ${sql.slice(0, 40)}`);
    },
  };
  return {
    llamadas,
    getConnection: async () => conn,
    query: async (sql, p) => {
      llamadas.consultasDirectas += 1;
      return conn.query(sql, p);
    },
  };
}

const candidatos = [
  { id_cliente: 1, razon_social_nombres: "A SAC", obligacion: "PDT 621", ultimo_digito: 1, fecha_vencimiento: "2026-12-16", ya_existe: 0 },
  { id_cliente: 2, razon_social_nombres: "B SAC", obligacion: "PDT 621", ultimo_digito: 2, fecha_vencimiento: "2026-12-17", ya_existe: 1 },
];

test("generarVencimientos: crea solo lo que falta, con su alerta, en una transaccion", async () => {
  const pool = poolFalso({ candidatos, sinFecha: [{ id_cliente: 3, razon_social_nombres: "C SAC", ultimo_digito: 9 }] });
  const r = await generarVencimientos(pool, "2026-12", 7);
  assert.equal(r.creados, 1);
  assert.equal(r.ya_existian, 1);
  assert.equal(r.por_crear, 0);
  assert.deepEqual(r.sin_fecha, [{ id_cliente: 3, razon_social_nombres: "C SAC", ultimo_digito: 9 }]);
  assert.deepEqual(pool.llamadas.insertAlerta, [[101, 7]]);
  assert.equal(pool.llamadas.commit, 1);
  assert.equal(pool.llamadas.liberada, 1);
});

test("generarVencimientos: si algo falla se deshace todo y se libera la conexion", async () => {
  const pool = poolFalso({ candidatos, falla: true });
  await assert.rejects(() => generarVencimientos(pool, "2026-12", 5), /se cayo la base/);
  assert.equal(pool.llamadas.rollback, 1);
  assert.equal(pool.llamadas.commit, 0);
  assert.equal(pool.llamadas.liberada, 1);
});

test("simularGeneracion: cuenta sin escribir nada", async () => {
  const pool = poolFalso({ candidatos });
  const r = await simularGeneracion(pool, "2026-12");
  assert.equal(r.simulado, true);
  assert.equal(r.por_crear, 1);
  assert.equal(r.ya_existian, 1);
  assert.equal(pool.llamadas.insertVenc, 0);
  assert.equal(pool.llamadas.commit, 0);
});
