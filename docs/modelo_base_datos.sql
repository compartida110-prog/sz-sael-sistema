-- =========================================================================
-- Sistema Web de Gestión de Clientes y Expedientes Tributarios
-- GRUPO S & Z SAEL SOCIEDAD ANÓNIMA CERRADA
-- Script de creación de base de datos (MySQL / MariaDB)
-- Elaborado por: Luis Mario Escalante Marca (diseño de base de datos)
-- =========================================================================

CREATE DATABASE IF NOT EXISTS sz_sael_gestion
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_spanish_ci;

USE sz_sael_gestion;

-- -------------------------------------------------------------------------
-- Tabla: roles
-- -------------------------------------------------------------------------
CREATE TABLE roles (
  id_rol      INT AUTO_INCREMENT PRIMARY KEY,
  nombre_rol  VARCHAR(50) NOT NULL UNIQUE
);

INSERT INTO roles (nombre_rol) VALUES
  ('Administrador'),
  ('Contador'),
  ('Asistente');

-- -------------------------------------------------------------------------
-- Tabla: usuarios
-- -------------------------------------------------------------------------
CREATE TABLE usuarios (
  id_usuario        INT AUTO_INCREMENT PRIMARY KEY,
  nombres_apellidos VARCHAR(150) NOT NULL,
  correo            VARCHAR(120) NOT NULL UNIQUE,
  usuario           VARCHAR(50)  NOT NULL UNIQUE,
  password_hash     VARCHAR(255) NOT NULL,
  id_rol            INT NOT NULL,
  estado            ENUM('Activo','Inactivo') NOT NULL DEFAULT 'Activo',
  debe_cambiar_password TINYINT(1) NOT NULL DEFAULT 0 COMMENT '1 = debe elegir su propia contrasena antes de usar el sistema (migracion 003)',
  password_cambiada_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT 'cuando se fijo la contrasena actual (caducidad, migracion 009)',
  version_sesion        INT NOT NULL DEFAULT 0 COMMENT 'sube en 1 para invalidar las sesiones abiertas (migracion 004)',
  intentos_fallidos     INT NOT NULL DEFAULT 0 COMMENT 'contrasenas incorrectas seguidas (migracion 004)',
  bloqueado_hasta       DATETIME NULL COMMENT 'bloqueo temporal por intentos fallidos (migracion 004)',
  fecha_creacion    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_usuarios_rol FOREIGN KEY (id_rol) REFERENCES roles(id_rol)
);

-- -------------------------------------------------------------------------
-- Tabla: intentos_login
-- Contrasenas incorrectas por usuario y direccion IP (migracion 006). Un bloqueo por intentos fallidos
-- vale solo desde la direccion que se equivoco; el tope de todo el usuario vive en usuarios (migracion 004).
-- -------------------------------------------------------------------------
CREATE TABLE intentos_login (
  id_usuario      INT NOT NULL,
  ip              VARCHAR(45) NOT NULL COMMENT 'direccion desde la que se intento ingresar',
  intentos        INT NOT NULL DEFAULT 0 COMMENT 'contrasenas incorrectas seguidas de este usuario desde esta direccion',
  bloqueado_hasta DATETIME NULL COMMENT 'bloqueo temporal de este usuario desde esta direccion',
  ultimo_intento  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_usuario, ip),
  KEY idx_intentos_login_ultimo (ultimo_intento),
  CONSTRAINT fk_intentos_login_usuario FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario) ON DELETE CASCADE
);

-- -------------------------------------------------------------------------
-- Tabla: sesiones
-- Una fila por inicio de sesion (migracion 010): permite renovar el token y cerrar una sola sesion.
-- Cambiar la contrasena o dar de baja sigue cerrando todas (sube usuarios.version_sesion).
-- -------------------------------------------------------------------------
CREATE TABLE sesiones (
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

-- -------------------------------------------------------------------------
-- Tabla: recuperaciones_password
-- Enlaces de "Olvido su contrasena" (migracion 011). Solo se guarda el SHA-256 del codigo, nunca el codigo.
-- -------------------------------------------------------------------------
CREATE TABLE recuperaciones_password (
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

-- -------------------------------------------------------------------------
-- Tabla: clientes
-- -------------------------------------------------------------------------
CREATE TABLE clientes (
  id_cliente            INT AUTO_INCREMENT PRIMARY KEY,
  tipo_cliente          ENUM('Natural','Juridica') NOT NULL,
  razon_social_nombres  VARCHAR(200) NOT NULL,
  numero_documento      VARCHAR(20) NOT NULL UNIQUE COMMENT 'RUC o DNI',
  telefono              VARCHAR(20),
  correo                VARCHAR(120),
  direccion             VARCHAR(200),
  estado                ENUM('Activo','Inactivo') NOT NULL DEFAULT 'Activo',
  fecha_registro        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- -------------------------------------------------------------------------
-- Tabla: expedientes
-- -------------------------------------------------------------------------
CREATE TABLE expedientes (
  id_expediente   INT AUTO_INCREMENT PRIMARY KEY,
  id_cliente      INT NOT NULL,
  nombre          VARCHAR(150) NOT NULL,
  descripcion     VARCHAR(255),
  estado          ENUM('Abierto','Cerrado') NOT NULL DEFAULT 'Abierto',
  fecha_creacion  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_expedientes_cliente FOREIGN KEY (id_cliente) REFERENCES clientes(id_cliente)
);

-- -------------------------------------------------------------------------
-- Tabla: documentos
-- -------------------------------------------------------------------------
CREATE TABLE documentos (
  id_documento      INT AUTO_INCREMENT PRIMARY KEY,
  id_expediente     INT NOT NULL,
  nombre_archivo    VARCHAR(200) NOT NULL,
  tipo_documento    ENUM('Declaracion','Comprobante','Contrato','Otro') NOT NULL,
  ruta_archivo      VARCHAR(255) NOT NULL,
  archivo_guardado  VARCHAR(64) NULL COMMENT 'nombre del archivo en el almacenamiento (NULL = solo referencia)',
  tipo_mime         VARCHAR(100) NULL,
  tamano_bytes      INT UNSIGNED NULL,
  sha256            CHAR(64) NULL,
  id_usuario_subio  INT NOT NULL,
  fecha_subida      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_documentos_expediente FOREIGN KEY (id_expediente) REFERENCES expedientes(id_expediente),
  CONSTRAINT fk_documentos_usuario FOREIGN KEY (id_usuario_subio) REFERENCES usuarios(id_usuario)
);

-- -------------------------------------------------------------------------
-- Tabla: vencimientos_tributarios
-- -------------------------------------------------------------------------
CREATE TABLE vencimientos_tributarios (
  id_vencimiento    INT AUTO_INCREMENT PRIMARY KEY,
  id_cliente        INT NOT NULL,
  tipo_obligacion   VARCHAR(100) NOT NULL,
  fecha_vencimiento DATE NOT NULL,
  estado            ENUM('Pendiente','Cumplido','Vencido') NOT NULL DEFAULT 'Pendiente',
  fecha_cumplimiento DATE NULL COMMENT 'dia en que se cumplio (solo si esta Cumplido) (migracion 008)',
  observaciones     VARCHAR(255),
  CONSTRAINT fk_vencimientos_cliente FOREIGN KEY (id_cliente) REFERENCES clientes(id_cliente)
);

-- -------------------------------------------------------------------------
-- Tabla: alertas
-- -------------------------------------------------------------------------
CREATE TABLE alertas (
  id_alerta          INT AUTO_INCREMENT PRIMARY KEY,
  id_vencimiento     INT NOT NULL,
  dias_anticipacion  INT NOT NULL DEFAULT 5,
  fecha_envio        DATETIME,
  estado             ENUM('Programada','Enviada') NOT NULL DEFAULT 'Programada',
  canal              VARCHAR(20) NULL COMMENT 'Correo si se envio por correo (migracion 011)',
  destinatario       VARCHAR(120) NULL COMMENT 'direccion a la que se envio',
  error_envio        VARCHAR(200) NULL COMMENT 'motivo del ultimo envio fallido',
  CONSTRAINT fk_alertas_vencimiento FOREIGN KEY (id_vencimiento) REFERENCES vencimientos_tributarios(id_vencimiento)
);

-- -------------------------------------------------------------------------
-- Tabla: bitacora
-- -------------------------------------------------------------------------
CREATE TABLE bitacora (
  id_bitacora        INT AUTO_INCREMENT PRIMARY KEY,
  id_usuario         INT NOT NULL,
  accion             VARCHAR(150) NOT NULL,
  entidad_afectada   VARCHAR(100),
  detalle            JSON NULL COMMENT 'campos que cambiaron: {"antes": {...}, "despues": {...}}',
  fecha_hora         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_bitacora_usuario FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
);

-- -------------------------------------------------------------------------
-- Tabla: cronograma_obligaciones
-- Fechas de vencimiento de cada obligacion mensual segun el ultimo digito del RUC (cronograma de la SUNAT).
-- Sirve para generar los vencimientos de todos los clientes (juridicos y naturales, segun aplica_a) de una sola vez.
-- Bases creadas con versiones anteriores de este script: ver docs/migraciones/002_cronograma_obligaciones.sql
-- y, para aplica_a, docs/migraciones/012_cronograma_por_tipo_de_cliente.sql
-- -------------------------------------------------------------------------
CREATE TABLE cronograma_obligaciones (
  id_cronograma     INT AUTO_INCREMENT PRIMARY KEY,
  obligacion        VARCHAR(100) NOT NULL,
  periodo           DATE NOT NULL COMMENT 'Primer dia del mes del periodo tributario',
  aplica_a          ENUM('Juridica','Natural') NOT NULL DEFAULT 'Juridica' COMMENT 'tipo de cliente al que se aplica la fecha',
  ultimo_digito     TINYINT UNSIGNED NOT NULL,
  fecha_vencimiento DATE NOT NULL,
  CONSTRAINT uq_cronograma UNIQUE (obligacion, periodo, ultimo_digito, aplica_a),
  CONSTRAINT ck_cronograma_digito CHECK (ultimo_digito BETWEEN 0 AND 9),
  INDEX idx_cronograma_periodo (periodo)
);

-- -------------------------------------------------------------------------
-- Índices adicionales recomendados
-- -------------------------------------------------------------------------
-- (clientes.numero_documento ya tiene indice por su restriccion UNIQUE; no se crea un segundo indice.
--  Bases creadas con versiones anteriores de este script: ver docs/migraciones/001_quitar_indice_duplicado.sql)
CREATE INDEX idx_vencimientos_fecha ON vencimientos_tributarios(fecha_vencimiento);
CREATE INDEX idx_vencimientos_estado_fecha ON vencimientos_tributarios(estado, fecha_vencimiento); -- migracion 007
CREATE INDEX idx_documentos_tipo ON documentos(tipo_documento);
