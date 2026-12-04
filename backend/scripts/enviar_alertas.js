// Envia por correo las alertas activas (las que ya entraron en su ventana de anticipacion y siguen sin avisarse) a los correos de sus
// clientes. Pensado para correr una vez al dia desde cron o el Programador de tareas de Windows (ver docs/Guia_de_Despliegue.md).
//
//   npm run enviar-alertas                 envia las alertas activas
//   npm run enviar-alertas -- --simular    solo muestra que se enviaria y a quien, sin enviar nada
//   npm run enviar-alertas -- --limite=50  como maximo 50 en esta corrida (por defecto 200)
//
// Requiere SMTP_HOST (y el resto de la configuracion de correo) en el .env y la migracion 011. Una alerta cuyo cliente no tiene
// correo no se marca: se lista como "sin correo" en cada corrida hasta que se registre el correo o se marque como enviada a mano.
// Codigo de salida: 0 = todo bien (o nada que enviar), 1 = hubo envios que fallaron o el correo no esta configurado.
require("dotenv").config({ quiet: true });

function leerArgumentos(argv) {
  const opciones = { simular: false, limite: 200 };
  for (const a of argv) {
    if (a === "--simular") opciones.simular = true;
    else if (/^--limite=\d+$/.test(a) && Number(a.slice(9)) >= 1) opciones.limite = Number(a.slice(9));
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
  const { correoHabilitado } = require("../src/utils/correo");
  if (!correoHabilitado()) {
    console.error("El correo no esta configurado: defina SMTP_HOST y lo demas en el .env (ver docs/Guia_de_Despliegue.md).");
    process.exitCode = 1;
    return;
  }
  const pool = require("../src/config/db");
  const { ACTIVA_SQL, DESDE_SQL } = require("../src/controllers/alertasController");
  const { enviarAlertaPorCorreo } = require("../src/utils/alertasCorreo");
  try {
    const [alertas] = await pool.query(
      `SELECT a.id_alerta, v.tipo_obligacion, v.fecha_vencimiento, c.razon_social_nombres, c.correo ${DESDE_SQL}
       WHERE ${ACTIVA_SQL} ORDER BY v.fecha_vencimiento ASC, a.id_alerta ASC LIMIT ?`,
      [opciones.limite]
    );
    const cuenta = { enviadas: 0, sin_correo: 0, fallos: 0, otras: 0 };
    for (const a of alertas) {
      const etiqueta = `alerta ${a.id_alerta}: ${a.razon_social_nombres} - ${a.tipo_obligacion} (${String(a.fecha_vencimiento).slice(0, 10)})`;
      if (opciones.simular) {
        console.log(`${a.correo ? "se enviaria a " + a.correo : "SIN CORREO"}  ${etiqueta}`);
        if (!a.correo) cuenta.sin_correo += 1;
        continue;
      }
      const r = await enviarAlertaPorCorreo(a.id_alerta);
      if (r.estado === "enviada") {
        cuenta.enviadas += 1;
        console.log(`enviada a ${r.destinatario}  ${etiqueta}`);
      } else if (r.estado === "sin_correo") {
        cuenta.sin_correo += 1;
        console.log(`SIN CORREO  ${etiqueta}`);
      } else if (r.estado === "fallo") {
        cuenta.fallos += 1;
        console.error(`FALLO (${r.detalle})  ${etiqueta}`);
        // Si el servidor de correo no responde, seguir insistiendo con las demas solo alarga la corrida.
        if (/no se pudo conectar|usuario o la contraseña/.test(r.detalle)) break;
      } else {
        cuenta.otras += 1;
        console.log(`omitida (${r.estado})  ${etiqueta}`);
      }
    }
    console.log(
      `${opciones.simular ? "Simulacion: " : ""}${alertas.length} alertas activas; enviadas ${cuenta.enviadas}, sin correo ${cuenta.sin_correo}, con fallo ${cuenta.fallos}, omitidas ${cuenta.otras}.`
    );
    if (cuenta.fallos > 0) process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`No se pudo completar: ${err.message}`);
    process.exitCode = 1;
  });
}

module.exports = { leerArgumentos };
