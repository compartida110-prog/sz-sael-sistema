-- =========================================================================
-- Datos de PRUEBA (ficticios) para probar el sistema sin informacion real.
-- Requisitos: haber ejecutado antes modelo_base_datos.sql y haber creado al menos un usuario
-- (npm run crear-usuario). Los documentos se asignan al primer usuario de la tabla `usuarios`.
-- Pensado para una base recien creada (tablas vacias, ids desde 1). Los RUC/DNI son inventados. No cargar en produccion.
-- Las fechas son relativas al dia en que se carga el script, para que siempre haya alertas activas.
-- =========================================================================
USE sz_sael_gestion;

INSERT INTO clientes (tipo_cliente, razon_social_nombres, numero_documento, telefono, correo, direccion, estado) VALUES
  ('Juridica', 'Inversiones Andinas del Sur S.A.C.', '20000000011', '951000001', 'contacto@andinas-prueba.com', 'Jr. Ejemplo 123, Juliaca', 'Activo'),
  ('Juridica', 'Merceria "La Economica" E.I.R.L.',   '20000000022', '951000002', 'merceria@prueba.com',          'Av. Prueba 456, Juliaca',  'Activo'),
  ('Juridica', 'Transportes Altiplano S.R.L.',       '20000000033', '951000003', NULL,                           'Jr. Muestra 789, Puno',    'Activo'),
  ('Natural',  'Juan Carlos Mamani Quispe',          '00000011',    '951000004', 'juan.mamani@prueba.com',       NULL,                       'Activo'),
  ('Natural',  'Rosa Elena Condori Flores',          '00000022',    NULL,        NULL,                           NULL,                       'Activo'),
  ('Natural',  'Pedro O''Higgins Huanca',            '00000033',    '951000006', NULL,                           NULL,                       'Inactivo');

INSERT INTO expedientes (id_cliente, nombre, descripcion, estado) VALUES
  (1, 'Declaracion Anual 2026', 'Impuesto a la renta anual', 'Abierto'),
  (1, 'PLAME 2026',             'Planillas electronicas',    'Abierto'),
  (2, 'Declaracion Anual 2025', NULL,                         'Cerrado'),
  (4, 'Renta de Cuarta Categoria', NULL,                      'Abierto');

INSERT INTO documentos (id_expediente, nombre_archivo, tipo_documento, ruta_archivo, id_usuario_subio)
SELECT 1, 'declaracion_anual_2026.pdf', 'Declaracion', '/expedientes/1/declaracion_anual_2026.pdf', MIN(id_usuario) FROM usuarios UNION ALL
SELECT 1, 'constancia_presentacion.pdf', 'Comprobante', '/expedientes/1/constancia_presentacion.pdf', MIN(id_usuario) FROM usuarios UNION ALL
SELECT 2, 'contrato_servicios.pdf',      'Contrato',    '/expedientes/2/contrato_servicios.pdf',      MIN(id_usuario) FROM usuarios;

INSERT INTO vencimientos_tributarios (id_cliente, tipo_obligacion, fecha_vencimiento, estado, observaciones) VALUES
  (1, 'Declaracion mensual IGV-Renta', DATE_ADD(CURDATE(), INTERVAL 3 DAY),   'Pendiente', 'Periodo anterior'),
  (2, 'Declaracion mensual IGV-Renta', DATE_ADD(CURDATE(), INTERVAL 6 DAY),   'Pendiente', NULL),
  (3, 'PLAME',                          DATE_ADD(CURDATE(), INTERVAL 20 DAY),  'Pendiente', NULL),
  (4, 'Renta de cuarta categoria',      DATE_ADD(CURDATE(), INTERVAL 35 DAY),  'Pendiente', 'Pago a cuenta'),
  (1, 'PDT 621',                        DATE_SUB(CURDATE(), INTERVAL 5 DAY),   'Vencido',   'Presentar con multa'),
  (2, 'PDT 621',                        DATE_SUB(CURDATE(), INTERVAL 20 DAY),  'Cumplido',  NULL),
  (5, 'Declaracion anual',              DATE_ADD(CURDATE(), INTERVAL 60 DAY),  'Pendiente', NULL);

-- Una alerta por vencimiento (id_vencimiento 1..7). La ultima ya esta marcada como enviada.
INSERT INTO alertas (id_vencimiento, dias_anticipacion, estado, fecha_envio) VALUES
  (1, 5, 'Programada', NULL), (2, 7, 'Programada', NULL), (3, 5, 'Programada', NULL),
  (4, 5, 'Programada', NULL), (5, 5, 'Programada', NULL), (6, 5, 'Enviada', NOW()), (7, 5, 'Programada', NULL);
