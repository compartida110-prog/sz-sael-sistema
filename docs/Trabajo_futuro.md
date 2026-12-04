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
| Consultar filtraciones conocidas (por ejemplo Have I Been Pwned) al elegir una clave | La caducidad ya existe (`PASSWORD_MAX_DIAS`) y la lista de claves comunes se amplio, pero sigue siendo una lista local escrita a mano; consultar un servicio externo exige salida a internet desde el servidor y enviar parte del hash de cada clave nueva | Bajo |
| Recuperar la contrasena sin ayuda del administrador (enlace por correo) | Hoy quien la olvida debe pedir al administrador que la restablezca; requiere envio de correo | Medio |
| Subida real de archivos con antivirus, limite de tamano y almacenamiento fuera del servidor web | Hoy solo se registra la ruta del documento (metadatos) | Alto |
| Subir `jsdom` (pruebas del frontend) de la 26 a la 31 cuando se deje de probar con Node 20 | La 31 pide Node 22.22 o superior y la integracion continua prueba con Node 20 y 22; mientras tanto se queda en la 26 (sin vulnerabilidades conocidas). Dependabot avisara de las demas actualizaciones | Bajo |

## Datos y rendimiento

| Pendiente | Por que importa | Esfuerzo |
|---|---|---|
| Que el Calendario (vistas Semana y Mes), la ficha del cliente y las listas desplegables dejen de traer todos los registros | `clientes`, `vencimientos` y `alertas` ya paginan donde se listan (Clientes, Calendario en Lista, Reportes, Panel, Bitacora, Usuarios), pero esas vistas piden el arreglo completo porque dibujan todo un mes o una lista entera | Medio |
| Copia automatica de los respaldos fuera del servidor y un aviso cuando un respaldo no corre | `npm run respaldar` (con `--verificar`) crea y prueba el respaldo, pero la copia a otro equipo o a la nube y la alerta de "no se hizo el respaldo de hoy" dependen de la infraestructura de cada despliegue | Bajo |

## Funcionalidad

| Pendiente | Por que importa | Esfuerzo |
|---|---|---|
| Envio real de alertas (correo o WhatsApp) | Hoy una alerta solo se "marca como enviada"; nadie recibe el aviso | Alto |
| Registrar tambien las consultas de lectura corrientes (ver la ficha de un cliente, listar expedientes) y las descargas hechas fuera del navegador | Hoy se anotan las consultas mas sensibles (abrir los documentos de un expediente) y las descargas CSV, pero esta ultima constancia la envia el navegador: quien llame a la API directamente y arme su propio archivo no deja descarga anotada. Cerrarlo exigiria generar el CSV en el servidor | Bajo |
| Generar el cronograma sin intervencion (tarea programada cada mes) y traer las fechas oficiales de SUNAT | Hoy el contador carga las fechas del mes y pulsa *Generar vencimientos*; los vencimientos ya generados no se actualizan si despues cambia una fecha | Medio |
| Vencimientos recurrentes de otras periodicidades (anuales, trimestrales) y de personas naturales | El cronograma cubre las obligaciones mensuales de clientes juridicos con RUC de 11 digitos | Medio |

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
| Sesion en cookie `HttpOnly` (reemplaza `localStorage`) | Login que fije la cookie (`SameSite`), `POST /api/auth/logout` que la borre y `GET /api/auth/yo` para conocer al usuario | `js/api.js` concentra el token (`getToken`, `setSesion`, `apiFetch`): solo hay que cambiar ese archivo |
| Documento con archivo adjunto | Subida de archivos (ver Seguridad) y una ruta para descargarlos | Hoy solo se registra la referencia |
