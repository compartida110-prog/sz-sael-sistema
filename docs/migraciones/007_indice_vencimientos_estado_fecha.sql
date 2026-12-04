-- Migracion 007: indice sobre vencimientos_tributarios(estado, fecha_vencimiento)
--
-- El Panel y los Reportes cuentan los vencimientos "proximos 7 dias" y los "vencidos" filtrando por estado = 'Pendiente' y por
-- fecha. Con un indice solo por fecha, MySQL recorre todas las filas de ese rango y mira el estado una por una. Con este indice
-- va directo a los pendientes. Medido con 200 mil vencimientos en una tabla de prueba: los proximos 7 dias pasan de 2,6 a 0,9 ms
-- y los vencidos de 97 a 42 ms. Con pocos datos no se nota; sirve cuando la tabla crece. No cambia ningun dato ni resultado.
--
-- CUANDO USARLA: en una base que ya existe y que va a crecer. Es OPCIONAL (la API funciona igual sin ella). Una base nueva, creada
-- con el script actual docs/modelo_base_datos.sql, ya la incluye. Se comprueba con:
--   SHOW INDEX FROM vencimientos_tributarios WHERE Key_name = 'idx_vencimientos_estado_fecha';
--
-- Es segura: solo agrega un indice; se puede ejecutar mas de una vez.
-- Ejecutar con la base seleccionada, por ejemplo:   mysql -u sz_sael -p sz_sael_gestion < 007_indice_vencimientos_estado_fecha.sql

SET @existe = (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'vencimientos_tributarios' AND INDEX_NAME = 'idx_vencimientos_estado_fecha'
);
SET @sentencia = IF(
  @existe = 0,
  'CREATE INDEX idx_vencimientos_estado_fecha ON vencimientos_tributarios(estado, fecha_vencimiento)',
  'SELECT ''El indice idx_vencimientos_estado_fecha ya existe'' AS aviso'
);
PREPARE ejecutar FROM @sentencia;
EXECUTE ejecutar;
DEALLOCATE PREPARE ejecutar;
