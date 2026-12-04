-- Migracion 010: sesiones renovables y cierre de una sola sesion
--
-- Crea la tabla sesiones: una fila por cada inicio de sesion. El token (JWT) lleva el identificador de su sesion (`sid`), de modo
-- que la API puede:
--   - renovar el token (POST /api/auth/renovar) sin pedir la contrasena, hasta SESION_MAX_HORAS desde el ingreso (por defecto 72);
--   - cerrar SOLO una sesion (Salir cierra la de este equipo; desde Mi cuenta se cierra la de otro equipo) sin tocar las demas;
--   - mostrar a cada persona sus sesiones abiertas (equipo, direccion IP, desde cuando).
-- Cambiar o restablecer la contrasena y dar de baja siguen cerrando TODAS las sesiones (suben usuarios.version_sesion, que cada
-- fila guarda para saber si sigue vigente).
--   id_sesion          identificador aleatorio (32 caracteres hexadecimales) que lleva el token
--   id_usuario         de quien es la sesion
--   version_sesion     usuarios.version_sesion al abrirla: si el usuario ya tiene otra, la sesion no vale
--   creada_en          cuando se inicio sesion
--   ultima_actividad   cuando se renovo el token por ultima vez
--   expira_en          limite absoluto: pasada esta hora ya no se puede renovar ni usar
--   ip, equipo         direccion y navegador (User-Agent recortado) desde los que se ingreso
--   revocada           1 = se cerro
--
-- CUANDO USARLA: en una base que ya existe y ANTES de iniciar la API nueva, porque el inicio de sesion y cada peticion consultan
-- la tabla (sin ella, nadie puede ingresar). Una base nueva, creada con el script actual docs/modelo_base_datos.sql, ya la incluye.
-- Se comprueba con:
--   SHOW TABLES LIKE 'sesiones';
-- Las sesiones abiertas antes de actualizar (tokens sin `sid`) siguen valiendo hasta que venzan (8 horas como maximo).
--
-- Es segura: solo crea una tabla nueva; no modifica ni borra datos. Se puede ejecutar mas de una vez.
-- Ejecutar con la base seleccionada, por ejemplo:   mysql -u sz_sael -p sz_sael_gestion < 010_sesiones_renovables.sql

CREATE TABLE IF NOT EXISTS sesiones (
  id_sesion        CHAR(32) NOT NULL PRIMARY KEY,
  id_usuario       INT NOT NULL,
  version_sesion   INT NOT NULL DEFAULT 0 COMMENT 'usuarios.version_sesion al abrirla',
  creada_en        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ultima_actividad DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expira_en        DATETIME NOT NULL COMMENT 'limite absoluto de la sesion',
  ip               VARCHAR(45) NULL,
  equipo           VARCHAR(120) NULL COMMENT 'navegador (User-Agent recortado)',
  revocada         TINYINT(1) NOT NULL DEFAULT 0,
  KEY idx_sesiones_usuario (id_usuario, revocada),
  KEY idx_sesiones_expira (expira_en),
  CONSTRAINT fk_sesiones_usuario FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario) ON DELETE CASCADE
);
