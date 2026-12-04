-- Migracion 005: detalle del cambio (antes y despues) en la bitacora
--
-- Agrega bitacora.detalle (JSON, puede ser NULL): cuando una accion cambia datos, guarda solo los campos que cambiaron, con su
-- valor anterior y el nuevo, por ejemplo {"antes": {"telefono": "987654321"}, "despues": {"telefono": "999111222"}}.
-- Nunca guarda contrasenas. Los registros que ya existen quedan con NULL (no se sabe que valores tenian).
--
-- CUANDO USARLA: en una base que ya existe (creada antes de esta version) y ANTES de iniciar la API nueva, porque la API
-- escribe y lee esta columna. Una base nueva, creada con el script actual docs/modelo_base_datos.sql, ya la incluye.
-- Se comprueba con:   SHOW COLUMNS FROM bitacora LIKE 'detalle';
--
-- Es segura: solo agrega una columna que admite NULL; no modifica ni borra datos. Se puede ejecutar mas de una vez.
-- Aplicar con:   npm run migrar   (o a mano:  mysql -u sz_sael -p sz_sael_gestion < 005_bitacora_detalle_del_cambio.sql)

SET @existe = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'bitacora' AND COLUMN_NAME = 'detalle'
);
SET @sentencia = IF(
  @existe = 0,
  'ALTER TABLE bitacora ADD COLUMN detalle JSON NULL COMMENT ''campos que cambiaron: {"antes": {...}, "despues": {...}}'' AFTER entidad_afectada',
  'SELECT ''La columna detalle ya existe'' AS aviso'
);
PREPARE ejecutar FROM @sentencia;
EXECUTE ejecutar;
DEALLOCATE PREPARE ejecutar;
