# Trabajo futuro

Mejoras identificadas que **no estan hechas todavia**. Estan ordenadas por prioridad dentro de cada grupo. Lo que ya esta
resuelto (validacion de entradas, limite de intentos de login, sesion verificada contra la base, cabeceras de seguridad, estado
"Vencido" calculado) no se repite aqui.

## Seguridad

| Pendiente | Por que importa | Esfuerzo |
|---|---|---|
| Que el tope total de intentos por usuario (25 desde cualquier direccion) no se pueda usar para bloquear a otros a proposito, tampoco en instalaciones sin correo | Desde una sola direccion ya no se puede dejar fuera a nadie (el bloqueo vale solo para ese equipo). Con el correo configurado, quien llegue al tope de 25 recibe un aviso y puede desbloquearse solo eligiendo una contrasena nueva con el enlace. Sin correo configurado, o contra una cuenta sin correo valido, sigue haciendo falta que un administrador lo desbloquee: ahi lo cerraria un CAPTCHA | Bajo |
| Consultar filtraciones conocidas (por ejemplo Have I Been Pwned) al elegir una clave | La caducidad ya existe (`PASSWORD_MAX_DIAS`) y la lista de claves comunes se amplio, pero sigue siendo una lista local escrita a mano; consultar un servicio externo exige salida a internet desde el servidor y enviar parte del hash de cada clave nueva | Bajo |
| Cifrar los archivos subidos en reposo, analizarlos en segundo plano para archivos grandes y mostrarlos en la ficha del cliente | La subida ya existe (tipo por contenido, limite de tamano, antivirus conectable con `ANTIVIRUS_CMD`, almacenamiento fuera del servidor web), pero los archivos se guardan sin cifrar (se confia en el cifrado del disco), el analisis corre durante la peticion y el boton Descargar esta solo en la pantalla Documentos, no en la ficha | Medio |
| Subir `jsdom` (pruebas del frontend) de la 26 a la 31 cuando se deje de probar con Node 20 | La 31 pide Node 22.22 o superior y la integracion continua prueba con Node 20 y 22; mientras tanto se queda en la 26 (sin vulnerabilidades conocidas). Dependabot avisara de las demas actualizaciones | Bajo |

## Datos y rendimiento

| Pendiente | Por que importa | Esfuerzo |
|---|---|---|
| Paginar las dos listas que aun se piden completas: los expedientes de un cliente (ficha y pagina Documentos) y la lista de expedientes de Documentos | El Calendario (Semana y Mes), la ficha (vencimientos y documentos) y las listas desplegables de clientes ya no traen todo. Quedan los expedientes de un solo cliente, que rara vez pasan de unas decenas, y el selector de expedientes de la pagina Documentos | Bajo |
| Copia automatica de los respaldos fuera del servidor y un aviso cuando un respaldo no corre | `npm run respaldar` (con `--verificar`) crea y prueba el respaldo, pero la copia a otro equipo o a la nube y la alerta de "no se hizo el respaldo de hoy" dependen de la infraestructura de cada despliegue | Bajo |

## Funcionalidad

| Pendiente | Por que importa | Esfuerzo |
|---|---|---|
| Enviar las alertas tambien por WhatsApp (u otro canal que no sea correo) | El correo ya funciona (`npm run enviar-alertas` y el boton *Enviar por correo*), pero muchos clientes responden antes por WhatsApp. Requiere una cuenta de un proveedor (WhatsApp Business API, Twilio u otro) con plantillas aprobadas, algo que debe contratar el estudio | Alto |
| Registrar tambien las consultas de lectura corrientes (ver la ficha de un cliente, listar expedientes) y las descargas hechas fuera del navegador | Hoy se anotan las consultas mas sensibles (abrir los documentos de un expediente) y las descargas CSV, pero esta ultima constancia la envia el navegador: quien llame a la API directamente y arme su propio archivo no deja descarga anotada. Cerrarlo exigiria generar el CSV en el servidor | Bajo |
| Traer las fechas oficiales de SUNAT y actualizar los vencimientos ya generados cuando cambia una fecha | La generacion mensual ya corre sola (`npm run generar-cronograma`), pero el contador sigue cargando las fechas a mano (SUNAT no ofrece una fuente oficial estable y legible por programa) y los vencimientos ya generados no se actualizan si despues cambia una fecha | Medio |
| Vencimientos para clientes con DNI sin RUC y obligaciones que no dependen del ultimo digito (fecha igual para todos) | El cronograma cubre a empresas y personas naturales con RUC de 11 digitos; las obligaciones anuales y trimestrales se cargan en los meses en que vencen. Falta cubrir a quien solo tiene DNI y las fechas unicas sin digito | Medio |

## Calidad y operacion

| Pendiente | Por que importa | Esfuerzo |
|---|---|---|
| Hacer obligatorio el trabajo `base-real` de la integracion continua (MySQL real) | Se agrego en modo informativo porque no se pudo probar en GitHub antes de subirlo; despues de su primera corrida verde se quita `continue-on-error` del trabajo en `.github/workflows/pruebas.yml` | Bajo |
| Monitoreo desde fuera del servidor y recoleccion central de logs | `npm run vigilar` corre en el mismo equipo (no avisa si todo el equipo cae) y los logs JSON quedan en el archivo de PM2; un servicio externo (UptimeRobot, Healthchecks) y un recolector (Loki, etc.) requieren contratar o instalar algo | Bajo |
| Exigir que la integracion continua pase antes de unir a `master` (proteccion de rama en GitHub) | Hoy el flujo corre y avisa, pero nada impide subir con pruebas rotas; es un ajuste del repositorio en GitHub, no del codigo | Bajo |
| Probar la instalacion con Docker (`docker-compose.yml`) en un equipo con Docker y publicarla con HTTPS | Se preparo (MySQL, API y nginx con un comando) pero no se pudo construir ni arrancar en el equipo de desarrollo; falta ensayarla y definir como se pone el certificado | Bajo |

## Pendientes de backend

Cosas que el rediseno del frontend (2026) deja listas pero que **necesitan cambios en la API**. El frontend no inventa rutas ni
campos: cuando el backend las ofrezca, la pantalla correspondiente se agrega sin tocar el resto.

| Pendiente | Que necesita el frontend de la API | Estado en el frontend |
|---|---|---|
| Documento con archivo adjunto | Hecho: `POST /api/expedientes/:id/archivos` y `GET /api/documentos/:id/archivo` | La pantalla Documentos sube y descarga; falta el boton Descargar en la ficha del cliente |
