# Backend - Sistema de Gestion de Clientes y Expedientes Tributarios

API REST desarrollada en Node.js + Express + MySQL para GRUPO S & Z SAEL SAC.

## Requisitos
- Node.js 20+
- MySQL 8 / MariaDB

## Instalacion

```
npm install
cp .env.example .env   # completar credenciales de base de datos
```

Ejecutar el script `docs/modelo_base_datos.sql` (en la raiz del proyecto) para crear la base de datos y las tablas.

## Ejecucion

```
npm run dev
```

El servidor inicia en `http://localhost:4000` (configurable con la variable `PORT`).

`src/app.js` exporta la aplicacion de Express ya configurada (rutas, middlewares, manejo de errores)
separada de `src/server.js` (que solo la levanta con `app.listen`). Esta separacion permite que las
pruebas de integracion usen la misma app real sin necesidad de abrir un puerto fijo ni depender de
una base de datos activa.

## Pruebas

```
npm test
```

Incluye pruebas unitarias (`src/utils/validadores.js`, middleware de autenticacion/autorizacion) y pruebas
de integracion de los endpoints de login y clientes, levantando la app de Express sobre un puerto
local y simulando la base de datos (mock de `pool.query`). No requieren una conexion real a MySQL.
Las mismas pruebas corren solas en GitHub Actions en cada subida (`.github/workflows/pruebas.yml`, Node 20 y 22).

**Si en Windows falla un archivo de pruebas sin ningun mensaje.** Con Node 24 en Windows, en torno a una de cada tres corridas completas, el proceso de UN archivo (siempre uno distinto) se aborta al cerrarse: `node --test` lo cuenta como fallido, sin mensaje de prueba, con `exitCode: 3221226505` (0xC0000409) y despues de que todas sus pruebas pasaron. Es un fallo de Node al terminar el proceso, no del codigo: ejecutado solo, ese mismo archivo pasa (30 de 30 veces), no cambia con menos concurrencia (`--test-concurrency`) ni con conexiones que se cierran, y la integracion continua (Linux, Node 20 y 22) sale limpia. Para confirmarlo, vuelva a correr ese archivo solo: `node --test --import ./test/entorno.js test/<archivo>.test.js`. No use `--test-force-exit`: en Windows agrava el aborto. Para ver el motivo exacto de un fallo: `node --test --test-reporter=tap --import ./test/entorno.js`.


**Pruebas contra una base real.** `test/bd_real.test.js` recorre la API con el SQL de verdad (estado calculado, fecha de cumplimiento, JSON de la bitacora, cronograma, bloqueo por intentos, cambio de contrasena) y comprueba que la base este al dia con las migraciones. No corre con `npm test` salvo que se pida: `BD_REAL=1` y `BD_REAL_CONFIRMAR=<nombre exacto de DB_NAME>` (la confirmacion evita apuntarla por descuido a la base de verdad). Escribe datos con el nombre "ZZ BD REAL" y al terminar borra lo que creo, incluidos los vencimientos que el cronograma haya generado para otros clientes; **usela solo en una base de pruebas**. En GitHub corre en el trabajo `base-real` sobre un MySQL 8.4 descartable: crea la base con `docs/modelo_base_datos.sql`, aplica `npm run migrar` (y lo repite para comprobar que no cambia nada, lo que detecta si el script y las migraciones se separan) y luego esas pruebas. Ese trabajo es obligatorio: si falla, la integracion continua falla.

## Endpoints principales

| Metodo | Ruta | Descripcion | Roles permitidos |
|---|---|---|---|
| POST | /api/auth/login | Inicio de sesion (usuario y password) | Publico |
| GET | /api/clientes | Listar clientes (?buscar=&estado=&orden=&pagina=&limite=, ver *Paginacion*) | Cualquier usuario autenticado |
| POST | /api/clientes | Registrar cliente | Administrador, Contador |
| GET | /api/clientes/:id | Obtener un cliente | Cualquier usuario autenticado |
| PUT | /api/clientes/:id | Actualizar un cliente | Administrador, Contador |
| DELETE | /api/clientes/:id | Dar de baja un cliente | Administrador |
| GET | /api/clientes/:idCliente/expedientes | Expedientes de un cliente | Cualquier usuario autenticado |
| POST | /api/clientes/:idCliente/expedientes | Crear expediente | Administrador, Contador |
| GET | /api/expedientes/:id/documentos | Documentos de un expediente | Cualquier usuario autenticado |
| GET | /api/clientes/:idCliente/documentos | Todos los documentos de un cliente (de todos sus expedientes), siempre paginados (?pagina=&limite=; por omision pagina 1 de 25), lo mas reciente primero | Cualquier usuario autenticado |
| POST | /api/expedientes/:id/documentos | Registrar documento (metadata) | Administrador, Contador |
| GET | /api/vencimientos | Listar vencimientos tributarios (?desde=&hasta=&estado=&id_cliente=&orden=&pagina=&limite=, ver *Paginacion*) | Cualquier usuario autenticado |
| GET | /api/vencimientos/calendario | Calendario Semana/Mes: por cada dia del rango (?desde=&hasta=, hasta 62 dias; ademas ?estado=&id_cliente=&por_dia=) sus cifras y los primeros `por_dia` (3 por omision) vencimientos, lo mas urgente primero: `{dias: [{fecha, total, pendientes, vencidos, cumplidos, items: [...]}]}`. Solo trae los dias con vencimientos | Cualquier usuario autenticado |
| GET | /api/vencimientos/resumen | Cifras con los mismos filtros (?desde=&hasta=&estado=&id_cliente=): `{total, pendientes, cumplidos, vencidos, proximos_7_dias}` | Cualquier usuario autenticado |
| POST | /api/vencimientos | Registrar vencimiento (crea alerta automatica) | Administrador, Contador |
| PATCH | /api/vencimientos/:id/estado | Actualizar estado de un vencimiento. Al marcar `Cumplido` acepta `fecha_cumplimiento` (`AAAA-MM-DD`, no posterior a hoy; si falta, la de hoy o la que ya tenia). Con otro estado la fecha se borra y enviarla es un 400. Los listados la devuelven en `fecha_cumplimiento` (`null` si no se conoce) | Administrador, Contador |
| GET | /api/cronograma | Fechas del cronograma de obligaciones (?periodo=AAAA-MM) | Cualquier usuario autenticado |
| POST | /api/cronograma | Cargar o corregir fechas por ultimo digito del RUC (`{obligacion, periodo, fechas}`) | Administrador, Contador |
| DELETE | /api/cronograma | Quitar una fila (?obligacion=&periodo=&fecha=) | Administrador, Contador |
| POST | /api/cronograma/generar | Generar vencimientos y alertas de un periodo para los clientes juridicos activos (`{periodo, dias_anticipacion?, simular?}`; `simular` solo cuenta) | Administrador, Contador |
| GET | /api/alertas | Listar alertas (?estado=&activas=true&orden=&pagina=&limite=, ver *Paginacion*) | Cualquier usuario autenticado |
| GET | /api/alertas/resumen | Cifras de las alertas activas: `{activas, por_vencer, vencidas}` (contadas en la base) | Cualquier usuario autenticado |
| PATCH | /api/alertas/:id/enviar | Marcar una alerta como enviada | Administrador, Contador |
| GET | /api/usuarios | Listar usuarios (?buscar=&rol=&estado=&orden=&pagina=&limite=; nunca devuelve el hash) | Administrador |
| POST | /api/usuarios | Crear usuario (`{nombres_apellidos, correo, usuario, rol, password}`); queda con contrasena provisional | Administrador |
| PATCH | /api/usuarios/:id | Cambiar nombre, correo, rol o estado (`Activo`/`Inactivo`). No puede quitarse el rol ni darse de baja a si mismo | Administrador |
| POST | /api/usuarios/:id/restablecer-password | Fijar una contrasena provisional (`{password}`); no sobre si mismo | Administrador |
| GET | /api/bitacora | Consultar la bitacora (?buscar=&id_usuario=&entidad=&desde=&hasta=&orden=&pagina=&limite=); siempre paginada; `buscar` mira tambien dentro del detalle | Administrador |
| POST | /api/bitacora/exportaciones | Dejar constancia de una descarga CSV (`{conjunto, filas}`; conjunto: `clientes`, `vencimientos`, `reporte-vencimientos` o `bitacora`) | Cualquier usuario autenticado |
| POST | /api/usuarios/:id/desbloquear | Levantar el bloqueo temporal por intentos fallidos | Administrador |
| GET | /api/auth/opciones | Publica. `{correo: true|false}`: si el servidor tiene SMTP configurado (la pantalla de ingreso y Reportes lo usan para ofrecer *¿Olvido su contrasena?* y *Enviar por correo*) | Sin sesion |
| POST | /api/auth/recuperar | Publica. `{correo}`: envia un enlace de un solo uso para elegir una contrasena nueva. Responde SIEMPRE 200 con el mismo texto (exista o no el correo); 503 si no hay correo configurado; 429 al pasar `RECUPERACION_MAX_SOLICITUDES` por direccion IP | Sin sesion |
| POST | /api/auth/restablecer | Publica. `{codigo, password_nueva}`: elige la contrasena con el codigo del enlace (un solo uso). Cierra TODAS las sesiones y levanta el bloqueo por intentos fallidos; no inicia sesion | Sin sesion |
| POST | /api/alertas/:id/enviar-correo | Envia el aviso al correo del cliente y marca la alerta como enviada (`canal`, `destinatario`). 503 sin SMTP, 409 si ya esta enviada o el vencimiento esta cumplido, 422 si el cliente no tiene correo, 502 si el envio falla (la alerta sigue programada) | Administrador, Contador |
| POST | /api/auth/logout | Cerrar la sesion de ESTE equipo de verdad (invalida su token en el servidor; las de otros equipos siguen) | Cualquier usuario autenticado, incluso con contrasena provisional |
| POST | /api/auth/renovar | Token nuevo de la misma sesion, sin pedir la contrasena (hasta `SESION_MAX_HORAS` desde el ingreso) | Cualquier usuario autenticado, incluso con contrasena provisional |
| GET | /api/auth/sesiones | Sesiones abiertas de quien pregunta (equipo, IP, desde cuando; marca la actual) | Cualquier usuario autenticado, incluso con contrasena provisional |
| DELETE | /api/auth/sesiones/:id | Cerrar UNA sesion propia (404 si no existe o es de otra persona) | Cualquier usuario autenticado, incluso con contrasena provisional |
| DELETE | /api/auth/sesiones | Cerrar todas las sesiones propias menos la actual | Cualquier usuario autenticado, incluso con contrasena provisional |
| PATCH | /api/usuarios/yo/password | Cambiar la propia contrasena (`{password_actual, password_nueva}`) | Cualquier usuario autenticado, incluso con contrasena provisional |

Todas las rutas, salvo `/api/auth/login` y `/api/salud`, requieren una sesion: el header `Authorization: Bearer <token>` (scripts y herramientas) o, en el navegador, la cookie `sz_sesion` (ver *Sesion en cookie HttpOnly*).
Las rutas de escritura ademas validan el rol del usuario (middleware `autorizar`) segun la tabla anterior.

## Migraciones de la base de datos

`npm run migrar` (`scripts/migrar.js`, logica en `src/utils/migraciones.js`) aplica en orden las migraciones de `docs/migraciones/NNN_descripcion.sql` que todavia no se hayan aplicado y las anota en la tabla `migraciones_aplicadas` (nombre, checksum y fecha). Opciones: `-- --estado` (lista aplicadas y pendientes) y `-- --simular` (igual, pero sale con codigo 2 si hay pendientes). Se detiene en la primera que falla; usa un bloqueo de MySQL para que dos ejecuciones a la vez no se pisen; avisa si un archivo ya aplicado cambio (no lo repite). Necesita un usuario con permiso para cambiar la estructura: `MIGRAR_DB_USER` y `MIGRAR_DB_PASSWORD` (ver `docs/Guia_de_Despliegue.md`).

**Aviso al arrancar.** `src/server.js` llama a `migracionesPendientes(pool)` antes de abrir el puerto: una sola consulta de solo lectura (`SELECT nombre FROM migraciones_aplicadas`, permitida al usuario de la API; nunca crea el registro) comparada con los archivos de `docs/migraciones/`. Resultados: `al_dia` (sin mensaje), `pendientes` (lista cuales faltan), `sin_registro` (la tabla no existe: la base nunca se migro con `npm run migrar`) y `desconocido` (no hay carpeta de migraciones junto al backend, la consulta fallo o la base no respondio en 5 s). Todo se muestra como `Aviso:` en el log y la API arranca igual, salvo que `EXIGIR_MIGRACIONES=true` y la base este en `pendientes` o `sin_registro`: entonces termina con codigo 1 sin abrir el puerto. Un estado `desconocido` nunca impide arrancar. No compara checksums (eso lo hace `npm run migrar -- --estado`).

Para agregar una migracion: crear el archivo con el numero siguiente (tres digitos, sin saltos ni repetidos) y escribirla **idempotente** (`CREATE TABLE IF NOT EXISTS`, o comprobar `information_schema` y usar `PREPARE`/`EXECUTE`), porque una base creada con `modelo_base_datos.sql` ya incluye los cambios y aun asi las "aplica" la primera vez. Una migracion ya aplicada no se edita: se agrega otra. Una prueba automatica revisa la numeracion y que ninguna migracion altere, cree o borre sin comprobar antes. Tambien se actualiza `docs/modelo_base_datos.sql` para las bases nuevas.

## Sesiones revocables y bloqueo por usuario

- **Version de sesion.** Cada usuario tiene `usuarios.version_sesion` y cada token lleva esa version en el campo `sv` (`utils/token.js`). El autenticador la compara con la de la base en cada peticion: si no coincide responde `401 { codigo: "SESION_REVOCADA" }`. La version sube al **cambiar** o **restablecer** la contrasena y al **dar de baja**. Efecto: cualquiera de esas acciones cierra **todas** las sesiones abiertas de esa persona, en todos los equipos. Al cambiar la propia contrasena la respuesta trae un `token` nuevo para que esa persona siga adentro. Un token anterior a esta version (sin `sv`) vale como version 0 hasta que algo suba la version o venza (8 h).

- **Correo (SMTP)** (`src/utils/correo.js`, `recuperacionController.js`, `utils/alertasCorreo.js`, `scripts/enviar_alertas.js`; migracion 011). Solo esta activo con `SMTP_HOST` (el resto de la configuracion se valida al arrancar: `CORREO_REMITENTE` y `APP_URL` son obligatorios con el; en produccion `APP_URL` debe ser https y `SMTP_CIFRADO=ninguno` solo vale con `localhost`). Usa nodemailer; por defecto exige STARTTLS y nunca envia en claro si el servidor no ofrece cifrado. Solo envia texto plano y limpia saltos de linea del asunto. **Recuperacion**: el codigo del enlace son 256 bits aleatorios y se guarda solo su SHA-256 (`recuperaciones_password`); va en el fragmento `#codigo=` del enlace a `pages/recuperar.html` (el navegador no lo envia al servidor, asi no queda en registros de acceso); vale `RECUPERACION_MINUTOS`, sirve una sola vez (se gasta de forma atomica) y un enlace nuevo invalida los anteriores; entre dos solicitudes de la misma persona pasan al menos 2 minutos; el correo se envia en segundo plano para que ni la respuesta ni su tiempo delaten si el correo existe; la clave se valida ANTES de gastar el enlace. Elegir la clave por esta via sube `version_sesion` (cierra todas las sesiones), borra `intentos_login` y `bloqueado_hasta`, y avisa por correo del cambio. **Aviso de bloqueo**: al llegar al tope de `LOGIN_USUARIO_MAX_INTENTOS_TOTAL` el usuario recibe un correo que le indica como desbloquearse. **Alertas**: `enviarAlertaPorCorreo` reserva la alerta (`UPDATE ... WHERE estado = 'Programada'`, atomico) antes de enviar; si el envio falla la devuelve a Programada con `error_envio`. El script `npm run enviar-alertas` (`--simular`, `--limite=N`) recorre las alertas activas; se corta si el servidor de correo no responde. En las pruebas el recorrido real por SMTP se comprueba contra un servidor SMTP de mentira (`test/correo.test.js`).
- **Sesion en cookie HttpOnly** (`src/utils/cookieSesion.js`, `src/middleware/csrf.js`). El navegador ya no guarda el token en `localStorage`: el frontend manda `X-Cliente: web` en el login y el servidor deja la sesion en la cookie `sz_sesion` (`HttpOnly`, `SameSite=Strict`, `Path=/api`, `Secure` cuando la peticion llego por HTTPS; dura lo que el token). La respuesta de `login`, `renovar` y `PATCH /usuarios/yo/password` no trae el token, solo `emitido_en` y `expira_en` (segundos desde 1970) para que el navegador sepa cuando renovar; un fallo XSS ya no puede leer la sesion. Sin esa cabecera todo sigue igual que antes (token en el cuerpo, `Authorization: Bearer`), que es lo que usan los scripts y las pruebas: el token solo se entrega a quien acaba de dar la contrasena o ya lo tiene. Si llegan los dos, manda el encabezado. `POST /auth/logout` borra la cookie. **CSRF**: una peticion que cambia datos y viaja con la cookie (sin `Authorization`) exige `X-Cliente: web` (un formulario o imagen de otro sitio no puede ponerla) y, si trae `Origin`, que sea uno de `CORS_ORIGIN` o el mismo sitio (cabecera `Host`); si no, 403 `{ codigo: "CSRF" }`. CORS responde con `Access-Control-Allow-Credentials: true` solo a los origenes listados. `COOKIE_SECURE=true|false` fuerza o quita `Secure`; sin definirla es `Secure` si `req.secure` (detras de nginx hace falta `TRUST_PROXY=1`). Sesiones abiertas antes de actualizar (token en `localStorage`) se descartan: hay que ingresar una vez de nuevo.
- **Sesiones renovables** (tabla `sesiones`, migracion 010; `src/utils/sesiones.js`). Cada inicio de sesion (y cada cambio de la propia contrasena) crea una fila y el token lleva su identificador en `sid`. El autenticador consulta la fila junto al usuario (un `LEFT JOIN` en la misma consulta de `utils/sesion.js`): si fue cerrada, se abrio con otra version de sesion o paso su `expira_en`, responde `401` con `SESION_REVOCADA` o `SESION_VENCIDA`. **`POST /api/auth/renovar`** entrega un token nuevo de la misma sesion (con el rol vigente de la base) sin pedir la contrasena; la sesion tiene un limite absoluto de `SESION_MAX_HORAS` desde el ingreso (72 por defecto) y pasado ese limite hay que volver a ingresar. El token en si sigue durando `JWT_EXPIRES_IN` (8 h): el navegador lo renueva al pasar la mitad de su vida. **`POST /api/auth/logout`** cierra solo la sesion de ese equipo; **`DELETE /api/auth/sesiones/:id`** cierra una sesion propia (nunca la de otra persona: 404) y **`DELETE /api/auth/sesiones`** todas las propias menos la actual; **`GET /api/auth/sesiones`** las lista con equipo (User-Agent recortado), IP e historia. Cambiar o restablecer la contrasena y dar de baja siguen cerrando todas (suben `version_sesion`, que cada fila guarda). Un token anterior a las sesiones (sin `sid`) vale hasta vencer y se cambia por uno con sesion en su primera renovacion; su `logout` cierra todas las sesiones de la persona, como antes. Al abrir una sesion se borran unas pocas filas vencidas o cerradas hace mas de una semana. **Migracion obligatoria** (`npm run migrar`): sin la tabla nadie puede ingresar.
- **Bloqueo por usuario y equipo** (ademas del limite por IP). Cada contrasena incorrecta de un usuario real y activo se cuenta en dos niveles (`utils/bloqueo.js`, `authController.js`):
  - **Por usuario y direccion IP** (tabla `intentos_login`, clave `id_usuario` + `ip`): al llegar a `LOGIN_USUARIO_MAX_INTENTOS` (5) esa pareja queda bloqueada `LOGIN_USUARIO_BLOQUEO_MIN` (15) minutos y su contador vuelve a 0; el mismo usuario **sigue pudiendo ingresar desde otro equipo**. Asi nadie deja fuera a otra persona repitiendo su nombre de usuario. Un intento de mas de un dia atras ya no cuenta. Queda en la bitacora como "Usuario bloqueado desde un equipo por intentos fallidos".
  - **Por usuario, desde cualquier direccion** (`usuarios.intentos_fallidos` y `bloqueado_hasta`): un tope mas alto, `LOGIN_USUARIO_MAX_INTENTOS_TOTAL` (25) fallos seguidos, que frena un ataque repartido entre muchas direcciones. Al alcanzarlo el usuario queda bloqueado desde todas ("Usuario bloqueado por intentos fallidos" en la bitacora) y aparece como *Bloqueado* en la lista de usuarios.
  Mientras dure cualquiera de los dos, el login responde **429** `{ codigo: "USUARIO_BLOQUEADO" }` con los minutos que faltan (el mensaje dice si es solo "desde este equipo"), **aunque la contrasena sea correcta** y sin sumar intentos. Un ingreso correcto borra el conteo de esa direccion y reinicia el del usuario. Un Administrador levanta ambos (`POST /api/usuarios/:id/desbloquear` o restablecer la contrasena); tambien vence con el tiempo. Un usuario inexistente o inactivo nunca acumula intentos (no se delata cuales existen). La direccion es `req.ip`: detras de nginx hay que definir `TRUST_PROXY=1`, si no todos comparten la del proxy y el bloqueo por equipo vuelve a ser un bloqueo del usuario entero. Limitaciones: quien conozca el nombre de usuario aun puede, con muchas direcciones distintas, llegar al tope total; y los conteos por equipo se limpian solos (al aparecer una direccion nueva se borran los de mas de 7 dias, salvo bloqueos vigentes).
- **Migraciones obligatorias**: `docs/migraciones/004_sesiones_revocables_y_bloqueo_por_usuario.sql` agrega las tres columnas (`version_sesion`, `intentos_fallidos`, `bloqueado_hasta`) y `006_bloqueo_por_usuario_y_equipo.sql` crea la tabla `intentos_login`. Aplicarlas **antes** de arrancar esta version (`npm run migrar`), porque el login y la verificacion de cada peticion las leen.

## Usuarios y cambio de contrasena obligatorio

- Un usuario creado con `POST /api/usuarios`, con el script `npm run crear-usuario` o cuya contrasena restablecio el administrador queda con `usuarios.debe_cambiar_password = 1`. El login lo informa en `usuario.debe_cambiar_password`.
- El autenticador (`src/middleware/auth.js`) lo hace cumplir **en el servidor**, no solo en la pantalla: mientras la marca siga puesta, toda ruta autenticada responde `403 { mensaje, codigo: "CAMBIO_PASSWORD_OBLIGATORIO" }`, salvo `PATCH /api/usuarios/yo/password` (`autenticarPermitiendoClaveInicial`). Al cambiarla se baja la marca.
- **Caducidad** (`PASSWORD_MAX_DIAS`, por defecto 0 = apagada; migracion 009): `usuarios.password_cambiada_en` se fija al crear el usuario, al restablecer su contrasena y al cambiarla. Con un valor mayor que 0, una contrasena mas antigua que esos dias cuenta como vencida: `src/utils/caducidad.js` agrega a la consulta de sesion y de login la columna calculada `password_vencida` (con la caducidad apagada vale 0 y ni siquiera lee la columna). El login la deja entrar y devuelve `usuario.debe_cambiar_password = true` y `usuario.password_vencida = true`; el autenticador responde `403 CAMBIO_PASSWORD_OBLIGATORIO` con `motivo: "vencida"` (o `"inicial"`) en toda ruta salvo el cambio de contrasena. Cambiarla sube la version de sesion y reinicia el plazo.
- La contrasena nueva (`utils/usuarios.errorDePassword`): de 8 a 72 bytes (limite de bcrypt), distinta del nombre de usuario y que no lo contenga (desde 4 letras), **no demasiado simple** (casi un solo caracter repetido, o un tramo seguido del teclado o del alfabeto, como `12345678` o `qwertyui`) y **no una clave comun** (`utils/clavesComunes.js`: una lista corta, escrita a mano, de las que mas se prueban, comparada sin mayusculas ni tildes y tambien sin los numeros o simbolos del final, de modo que `Contrasena2026!` cae igual que `contrasena`). Al cambiarla, distinta de la actual. Las reglas son para claves **nuevas**: el login no las aplica, para no impedir entrar a quien tiene una clave anterior. La actual incorrecta responde **400** (no 401, para que el navegador no lo confunda con una sesion vencida); la ruta tiene el mismo limitador de intentos que el login.
- `usuario` (nombre de ingreso) solo admite letras, numeros, punto, guion y guion bajo (3 a 50) y no se puede cambiar despues. Usuario o correo repetidos responden 409.
- Un cambio de rol o una baja rigen de inmediato: el autenticador lee al usuario de la base en cada peticion. Un token anterior sigue siendo valido tras cambiar una contrasena hasta que vence (ver `docs/Trabajo_futuro.md`).
- Cada alta, cambio de rol, baja, reactivacion, restablecimiento y cambio propio queda en la bitacora.
- **Migracion obligatoria**: `docs/migraciones/003_cambio_de_password_obligatorio.sql` agrega la columna. Aplicarla **antes** de arrancar esta version, porque el login la lee.

## Paginacion y orden

`GET /api/clientes`, `GET /api/vencimientos` y `GET /api/alertas` filtran, ordenan y paginan en el servidor (`src/utils/paginacion.js`):

| Parametro | Valores | Notas |
|---|---|---|
| `pagina` | entero >= 1 | Pagina que se pide (por defecto 1 si solo se manda `limite`) |
| `limite` | entero de 1 a 100 | Filas por pagina (por defecto 25 si solo se manda `pagina`) |
| `orden` | clientes: `reciente` (por defecto), `nombre-asc`, `nombre-desc`, `documento-asc`, `documento-desc`. Vencimientos: `vence-asc` (por defecto), `vence-desc`, `urgencia`, `cliente-asc`, `cliente-desc`, `obligacion-asc`, `obligacion-desc`. Alertas: `vence-asc` (por defecto), `vence-desc`, `cliente-asc`, `cliente-desc` | Siempre con la clave del registro como desempate, para que las paginas no repitan ni omitan filas |
| `buscar` (clientes) | texto | Parte del nombre o del documento |
| `estado` | clientes: `Activo`, `Inactivo`. Vencimientos: `Pendiente`, `Vencido`, `Cumplido` | El estado "Vencido" se calcula al leer (pendiente con fecha pasada) |

- **Sin `pagina` ni `limite`** la respuesta es el arreglo de siempre (lo usan las exportaciones CSV y los scripts). Ninguna pantalla pide ya todo de una vez: el Panel y Reportes usan los endpoints `/resumen`; el calendario Semana/Mes, `/vencimientos/calendario` (cifras por dia) y el detalle de un dia, la lista paginada; la ficha del cliente, la lista de sus vencimientos y `/clientes/:id/documentos` por paginas; y las listas desplegables de clientes traen 50 y se acotan con `?buscar=`. `GET /api/clientes/:idCliente/expedientes` devuelve ahora `total_documentos` por expediente (contado en la base), para no pedir los documentos de cada uno.
- **Con `pagina` o `limite`** la respuesta es `{ "datos": [...], "total": 134, "pagina": 2, "limite": 25, "paginas": 6 }`. Una pagina fuera de rango devuelve `datos` vacio con el `total` real.
- Un valor invalido (`pagina=0`, `limite=101`, `orden` desconocido, `estado` desconocido) responde 400 sin tocar la base de datos.
- **Alertas**: `?activas=true` se resuelve en la base (la alerta esta *Programada*, su vencimiento no esta *Cumplido* y faltan `dias_anticipacion` dias o menos), de modo que `total` y las paginas cuentan solo las activas; cada fila trae `alerta_activa` con la misma regla.
- **Resumenes**: `GET /api/alertas/resumen` y `GET /api/vencimientos/resumen` cuentan en la base lo que antes calculaba el navegador sobre la lista completa (cifras del Panel y de Reportes). El de vencimientos acepta los mismos filtros del listado.

## Validaciones de datos

`src/utils/validadores.js` centraliza las validaciones reutilizadas por los controladores:
- Formato de correo electronico.
- DNI (8 digitos) / RUC (11 digitos) segun el tipo de cliente.
- Formato de fecha (`YYYY-MM-DD`) para los vencimientos tributarios.

## Auditoria (bitacora)

`GET /api/bitacora` (solo Administrador, solo lectura; `src/controllers/bitacoraController.js`) filtra por `buscar` (accion, registro, nombre, usuario o cualquier valor guardado en el detalle del cambio), `id_usuario`, `entidad` (`cliente`, `vencimiento`, `alerta`, `cronograma`, `usuario`, `expediente`, `exportacion`: el prefijo de `entidad_afectada`), `desde` y `hasta` (`AAAA-MM-DD`; `hasta` incluye todo ese dia y no puede ser menor que `desde`) y ordena con `orden=fecha-desc` (por defecto) o `fecha-asc`. **Siempre responde paginado** (`{ datos, total, pagina, limite, paginas }`, 25 por pagina si no se pide otra cosa), a diferencia de los otros listados, porque la tabla solo crece. `fecha_hora` sale como texto `AAAA-MM-DD HH:MM:SS` en la hora de la base de datos, sin conversion de zona horaria. Cada fila trae `usuario` y `nombres_apellidos` de quien hizo la accion, y `detalle`: el antes y el despues del cambio (`{ "antes": { "telefono": "900" }, "despues": { "telefono": "911" } }`) o `null` si esa accion no cambia valores.

`src/utils/bitacora.js` registra en la tabla `bitacora` las acciones sensibles: inicio de sesion,
registro/actualizacion/baja de cliente, registro de vencimientos y cambios de estado (incluyendo
marcar una alerta como enviada) y la gestion de usuarios (alta, cambio de rol, baja/reactivacion,
restablecimiento y cambio de contrasena; nunca se anota la contrasena). El registro es best-effort: si falla, no interrumpe la operacion
principal, solo queda en el log del servidor.

**Consultas y descargas.** Abrir los documentos de un expediente (`GET /api/expedientes/:id/documentos`) anota "Consulta de documentos del expediente" (`expediente:ID`, cuantos documentos habia). Una descarga CSV se arma en el navegador, asi que `exportarCsv` (frontend) avisa con `POST /api/bitacora/exportaciones`: queda "Exportacion de datos a CSV" (`exportacion:<conjunto>`, cuantas filas), sin el contenido. El aviso es de ida y puede fallar sin afectar la descarga: la constancia depende de que el navegador lo envie (no sirve contra quien exporte por otro medio). Tambien se anotan el alta de expedientes y de documentos, abrir la ficha de un cliente (`GET /api/clientes/:id`: "Consulta de ficha de cliente", `cliente:ID`) y listar los expedientes de un cliente ("Consulta de expedientes del cliente", cuantos habia; con paginacion solo se anota la primera pagina, no cada cambio de pagina). Las listas generales de clientes y vencimientos **no** se registran (son lecturas corrientes y llenarian la bitacora). Un CSV armado por otro medio no deja constancia de exportacion, pero si deja la de las lecturas anteriores; generar el CSV en el servidor no lo cerraria, porque los mismos datos salen por los listados.

**Detalle de altas, bajas y cronograma.** Ademas de `{ antes, despues }` (cambios), el detalle puede ser `{ datos: {...} }`, una foto de lo que se creo o hizo: alta de cliente (tipo, nombre y documento; no telefono, correo ni direccion), baja de cliente (estado antes y despues), alta de vencimiento (cliente, obligacion y fecha), alta de usuario (nombre, correo y rol), baja/reactivacion de usuario (estado), alta de expediente y de documento (nombre y tipo; no la ruta del archivo) y carga, quitado y generacion del cronograma (obligacion y cantidades).

**Antes y despues.** `registrarAccion(idUsuario, accion, entidad, detalle)` acepta un cuarto parametro opcional que se guarda en `bitacora.detalle` (columna `JSON`, migracion `005_bitacora_detalle_del_cambio.sql`). `diferencias(antes, despues, campos)` lo arma: **solo los campos que cambiaron**, y solo de una lista explicita por accion, de modo que una contrasena o un hash nunca puede entrar por descuido. Si nada cambio, la accion se anota sin detalle. Lo llevan hoy: actualizacion de cliente (nombre, telefono, correo, direccion, estado), cambio de estado de un vencimiento (el guardado, no el calculado) y, en usuarios, el cambio de rol y la edicion de nombre y correo. Para agregarlo a otra accion basta leer la fila antes del `UPDATE` y pasar `diferencias(...)` a `registrarAccion`. Quedan sin detalle: las altas, las bajas, el cronograma y las contrasenas.

## Registro de eventos (logs) y monitoreo

`src/utils/log.js` es el unico punto por donde sale el log del servidor (`log.info`, `log.warn`, `log.error`). Con `LOG_FORMATO=texto` (por defecto) escribe como `console.*`; con `json` escribe una linea JSON por evento: `{ fecha, nivel, mensaje, id, ruta, error: { nombre, mensaje, codigo, pila } }`. `src/middleware/registroPeticiones.js` (primero en la cadena de `app.js`) da a cada peticion un `id` propio (`crypto.randomUUID()`; **no** se acepta el que mande el cliente), lo devuelve en la cabecera `X-Request-Id` y lo guarda en un `AsyncLocalStorage`: cualquier `log.*` escrito mientras se atiende la peticion lleva ese `id` y su ruta, asi un 500 se une con su peticion. Con `LOG_PETICIONES=true` escribe ademas una linea al terminar cada peticion (`evento: "peticion"`, metodo, ruta sin query string, estado, milisegundos, usuario e IP; nivel `warn` en 4xx y `error` en 5xx). Nunca se escriben cuerpos, cabeceras, tokens ni parametros de la URL.

`npm run vigilar` (`scripts/vigilar.js`) consulta `GET /api/salud`, sale con codigo 0/1 y, con `ALERTA_WEBHOOK_URL`, avisa al caer y al recuperarse (no en cada corrida). Ver la guia de despliegue para programarlo.

**Respaldos.** `npm run respaldar` (`scripts/respaldar.js`) vuelca la base con `mysqldump` (`--single-transaction`), la comprime en `respaldos/sz_sael_AAAAMMDD-HHMMSS.sql.gz` junto a su huella `.sha256` y borra los de mas de `RESPALDO_DIAS` (14; 0 = no borrar). La contrasena va a `mysqldump` en un archivo temporal de opciones (permisos 600, se borra al terminar), nunca en la linea de comandos; si el volcado falla no queda un archivo a medias. `npm run respaldar -- --verificar [archivo]` restaura el respaldo mas reciente en la base temporal `<DB_NAME>_verif` (el nombre debe terminar en `_verif`; la restauracion quita el `CREATE DATABASE` y reapunta el `USE` para no tocar la base real), compara las filas de cada tabla y borra la temporal; usa `MIGRAR_DB_USER`/`MIGRAR_DB_PASSWORD` porque el usuario de la API no puede crear bases. Opciones: `RESPALDO_DIR`, `RESPALDO_DIAS`, `MYSQLDUMP_BIN`, `MYSQL_BIN`, `VERIFICAR_DB`. Las pruebas (`test/respaldar.test.js`) usan un `mysqldump` de mentira; la restauracion real se ejercita en el trabajo `base-real` de la integracion continua. Ver la seccion 6 de `docs/Guia_de_Despliegue.md` (tambien la instalacion con Docker).

## Manejo de errores

`src/app.js` incluye un middleware de error de 4 argumentos al final de la cadena (red de
seguridad para cualquier excepcion no controlada dentro de una ruta) y manejadores de proceso
para `unhandledRejection` / `uncaughtException`, de modo que un error inesperado se registre en
el log en vez de tumbar el servidor silenciosamente.

## Estado del desarrollo (Actividad 3 del Plan de Trabajo)

- [x] Autenticacion con JWT
- [x] CRUD de clientes
- [x] Registro de expedientes y documentos (metadata)
- [x] Registro de vencimientos tributarios y alertas
- [x] Autorizacion por rol (Administrador / Contador / Asistente) en rutas de escritura
- [x] Endpoint de alertas (listado, filtro de activas, marcar como enviada)
- [x] Validaciones de formato (correo, documento de identidad, fecha)
- [x] Bitacora de auditoria de acciones sensibles
- [x] Manejo global de errores no controlados
- [x] Pruebas unitarias de las validaciones (`npm test`)
- [ ] Envio real de alertas (correo/notificacion) - siguiente etapa
- [ ] Carga real de archivos (almacenamiento) - siguiente etapa
- [ ] Reportes exportables en PDF/Excel - siguiente etapa

## Estado del desarrollo (Actividad 4 del Plan de Trabajo: Integracion y pruebas)

- [x] Separacion de `app.js` (app de Express) y `server.js` (arranque del servidor) para poder probar
      la app sin levantar un puerto fijo ni depender de MySQL.
- [x] Pruebas unitarias del middleware de autenticacion y autorizacion por rol (`src/middleware/auth.js`).
- [x] Pruebas de integracion de `POST /api/auth/login` (credenciales invalidas, usuario inactivo, token
      valido emitido correctamente).
- [x] Pruebas de integracion de `/api/clientes` (autenticacion requerida, permisos por rol en creacion
      y baja de clientes).
- [x] Pruebas de integracion de expedientes y documentos (`/api/clientes/:idCliente/expedientes`,
      `/api/expedientes/:id/documentos`).
- [x] Pruebas de integracion de vencimientos (`/api/vencimientos`), incluida la transaccion que crea
      el vencimiento junto con su alerta, y su reversion si falla la insercion.
- [x] Pruebas de integracion de alertas (`/api/alertas`), incluido el calculo de `alerta_activa` y
      el filtro `?activas=true`.
- [x] Los 5 modulos de la API (auth, clientes, expedientes, vencimientos, alertas) tienen pruebas de
      integracion. Backend de la Actividad 4 completo.
- [ ] Pruebas con una base de datos de prueba real (en vez de `pool.query` simulado) - etapa siguiente
      (Actividad 5: despliegue).
- [ ] Pruebas manuales end-to-end con el frontend contra el backend local.
