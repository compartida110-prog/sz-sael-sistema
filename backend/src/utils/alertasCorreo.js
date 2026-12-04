const pool = require("../config/db");
const { estadoCalculadoSql } = require("./estadosVencimiento");
const { esCorreoValido } = require("./validadores");
const { correoHabilitado, configuracionCorreo, enviarCorreo } = require("./correo");

// Envio real de una alerta por correo al cliente. Resultado: { estado, ... } con estado:
//   enviada | no_encontrada | ya_enviada | cumplida | sin_correo | no_habilitado | fallo
// Antes de enviar, la alerta se RESERVA (pasa a Enviada con el canal y el destinatario): si dos personas pulsan a la vez, o el script
// y una persona coinciden, solo una la consigue y el cliente no recibe el aviso dos veces. Si el envio falla se devuelve a Programada
// con el motivo en alertas.error_envio, y se puede reintentar. (Si el servidor se cae justo entre la reserva y el envio, la alerta queda
// como enviada sin haberlo sido: es el precio de no duplicar avisos a los clientes.)
const SQL_ALERTA = `SELECT a.id_alerta, a.estado, v.tipo_obligacion, v.fecha_vencimiento, ${estadoCalculadoSql("v")} AS estado_vencimiento,
                           DATEDIFF(v.fecha_vencimiento, CURDATE()) AS dias_restantes, c.razon_social_nombres, c.correo
                    FROM alertas a
                    JOIN vencimientos_tributarios v ON v.id_vencimiento = a.id_vencimiento
                    JOIN clientes c ON c.id_cliente = v.id_cliente
                    WHERE a.id_alerta = ? LIMIT 1`;

function fechaLegible(valor) {
  const [anio, mes, dia] = String(valor).slice(0, 10).split("-");
  return `${dia}/${mes}/${anio}`;
}

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// Texto del aviso (solo texto plano: no hay HTML que pueda romperse ni usarse para engañar con datos escritos por el estudio).
function mensajeDeAlerta(fila, firma) {
  const dias = Number(fila.dias_restantes);
  const fecha = fechaLegible(fila.fecha_vencimiento);
  const cuando =
    dias > 0 ? `vence el ${fecha} (dentro de ${plural(dias, "día", "días")})` : dias === 0 ? `vence hoy (${fecha})` : `venció el ${fecha} (hace ${plural(-dias, "día", "días")}) y todavía figura como pendiente`;
  return {
    asunto: dias < 0 ? `Obligación vencida: ${fila.tipo_obligacion}` : `Recordatorio: ${fila.tipo_obligacion} ${dias === 0 ? "vence hoy" : `vence el ${fecha}`}`,
    texto:
      `Estimado(a) ${fila.razon_social_nombres}:\n\n` +
      `Le recordamos que su obligación tributaria "${fila.tipo_obligacion}" ${cuando}.\n\n` +
      `Si ya la presentó o necesita que la preparemos, comuníquese con nosotros.\n\n${firma}\n`,
  };
}

async function enviarAlertaPorCorreo(idAlerta) {
  if (!correoHabilitado()) return { estado: "no_habilitado" };
  const [filas] = await pool.query(SQL_ALERTA, [idAlerta]);
  const fila = filas[0];
  if (!fila) return { estado: "no_encontrada" };
  if (fila.estado === "Enviada") return { estado: "ya_enviada" };
  if (fila.estado_vencimiento === "Cumplido") return { estado: "cumplida" };
  const destinatario = String(fila.correo || "").trim();
  if (!destinatario || !esCorreoValido(destinatario)) return { estado: "sin_correo", cliente: fila.razon_social_nombres };

  const [reserva] = await pool.query(
    "UPDATE alertas SET estado = 'Enviada', fecha_envio = NOW(), canal = 'Correo', destinatario = ?, error_envio = NULL WHERE id_alerta = ? AND estado = 'Programada'",
    [destinatario, idAlerta]
  );
  if (!reserva || reserva.affectedRows !== 1) return { estado: "ya_enviada" };

  const cfg = configuracionCorreo();
  const { asunto, texto } = mensajeDeAlerta(fila, cfg.firma);
  try {
    await enviarCorreo({ para: destinatario, asunto, texto, copiaOculta: cfg.copia });
    return { estado: "enviada", destinatario, cliente: fila.razon_social_nombres };
  } catch (err) {
    await pool.query(
      "UPDATE alertas SET estado = 'Programada', fecha_envio = NULL, canal = NULL, destinatario = NULL, error_envio = ? WHERE id_alerta = ?",
      [String(err.message).slice(0, 200), idAlerta]
    );
    return { estado: "fallo", detalle: err.message, destinatario, cliente: fila.razon_social_nombres };
  }
}

module.exports = { enviarAlertaPorCorreo, mensajeDeAlerta, fechaLegible };
