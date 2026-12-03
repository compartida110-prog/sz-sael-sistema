// Estado de un vencimiento tal como se MUESTRA. En la base el estado es manual (Pendiente / Cumplido / Vencido) y
// nada lo pasa a "Vencido" cuando llega la fecha, asi que un pendiente atrasado seguia diciendo "Pendiente" en
// Reportes mientras el Panel (que calcula por dias) ya lo contaba como vencido. Aqui se calcula al leer, SIN modificar
// lo guardado: todo vencimiento Pendiente con fecha_vencimiento anterior a hoy se muestra como "Vencido".
// Se usa en los listados de vencimientos y de alertas para que el Panel y los Reportes den los mismos numeros.
// CURDATE() es la fecha del servidor MySQL (no se cambia la zona horaria).
function estadoCalculadoSql(alias = "v") {
  return `CASE WHEN ${alias}.estado = 'Pendiente' AND ${alias}.fecha_vencimiento < CURDATE() THEN 'Vencido' ELSE ${alias}.estado END`;
}

module.exports = { estadoCalculadoSql };
