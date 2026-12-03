-- Migracion 002: cronograma de obligaciones por ultimo digito del RUC
--
-- Crea la tabla cronograma_obligaciones, donde el estudio carga las fechas de vencimiento de cada obligacion mensual
-- segun el ultimo digito del RUC (el cronograma que publica la SUNAT). Con esas fechas, el sistema genera de una vez los
-- vencimientos (y sus alertas) de todos los clientes juridicos activos, en lugar de cargarlos uno por uno.
--
-- CUANDO USARLA: en una base que ya existe (creada antes de esta version). Una base nueva, creada con el
-- script actual docs/modelo_base_datos.sql, ya incluye la tabla y NO necesita esta migracion.
-- Se comprueba con:   SHOW TABLES LIKE 'cronograma_obligaciones';
--
-- Es segura: solo agrega una tabla nueva; no modifica ni borra datos existentes. Se puede ejecutar mas de una vez.
-- Ejecutar con la base seleccionada, por ejemplo:   mysql -u sz_sael -p sz_sael_gestion < 002_cronograma_obligaciones.sql

CREATE TABLE IF NOT EXISTS cronograma_obligaciones (
  id_cronograma     INT AUTO_INCREMENT PRIMARY KEY,
  obligacion        VARCHAR(100) NOT NULL,
  periodo           DATE NOT NULL COMMENT 'Primer dia del mes del periodo tributario',
  ultimo_digito     TINYINT UNSIGNED NOT NULL,
  fecha_vencimiento DATE NOT NULL,
  CONSTRAINT uq_cronograma UNIQUE (obligacion, periodo, ultimo_digito),
  CONSTRAINT ck_cronograma_digito CHECK (ultimo_digito BETWEEN 0 AND 9),
  INDEX idx_cronograma_periodo (periodo)
);
