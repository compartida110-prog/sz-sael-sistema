-- Migracion 011: correo electronico (recuperacion de contrasena y envio real de alertas)
--
-- Crea la tabla recuperaciones_password y agrega a alertas tres columnas para dejar constancia del envio:
--   recuperaciones_password   una fila por cada enlace de recuperacion que se pide ("Olvido su contrasena"):
--       id_usuario     de quien es
--       token_hash     SHA-256 del codigo secreto que va en el enlace (el codigo en si NUNCA se guarda: quien lea la base no puede usarlo)
--       creada_en      cuando se pidio
--       expira_en      cuando deja de valer (RECUPERACION_MINUTOS, por defecto 30)
--       usada          1 = ya se uso (un enlace sirve una sola vez) o lo reemplazo uno mas nuevo
--   alertas.canal          'Correo' cuando el aviso se envio por correo (NULL si se marco como enviada a mano)
--   alertas.destinatario   direccion a la que se envio
--   alertas.error_envio    por que fallo el ultimo intento de envio (NULL si no fallo)
--
-- CUANDO USARLA: solo hace falta antes de configurar SMTP_HOST en el .env (sin correo configurado el sistema no toca estas tablas).
-- Una base nueva, creada con el script actual docs/modelo_base_datos.sql, ya las incluye. Se comprueba con:
--   SHOW TABLES LIKE 'recuperaciones_password';   y   SHOW COLUMNS FROM alertas LIKE 'canal';
--
-- Es segura: solo crea una tabla nueva y agrega columnas que aceptan NULL; no modifica ni borra datos. Se puede ejecutar mas de una vez.
-- Ejecutar con la base seleccionada, por ejemplo:   mysql -u sz_sael -p sz_sael_gestion < 011_correo_recuperacion_y_alertas.sql

CREATE TABLE IF NOT EXISTS recuperaciones_password (
  id_recuperacion INT AUTO_INCREMENT PRIMARY KEY,
  id_usuario      INT NOT NULL,
  token_hash      CHAR(64) NOT NULL COMMENT 'SHA-256 del codigo del enlace (el codigo no se guarda)',
  creada_en       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expira_en       DATETIME NOT NULL,
  usada           TINYINT(1) NOT NULL DEFAULT 0,
  UNIQUE KEY uq_recuperaciones_token (token_hash),
  KEY idx_recuperaciones_usuario (id_usuario, usada),
  CONSTRAINT fk_recuperaciones_usuario FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario) ON DELETE CASCADE
);

SET @existe = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'alertas' AND COLUMN_NAME = 'canal'
);
SET @sentencia = IF(
  @existe = 0,
  'ALTER TABLE alertas ADD COLUMN canal VARCHAR(20) NULL COMMENT ''Correo si se envio por correo (migracion 011)'' AFTER estado, ADD COLUMN destinatario VARCHAR(120) NULL COMMENT ''direccion a la que se envio'' AFTER canal, ADD COLUMN error_envio VARCHAR(200) NULL COMMENT ''motivo del ultimo envio fallido'' AFTER destinatario',
  'SELECT ''Las columnas de envio de alertas ya existen'' AS aviso'
);
PREPARE ejecutar FROM @sentencia;
EXECUTE ejecutar;
DEALLOCATE PREPARE ejecutar;
