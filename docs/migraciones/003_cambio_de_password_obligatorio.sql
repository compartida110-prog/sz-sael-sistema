-- Migracion 003: obligar a cambiar la contrasena inicial
--
-- Agrega la columna usuarios.debe_cambiar_password. Vale 1 cuando el usuario fue creado (o su contrasena fue restablecida)
-- por un administrador: hasta que el usuario elija su propia contrasena, la API solo le deja usar el cambio de contrasena.
-- Los usuarios que ya existen quedan en 0 (no se les obliga a nada).
--
-- CUANDO USARLA: en una base que ya existe (creada antes de esta version) y ANTES de iniciar la API nueva, porque el
-- inicio de sesion lee esta columna. Una base nueva, creada con el script actual docs/modelo_base_datos.sql, ya la incluye
-- y NO necesita esta migracion. Se comprueba con:   SHOW COLUMNS FROM usuarios LIKE 'debe_cambiar_password';
--
-- Es segura: solo agrega una columna con valor por defecto; no modifica ni borra datos. Se puede ejecutar mas de una vez.
-- Ejecutar con la base seleccionada, por ejemplo:   mysql -u sz_sael -p sz_sael_gestion < 003_cambio_de_password_obligatorio.sql

SET @existe = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'debe_cambiar_password'
);
SET @sentencia = IF(
  @existe = 0,
  'ALTER TABLE usuarios ADD COLUMN debe_cambiar_password TINYINT(1) NOT NULL DEFAULT 0 COMMENT ''1 = debe elegir su propia contrasena antes de usar el sistema'' AFTER estado',
  'SELECT ''La columna debe_cambiar_password ya existe'' AS aviso'
);
PREPARE ejecutar FROM @sentencia;
EXECUTE ejecutar;
DEALLOCATE PREPARE ejecutar;
