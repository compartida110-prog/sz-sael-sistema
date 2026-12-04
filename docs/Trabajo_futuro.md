# Trabajo futuro

Mejoras identificadas que **no estan hechas todavia**. Estan ordenadas por prioridad dentro de cada grupo. Lo que ya esta
resuelto (validacion de entradas, limite de intentos de login, sesion verificada contra la base, cabeceras de seguridad, estado
"Vencido" calculado) no se repite aqui.

## Seguridad

| Pendiente | Por que importa | Esfuerzo |
|---|---|---|
| Sesion en cookie `HttpOnly` en lugar de `localStorage` (requiere tocar backend y frontend) | Hoy el token vive en `localStorage`: un fallo XSS lo expondria. Con cookie `HttpOnly` + `SameSite` el script de la pagina no puede leerlo | Medio (backend y frontend) |
| Renovar el token (hoy dura 8 h y luego hay que ingresar de nuevo) y cerrar solo UNA sesion en vez de todas las de la persona | "Salir", cambiar la contrasena, restablecerla y dar de baja ya invalidan los tokens en el servidor (version de sesion), pero lo hacen para todos los equipos de esa persona a la vez; para cerrar solo uno haria falta una tabla de sesiones | Medio |
| Que el tope total de intentos por usuario (25 desde cualquier direccion) no se pueda usar para bloquear a otros a proposito | Desde una sola direccion ya no se puede dejar fuera a nadie (el bloqueo vale solo para ese equipo), pero quien use muchas direcciones distintas todavia puede llegar al tope y bloquear a un usuario, incluido un administrador, hasta que alguien lo desbloquee. Una verificacion adicional (CAPTCHA o aviso por correo al usuario) lo cerraria | Medio |
| Caducidad de contrasenas y lista de claves comunes mas completa | Hoy una clave nueva debe tener de 8 a 72 caracteres, no contener el usuario, no ser simple y no estar en una lista corta de claves conocidas; no caduca nunca y la lista es corta (no consulta un diccionario grande ni filtraciones conocidas) | Bajo |
| Recuperar la contrasena sin ayuda del administrador (enlace por correo) | Hoy quien la olvida debe pedir al administrador que la restablezca; requiere envio de correo | Medio |
| Subida real de archivos con antivirus, limite de tamano y almacenamiento fuera del servidor web | Hoy solo se registra la ruta del documento (metadatos) | Alto |
| Subir `jsdom` (pruebas del frontend) de la 26 a la 31 cuando se deje de probar con Node 20 | La 31 pide Node 22.22 o superior y la integracion continua prueba con Node 20 y 22; mientras tanto se queda en la 26 (sin vulnerabilidades conocidas). Dependabot avisara de las demas actualizaciones | Bajo |

## Datos y rendimiento

| Pendiente | Por que importa | Esfuerzo |
|---|---|---|
| Que el Calendario (vistas Semana y Mes), la ficha del cliente y las listas desplegables dejen de traer todos los registros | `clientes`, `vencimientos` y `alertas` ya paginan donde se listan (Clientes, Calendario en Lista, Reportes, Panel, Bitacora, Usuarios), pero esas vistas piden el arreglo completo porque dibujan todo un mes o una lista entera | Medio |
| Indice sobre `vencimientos_tributarios(estado, fecha_vencimiento)` si crece la tabla | El estado "Vencido" se calcula al leer; con muchos datos conviene indexar | Bajo |
| Respaldos automaticos probados (restauracion verificada) y copia fuera del servidor | La guia describe el respaldo, pero no hay verificacion automatica | Bajo |

## Funcionalidad

| Pendiente | Por que importa | Esfuerzo |
|---|---|---|
| Envio real de alertas (correo o WhatsApp) | Hoy una alerta solo se "marca como enviada"; nadie recibe el aviso | Alto |
| Registrar tambien las consultas sensibles (ver un expediente, exportar) y ampliar el antes/despues a las altas, las bajas y el cronograma | La bitacora ya guarda el antes y el despues de editar clientes, cambiar el estado de un vencimiento y cambiar el rol, nombre o correo de un usuario; faltan las consultas y las exportaciones (hoy no dejan huella), el detalle de las demas acciones, y buscar dentro del detalle | Medio |
| Generar el cronograma sin intervencion (tarea programada cada mes) y traer las fechas oficiales de SUNAT | Hoy el contador carga las fechas del mes y pulsa *Generar vencimientos*; los vencimientos ya generados no se actualizan si despues cambia una fecha | Medio |
| Vencimientos recurrentes de otras periodicidades (anuales, trimestrales) y de personas naturales | El cronograma cubre las obligaciones mensuales de clientes juridicos con RUC de 11 digitos | Medio |

## Calidad y operacion

| Pendiente | Por que importa | Esfuerzo |
|---|---|---|
| Exigir que la integracion continua pase antes de unir a `master` (proteccion de rama en GitHub) | Hoy el flujo corre y avisa, pero nada impide subir con pruebas rotas; es un ajuste del repositorio en GitHub, no del codigo | Bajo |
| Pruebas de integracion contra una base MySQL real automatizadas | Las pruebas actuales simulan la base; `npm run prueba-humo` cubre el recorrido a mano | Medio |
| Registro de eventos estructurado y monitoreo (por ejemplo, avisar si `/api/salud` falla) | Hoy los errores salen solo por la consola del proceso | Medio |
| Contenedor (Docker) para instalar con un solo comando | Simplifica el despliegue y evita diferencias entre equipos | Medio |

## Pendientes de backend

Cosas que el rediseno del frontend (2026) deja listas pero que **necesitan cambios en la API**. El frontend no inventa rutas ni
campos: cuando el backend las ofrezca, la pantalla correspondiente se agrega sin tocar el resto.

| Pendiente | Que necesita el frontend de la API | Estado en el frontend |
|---|---|---|
| Sesion en cookie `HttpOnly` (reemplaza `localStorage`) | Login que fije la cookie (`SameSite`), `POST /api/auth/logout` que la borre y `GET /api/auth/yo` para conocer al usuario | `js/api.js` concentra el token (`getToken`, `setSesion`, `apiFetch`): solo hay que cambiar ese archivo |
| Fecha de cumplimiento del vencimiento | Campo `fecha_cumplimiento` al marcar como cumplido | Hoy solo se envia `{ "estado": "Cumplido" }` |
| Documento con archivo adjunto | Subida de archivos (ver Seguridad) y una ruta para descargarlos | Hoy solo se registra la referencia |
