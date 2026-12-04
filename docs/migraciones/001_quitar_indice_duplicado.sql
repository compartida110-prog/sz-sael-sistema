-- Migracion 001: quitar el indice duplicado de clientes.numero_documento
--
-- La columna clientes.numero_documento ya es UNIQUE, y MySQL crea un indice para esa restriccion.
-- Las versiones anteriores de docs/modelo_base_datos.sql creaban ademas idx_clientes_documento sobre la
-- misma columna: un indice repetido que solo ocupa espacio y vuelve mas lentos los INSERT/UPDATE.
--
-- CUANDO USARLA: solo en una base que ya existe y que se creo con el script antiguo.
-- Se comprueba con:   SHOW INDEX FROM clientes;
-- Si aparecen DOS indices sobre numero_documento (uno "numero_documento" y otro "idx_clientes_documento"),
-- ejecutar esta migracion. Una base nueva, creada con el script actual, NO la necesita.
--
-- Es segura: el indice UNIQUE (que es el que garantiza que no haya documentos repetidos) no se toca. Solo quita
-- idx_clientes_documento si existe, asi que se puede ejecutar mas de una vez (o en una base que no lo tenia) sin error.
-- Ejecutar con la base seleccionada, por ejemplo:   mysql -u sz_sael -p sz_sael_gestion < 001_quitar_indice_duplicado.sql

SET @existe = (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clientes' AND INDEX_NAME = 'idx_clientes_documento'
);
SET @sentencia = IF(
  @existe > 0,
  'ALTER TABLE clientes DROP INDEX idx_clientes_documento',
  'SELECT ''El indice idx_clientes_documento no existe'' AS aviso'
);
PREPARE ejecutar FROM @sentencia;
EXECUTE ejecutar;
DEALLOCATE PREPARE ejecutar;
