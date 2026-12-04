# Auditoría de accesibilidad y calidad del frontend

Resultados de la Fase 5 del rediseño (diciembre de 2026). Las herramientas están en `frontend/herramientas/` y se
pueden repetir en cualquier momento (ver `docs/Guia_de_Estilo_Frontend.md`).

## 1. Axe-core (`npm run auditar`)

Reglas WCAG 2.0/2.1/2.2 A y AA más buenas prácticas, con el navegador Edge controlado por Playwright. Se auditan
las 12 pantallas (acceso, 404, panel, clientes, ficha del cliente, documentos, vencimientos, cronograma, reportes, usuarios, bitácora, mi cuenta) en escritorio (1440 px) y móvil
(390 px), los seis diálogos abiertos y el menú móvil abierto: **51 estados** (con las vistas Semana y Mes del calendario, los paginadores y Mi cuenta con contraseña provisional), **0 violaciones** (ninguna seria o crítica,
tampoco menores). Además la misma corrida verifica que la consola no tenga errores ni avisos (incluidas violaciones de
la CSP) y que no haya peticiones a otros hosts.

Las pantallas que dependen de datos que la base de pruebas casi nunca tiene se auditan aparte, con la API simulada en el navegador (`npm run auditar:simulado`, sin usuario ni clave): recuperar contraseña (pedir enlace, error de correo y elegir contraseña), Mi cuenta con la lista de sesiones abiertas y el cuadro de cerrar las demás, la ficha del cliente y Documentos con sus paginadores de expedientes y documentos (incluida la página 2), la lista con el botón Descargar, el diálogo de documento con selector de archivo y el diálogo del cronograma con «Se aplica a». **26 estados** (escritorio y móvil), **0 violaciones** y consola limpia.

## 2. Lighthouse (`npm run lighthouse`)

Con la sesión iniciada, escritorio y móvil, sin limitación artificial de red. Umbrales exigidos: accesibilidad ≥ 95 y
buenas prácticas ≥ 90.

| Pantalla | Accesibilidad | Buenas prácticas | SEO |
|---|---|---|---|
| Acceso (`index.html`) | 100 | 100 | 90 |
| Panel principal | 100 | 100 | 90 |
| Clientes | 100 | 100 | 90 |
| Expedientes y documentos | 100 | 100 | 90 |
| Calendario tributario | 100 | 100 | 90 |
| Reportes | 100 | 100 | 90 |

Los valores son iguales en escritorio y móvil. El SEO queda en 90 porque las pantallas no llevan `meta description`;
es un sistema interno con inicio de sesión y no se publica en buscadores, así que no se añadió.

## 3. Guías de interfaz web de Vercel (revisión por pantalla)

Se revisaron las 7 pantallas y sus hojas de estilo y scripts contra las guías. Hallazgos corregidos:

- Textos de carga y de acción en curso con puntos suspensivos escritos como `…` (Cargando…, Guardando…, Ingresando…).
- Se eliminó `:focus { outline: none }`: el foco visible lo da `:focus-visible` en todos los controles (solo `<main>`
  queda sin contorno, porque recibe el foco por programa desde "Saltar al contenido" y no es un control).
- `scroll-padding-top` para que la barra superior fija no tape el elemento enfocado.
- `touch-action: manipulation` y sin destello gris al tocar en el móvil.
- `overscroll-behavior: contain` en diálogos y menú móvil.
- `color-scheme: light` y `theme-color` coherente con el fondo; `<select>` con fondo y color explícitos.
- Fechas con `Intl.DateTimeFormat` (`formatearFecha`, p. ej. "12 dic 2026") en vez de mostrar el valor ISO crudo.
- Nombre de la marca con `translate="no"`.
- El foco automático del campo Usuario solo ocurre con puntero preciso (escritorio): en el móvil abría el teclado
  antes de ver la pantalla.
- Enlace de la marca en la barra móvil de 40 px a 44 px.

Reglas de las guías que **no** se aplican por decisión explícita: títulos y botones en "Title Case" (el español usa
mayúscula solo inicial) y `placeholder` terminado en "…" (los ejemplos "Ej. …" ya muestran el patrón).

## 4. Comprobaciones manuales

- **Orden de foco:** enlace "Saltar al contenido" → barra lateral → contenido → botones de cada tarjeta; en los
  diálogos el foco queda atrapado, `Escape` los cierra y el foco vuelve al botón que los abrió.
- **Objetivos táctiles:** en móvil todos los controles visibles miden al menos 44 × 44 px (medido con Playwright en las
  6 pantallas; el único incumplimiento, el enlace de la marca, se corrigió).
- **Movimiento reducido:** con `prefers-reduced-motion` se anulan transiciones y animaciones (`css/base.css`).
- **Contraste:** `npm run contraste` verifica con las variables reales del CSS que todos los pares texto/fondo
  cumplen WCAG AA (4,5:1 texto, 3:1 componentes).
- **Zoom:** el viewport no bloquea el zoom (`user-scalable` y `maximum-scale` no se usan).

## 5. Prueba real de punta a punta

Con el backend real contra una base MySQL de prueba (datos de `docs/datos_de_prueba.sql`) y el frontend servido con
`npm start`, un recorrido automático con Playwright (Edge) como Administrador, Contador y Asistente verificó:

- Ingreso con clave incorrecta ("Credenciales inválidas") y correcta; tras 10 intentos fallidos seguidos, el mensaje
  "Demasiados intentos, intente más tarde" (429).
- Clientes: crear, buscar sin filas duplicadas (también con búsquedas repetidas), editar, dar de baja y el mensaje de
  validación de la API (400) junto al formulario.
- Expedientes y documentos: crear expediente y registrar documento.
- Vencimientos: crear, marcar cumplido, ver el estado *Vencido* y cumplir un vencido.
- Reportes: cifras coherentes (total = pendientes + cumplidos + vencidos), filtro por fechas y marcar alerta enviada.
- Salir, redirección de páginas internas sin sesión y permisos por rol (el Contador no ve *Dar de baja*; el Asistente
  solo lee).
- 390 px: ninguna pantalla con desplazamiento horizontal de página.
- Consola sin errores ni violaciones de CSP y sin peticiones a otros hosts.
- Axe (0 violaciones) y Lighthouse (100 / 100) repetidos contra esa misma pila.

## 6. Segunda ronda: tablas, orden, exportación y errores por campo

Tras añadir tablas apiladas en el celular, orden por urgencia y por columna, exportación a CSV, reactivar clientes,
cuadro de confirmación propio y mensajes de error junto a cada campo, se repitió todo contra la pila real:

- **Pruebas automáticas:** 73 (jsdom), todas correctas.
- **Axe:** 21 estados (7 pantallas en escritorio y móvil, tres diálogos y menú móvil), 0 violaciones; consola limpia y sin peticiones externas.
- **Lighthouse:** accesibilidad 100 y buenas prácticas 100 en las 12 combinaciones pantalla/tamaño.
- **Recorrido real** como Administrador: el Panel y el Calendario muestran primero lo vencido, luego lo pendiente y al final lo cumplido;
  el CSV descargado trae BOM y una fila por vencimiento visible; el filtro *Próximos 7 días* y el orden por *Cliente* funcionan;
  el formulario de clientes marca DNI y correo inválidos junto a su campo, un documento repetido (409 real) se marca en el campo
  del documento, y dar de baja y reactivar un cliente (ambos con confirmación) deja los datos como estaban.

## 7. Tercera ronda: cronograma de obligaciones

Con la pantalla nueva (fechas por último dígito del RUC, formulario de filas repetibles y confirmación antes de generar) se repitió todo contra la pila real:

- **Pruebas automáticas:** 102 del frontend (jsdom) y 222 del backend, todas correctas.
- **Axe:** 25 estados (8 pantallas en escritorio y móvil, cuatro diálogos y menú móvil), 0 violaciones; consola limpia y sin peticiones externas. Además se auditaron con datos reales el formulario con errores, el formulario completo, la tabla cargada, el cuadro de confirmación y la vista móvil: sin hallazgos.
- **Lighthouse:** accesibilidad 100 y buenas prácticas 100 en las 14 combinaciones pantalla/tamaño.
- **Recorrido real** como Administrador: se cargaron fechas por la interfaz (obligaciones con filas `0-1`, `2 y 3`, `4-9`), se generaron 6 vencimientos para 3 clientes con su alerta, un segundo *Generar* no creó nada, los vencimientos aparecieron en el Calendario con su observación, se quitó una fila con confirmación y al terminar los datos de prueba se borraron.
- **Mejora hallada en la ronda:** el mensaje de error de un campo seguía visible después de corregirlo; ahora desaparece al escribir. En el móvil, los dos botones de la barra del cronograma quedaban uno a cada lado; ahora van uno bajo otro a todo el ancho.

## 8. Cuarta ronda: calendario por vistas y ficha del cliente

Con la lista por bloques de plazo, las vistas Semana y Mes del calendario y la ficha del cliente:

- **Pruebas automáticas:** 129 del frontend (jsdom) y 224 del backend, todas correctas.
- **Axe:** 31 estados (9 pantallas en escritorio y móvil, las vistas Semana y Mes, cuatro diálogos y menú móvil), 0 violaciones; consola limpia y sin peticiones externas.
- **Lighthouse:** accesibilidad 100 y buenas prácticas 100 en las 16 combinaciones pantalla/tamaño.
- **Hallazgo real de axe:** en el móvil, el número de vencimientos que se dibujaba dentro de cada día no formaba parte del nombre accesible del botón (`label-content-name-mismatch`, grave). Ahora ese número se dibuja con `::after` a partir de `data-total`, y el nombre accesible lo dice completo ("jueves 3 de diciembre, 2 vencimientos").
- **Recorrido real** como Administrador: la lista se parte en *Vencidos*, *Próximos 7 días*, *Resto de este mes*, *Más adelante* y *Cumplidos*; en la vista Mes se elige un día con Enter, aparecen sus vencimientos, la flecha derecha mueve el foco al día siguiente y el nombre del cliente abre su ficha con datos, vencimientos, expedientes y documentos reales. Solo lectura: no se cambió ningún dato.

## 9. Quinta ronda: paginación y búsqueda en el servidor

Con Clientes y la lista del Calendario pidiendo una página a la vez (búsqueda, estado, plazo, orden y páginas resueltos por la API) y el control de páginas nuevo:

- **Pruebas automáticas:** 144 del frontend (jsdom) y 243 del backend, todas correctas. Las pruebas nuevas cubren el paginador (resumen, Anterior/Siguiente, «Por página», volver a la primera página al filtrar u ordenar, ocultarlo con 10 filas o menos, pedir la última página si la pedida ya no existe, exportar todas las filas de todas las páginas y descartar respuestas viejas).
- **Axe:** 38 estados (los anteriores más Clientes y Calendario con el paginador dibujado y en la página 2, en escritorio y móvil), 0 violaciones; consola limpia y sin peticiones externas. La base de pruebas tiene pocas filas, así que esos cuatro estados por tamaño se auditan con una respuesta paginada de ejemplo de 60 filas servida por el propio auditor; el resto va contra la API real.
- **Lighthouse:** accesibilidad 100 y buenas prácticas 100 en las 16 combinaciones pantalla/tamaño.
- **Recorrido real** como Administrador (solo lectura, contra MySQL real): el orden Z–A, el filtro de inactivos, una búsqueda sin resultados y *Exportar CSV* de Clientes dieron lo esperado (6 filas); en el Calendario, los bloques por plazo, el filtro *Este mes* (3), el filtro *Vencido* (1, todos vencidos) y las vistas Mes y *Siguiente* (con datos de enero) funcionan. La API real devuelve las páginas sin repetir ni omitir filas, rechaza con 400 `pagina=0`, `limite=101`, un `orden` o `estado` desconocido, y devuelve el arreglo de siempre cuando no se manda `pagina` ni `limite`.
- **Hallazgo de la ronda:** el auditor elegía «el segundo cliente de la lista» para abrir el cuadro de documentos; al desempatar el orden de los clientes por `id_cliente`, ese cliente cambió y no tenía expedientes. El auditor ahora prueba cada cliente hasta encontrar uno con expedientes.

## 10. Sexta ronda: usuarios y contraseña

Con la pantalla *Usuarios* (solo Administrador), *Mi cuenta* y el cambio de contraseña obligatorio:

- **Pruebas automáticas:** 172 del frontend (jsdom) y 271 del backend, todas correctas. Las nuevas cubren la lista paginada de usuarios, las acciones por fila (editar, restablecer, dar de baja, reactivar), la protección de la propia fila, la generación de contraseñas, los errores por campo, Mi cuenta (validación, contraseña actual incorrecta, redirección al panel) y, en el backend, la regla de contraseña, la marca `debe_cambiar_password` en el autenticador y todos los endpoints de `/api/usuarios`.
- **Axe:** 47 estados (los anteriores más Usuarios, Mi cuenta, Mi cuenta con contraseña provisional y el cuadro de usuarios, en escritorio y móvil), 0 violaciones; consola limpia y sin peticiones externas.
- **Lighthouse:** accesibilidad 100 y buenas prácticas 100 en las 20 combinaciones pantalla/tamaño.
- **Verificación real contra la API y MySQL reales** (se aplicó la migración 003, que es segura de repetir): alta de un usuario de prueba, usuario y correo repetidos (409), ingreso con la contraseña provisional (`debe_cambiar_password: true`) y 403 `CAMBIO_PASSWORD_OBLIGATORIO` en `/clientes`, `/vencimientos`, `/alertas` y `/usuarios`; contraseña actual incorrecta, igual a la actual o demasiado corta (400); cambio correcto (la anterior deja de servir, la nueva entra y un Asistente sigue sin ver `/usuarios`); un cambio de rol rige en la siguiente acción; el administrador no puede darse de baja, quitarse el rol ni restablecerse la contraseña; una baja corta el token vigente (401) y la reactivación y el restablecimiento vuelven a pedir el cambio.
- **Recorrido real por la interfaz:** ingreso con contraseña provisional → va a Mi cuenta con el menú reducido a esa opción, escribir `clientes.html` a mano lo devuelve, errores por campo, error en el campo de la contraseña actual, cambio correcto → panel sin *Usuarios* en el menú (un Asistente que abre `usuarios.html` ve «Esta pantalla es solo para el Administrador» sin llamar a la API). Como Administrador: lista con «Usted» en la propia fila y sin baja ni restablecer ahí, búsqueda, restablecer con *Generar* (12 caracteres) y el cuadro de nuevo usuario con sus errores. Los datos de prueba se borraron al terminar y la base quedó con sus 3 usuarios.
- **Hallazgos de la ronda:** (1) en el celular, el correo del usuario se mezclaba con el nombre en la tarjeta; ahora va en su propia línea (`celda-doble`). (2) El paginador, de la ronda anterior, usaba nombres de variables CSS que no existen (`--espacio-3/4`, `--color-linea`) y quedaba sin separación: se corrigieron a los tokens reales. (3) El formulario de contraseña tenía el título pegado al primer campo; se le dio separación.
- **Pendiente conocido:** una sesión abierta no se cierra al cambiar o restablecer la contraseña (el token sigue valiendo hasta vencer); ver `docs/Trabajo_futuro.md`. *(Resuelto en la octava ronda.)*

## 11. Séptima ronda: bitácora de acciones

Con la pantalla *Bitácora* (solo Administrador, solo lectura) y `GET /api/bitacora`:

- **Pruebas automáticas:** 187 del frontend (jsdom) y 278 del backend, todas correctas. Las nuevas cubren el permiso (403 para Contador y Asistente, 401 sin sesión, sin tocar la base), los filtros como parámetros (nunca pegados al SQL), el orden, la paginación siempre activa, los 400 por valores inválidos, la lectura de «Sobre» (tipo, cambio de rol, ficha del cliente), las tildes en acciones antiguas, el rango de fechas al revés, la exportación de todas las páginas y el estado vacío o de error.
- **Axe:** 49 estados (la pantalla en escritorio y móvil se suman a los anteriores), 0 violaciones; consola limpia y sin peticiones externas.
- **Lighthouse:** accesibilidad 100 y buenas prácticas 100 en las 22 combinaciones pantalla/tamaño.
- **Verificación real contra la API y MySQL reales (solo lectura):** respuesta paginada por defecto, lo más reciente primero, recorrer todas las páginas de 10 sin repetir ni omitir ningún registro (la suma coincide con el total), `fecha-asc`, filtros por tipo, persona, día completo y texto (también por nombre de la persona), 0 resultados para una fecha futura, 400 para cada valor inválido y una inyección SQL en `buscar` tratada como texto.
- **Recorrido real por la interfaz:** el menú del Administrador muestra *Bitácora*; la lista, el resumen «Mostrando 1–25 de N registros», el filtro de clientes (enlace a la ficha), el cambio de orden con `aria-sort`, el aviso del rango al revés y la vista en el celular (cada registro como tarjeta). No se cambió ningún dato.
- **Hallazgo de la ronda:** las acciones se guardan sin tilde («Inicio de sesion», «Generacion de…»). Se añadieron *generación*, *actualización*, *sesión* y *contraseña* a la lista de `textoVisible`, que solo cambia lo que se muestra, no lo guardado.
- **Pendiente conocido:** la bitácora guarda quién, qué y sobre qué registro, pero no los valores anteriores ni las consultas o exportaciones; ver `docs/Trabajo_futuro.md`.

## 12. Octava ronda: seguridad de sesión

Con sesiones revocables (`usuarios.version_sesion` y el campo `sv` del token), *Salir* real (`POST /api/auth/logout`), bloqueo temporal por usuario (5 contraseñas incorrectas, 15 minutos) y el botón *Desbloquear* en *Usuarios*:

- **Pruebas automáticas:** 193 del frontend (jsdom) y 292 del backend, todas correctas. Las nuevas cubren el cierre de sesión que invalida el token, el `401 SESION_REVOCADA` tras salir, cambiar o restablecer la contraseña o dar de baja, el token nuevo al cambiar la propia contraseña, la cuenta de intentos fallidos, el `429 USUARIO_BLOQUEADO` (también con la contraseña correcta), el reinicio del contador al ingresar bien, que un usuario inexistente nunca acumule intentos, el desbloqueo solo para el Administrador, y en el frontend el aviso de sesión cerrada, *Salir* sin conexión y el botón *Desbloquear*.
- **Axe:** los mismos 49 estados, 0 violaciones; consola limpia y sin peticiones externas. **Limitación:** no se añadió un estado propio para la fila de un usuario bloqueado (se probó a mano en el recorrido real).
- **Lighthouse:** accesibilidad 100 y buenas prácticas 100 en las 22 combinaciones pantalla/tamaño.
- **Verificación real contra la API y MySQL reales** (migración 004 aplicada, segura de repetir): con un usuario de prueba, cinco contraseñas incorrectas lo bloquean y el sexto intento, aun con la clave correcta, da 429 con los minutos que faltan; el Administrador lo desbloquea y entra; *Salir* en un equipo deja sin efecto el token del otro (401 `SESION_REVOCADA`); cambiar la contraseña conserva la sesión de quien la cambia (token nuevo) y cierra la otra; restablecer y dar de baja cierran las sesiones abiertas. Los datos de prueba se borraron y la base quedó con sus 3 usuarios sin bloqueo.
- **Recorrido real por la interfaz:** la fila del usuario bloqueado muestra «Bloqueado por intentos fallidos» y *Desbloquear*; al pulsarlo desaparece la marca; un token revocado lleva al ingreso con el aviso explicativo.
- **Hallazgos de la ronda:** (1) con cuatro botones por fila, *Usuarios* se desbordaba; las acciones ahora se parten en varias líneas. (2) El mensaje del bloqueo salía sin tilde («Intentos»); `errorApi` aplica `textoVisible` a los mensajes de la API. (3) `cuenta.js` leía la respuesta fuera de su ámbito al guardar el token nuevo.
- **Compromisos conocidos:** quien conozca un nombre de usuario puede bloquearlo 15 minutos a propósito, y un usuario bloqueado responde 429 mientras uno inexistente responde 401 (se puede deducir qué usuarios existen); *Salir* cierra las sesiones de todos los equipos de esa persona. Ver `docs/Trabajo_futuro.md`.

## 13. Novena ronda: Reportes y Panel paginados

Con `GET /api/alertas` paginado (`pagina`, `limite`, `orden`; `?activas=true` resuelto en la base), los resúmenes `GET /api/alertas/resumen` y `GET /api/vencimientos/resumen`, y *Reportes* y *Panel* usándolos:

- **Pruebas automáticas:** 206 del frontend (jsdom) y 305 del backend, todas correctas. Las nuevas cubren la paginación, el filtro y el orden de las alertas y su 400 por valores inválidos, la definición de «activa» en el SQL, ambos resúmenes (con y sin filtros, sin token, con fallo de la base), y en el frontend: el detalle y las alertas de Reportes por páginas, las cifras del periodo desde el servidor, el orden y los filtros que vuelven a la página 1, exportar con todas las páginas, imprimir con todas las filas y volver a la página que se veía, el aviso si falla la preparación de la impresión o las cifras, y el Panel que pide solo 8 vencimientos y 6 alertas.
- **Axe:** los mismos 49 estados, 0 violaciones; consola limpia y sin peticiones externas.
- **Lighthouse:** cumple los umbrales (accesibilidad ≥ 95 y buenas prácticas ≥ 90) en las 22 combinaciones pantalla/tamaño.
- **Verificación real contra la API y MySQL reales (solo lectura):** `?activas=true` da las mismas alertas que el campo `alerta_activa` de cada fila; recorrer las páginas de 2 en 2 (todas y solo activas) reproduce la lista completa en el mismo orden sin repetir ni omitir; los órdenes nuevos responden 200 y los valores inválidos 400; las cifras de ambos resúmenes coinciden con las que salen de contar las listas (incluidos los «próximos 7 días» y cada filtro de estado y fechas).
- **Recorrido real por la interfaz:** el Panel muestra las cifras y la frase de la semana a partir de los resúmenes; Reportes muestra las cifras del periodo, el orden Z–A se pide al servidor, el filtro *Vencido* cambia cifras y filas a la vez, *Exportar CSV* descarga todas las filas y, al imprimir (medio `print`), el control de páginas no se muestra. No se cambió ningún dato.
- **Limitación:** la impresión con páginas largas se probó en las pruebas automáticas (se dibujan todas las filas antes de llamar a `window.print()`), no con una base de cientos de vencimientos.
- **Pendiente conocido:** el Calendario (Semana y Mes), la ficha del cliente y las listas desplegables siguen trayendo todos los registros; ver `docs/Trabajo_futuro.md`.

## 14. Décima ronda: política de contraseñas

Con las reglas nuevas para una contraseña **nueva** (no demasiado común, no demasiado simple, sin contener el usuario), su mensaje junto al campo y la ayuda actualizada en *Usuarios* y *Mi cuenta*:

- **Pruebas automáticas:** 210 del frontend (jsdom) y 321 del backend, todas correctas. Las nuevas cubren la lista de claves comunes (con mayúsculas, tildes y números al final), lo repetido o en secuencia, el usuario contenido (desde 4 letras), que las claves que genera el panel (2000 al azar) siempre pasen, los 400 de las tres rutas (alta, restablecimiento y cambio propio), y en el frontend el mensaje con tilde junto al campo en las tres pantallas, sin repetirlo en el cuadro general, y que la contraseña actual incorrecta siga marcándose en su propio campo.
- **Axe:** los mismos 49 estados, 0 violaciones; consola limpia y sin peticiones externas.
- **Verificación real contra la API y MySQL reales (sin escribir datos):** cinco altas con claves débiles (`Password123`, `12345678`, `Peru2026`, una con el usuario dentro y `aaaaaaaaaa`) responden 400 con su motivo y no crean nada; un restablecimiento con `Bienvenido1` y un cambio propio con `Contrasena2026` también, y la clave real sigue sirviendo después.
- **Recorrido real por la interfaz:** en *Usuarios*, una clave común muestra «La contraseña es demasiado común…» bajo el campo, con el campo marcado y el cuadro abierto; en *Mi cuenta*, `qwertyuiop` muestra «demasiado simple…» junto a la contraseña nueva.
- **Hallazgo de la ronda:** el aviso de error de un campo con botón al lado (la clave con *Generar*) se dibujaba dentro de la fila y estrechaba el campo hasta casi cerrarlo; ya existía con el error de «al menos 8 caracteres». Ahora va debajo de la fila (`marcarCampo`).
- **Limitación:** la lista de claves comunes es corta y escrita a mano; no consulta diccionarios grandes ni filtraciones conocidas, y las contraseñas no caducan. Ver `docs/Trabajo_futuro.md`.

## 15. Undécima ronda: antes y después en la bitácora

Con la columna nueva `bitacora.detalle` (migración `005`), su escritura al editar clientes, vencimientos y usuarios, y *Bitácora* mostrándola:

- **Pruebas automáticas:** 212 del frontend (jsdom) y 329 del backend, todas correctas. Las nuevas cubren `diferencias` (solo lo que cambió, vacío igual a nulo, campos fuera de la lista ignorados), `registrarAccion` con y sin detalle, el detalle de cliente, vencimiento y usuario (nunca una contraseña), que sin cambios no se guarde detalle, el 404 si el registro no existe, el `detalle` en `GET /api/bitacora` (objeto, texto JSON o nulo), y en el frontend: las líneas «Campo: antes → después» bajo la acción como texto escapado, un detalle inválido o con campos desconocidos sin romper la fila, y la columna *Cambios* del CSV.
- **Axe:** los mismos 49 estados, 0 violaciones; consola limpia y sin peticiones externas. La bitácora se auditó con filas que traían detalle.
- **Lighthouse:** cumple los umbrales (accesibilidad ≥ 95 y buenas prácticas ≥ 90) en las 22 combinaciones pantalla/tamaño; *Bitácora* da 100 y 100.
- **Verificación real contra la API y MySQL reales:** se aplicó la migración con `npm run migrar`; se creó un cliente, un vencimiento y un usuario de prueba, se cambiaron teléfono y dirección del cliente, el estado del vencimiento, el rol del usuario y su nombre y correo, y `GET /api/bitacora` devolvió exactamente el antes y el después de cada uno; un guardado sin cambios y el restablecimiento de contraseña quedaron sin detalle, y editar o cambiar el estado de un registro que no existe responde 404. Después se borraron los registros de prueba y sus filas de bitácora.
- **Recorrido real por la interfaz:** en *Bitácora* las líneas aparecen bajo el nombre de la acción («Rol: Asistente → Contador», «Teléfono: 900000001 → 911111111»), el CSV trae la columna *Cambios* y en 390 px no hay desplazamiento horizontal.
- **Limitación:** el detalle solo existe para las acciones nuevas (las filas antiguas quedan sin él), no cubre altas, bajas ni cronograma, y la búsqueda de la bitácora no mira dentro del detalle. Ver `docs/Trabajo_futuro.md`.

## 16. Duodécima ronda: fecha de cumplimiento

Con la columna nueva `vencimientos_tributarios.fecha_cumplimiento` (migración `008`), el cuadro que pregunta el día al marcar un vencimiento como cumplido y el día mostrado en la lista, la ficha, la bitácora y los CSV:

- **Pruebas automáticas:** 214 del frontend (jsdom) y 353 del backend, todas correctas. Las nuevas cubren la API (hoy por defecto, fecha enviada, conservar la anterior, rechazar una fecha futura, inválida o con otro estado, borrarla al reabrir, el detalle de la bitácora) y, en el frontend, el cuadro (fecha de partida, Cancelar, Escape, fecha vacía, fecha futura con su aviso junto al campo, fecha válida enviada tal cual), el texto «Cumplido el…» y su ausencia cuando no hay fecha, y las columnas nuevas de los CSV.
- **Axe:** 51 estados (se suma el cuadro de fecha en escritorio y móvil), 0 violaciones; consola limpia y sin peticiones externas.
- **Lighthouse:** cumple los umbrales (accesibilidad ≥ 95 y buenas prácticas ≥ 90) en las 22 combinaciones pantalla/tamaño.
- **Verificación real contra la API y MySQL reales:** se aplicaron las migraciones `007` y `008`; se creó un cliente y un vencimiento de prueba; una fecha futura, una fecha con estado Pendiente y una fecha inexistente respondieron 400; al cumplir con el cuadro del navegador (día elegido 30 nov.) la lista mostró «Cumplido el 30 nov. 2026», la API y el CSV devolvieron la fecha y la bitácora trajo el antes y el después; reabrir la borró y cumplir sin fecha guardó la de hoy de la base. Después se borraron los registros de prueba y sus filas de bitácora.
- **Índice (migración 007):** medido en una tabla temporal de 200 mil filas (ya borrada): «próximos 7 días» pasó de 2,6 a 0,9 ms y «vencidos» de 97 a 42 ms; el resumen sin filtros (426 ms) no mejora porque recorre todas las filas.
- **Limitación:** los vencimientos que ya estaban cumplidos no tienen fecha (queda vacía, no se inventa); el cuadro de fecha no se audita si no hay ningún vencimiento abierto en la lista.
