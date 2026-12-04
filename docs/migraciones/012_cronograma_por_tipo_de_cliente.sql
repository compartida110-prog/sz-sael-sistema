-- Migracion 012: cronograma de obligaciones tambien para personas naturales
--
-- Agrega cronograma_obligaciones.aplica_a ('Juridica' o 'Natural', por defecto 'Juridica'): a que tipo de cliente corresponde cada
-- fecha. Asi el estudio puede cargar las fechas de las personas naturales con negocio (RUC que empieza en 10) aparte de las de las
-- empresas, aunque la obligacion se llame igual. Las fechas que ya estaban cargadas quedan como 'Juridica', que es a quienes se
-- aplicaban hasta ahora. La llave unica pasa a incluir el tipo (obligacion, periodo, ultimo digito, tipo).
-- Las obligaciones anuales o trimestrales no necesitan nada mas: se cargan solo en los meses en que vencen.
--
-- CUANDO USARLA: en una base que ya existe y ANTES de iniciar la API nueva (la lista y la carga del cronograma leen la columna).
-- Una base nueva, creada con el script actual docs/modelo_base_datos.sql, ya la incluye. Se comprueba con:
--   SHOW COLUMNS FROM cronograma_obligaciones LIKE 'aplica_a';
--
-- Es segura: agrega una columna con valor por defecto y reemplaza una llave unica por otra mas amplia (no puede haber duplicados
-- nuevos); no borra datos. Se puede ejecutar mas de una vez.
-- Ejecutar con la base seleccionada, por ejemplo:   mysql -u sz_sael -p sz_sael_gestion < 012_cronograma_por_tipo_de_cliente.sql

SET @existe = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cronograma_obligaciones' AND COLUMN_NAME = 'aplica_a'
);
SET @sentencia = IF(
  @existe = 0,
  'ALTER TABLE cronograma_obligaciones ADD COLUMN aplica_a ENUM(''Juridica'',''Natural'') NOT NULL DEFAULT ''Juridica'' COMMENT ''tipo de cliente al que se aplica la fecha'' AFTER periodo',
  'SELECT ''La columna aplica_a ya existe'' AS aviso'
);
PREPARE ejecutar FROM @sentencia;
EXECUTE ejecutar;
DEALLOCATE PREPARE ejecutar;

SET @columnas_llave = (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cronograma_obligaciones' AND INDEX_NAME = 'uq_cronograma'
);
SET @sentencia = IF(
  @columnas_llave = 3,
  'ALTER TABLE cronograma_obligaciones DROP INDEX uq_cronograma, ADD CONSTRAINT uq_cronograma UNIQUE (obligacion, periodo, ultimo_digito, aplica_a)',
  'SELECT ''La llave uq_cronograma ya incluye el tipo de cliente'' AS aviso'
);
PREPARE ejecutar FROM @sentencia;
EXECUTE ejecutar;
DEALLOCATE PREPARE ejecutar;
