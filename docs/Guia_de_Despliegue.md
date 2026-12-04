# Guia de despliegue

Sistema Web de Gestion de Clientes y Expedientes Tributarios — GRUPO S & Z SAEL SAC.

Esta guia describe como instalar el sistema en un servidor propio. Los pasos se basan en el codigo
del repositorio (`backend/`, `frontend/`, `docs/modelo_base_datos.sql`).

## 1. Requisitos del servidor

- Node.js 20 o superior (se recomienda la version LTS actual, 22). Node 18 ya no tiene soporte.
- MySQL 8 o MariaDB.
- Un servidor web (se usa nginx como ejemplo) para publicar el frontend y reenviar `/api` al backend.
- Recomendado: un certificado HTTPS (por ejemplo con Let's Encrypt), porque el sistema maneja datos de clientes.

## 2. Base de datos

1. Crear un usuario de MySQL **propio del sistema** (no usar `root`) con permisos solo sobre la base:

   ```sql
   CREATE USER 'sz_sael'@'localhost' IDENTIFIED BY '<contrasena-segura>';
   ```

2. Cargar el script del modelo (crea la base `sz_sael_gestion`, las tablas y los 3 roles):

   ```
   mysql -u root -p < docs/modelo_base_datos.sql
   ```

3. Dar permisos al usuario del sistema:

   ```sql
   GRANT SELECT, INSERT, UPDATE, DELETE ON sz_sael_gestion.* TO 'sz_sael'@'localhost';
   ```

> **En Windows:** `mysql.exe` normalmente no esta en el PATH y PowerShell no acepta `<` para leer archivos.
> Ejecute el comando asi (ajuste la version de MySQL en la ruta si es distinta):
>
> ```
> cmd /c '"C:\Program Files\MySQL\MySQL Server 9.7\bin\mysql.exe" -u root -p < docs\modelo_base_datos.sql'
> ```
>
> Tambien sirve abrir MySQL Workbench y ejecutar el archivo con *File > Open SQL Script*. Los comandos
> `CREATE USER` y `GRANT` de arriba se pueden escribir directamente en la consola `mysql -u root -p` o en Workbench.

> **Actualizar una base existente: `npm run migrar`.** Aplica en orden las migraciones de `docs/migraciones/` que falten y las anota en la tabla `migraciones_aplicadas`; ejecutarlo de nuevo no repite nada. Haga antes un respaldo y ejecutelo **antes de arrancar la version nueva de la API**:
>
> ```
> cd backend
> npm run migrar -- --estado        # muestra cuales estan aplicadas y cuales faltan (no cambia datos)
> npm run migrar                    # aplica las pendientes
> ```
>
> Las migraciones cambian la estructura, y el usuario `sz_sael` de la API solo tiene `SELECT/INSERT/UPDATE/DELETE`: indique otro usuario con `MIGRAR_DB_USER` y `MIGRAR_DB_PASSWORD` (por ejemplo `root`, o uno con `ALTER`, `CREATE`, `INDEX` y `DROP` sobre la base). Funciona igual en una base nueva (creada con `modelo_base_datos.sql`, que ya incluye todo: las migraciones no hacen nada y quedan anotadas) y en una que se migro a mano antes de existir el registro. `npm run migrar -- --simular` termina con codigo 2 si hay pendientes, util para revisarlo en un script de despliegue.
>
> **Aviso al arrancar.** Al iniciar, la API consulta (solo lectura, con su propio usuario) la tabla `migraciones_aplicadas` y escribe en el log un `Aviso:` si faltan migraciones, con sus nombres, o si la base no tiene el registro todavia (en una base nueva ejecute `npm run migrar` una vez para dejarlo; no cambia nada). El aviso no impide arrancar, salvo con `EXIGIR_MIGRACIONES=true`. Si la carpeta `docs/migraciones/` no esta junto al backend o la base no responde en 5 segundos, avisa que no pudo comprobar y arranca igual.
>
> **Aplicar a mano una migracion** (alternativa a `npm run migrar`): revise la carpeta `docs/migraciones/`. Cada archivo explica cuando
> hace falta (por ejemplo, `001_quitar_indice_duplicado.sql` elimina un indice repetido de `clientes`, y `002_cronograma_obligaciones.sql` crea la tabla del cronograma de obligaciones, necesaria para la pantalla *Cronograma de obligaciones*). Una base nueva no necesita ninguna.
>
> **`003_cambio_de_password_obligatorio.sql` es obligatoria** en una base anterior: agrega la columna `usuarios.debe_cambiar_password`, que el inicio de sesion lee. **Aplicarla antes de arrancar la version nueva de la API**; sin ella el login falla con error de servidor. Es segura de repetir y los usuarios que ya existen quedan sin obligacion de cambiar su clave.
>
> **`004_sesiones_revocables_y_bloqueo_por_usuario.sql` tambien es obligatoria** en una base anterior: agrega `version_sesion`, `intentos_fallidos` y `bloqueado_hasta` a `usuarios`, que el login y cada peticion autenticada leen. **Aplicarla antes de arrancar la version nueva de la API** (sin ella, nadie puede ingresar). Es segura de repetir; las sesiones abiertas siguen valiendo hasta que venzan o se cierren.
>
> **`005_bitacora_detalle_del_cambio.sql` tambien es obligatoria** en una base anterior: agrega la columna `bitacora.detalle` (JSON) donde se guarda el antes y el despues de cada cambio; la API la lee en cada consulta de la bitacora y la escribe al editar clientes, vencimientos y usuarios. **Aplicarla antes de arrancar la version nueva de la API** (`npm run migrar` ya la incluye). Es segura de repetir; las filas antiguas quedan sin detalle.
>
> **`006_bloqueo_por_usuario_y_equipo.sql` tambien es obligatoria** en una base anterior: crea la tabla `intentos_login` (contrasenas incorrectas por usuario y direccion IP), que el inicio de sesion consulta. **Aplicarla antes de arrancar la version nueva de la API** (sin ella, nadie puede ingresar; `npm run migrar` ya la incluye). Es segura de repetir y no toca datos. **Detras de nginx hay que definir `TRUST_PROXY=1`**: el bloqueo por equipo usa la direccion IP real de quien ingresa; sin eso todos compartirian la del proxy y se comportaria como un bloqueo del usuario entero.
>
> **`007_indice_vencimientos_estado_fecha.sql` es opcional**: agrega un indice sobre `vencimientos_tributarios(estado, fecha_vencimiento)` que acelera las cuentas de "vencidos" y "proximos 7 dias" cuando la tabla crece (con 200 mil filas, de 97 a 42 ms los vencidos). No cambia ningun resultado ni dato. Una base nueva ya lo incluye.
>
> **`008_fecha_de_cumplimiento.sql` es obligatoria** en una base anterior: agrega `vencimientos_tributarios.fecha_cumplimiento`, que leen los listados de vencimientos. **Aplicarla antes de arrancar la version nueva de la API** (`npm run migrar` ya la incluye). Es segura de repetir; los vencimientos que ya estaban Cumplidos quedan sin fecha registrada.
> 
> **`009_caducidad_de_contrasenas.sql` es obligatoria** en una base anterior: agrega `usuarios.password_cambiada_en`, que la API escribe al cambiar o restablecer una contrasena (con `PASSWORD_MAX_DIAS` en 0 la caducidad esta apagada, pero la columna se escribe igual). **Aplicarla antes de arrancar la version nueva de la API.** Los usuarios existentes quedan con la fecha de ese dia: el plazo de todos empieza a contar desde la migracion.

> **`010_sesiones_renovables.sql` es obligatoria** en una base anterior: crea la tabla `sesiones`, que el inicio de sesion y cada peticion autenticada consultan (sin ella, nadie puede ingresar). **Aplicarla antes de arrancar la version nueva de la API** (`npm run migrar` ya la incluye). Es segura de repetir y no toca datos. Las sesiones abiertas antes de actualizar siguen valiendo hasta que venzan (8 horas como maximo) y se cambian por una sesion nueva en la primera renovacion.

> **`012_cronograma_por_tipo_de_cliente.sql` es obligatoria** en una base anterior: agrega `cronograma_obligaciones.aplica_a` (empresas o personas naturales), que leen la lista y la carga del cronograma. **Aplicarla antes de arrancar la version nueva de la API** (`npm run migrar` ya la incluye). Es segura de repetir; las fechas ya cargadas quedan como de empresas, que es a quienes se aplicaban.

> **`013_archivos_de_documentos.sql` es obligatoria** en una base anterior: agrega a `documentos` las columnas del archivo guardado (`archivo_guardado`, `tipo_mime`, `tamano_bytes`, `sha256`), que devuelven los listados de documentos. **Aplicarla antes de arrancar la version nueva de la API** (`npm run migrar` ya la incluye). Es segura de repetir; los documentos existentes quedan como solo referencia.

> **`011_correo_recuperacion_y_alertas.sql` solo hace falta antes de configurar el correo** (`SMTP_HOST`): crea la tabla `recuperaciones_password` y agrega a `alertas` las columnas `canal`, `destinatario` y `error_envio`. Sin correo configurado el sistema no las usa. `npm run migrar` ya la incluye y es segura de repetir.

## 3. Backend

```
cd backend
npm install --omit=dev
cp .env.example .env
```

Editar `.env` con los valores reales:

| Variable | Descripcion |
|---|---|
| `PORT` | Puerto de la API (por defecto 4000) |
| `DB_HOST`, `DB_PORT` | Servidor y puerto de MySQL |
| `DB_USER`, `DB_PASSWORD` | Usuario `sz_sael` y la contrasena creados en el paso 2. **No dejar `root`**: el backend no debe conectarse con la cuenta administradora de MySQL |
| `DB_NAME` | `sz_sael_gestion` |
| `JWT_SECRET` | **Cadena larga y aleatoria**. Nunca dejar el valor de ejemplo |
| `JWT_EXPIRES_IN` | Duracion de cada token (por defecto `8h`). El navegador lo renueva solo mientras se usa el sistema (al pasar la mitad de su vida) |
| `SESION_MAX_HORAS` | Limite absoluto de una sesion desde el ingreso, aunque se renueve (por defecto `72`). Pasado el limite hay que volver a escribir la contrasena. Entero de 1 o mas |
| `CORS_ORIGIN` | Origenes del frontend que pueden llamar a la API desde el navegador, separados por comas y sin `/` final (por ejemplo `https://sistema.tu-dominio.com`). **Nunca `*`**. Si no se define, solo se acepta `http://localhost:8080` y `http://127.0.0.1:8080`. **No hace falta** si nginx publica el frontend y `/api` en el mismo dominio (como en el paso 4). Para probar en la PC con `npm start` del frontend, usar `http://localhost:5500` |
| `COOKIE_SECURE` | La sesion del navegador va en una cookie `HttpOnly` y `SameSite=Strict` (el JavaScript de la pagina no puede leerla). Sin definir, la cookie es `Secure` cuando la peticion llega por HTTPS (con nginx hace falta `TRUST_PROXY=1`). **Con HTTPS, poner `true`**; `false` solo si el sistema se usa por HTTP en una red interna. Con el frontend y `/api` en el mismo dominio no hace falta nada mas; si estan en dominios o puertos distintos, el origen del frontend debe estar en `CORS_ORIGIN` (el navegador envia la cookie con `credentials`) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_CIFRADO`, `SMTP_USUARIO`, `SMTP_PASSWORD` | Servidor de correo saliente. **Sin `SMTP_HOST` el correo queda desactivado** y no cambia nada. Puerto por defecto 587; `SMTP_CIFRADO` = `starttls` (por defecto: se niega a enviar sin cifrado), `implicito` (puerto 465) o `ninguno` (solo un servidor de la misma maquina). Ver *Correo* mas abajo |
| `CORREO_REMITENTE`, `APP_URL` | Obligatorias con `SMTP_HOST`. El remitente (`Estudio SZ SAEL <no-responder@mi-dominio.pe>`) y la direccion publica del sistema (`https://sistema.mi-dominio.pe`, con `https` en produccion), que arma el enlace de recuperacion |
| `CORREO_FIRMA`, `ALERTAS_COPIA` | Opcionales: el nombre del estudio al pie de los avisos y una direccion que recibe copia oculta de cada alerta enviada a un cliente |
| `RECUPERACION_MINUTOS`, `RECUPERACION_MAX_SOLICITUDES` | Cuanto vale el enlace de recuperacion (por defecto 30 minutos) y cuantos enlaces puede pedir una misma direccion IP cada 15 minutos (por defecto 5) |
| `LOGIN_MAX_INTENTOS` | Intentos de inicio de sesion **fallidos** permitidos por direccion IP en cada ventana (por defecto `10`). Pasado el limite la API responde 429 |
| `LOGIN_VENTANA_MIN` | Duracion de esa ventana en minutos (por defecto `15`) |
| `LOGIN_USUARIO_MAX_INTENTOS` | Contrasenas incorrectas **seguidas de un mismo usuario desde una misma direccion IP** antes de bloquearlo **solo desde esa direccion** (por defecto `5`): el usuario sigue pudiendo ingresar desde otro equipo, asi que nadie puede dejar fuera a otra persona repitiendo su nombre. Es aparte del limite por IP |
| `LOGIN_USUARIO_MAX_INTENTOS_TOTAL` | Contrasenas incorrectas seguidas de un mismo usuario **desde cualquier direccion** antes de bloquearlo en todas (por defecto `25`; debe ser mayor que el anterior). Frena un ataque repartido entre muchas direcciones |
| `LOGIN_USUARIO_BLOQUEO_MIN` | Minutos que dura cualquiera de los dos bloqueos (por defecto `15`). Un administrador puede levantarlos antes desde *Usuarios* |
| `PASSWORD_MAX_DIAS` | Dias que dura una contrasena (por defecto `0` = nunca caduca; por ejemplo `90`). Al vencer, la persona puede ingresar pero solo para elegir una nueva en *Mi cuenta* (igual que con una provisional; la API responde 403 `CAMBIO_PASSWORD_OBLIGATORIO` con `motivo: "vencida"`). El plazo se cuenta desde el ultimo cambio o restablecimiento. Requiere la migracion 009 |
| `LOG_FORMATO` | `texto` (por defecto) o `json`. Con `json` cada evento sale como una linea JSON (`fecha`, `nivel`, `mensaje`, `error`, y `id` y `ruta` de la peticion), lista para un recolector de logs (PM2, Docker, journald, Loki...) |
| `LOG_PETICIONES` | `true` o `false` (por defecto `false`). Con `true` se escribe ademas una linea por peticion: metodo, ruta **sin parametros**, estado, milisegundos, usuario e IP. Nunca se escriben cuerpos, cabeceras ni tokens |
| `EXIGIR_MIGRACIONES` | `true` o `false` (por defecto `false`). Al arrancar, la API siempre avisa si faltan migraciones de la base; con `true` ademas **no arranca** hasta que se apliquen (`npm run migrar`). Recomendado en produccion: evita levantar una version nueva sobre una base sin actualizar |
| `TRUST_PROXY` | Numero de proxies de confianza delante de la API. **Con nginx poner `1`**; sin proxy dejarlo sin definir. Sin esto, el limite de intentos veria siempre la IP de nginx y todos los usuarios compartirian el mismo cupo |

**El `JWT_SECRET` debe ser propio de este servidor**: generado aqui, distinto al de cualquier otro entorno y distinto al del ejemplo. El backend **no arranca** si falta, si conserva el valor de ejemplo o si tiene menos de 16 caracteres (tampoco arranca en produccion con `DB_USER=root` o sin `DB_PASSWORD`); el mensaje de error indica que variable corregir.

Para generar un `JWT_SECRET` seguro: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.

### Crear el primer usuario administrador

El script SQL no crea usuarios, asi que hay que crear el primero con el comando incluido
(la contrasena se pasa por variable de entorno para que no quede en el historial):

```
NUEVO_PASSWORD='una-clave-segura-123' npm run crear-usuario -- admin "Nombre Apellido" correo@empresa.com Administrador
```

Ese formato es para Linux/macOS o Git Bash. En **PowerShell de Windows** la variable se define aparte:

```
$env:NUEVO_PASSWORD='una-clave-segura-123'; npm run crear-usuario -- admin "Nombre Apellido" correo@empresa.com Administrador; Remove-Item Env:NUEVO_PASSWORD
```

Roles disponibles: `Administrador`, `Contador`, `Asistente` (ver permisos en el Manual de usuario).
La contrasena debe tener al menos 8 caracteres (maximo 72) y distinta del nombre de usuario; se guarda solo como hash.

La contrasena que se fija aqui es **provisional**: el usuario queda marcado con `debe_cambiar_password` y, al ingresar la primera vez, el sistema le exige elegir una propia (pantalla *Mi cuenta*) antes de usar nada mas; hasta entonces la API responde 403 con `codigo: "CAMBIO_PASSWORD_OBLIGATORIO"` en todas las rutas salvo el cambio de contrasena. Una vez que existe un administrador, los demas usuarios se crean desde la pantalla *Usuarios* del sistema; este comando queda para el primer administrador y para recuperar el acceso si todos los administradores quedaran bloqueados.

### Probar el sistema con datos de ejemplo (solo en equipos de prueba)

Para ver el sistema funcionando sin informacion real, cargue los datos ficticios de
`docs/datos_de_prueba.sql` (6 clientes, 4 expedientes, 3 documentos, 7 vencimientos y 7 alertas;
las fechas se calculan a partir del dia en que se cargan). Debe hacerse **despues** de cargar
`modelo_base_datos.sql` y de crear al menos un usuario, y sobre una base recien creada:

```
mysql -u root -p < docs/datos_de_prueba.sql
```

(En Windows/PowerShell use `cmd /c` como se explica en la seccion 2. El script tambien se puede cargar con el usuario `sz_sael`: `mysql -u sz_sael -p < docs/datos_de_prueba.sql`.)

Para tener un usuario de cada rol (cambie la clave por una suya; cada uno debera cambiarla en su primer ingreso, como se explica arriba):

```
cd backend
NUEVO_PASSWORD='clave-de-prueba-1' npm run crear-usuario -- admin    "Admin Prueba"    admin@prueba.com    Administrador
NUEVO_PASSWORD='clave-de-prueba-1' npm run crear-usuario -- contador "Contador Prueba" contador@prueba.com Contador
NUEVO_PASSWORD='clave-de-prueba-1' npm run crear-usuario -- asistente "Asistente Prueba" asistente@prueba.com Asistente
```

**No cargue estos datos en el sistema de produccion.** Para empezar de cero en un equipo de prueba, ejecute
`DROP DATABASE sz_sael_gestion;` y vuelva a cargar `modelo_base_datos.sql` (esto borra todos los datos).

### Mantener el servicio encendido

Con un gestor de procesos, por ejemplo PM2:

```
npm install -g pm2
pm2 start src/server.js --name sz-sael-api
pm2 save
pm2 startup
```

Los logs (`pm2 logs sz-sael-api`) salen en texto legible; con `LOG_FORMATO=json` y `LOG_PETICIONES=true` salen estructurados y cada respuesta lleva la cabecera `X-Request-Id`, que es el mismo `id` de las lineas de log de esa peticion: si una persona reporta un error, pida ese id y busquelo en el log.

Verificar que responde: `curl http://localhost:4000/api/salud` debe devolver `{"estado":"ok", ...}`. Si MySQL no responde, devuelve `503` con `"bd":"sin conexion"`.

### Correo: recuperar la contrasena y avisar las alertas

Con `SMTP_HOST` configurado (y la migracion 011 aplicada) se activan dos funciones; sin el, el sistema funciona como siempre:

- **Recuperar la contrasena.** La pantalla de ingreso muestra *¿Olvido su contrasena?*. La persona escribe el correo de su usuario y recibe un enlace de un solo uso (vale `RECUPERACION_MINUTOS`); al elegir la nueva se cierran todas sus sesiones y se levanta cualquier bloqueo por intentos fallidos. La respuesta es siempre la misma exista o no el correo (no revela quien tiene cuenta), y en la base solo se guarda el SHA-256 del codigo. Cuando un usuario se bloquea por el tope de intentos (25 desde cualquier direccion) tambien recibe un aviso con esta salida, de modo que nadie puede dejar fuera a otro sin que se entere y sin que pueda desbloquearse solo.
- **Enviar las alertas a los clientes.** En *Reportes*, cada alerta programada tiene *Enviar por correo* (ademas de *Marcar enviada*). Escribe al correo registrado del cliente, con copia oculta a `ALERTAS_COPIA` si esta definida, y la alerta queda enviada con su canal y destinatario. Para enviarlas todas cada dia: `npm run enviar-alertas` (con `-- --simular` solo muestra a quien se enviaria; `-- --limite=N` acota la corrida). Programelo una vez al dia, por ejemplo `0 8 * * *  cd /ruta/sz-sael/backend && npm run enviar-alertas --silent >> /var/log/sz-sael-alertas.log 2>&1`. Sale con codigo 1 si algun envio fallo; las alertas de clientes sin correo se listan como `SIN CORREO` en cada corrida hasta que se registre el correo. Una alerta se reserva antes de enviarse (dos corridas a la vez no duplican avisos) y, si el envio falla, vuelve a *Programada* con el motivo para reintentar.

**Probar la configuracion.** Con el servidor ya configurado, `npm run enviar-alertas -- --simular` comprueba que haya alertas y correos, y pedir un enlace de recuperacion desde la pantalla de ingreso con su propio correo prueba el envio real. El sistema nunca escribe las contrasenas, los codigos ni los enlaces en el log.

**Antes de activar el envio a clientes**: son mensajes automaticos a terceros. Confirme que los clientes aceptaron recibir avisos en el correo registrado (la ley peruana de proteccion de datos personales pide su consentimiento para tratar su correo con esta finalidad) y use un remitente de su propio dominio con SPF/DKIM configurados, o los avisos terminaran en correo no deseado.

### Archivos de los expedientes (subir y descargar)

Es opcional y esta apagado por defecto: sin `UPLOADS_DIR` solo se registra la referencia del documento, como siempre. Para activarlo, defina en el `.env` (con la migracion 013 aplicada):

- `UPLOADS_DIR`: carpeta donde se guardan los archivos. Debe estar **fuera** de la carpeta del frontend (nunca se sirve como pagina: se entregan solo por la API autenticada, siempre como adjunto) y ser escribible solo por el usuario que corre la API. Con Docker ya viene configurada (`/app/archivos`, en el volumen `archivos`).
- `UPLOAD_MAX_MB`: tamano maximo por archivo (10 por defecto, tope 100). **nginx debe permitir un poco mas**: `client_max_body_size 12m;` dentro de `location /api/` (en la imagen Docker ya esta); con el limite por defecto de nginx (1 MB) las subidas fallan.
- `ANTIVIRUS_CMD` (recomendado): comando que revisa cada archivo antes de guardarlo; `{archivo}` es donde va la ruta. Convencion de salida: `0` limpio, `1` infectado, cualquier otra = no se pudo revisar (la subida se rechaza: no se acepta lo que no se pudo analizar). Se ejecuta sin shell; lo que va entre comillas dobles es una sola parte. Ejemplo con ClamAV: `ANTIVIRUS_CMD=clamdscan --no-summary --fdpass {archivo}`. Sin esta variable los archivos se guardan sin analisis antivirus (el tipo y el tamano se validan igual).

Lo que el sistema garantiza: solo se aceptan PDF, PNG, JPG, DOC, DOCX, XLS y XLSX y el **contenido** debe corresponder a la extension (un ejecutable renombrado a `.pdf` se rechaza); el archivo se guarda con un nombre al azar (el nombre original queda en la base, no en el disco); si el antivirus o la base fallan no queda un archivo a medias; y cada subida y descarga queda en la Bitacora. Lo que **no** hace: no descomprime ni inspecciona el interior de los Office (para eso esta el antivirus) y no cifra los archivos en disco (use el cifrado del disco o del volumen).

**Respaldos:** `npm run respaldar` respalda solo la base de datos. Incluya la carpeta `UPLOADS_DIR` en la copia de seguridad del servidor (con Docker, el volumen `archivos`); sin ella, tras una restauracion los documentos existirian en la base pero sus archivos no.

### Generar el cronograma cada mes sin intervencion

`npm run generar-cronograma` crea los vencimientos (y sus alertas) de un mes con las fechas ya cargadas en la pantalla *Cronograma*, igual que el boton *Generar vencimientos*: `-- --siguiente` genera el mes que viene (para tenerlo listo antes), `-- --periodo=AAAA-MM` uno concreto, `-- --dias=N` los dias de anticipacion de las alertas (5 por defecto) y `-- --simular` solo cuenta lo que crearia. Es segura de repetir (no duplica). Programela el dia 1 de cada mes, por ejemplo `0 7 1 * *  cd /ruta/sz-sael/backend && npm run generar-cronograma --silent >> /var/log/sz-sael-cronograma.log 2>&1`. Sale con codigo 1, y lo explica en su salida, si el mes no tiene fechas cargadas (no crea nada) o si hay clientes juridicos activos sin fecha para su ultimo digito. Las fechas oficiales las sigue cargando el contador: el sistema no las baja de la SUNAT.

### Vigilar que el sistema responda

`npm run vigilar` (en `backend/`) pide `GET /api/salud` y sale con codigo `0` si la API **y la base de datos** responden, o `1` si no; imprime una sola linea (`OK ok (12 ms)` o `FALLO responde 503, base de datos: sin conexion (9 ms)`). Programelo **cada minuto** desde el Programador de tareas de Windows o desde cron:

```
* * * * * cd /ruta/al/proyecto/backend && ALERTA_WEBHOOK_URL="<direccion del aviso>" npm run vigilar >> /var/log/sz-sael-vigilar.log 2>&1
```

Con `ALERTA_WEBHOOK_URL` envia un mensaje (`{ "text": ..., "content": ... }`, lo aceptan Slack, Teams con webhook entrante, Discord y ntfy) **solo cuando el sistema cae** (tras `VIGILAR_FALLOS` fallos seguidos, por defecto 2, para que un tropiezo aislado no despierte a nadie) **y cuando se recupera**; no repite el aviso en cada corrida. La direccion del webhook es un secreto: va en la variable de entorno, no en el repositorio, y el script nunca la imprime. Otras variables: `API_URL` (por defecto `http://localhost:4000/api`), `VIGILAR_PLAZO_MS` (5000) y `VIGILAR_ARCHIVO` (donde recuerda el estado entre corridas). Un servicio externo de monitoreo (UptimeRobot, Healthchecks, etc.) que consulte `/api/salud` cumple lo mismo desde afuera, y es lo recomendable si el propio servidor se apaga (este script corre en el mismo equipo, asi que no avisa si todo el equipo cae).

Para una revision rapida de todo el recorrido (login, clientes, vencimientos, alertas) con la API encendida, y **solo en una base de prueba**:

```
cd backend
SMOKE_USUARIO=admin SMOKE_PASSWORD="<clave>" npm run prueba-humo
```

Cada paso muestra `OK` o `FALLO`. La clave se lee de la variable de entorno y no se guarda.

## 4. Frontend y proxy (nginx)

El frontend es HTML/CSS/JS estatico: se copia la carpeta `frontend/` al servidor web. Fuera de
`localhost`, el frontend llama a la API en la **misma direccion, ruta `/api`**, por lo que nginx
debe reenviar esa ruta al backend:

```nginx
server {
    listen 80;
    server_name sistema.tu-dominio.com;

    root /var/www/sz-sael/frontend;
    index index.html;

    location /api/ {
        client_max_body_size 12m;   # subida de archivos de expedientes (UPLOAD_MAX_MB + margen)
        proxy_pass http://127.0.0.1:4000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Si se prefiere alojar la API en otro dominio, descomentar y ajustar la linea `window.API_BASE_URL = "https://api.tu-dominio.com/api";`
en `frontend/js/config.js` (las paginas ya no admiten scripts en linea, ver la politica de seguridad de abajo) y permitir ese origen en
`CORS_ORIGIN` del backend y en `connect-src` de la politica de seguridad.

### Politica de seguridad de contenido (CSP)

Cada pagina del frontend incluye una `<meta http-equiv="Content-Security-Policy">` estricta: solo se cargan scripts, estilos, fuentes e
imagenes del propio sitio (sin CDN, sin scripts ni estilos en linea). La meta trae `connect-src 'self' http://localhost:4000`:
el segundo origen solo sirve para desarrollar en la PC. **En produccion** con nginx y `/api` en el mismo dominio basta `connect-src 'self'`
(se puede dejar la meta tal cual: `localhost:4000` no se usa). Si la API esta en otro dominio, agregar su origen a `connect-src` en las metas.

Ademas, en nginx conviene enviar la misma politica como cabecera (la cabecera es la que cubre tambien las directivas que una meta no admite,
como `frame-ancestors`) y la pagina 404 propia:

```nginx
    add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "no-referrer" always;
    error_page 404 /404.html;
```

### Probar el frontend en la propia PC (sin nginx)

Con el backend encendido (`cd backend && npm start`), en otra terminal:

```
cd frontend
npm start
```

Abrir `http://localhost:5500`. Este servidor es solo para pruebas; en un servidor real se usa nginx como se muestra arriba.
En `localhost` el frontend llama a la API en `http://localhost:4000/api` automaticamente.

## 5. Lista de verificacion de seguridad

- [ ] `JWT_SECRET` aleatorio, generado en este servidor y distinto al del ejemplo y al de cualquier otro entorno.
- [ ] `COOKIE_SECURE=true` con HTTPS (la cookie de sesion no viaja nunca por HTTP plano).
- [ ] `TRUST_PROXY=1` definido si hay nginx delante (para que el limite de intentos de login funcione por usuario y no por proxy).
- [ ] `CORS_ORIGIN` lista solo los dominios reales del frontend (sin `*`), o no se define si todo va por el mismo dominio.
- [ ] El archivo `.env` no esta en el repositorio (ya esta en `.gitignore`) y solo lo puede leer el usuario del servicio.
- [ ] La base de datos usa un usuario propio con permisos limitados, no `root`.
- [ ] El sitio se sirve por HTTPS.
- [ ] El puerto 4000 y el de MySQL no estan abiertos a internet (solo `localhost`; el acceso publico es por nginx).
- [ ] Contrasenas de usuarios con al menos 8 caracteres; cada persona con su propia clave (la provisional se cambia al primer ingreso) y de baja, desde *Usuarios*, quien deje de usar el sistema.

## 6. Respaldos

El respaldo lo hace el propio proyecto, sin instalar nada mas que los programas `mysqldump` y `mysql` (vienen con MySQL/MariaDB; si no estan en el PATH, `MYSQLDUMP_BIN` y `MYSQL_BIN` en el `.env` dicen donde estan):

```
cd backend
npm run respaldar
```

Crea `backend/respaldos/sz_sael_AAAAMMDD-HHMMSS.sql.gz` con su huella `.sha256`, y borra los de mas de `RESPALDO_DIAS` dias (14 por defecto; `0` = no borrar nunca). `RESPALDO_DIR` cambia la carpeta (que git ignora). La contrasena de la base no va en la linea de comandos: se entrega a `mysqldump` en un archivo temporal que solo lee quien lo crea y que se borra al terminar. Si `mysqldump` falla, no queda un respaldo a medias y el mensaje dice por que.

**Un respaldo que nunca se probo no es un respaldo.** Para comprobarlo:

```
npm run respaldar -- --verificar
```

Restaura el respaldo mas reciente (o el que se indique: `-- --verificar ruta/al/archivo.sql.gz`) en una base temporal `<DB_NAME>_verif`, compara el numero de filas de cada tabla con el de la base real, y borra la temporal. Nunca toca la base real: el nombre temporal debe terminar en `_verif`. Como el usuario de la API no debe poder crear bases, la verificacion usa `MIGRAR_DB_USER` y `MIGRAR_DB_PASSWORD` (un usuario con permiso de crear y borrar bases). Hagala al menos una vez al instalar y despues de cambiar de servidor o de version de MySQL.

Programar el respaldo diario y la verificacion semanal:

```
# cron (Linux): respaldo a las 02:30 y verificacion los domingos a las 03:30
30 2 * * *  cd /ruta/sz-sael/backend && npm run respaldar --silent >> /var/log/sz-sael-respaldo.log 2>&1
30 3 * * 0  cd /ruta/sz-sael/backend && npm run respaldar --silent -- --verificar >> /var/log/sz-sael-respaldo.log 2>&1
```

En Windows se programa lo mismo con el Programador de tareas (accion: `npm.cmd`, argumentos `run respaldar`, carpeta de inicio: `backend`).

Recomendaciones:

- Para el respaldo basta un usuario de MySQL de solo lectura (`SELECT`, `SHOW VIEW`, `TRIGGER`); si `mysqldump` pide `RELOAD` o `PROCESS`, concedalo solo a ese usuario. Puede ser distinto del de la API (`DB_USER`/`DB_PASSWORD` del `.env` se usan por defecto).
- **Copiar los respaldos fuera del servidor** (otro equipo, almacenamiento en la nube, disco externo): si el servidor se pierde, los respaldos que estaban en el, tambien. Los archivos `.sql.gz` contienen datos de los clientes y las claves cifradas de los usuarios: guardelos con el mismo cuidado que la base.
- Para restaurar: `gunzip -c respaldo.sql.gz | mysql -u USUARIO -p` (el volcado ya incluye la creacion de la base). Con `sha256sum -c respaldo.sql.gz.sha256` se comprueba que el archivo no se corrompio al copiarlo.
- La verificacion avisa si algo falla; revise el registro del programador de tareas de vez en cuando (un respaldo que dejo de correr sin que nadie lo note es el peor caso).

### Instalar con Docker

Alternativa a las secciones 2 a 4: la carpeta del proyecto incluye `docker-compose.yml`, que levanta MySQL, la API y nginx (con el frontend) con un solo comando. Requiere Docker con Compose.

```
cp docker/ejemplo.env .env
# editar .env: DB_PASSWORD, DB_ROOT_PASSWORD y JWT_SECRET (aleatorio, largo); PUERTO_WEB si no se quiere el 8080
docker compose up -d --build
```

- La primera vez, MySQL crea la base con `docs/modelo_base_datos.sql`; en cada arranque la API aplica las migraciones pendientes (`npm run migrar`) antes de iniciar. Los datos viven en el volumen `datos-mysql`.
- El sistema queda en `http://localhost:8080` (o el `PUERTO_WEB` elegido). La API no se publica: solo se llega a ella por nginx (`/api/`). Para HTTPS, ponga delante su propio proxy o certificado (el `nginx.conf` de `docker/` sirve HTTP).
- Crear el primer administrador:

```
docker compose run --rm -e NUEVO_PASSWORD=ClaveProvisional123 api npm run crear-usuario -- admin "Nombre Apellido" correo@estudio.pe Administrador
```

  (los argumentos son los mismos de la seccion "Crear el primer usuario administrador"; la clave provisional se cambia al primer ingreso).
- Respaldo desde el contenedor: `docker compose exec db sh -c 'mysqldump -u root -p"$MYSQL_ROOT_PASSWORD" --single-transaction --no-tablespaces --databases sz_sael_gestion' | gzip > respaldo_$(date +%F).sql.gz`.
- Actualizar: `git pull && docker compose up -d --build` (haga antes un respaldo). **`docker compose down -v` borra el volumen y con el todos los datos**; sin `-v`, `down` solo apaga los contenedores.
- Esta instalacion con Docker se preparo pero no se pudo construir ni arrancar en el equipo de desarrollo (no habia un motor de Docker en marcha): pruebela en un equipo de ensayo antes de usarla en produccion.

## 7. Actualizar el sistema

```
git pull
cd backend && npm install --omit=dev && pm2 restart sz-sael-api
```

El frontend se actualiza copiando de nuevo la carpeta `frontend/`. Antes de actualizar, hacer un respaldo (seccion 6, `npm run respaldar`).

## 8. Pruebas automaticas

`cd backend && npm test` ejecuta las pruebas unitarias y de integracion (no requieren MySQL) y `cd frontend && npm install && npm test` las de las pantallas.
Ademas, el sistema se probo de punta a punta contra una base MariaDB real (login, clientes, expedientes, vencimientos, alertas y los 3 roles).

## 9. Limitaciones conocidas

- Los documentos se registran solo como referencia (nombre, tipo y ruta); la subida real de archivos aun no esta implementada.
- Las alertas se marcan como "enviadas" manualmente; no hay envio automatico de correos.
- Los reportes se imprimen desde el navegador; no hay exportacion a PDF/Excel.
