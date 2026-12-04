// Vigilante de la API: pide GET /api/salud y avisa si el sistema o su base de datos no responden. Pensado para correr cada minuto
// desde cron, el Programador de tareas de Windows o un servicio de monitoreo (UptimeRobot, Healthchecks...) que ejecute comandos.
//
//   npm run vigilar            (o: node scripts/vigilar.js)
//
// Codigo de salida: 0 = todo bien, 1 = la API o la base no responden. Imprime una sola linea.
// Variables (todas opcionales):
//   API_URL               direccion de la API (por defecto http://localhost:4000/api)
//   VIGILAR_PLAZO_MS      cuanto esperar la respuesta (por defecto 5000)
//   VIGILAR_FALLOS        fallos seguidos antes de avisar (por defecto 2: un solo tropiezo no despierta a nadie)
//   VIGILAR_ARCHIVO       donde recordar el estado entre corridas (por defecto vigilar-estado.json en la carpeta temporal)
//   ALERTA_WEBHOOK_URL    direccion a la que enviar el aviso (Slack, Teams, Discord, ntfy... reciben { text, content }).
//                         Se avisa SOLO al caer y al recuperarse, no en cada corrida. Es un secreto: no se imprime.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

async function consultarSalud(url, { fetchFn = fetch, plazoMs = 5000 } = {}) {
  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), plazoMs);
  const inicio = Date.now();
  try {
    const r = await fetchFn(`${url.replace(/\/$/, "")}/salud`, { signal: control.signal });
    const ms = Date.now() - inicio;
    let datos = null;
    try {
      datos = await r.json();
    } catch {
      /* respuesta sin JSON */
    }
    if (r.status === 200 && datos && datos.estado === "ok" && datos.bd === "ok") return { ok: true, ms, detalle: "ok" };
    const bd = datos && datos.bd ? `, base de datos: ${datos.bd}` : "";
    return { ok: false, ms, detalle: `responde ${r.status}${bd}` };
  } catch (err) {
    const motivo = err && err.name === "AbortError" ? `sin respuesta en ${plazoMs} ms` : `no se pudo conectar (${(err && err.cause && err.cause.code) || (err && err.message) || "error"})`;
    return { ok: false, ms: Date.now() - inicio, detalle: motivo };
  } finally {
    clearTimeout(temporizador);
  }
}

function leerEstado(archivo) {
  try {
    const e = JSON.parse(fs.readFileSync(archivo, "utf8"));
    return { fallosSeguidos: Number(e.fallosSeguidos) || 0, avisado: e.avisado === true };
  } catch {
    return { fallosSeguidos: 0, avisado: false };
  }
}

// Una corrida: consulta, actualiza el estado recordado y decide si hay que avisar.
// Devuelve { ok, linea, aviso } (aviso = texto a enviar o null).
async function vigilar({ url, fetchFn, plazoMs, archivo, fallosParaAvisar = 2, enviarAviso }) {
  const resultado = await consultarSalud(url, { fetchFn, plazoMs });
  const previo = leerEstado(archivo);
  let aviso = null;
  const siguiente = { fallosSeguidos: 0, avisado: previo.avisado };
  if (resultado.ok) {
    if (previo.avisado) aviso = `SZ SAEL: el sistema volvio a responder (${resultado.ms} ms).`;
    siguiente.avisado = false;
  } else {
    siguiente.fallosSeguidos = previo.fallosSeguidos + 1;
    if (siguiente.fallosSeguidos >= fallosParaAvisar && !previo.avisado) {
      aviso = `SZ SAEL: el sistema no responde (${resultado.detalle}). Revise el servidor y la base de datos.`;
      siguiente.avisado = true;
    }
  }
  try {
    fs.writeFileSync(archivo, JSON.stringify(siguiente));
  } catch {
    /* sin donde recordar: se avisara en cada corrida que falle, mejor eso que callar */
  }
  if (aviso && enviarAviso) {
    try {
      await enviarAviso(aviso);
    } catch (err) {
      return { ok: resultado.ok, linea: `${resultado.ok ? "OK" : "FALLO"} ${resultado.detalle} (${resultado.ms} ms); no se pudo enviar el aviso: ${err.message}`, aviso };
    }
  }
  return { ok: resultado.ok, linea: `${resultado.ok ? "OK" : "FALLO"} ${resultado.detalle} (${resultado.ms} ms)`, aviso };
}

async function main() {
  const url = (process.env.API_URL || "http://localhost:4000/api").trim();
  const webhook = (process.env.ALERTA_WEBHOOK_URL || "").trim();
  const enviarAviso = webhook
    ? async (texto) => {
        const r = await fetch(webhook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: texto, content: texto }), signal: AbortSignal.timeout(10000) });
        if (!r.ok) throw new Error(`el servicio de avisos respondio ${r.status}`);
      }
    : null;
  const r = await vigilar({
    url,
    plazoMs: Number(process.env.VIGILAR_PLAZO_MS) > 0 ? Number(process.env.VIGILAR_PLAZO_MS) : 5000,
    archivo: process.env.VIGILAR_ARCHIVO || path.join(os.tmpdir(), "vigilar-estado.json"),
    fallosParaAvisar: Number(process.env.VIGILAR_FALLOS) > 0 ? Number(process.env.VIGILAR_FALLOS) : 2,
    enviarAviso,
  });
  console.log(r.linea);
  // exitCode y no process.exit(): cerrar a la fuerza con peticiones recien hechas hace fallar a Node en Windows (assert de libuv).
  process.exitCode = r.ok ? 0 : 1;
}

if (require.main === module) main();

module.exports = { consultarSalud, vigilar };
