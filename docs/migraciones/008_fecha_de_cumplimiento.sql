-- Migracion 008: fecha de cumplimiento de los vencimientos
--
-- Agrega vencimientos_tributarios.fecha_cumplimiento (DATE, puede ser nula): el dia en que se cumplio la obligacion. Al marcar un
-- vencimiento como Cumplido la API la guarda (la que indique quien lo marca, que no puede ser futura, o la de hoy) y al
-- reabrirlo la borra. Los vencimientos que ya estaban Cumplidos quedan sin fecha ("sin fecha registrada"); no se inventa una.
--
-- CUANDO USARLA: en una base que ya existe y ANTES de iniciar la API nueva, porque los listados de vencimientos leen la columna.
-- Una base nueva, creada con el script actual docs/modelo_base_datos.sql, ya la incluye. Se comprueba con:
--   SHOW COLUMNS FROM vencimientos_tributarios LIKE 'fecha_cumplimiento';
--
-- Es segura: solo agrega una columna que admite nulos; no modifica ni borra datos. Se puede ejecutar mas de una vez.
-- Ejecutar con la base seleccionada, por ejemplo:   mysql -u sz_sael -p sz_sael_gestion < 008_fecha_de_cumplimiento.sql

SET @existe = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'vencimientos_tributarios' AND COLUMN_NAME = 'fecha_cumplimiento'
);
SET @sentencia = IF(
  @existe = 0,
  'ALTER TABLE vencimientos_tributarios ADD COLUMN fecha_cumplimiento DATE NULL COMMENT ''dia en que se cumplio (solo si esta Cumplido)'' AFTER estado',
  'SELECT ''La columna fecha_cumplimiento ya existe'' AS aviso'
);
PREPARE ejecutar FROM @sentencia;
EXECUTE ejecutar;
DEALLOCATE PREPARE ejecutar;
