-- Migracion 013: archivos subidos a los documentos de un expediente
--
-- Agrega a documentos las columnas del archivo guardado por el sistema: archivo_guardado (nombre al azar en el almacenamiento, NULL si el
-- documento es solo una referencia como hasta ahora), tipo_mime, tamano_bytes y sha256 (para comprobar que no cambio). Los documentos que
-- ya existian quedan como estaban (solo referencia).
--
-- CUANDO USARLA: en una base que ya existe y ANTES de iniciar la API nueva (los listados de documentos devuelven estas columnas).
-- Una base nueva, creada con el script actual docs/modelo_base_datos.sql, ya las incluye. Se comprueba con:
--   SHOW COLUMNS FROM documentos LIKE 'archivo_guardado';
--
-- Es segura: solo agrega columnas que admiten nulos; no modifica ni borra datos. Se puede ejecutar mas de una vez.
-- Ejecutar con la base seleccionada, por ejemplo:   mysql -u sz_sael -p sz_sael_gestion < 013_archivos_de_documentos.sql

SET @existe = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'documentos' AND COLUMN_NAME = 'archivo_guardado'
);
SET @sentencia = IF(
  @existe = 0,
  'ALTER TABLE documentos
     ADD COLUMN archivo_guardado VARCHAR(64) NULL COMMENT ''nombre del archivo en el almacenamiento (NULL = solo referencia)'' AFTER ruta_archivo,
     ADD COLUMN tipo_mime VARCHAR(100) NULL AFTER archivo_guardado,
     ADD COLUMN tamano_bytes INT UNSIGNED NULL AFTER tipo_mime,
     ADD COLUMN sha256 CHAR(64) NULL AFTER tamano_bytes',
  'SELECT ''Las columnas del archivo ya existen'' AS aviso'
);
PREPARE ejecutar FROM @sentencia;
EXECUTE ejecutar;
DEALLOCATE PREPARE ejecutar;
