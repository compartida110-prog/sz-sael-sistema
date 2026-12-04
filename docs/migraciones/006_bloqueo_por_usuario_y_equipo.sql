-- Migracion 006: bloqueo por usuario y equipo
--
-- Crea la tabla intentos_login: las contrasenas incorrectas se cuentan por usuario Y direccion IP. Quien se equivoca cinco
-- veces desde un equipo queda bloqueado solo desde ese equipo; el mismo usuario sigue pudiendo ingresar desde otro. Asi nadie
-- puede dejar fuera a otra persona repitiendo su nombre de usuario con claves al azar. El bloqueo de todo el usuario
-- (usuarios.intentos_fallidos y usuarios.bloqueado_hasta, de la migracion 004) pasa a ser el tope contra ataques repartidos
-- entre muchas direcciones: LOGIN_USUARIO_MAX_INTENTOS_TOTAL (por defecto 25 intentos fallidos seguidos).
--   id_usuario, ip     el usuario y la direccion desde la que se equivoco (clave primaria de la pareja)
--   intentos           contrasenas incorrectas seguidas de esa pareja (vuelve a 0 al ingresar bien o al bloquearse;
--                      un intento de mas de un dia atras ya no cuenta)
--   bloqueado_hasta    si es posterior a la hora actual, esa pareja no puede ingresar
--   ultimo_intento     cuando fue el ultimo intento fallido de esa pareja
--
-- CUANDO USARLA: en una base que ya existe (creada antes de esta version) y ANTES de iniciar la API nueva, porque el inicio
-- de sesion consulta la tabla (sin ella, nadie puede ingresar). Una base nueva, creada con el script actual
-- docs/modelo_base_datos.sql, ya la incluye y NO necesita esta migracion. Se comprueba con:
--   SHOW TABLES LIKE 'intentos_login';
--
-- Es segura: solo crea una tabla nueva; no modifica ni borra datos. Se puede ejecutar mas de una vez.
-- Ejecutar con la base seleccionada, por ejemplo:   mysql -u sz_sael -p sz_sael_gestion < 006_bloqueo_por_usuario_y_equipo.sql

CREATE TABLE IF NOT EXISTS intentos_login (
  id_usuario      INT NOT NULL,
  ip              VARCHAR(45) NOT NULL COMMENT 'direccion desde la que se intento ingresar',
  intentos        INT NOT NULL DEFAULT 0 COMMENT 'contrasenas incorrectas seguidas de este usuario desde esta direccion',
  bloqueado_hasta DATETIME NULL COMMENT 'bloqueo temporal de este usuario desde esta direccion',
  ultimo_intento  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_usuario, ip),
  KEY idx_intentos_login_ultimo (ultimo_intento),
  CONSTRAINT fk_intentos_login_usuario FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario) ON DELETE CASCADE
);
