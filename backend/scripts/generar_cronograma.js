// Genera los vencimientos (y sus alertas) del cronograma de un mes sin que nadie pulse "Generar vencimientos". Pensado para correr una
// vez al mes (por ejemplo el dia 1) desde cron o el Programador de tareas de Windows (ver docs/Guia_de_Despliegue.md).
//
//   npm run generar-cronograma                       genera el mes en curso
//   npm run generar-cronograma -- --siguiente        genera el mes que viene (para tenerlo listo antes)
//   npm run generar-cronograma -- --periodo=2026-12  genera ese mes
//   npm run generar-cronograma -- --dias=7           dias de anticipacion de las alertas (por defecto 5)
//   npm run generar-cronograma -- --simular          solo cuenta lo que crearia, sin escribir nada
//
// Es segura de repetir: no duplica lo que ya existe. Si el mes no tiene fechas cargadas en el cronograma no crea nada y sale con
// codigo 1 para que el aviso de la tarea programada llame la atencion (las fechas oficiales las carga el contador en la pantalla
// Cronograma). Lo que hace queda en la salida de la tarea programada (la bitacora exige un usuario y esta corrida no tiene). Tambien sale con 1 si hay clientes juridicos activos cuyo ultimo digito no tiene fecha en el mes.
require("dotenv").config({ quiet: true });
const { leerPeriodo } = require("../src/utils/cronograma");

function periodoDe(fecha, mesesMas = 0) {
  const d = new Date(fecha.getFullYear(), fecha.getMonth() + mesesMas, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function leerArgumentos(argv, ahora = new Date()) {
  const opciones = { periodo: periodoDe(ahora), dias: 5, simular: false };
  for (const a of argv) {
    if (a === "--simular") opciones.simular = true;
    else if (a === "--siguiente") opciones.periodo = periodoDe(ahora, 1);
    else if (/^--periodo=/.test(a)) {
      if (!leerPeriodo(a.slice(10))) return { error: `El periodo debe ser un mes real con formato AAAA-MM (se recibio "${a.slice(10)}")` };
      opciones.periodo = a.slice(10);
    } else if (/^--dias=\d{1,3}$/.test(a) && Number(a.slice(7)) <= 365) opciones.dias = Number(a.slice(7));
    else return { error: `Argumento no reconocido: ${a}` };
  }
  return opciones;
}

async function main() {
  const opciones = leerArgumentos(process.argv.slice(2));
  if (opciones.error) {
    console.error(opciones.error);
    process.exitCode = 1;
    return;
  }
  const pool = require("../src/config/db");
  const generacion = require("../src/utils/generacionCronograma");
  try {
    const [[{ total }]] = await pool.query("SELECT COUNT(*) AS total FROM cronograma_obligaciones WHERE periodo = ?", [`${opciones.periodo}-01`]);
    if (total === 0) {
      console.error(`El cronograma de ${opciones.periodo} no tiene fechas cargadas: no se creo nada. Cargue las fechas en la pantalla Cronograma.`);
      process.exitCode = 1;
      return;
    }
    const r = opciones.simular ? await generacion.simularGeneracion(pool, opciones.periodo) : await generacion.generarVencimientos(pool, opciones.periodo, opciones.dias);
    if (opciones.simular) console.log(`Simulacion ${opciones.periodo}: se crearian ${r.por_crear} vencimientos (${r.clientes} clientes, ${r.obligaciones} obligaciones); ya existian ${r.ya_existian}.`);
    else {
      console.log(`Periodo ${opciones.periodo}: creados ${r.creados} vencimientos; ya existian ${r.ya_existian}.`);
    }
    if (r.sin_fecha.length > 0) {
      console.error(`Atencion: ${r.sin_fecha.length} clientes juridicos activos no reciben vencimientos porque su ultimo digito no tiene fecha en ${opciones.periodo}.`);
      process.exitCode = 1;
    }
  } catch (err) {
    console.error(`No se pudo generar el cronograma: ${err.message}`);
    process.exitCode = 1;
  } finally {
    await pool.end().catch(() => {});
  }
}

module.exports = { leerArgumentos, periodoDe };
if (require.main === module) main();
