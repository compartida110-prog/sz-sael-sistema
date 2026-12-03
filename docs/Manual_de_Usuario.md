# Manual de usuario

Sistema Web de Gestion de Clientes y Expedientes Tributarios — GRUPO S & Z SAEL SAC.

## 1. Ingreso al sistema

1. Abrir la direccion del sistema en el navegador.
2. Escribir el **usuario** y la **contrasena** entregados por el administrador y pulsar *Iniciar sesion*.
3. Si los datos son incorrectos aparece el mensaje "Credenciales invalidas". Si el usuario fue dado de baja, aparece "Usuario inactivo".
4. La sesion dura 8 horas. Al vencer, el sistema vuelve solo a la pantalla de ingreso.
5. Para salir, pulsar **Salir** en la barra superior (arriba a la derecha, junto a su nombre y rol).

## 2. Roles y permisos

| Accion | Administrador | Contador | Asistente |
|---|:---:|:---:|:---:|
| Ver clientes, expedientes, documentos, vencimientos, alertas y reportes | Si | Si | Si |
| Registrar y editar clientes | Si | Si | No |
| Dar de baja un cliente | Si | No | No |
| Crear expedientes y registrar documentos | Si | Si | No |
| Registrar vencimientos y cambiar su estado | Si | Si | No |
| Marcar alertas como enviadas | Si | Si | No |

Si se intenta una accion sin permiso, el sistema muestra "No tiene permisos para esta accion".

## 3. Panel principal

Resume la situacion del estudio: tarjetas con el numero de **alertas activas**, las que estan **por vencer** y las **ya vencidas**,
la lista de proximos vencimientos y las alertas activas con sus dias restantes.

## 4. Clientes

- **Buscar**: escribir en el cuadro de busqueda parte del nombre, RUC o DNI; la lista se filtra mientras se escribe.
- **Nuevo cliente**: pulsar *+ Nuevo cliente* y completar tipo (persona natural o juridica), nombre o razon social, documento,
  telefono y correo. El **DNI debe tener 8 digitos** y el **RUC 11 digitos**; el correo es opcional pero debe tener formato valido.
  No pueden existir dos clientes con el mismo documento.
- **Editar**: cambia nombre, telefono y correo. El tipo de cliente y el documento no se pueden modificar una vez registrados.
- **Dar de baja**: marca al cliente como inactivo (no se borra su informacion). Solo el Administrador puede hacerlo.

## 5. Expedientes y documentos

1. Elegir un cliente en la lista desplegable: se muestran sus expedientes.
2. Con *+ Nuevo expediente* se crea uno (nombre obligatorio, descripcion opcional).
3. Al hacer clic en un expediente se muestran sus documentos; con *+ Registrar documento* se agrega uno indicando nombre del archivo,
   tipo (Declaracion, Comprobante, Contrato u Otro) y la ruta o referencia donde se guarda.

> Por ahora el sistema **registra la referencia** del documento; no sube el archivo en si.

## 6. Calendario tributario

Lista todos los vencimientos con cliente, obligacion, fecha, estado y observaciones.

- **Nuevo vencimiento**: elegir cliente (solo activos), escribir la obligacion, la fecha y los **dias de anticipacion** de la alerta
  (por defecto 5). Al guardarlo se crea automaticamente su alerta.
- **Marcar cumplido**: disponible en los vencimientos pendientes.

## 7. Reportes

- Elegir un rango **Desde / Hasta** y pulsar *Filtrar* para ver el total de vencimientos y cuantos estan pendientes, cumplidos y vencidos.
- La tabla de **alertas activas** muestra los vencimientos que ya entraron en su ventana de aviso; con *Marcar enviada* se registra que el cliente ya fue avisado.
- *Imprimir reporte* abre la impresion del navegador (los botones de accion no se imprimen). Desde ahi tambien se puede guardar como PDF.

## 8. Problemas frecuentes

| Situacion | Que hacer |
|---|---|
| "No se pudo cargar" en una tabla | Revisar la conexion a internet; si persiste, avisar al responsable tecnico (el servidor puede estar detenido). |
| Vuelve a la pantalla de ingreso | La sesion expiro; volver a iniciar sesion. |
| "Ya existe un cliente con ese numero de documento" | El cliente ya esta registrado; buscarlo en la lista. |
| Aparece "No tiene permisos para esta accion" al guardar o dar de baja | Su rol no permite esa operacion (ver tabla de roles); pedir el cambio de rol o la gestion al administrador. |

## 9. Soporte

Para crear usuarios, restablecer accesos o reportar fallas, contactar al equipo desarrollador:
Luis Mario Escalante Marca (backend y base de datos) y Rodrigo Betuel Quispe Charca (frontend y diseno).

## Anexo: capturas de pantalla

Capturas del sistema funcionando con los datos de ejemplo (`docs/datos_de_prueba.sql`):
[ingreso](capturas/01_login.png), [panel principal](capturas/02_dashboard.png),
[clientes](capturas/03_clientes.png), [nuevo cliente](capturas/04_nuevo_cliente.png),
[expedientes y documentos](capturas/05_expedientes_documentos.png),
[calendario de vencimientos](capturas/06_vencimientos.png) y
[clientes vistos por un Asistente, sin botones de edicion](capturas/08_clientes_asistente.png).
