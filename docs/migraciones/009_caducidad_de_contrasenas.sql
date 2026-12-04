-- Migracion 009: caducidad de contrasenas
--
-- Agrega usuarios.password_cambiada_en (DATETIME, no nula): cuando se fijo la contrasena actual. La API la actualiza al cambiar
-- la propia contrasena y al restablecerla. Con PASSWORD_MAX_DIAS mayor que 0 en el .env, quien lleva mas de esos dias con la misma
-- contrasena debe elegir otra al ingresar; con 0 (el valor por defecto) la contrasena no caduca nunca.
--
-- Los usuarios que ya existen quedan con la fecha en que se ejecuta esta migracion: el plazo de todos empieza a contar desde hoy.
--
-- CUANDO USARLA: en una base que ya existe y ANTES de iniciar la API nueva, porque cambiar o restablecer una contrasena escribe la
-- columna. Una base nueva, creada con el script actual docs/modelo_base_datos.sql, ya la incluye. Se comprueba con:
--   SHOW COLUMNS FROM usuarios LIKE 'password_cambiada_en';
--
-- Es segura: solo agrega una columna con valor por defecto; no modifica ni borra datos. Se puede ejecutar mas de una vez.
-- Ejecutar con la base seleccionada, por ejemplo:   mysql -u sz_sael -p sz_sael_gestion < 009_caducidad_de_contrasenas.sql

SET @existe = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'password_cambiada_en'
);
SET @sentencia = IF(
  @existe = 0,
  'ALTER TABLE usuarios ADD COLUMN password_cambiada_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT ''cuando se fijo la contrasena actual (caducidad, migracion 009)'' AFTER debe_cambiar_password',
  'SELECT ''La columna password_cambiada_en ya existe'' AS aviso'
);
PREPARE ejecutar FROM @sentencia;
EXECUTE ejecutar;
DEALLOCATE PREPARE ejecutar;
