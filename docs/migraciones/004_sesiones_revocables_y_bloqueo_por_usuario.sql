-- Migracion 004: sesiones revocables y bloqueo por usuario
--
-- Agrega tres columnas a usuarios:
--   version_sesion     numero que lleva cada sesion (token). Al cerrar sesion, cambiar o restablecer la contrasena o
--                      dar de baja a un usuario, sube en 1 y las sesiones abiertas dejan de valer al instante.
--   intentos_fallidos  contrasenas incorrectas seguidas de ese usuario (vuelve a 0 al ingresar bien o al bloquearse).
--   bloqueado_hasta    si es posterior a la hora actual, el usuario no puede ingresar (bloqueo temporal por intentos).
-- Los usuarios que ya existen quedan con 0, sin bloqueo, y sus sesiones abiertas siguen valiendo hasta que venzan.
--
-- CUANDO USARLA: en una base que ya existe (creada antes de esta version) y ANTES de iniciar la API nueva, porque el
-- inicio de sesion y la verificacion de cada peticion leen estas columnas. Una base nueva, creada con el script actual
-- docs/modelo_base_datos.sql, ya las incluye y NO necesita esta migracion. Se comprueba con:
--   SHOW COLUMNS FROM usuarios LIKE 'version_sesion';
--
-- Es segura: solo agrega columnas con valor por defecto; no modifica ni borra datos. Se puede ejecutar mas de una vez.
-- Ejecutar con la base seleccionada, por ejemplo:   mysql -u sz_sael -p sz_sael_gestion < 004_sesiones_revocables_y_bloqueo_por_usuario.sql

SET @existe = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'version_sesion'
);
SET @sentencia = IF(
  @existe = 0,
  'ALTER TABLE usuarios ADD COLUMN version_sesion INT NOT NULL DEFAULT 0 COMMENT ''sube en 1 para invalidar las sesiones abiertas'' AFTER debe_cambiar_password',
  'SELECT ''La columna version_sesion ya existe'' AS aviso'
);
PREPARE ejecutar FROM @sentencia;
EXECUTE ejecutar;
DEALLOCATE PREPARE ejecutar;

SET @existe = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'intentos_fallidos'
);
SET @sentencia = IF(
  @existe = 0,
  'ALTER TABLE usuarios ADD COLUMN intentos_fallidos INT NOT NULL DEFAULT 0 COMMENT ''contrasenas incorrectas seguidas'' AFTER version_sesion',
  'SELECT ''La columna intentos_fallidos ya existe'' AS aviso'
);
PREPARE ejecutar FROM @sentencia;
EXECUTE ejecutar;
DEALLOCATE PREPARE ejecutar;

SET @existe = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'usuarios' AND COLUMN_NAME = 'bloqueado_hasta'
);
SET @sentencia = IF(
  @existe = 0,
  'ALTER TABLE usuarios ADD COLUMN bloqueado_hasta DATETIME NULL COMMENT ''bloqueo temporal por intentos fallidos'' AFTER intentos_fallidos',
  'SELECT ''La columna bloqueado_hasta ya existe'' AS aviso'
);
PREPARE ejecutar FROM @sentencia;
EXECUTE ejecutar;
DEALLOCATE PREPARE ejecutar;
