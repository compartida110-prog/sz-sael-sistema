# Trabajo futuro

Mejoras identificadas que **no estan hechas todavia**. Estan ordenadas por prioridad dentro de cada grupo. Lo que ya esta
resuelto (validacion de entradas, limite de intentos de login, sesion verificada contra la base, cabeceras de seguridad, estado
"Vencido" calculado) no se repite aqui.

## Seguridad

| Pendiente | Por que importa | Esfuerzo |
|---|---|---|
| Sesion en cookie `HttpOnly` en lugar de `localStorage` (requiere tocar el frontend) | Hoy el token vive en `localStorage`: un fallo XSS lo expondria. Con cookie `HttpOnly` + `SameSite` el script de la pagina no puede leerlo | Medio (backend y frontend) |
| Cerrar sesion real (lista de tokens revocados o sesiones en base) y renovar el token | Hoy "Salir" solo borra el token del navegador; el token sigue valido hasta que vence (8 h). La baja de un usuario ya lo corta, pero un token robado de un usuario activo no se puede anular | Medio |
| Bloqueo por usuario (ademas de por IP) tras varios intentos fallidos | El limite actual es por IP; quien ataca desde muchas IPs sobre un mismo usuario no lo activa | Bajo |
| Cambio de contrasena desde el sistema y obligar a cambiar la inicial | Hoy la clave solo se fija al crear el usuario con `npm run crear-usuario` | Medio |
| Politica de contrasenas mas fuerte (longitud, lista de claves comunes) | Hoy el minimo es 8 caracteres | Bajo |
| Subida real de archivos con antivirus, limite de tamano y almacenamiento fuera del servidor web | Hoy solo se registra la ruta del documento (metadatos) | Alto |
| Revisar dependencias de forma periodica (`npm audit`, Dependabot) | Las vulnerabilidades aparecen con el tiempo; hoy se revisan a mano | Bajo |

## Datos y rendimiento

| Pendiente | Por que importa | Esfuerzo |
|---|---|---|
| Paginacion en los listados (`clientes`, `vencimientos`, `alertas`) | Hoy devuelven todo; con miles de filas la respuesta y la pantalla se vuelven lentas | Medio (backend y frontend) |
| Indice sobre `vencimientos_tributarios(estado, fecha_vencimiento)` si crece la tabla | El estado "Vencido" se calcula al leer; con muchos datos conviene indexar | Bajo |
| Sistema de migraciones numeradas con registro de cuales se aplicaron | Hoy las migraciones de `docs/migraciones/` se aplican a mano | Medio |
| Respaldos automaticos probados (restauracion verificada) y copia fuera del servidor | La guia describe el respaldo, pero no hay verificacion automatica | Bajo |

## Funcionalidad

| Pendiente | Por que importa | Esfuerzo |
|---|---|---|
| Envio real de alertas (correo o WhatsApp) | Hoy una alerta solo se "marca como enviada"; nadie recibe el aviso | Alto |
| Gestion de usuarios desde el sistema (alta, baja, cambio de rol) | Hoy se hace con el script `crear-usuario` o directamente en la base | Medio |
| Consulta de la bitacora de acciones en pantalla | Se registra, pero solo se ve entrando a la base | Bajo |
| Vencimientos recurrentes (mensual, anual) generados automaticamente | Hoy cada vencimiento se registra uno por uno | Medio |

## Calidad y operacion

| Pendiente | Por que importa | Esfuerzo |
|---|---|---|
| Integracion continua (ejecutar `npm test` en cada subida) | Hoy las pruebas se ejecutan a mano | Bajo |
| Pruebas de integracion contra una base MySQL real automatizadas | Las pruebas actuales simulan la base; `npm run prueba-humo` cubre el recorrido a mano | Medio |
| Registro de eventos estructurado y monitoreo (por ejemplo, avisar si `/api/salud` falla) | Hoy los errores salen solo por la consola del proceso | Medio |
| Contenedor (Docker) para instalar con un solo comando | Simplifica el despliegue y evita diferencias entre equipos | Medio |
