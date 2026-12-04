# Guia de estilo del frontend

Sistema de diseno de **SZ SAEL**: lo que hay, donde esta y como cambiarlo. El frontend es HTML, CSS y JavaScript sin
framework y sin paso de compilacion; todo se sirve tal cual desde `frontend/`.

## 1. Principios

- **Claridad antes que adorno**: fondo crema, texto en verde petroleo, salvia como acento y ambar solo para avisar.
- **Un solo gesto memorable**: el titular con frase en cursiva de acento (`<span class="acento">`). El acento va **siempre en la ultima palabra o frase** del titular y hay uno solo por pantalla ("Clientes del *estudio*", "Reportes del *estudio*", "Calendario *tributario*"); una prueba lo comprueba. El resto es sobrio.
- **Nada depende de internet**: fuentes, iconos y scripts son propios. La politica de seguridad (CSP) prohibe cargar
  recursos de otros sitios.
- **El color nunca va solo**: cada estado lleva texto ademas de color (Pendiente, Vencido, Cumplido...).
- **Accesible por defecto**: contraste WCAG AA, foco visible, objetivos tactiles de 44 px, movimiento reducido respetado.

## 2. Estructura de archivos

| Archivo | Para que sirve |
|---|---|
| `css/marca.css` | Colores de la marca (primario, acento). **Es el unico archivo a tocar para otro estudio** |
| `css/tokens.css` | Fuentes (`@font-face`), colores semanticos, escala tipografica, espacios, radios, sombras, duraciones |
| `css/base.css` | Reinicio, titulos, foco, enlace "Saltar al contenido", movimiento reducido |
| `css/componentes.css` | Botones, campos, tarjetas, tablas, insignias, dialogos, avisos, barra lateral y superior |
| `css/paginas.css` | Disposicion del acceso y de la pagina 404 |
| `js/paginas/reportes.js` | Reportes: detalle de vencimientos y alertas activas paginados en el servidor (dos paginadores), cifras de `/vencimientos/resumen`, exportar CSV e imprimir con todas las filas |
| `js/paginas/dashboard.js` | Panel: cifras de `/alertas/resumen` y `/vencimientos/resumen` y solo las primeras filas de cada lista |
| `js/paginas/cliente.js` | Ficha del cliente (`cliente.html?id=N`): datos, cifras, vencimientos, expedientes y documentos |
| `js/paginas/cronograma.js` | Pantalla del cronograma de obligaciones: filas de fechas dinamicas, lectura de digitos (`5`, `2, 3`, `4-6`), simulacion y generacion |
| `js/paginas/usuarios.js` | Gestion de usuarios (solo Administrador): lista paginada en el servidor, alta, edicion, baja/reactivacion, restablecer contrasena y `generarContrasena` (12 caracteres con `crypto.getRandomValues`, sin caracteres que se confundan) |
| `js/paginas/bitacora.js` | Bitacora (solo Administrador, solo lectura): lista paginada en el servidor con filtros de persona, tipo y fechas, orden por fecha y exportacion de todas las paginas; traduce `entidad_afectada` ("cliente:12") a texto y enlaza la ficha del cliente |
| `js/paginas/cuenta.js` | Mi cuenta: datos de la sesion y cambio de contrasena; es la unica pantalla abierta mientras la contrasena sea provisional |
| `js/marca.js` | Nombre del producto, del estudio y logotipo (SVG) |
| `js/ui.js` | Avisos, dialogos accesibles, confirmacion, errores por campo, estados de lista, insignias, fechas, tildes de datos antiguos (`textoVisible`), delegacion de eventos |
| `js/tablas.js` | Orden por urgencia, orden elegible (lista y encabezados), plazos y exportacion a CSV |
| `js/calendario.js` | Calendario de las vistas Semana y Mes: fechas en UTC, semanas de lunes a domingo, rango, titulo y HTML de la rejilla |
| `js/paginador.js` | Control de paginas de las listas que paginan en el servidor (`crearPaginador`) y `traerTodasLasPaginas` para exportar todo |
| `js/iconos.js` | Iconos propios en SVG (`icono("mas")` o `<span data-icono="mas">`) |
| `js/config.js` | Direccion de la API (`window.API_BASE_URL`), opcional |
| `fonts/` | Newsreader (titulos) e Inter (interfaz) en `.woff2`, con sus licencias |

## 3. Tokens

Los colores viven como variables CSS; **no se escriben colores sueltos** en componentes.

| Token | Valor | Uso |
|---|---|---|
| `--color-fondo` | `#f3f1e8` | Fondo de la aplicacion (crema) |
| `--color-superficie` / `-2` | `#fcfbf6` / `#f7f5ec` | Tarjetas y campos / encabezados de tabla y filas resaltadas |
| `--color-linea` | `#e3e0d4` | Divisiones suaves |
| `--color-borde-campo` | `#7e8d8a` | Borde de campos (3:1 contra el fondo) |
| `--color-texto` / `--color-tinta` | `#1f3b3b` / primario | Texto principal y titulos |
| `--color-texto-suave` | `#556663` | Texto secundario (5,35:1 sobre el fondo) |
| `--marca-primario` | `#1b3a3a` | Botones y marca (verde petroleo) |
| `--marca-acento` | `#5f7f62` | Salvia: acento decorativo y estado correcto |
| `--color-ambar-punto` / `-texto` / `-fondo` | `#a8681a` / `#6f4510` / `#fbeed8` | Estados que piden atencion (Pendiente, Programada) |
| `--color-error` / `-fondo` | `#a52a2a` / `#fbe6e2` | Errores y estados vencidos |
| `--color-exito` / `-fondo` | `#2c6a3b` / `#e2f0e0` | Confirmaciones y cumplido |

**Tipografia.** Titulos en *Newsreader* (serif, peso 400-500) y todo lo demas en *Inter*. Escala: `--texto-xs` 13 px,
`sm` 14, `base` 16, `lg` 18, `xl` 22, `2xl` 28, `3xl` 36, `4xl` 52. Las fuentes estan en `frontend/fonts/` con licencia SIL OFL 1.1
(`LICENCIA-Newsreader-OFL.txt`, `LICENCIA-Inter-OFL.txt`); se copiaron desde los paquetes `@fontsource/*` y la aplicacion
**no usa `node_modules` en ejecucion**.

**Espacios y forma.** Espacios `--espacio-1` (4 px) a `-8` (72 px); radios `--radio-sm` 6, `md` 10, `lg` 16 y `pill`; sombras `--sombra-sm/md/lg`.

**Movimiento.** `--dur-rapida` 120 ms, `--dur-normal` 180 ms, `--dur-lenta` 240 ms, curva `--ease` (salida marcada). Reglas:
solo `transform` y `opacity` (mas color en hover), el boton se hunde al pulsarse (`scale(0.97)`), el dialogo sale mas rapido
de lo que entra y con `prefers-reduced-motion` se anula todo movimiento.

## 4. Componentes

| Componente | Clase / uso | Notas |
|---|---|---|
| Boton | `.btn`, `--secundario`, `--peligro`, `--peligro-suave`, `--fantasma`, `--bloque`, `--sm` | Un solo boton primario por zona. Texto con verbo: "Guardar", "Dar de baja" |
| Campo | `.campo > label + input/select` | Etiqueta visible siempre; `.campo__ayuda` y `.error-msg` con `aria-describedby` |
| Tarjeta | `.card`, `.card__cabecera`, `.card__titulo` | Contiene tablas o formularios |
| Tarjeta de cifra | `.stat-card` con `.num` (`.neutro`, `.ok`, `.warn`, `.bad`) | Panel y reportes; `.neutro` para totales sin juicio de estado |
| Tabla | `.tabla` dentro de `.tabla-contenedor` | `<caption>` oculto, `scope="col"`, region con nombre y desplazable por teclado |
| Insignia de estado | `insignia(estado)` en `ui.js` | Punto de color + texto; cubre Pendiente, Programada, Vencido, Cumplido, Activo, Inactivo, Enviada |
| Cambios de la bitacora | `.bitacora-cambios` (lista sin vinetas en `componentes.css`), `lineasDeDetalle(detalle)` en `bitacora.js` | Bajo la accion, una linea por campo: "Telefono: 900 → 911", `null` como "(vacio)". Los nombres de campo salen de un mapa fijo y el texto se escapa; un campo desconocido se ignora. Es texto, nunca HTML |
| Estado de lista | `estadoLista(nombre, "cargando" / "vacio" / "error", titulo, detalle)` | Cada lista tiene `#estado-X` y `#lista-X` |
| Cuadro que pide una fecha | `pedirFecha({ titulo, mensaje, etiqueta, valor, max, errorMax, confirmar, disparador })` en `ui.js` | Devuelve la fecha `AAAA-MM-DD` o `null` si se cancela. Se arma solo (`#dialogo-fecha`), el foco inicial queda en la fecha y el error sale junto al campo. `pedirFechaDeCumplimiento` (`tablas.js`) lo usa para *Marcar cumplido*; `textoCumplimiento(v)` da "Cumplido el 30 nov. 2026" |
| Dialogo | `abrirDialogo(id)` / `cerrarDialogo(id)` | Atrapa el foco, cierra con Escape, inerte el fondo y devuelve el foco |
| Confirmacion | `await confirmar({ titulo, mensaje, confirmar, peligro, disparador })` | Reemplaza a `confirm()`; devuelve `true` o `false`. El foco inicial va en *Cancelar*. `peligro` usa el boton rojo |
| Error por campo | `validarFormulario(form, reglas)`, `marcarCampo(id, mensaje)` (si el campo tiene un boton al lado, dentro de `.campo__fila`, el aviso va debajo de la fila), `limpiarErroresDeCampos(form)` | Formularios con `novalidate`; el mensaje (`.campo__error`) sale bajo el campo con `aria-invalid` y `aria-describedby`, y el foco va al primero |
| Filas repetibles | `.fechas-digitos` con `.fila-fecha` (digitos + fecha + *Quitar*) | Formulario del cronograma. Cada campo lleva `aria-label` con el numero de fila (se renumeran al quitar), maximo 10 filas y *Quitar* oculto si queda una |
| Selector de vista | `.segmentado` con botones `.segmentado__op` y `aria-pressed` | Calendario: Lista / Semana / Mes. Es un grupo con etiqueta, no pestañas: cambia lo que se muestra, no navega |
| Encabezado de grupo | `<tr class="fila-grupo"><th scope="colgroup">` dentro de `tbody` | Solo con el orden por urgencia (la cantidad se muestra solo si la lista cabe en una pagina); `filas()` de las pruebas y `etiquetarCeldas` lo ignoran |
| Calendario | `.calendario` (`--semana` / `--mes`) con `td.cal-dia` y un boton `data-dia` por dia | El boton lleva el nombre completo (`aria-label`) y los nombres de la rejilla van `aria-hidden`; solo un dia entra en el Tab y las flechas recorren el resto. En movil el total del dia sale de `data-total` con `::after` (si fuera texto, axe pide que este en el nombre accesible) |
| Orden de tabla | `activarOrden({ select, tabla, opciones, inicial, alCambiar })` | Lista *Ordenar por* + encabezados `th[data-orden]` convertidos en botones con `aria-sort`. Las opciones sin `cmp` solo informan el `id` (`orden.actual().id`) que se envia al servidor; con `cmp`, `orden.aplicar(filas)` ordena en el navegador |
| Paginador | `<div class="paginador" id="paginador-X" hidden>` + `crearPaginador({ contenedor, etiqueta, alCambiar })` | `pag.pagina` / `pag.limite` van a la consulta; `pag.mostrar(respuesta)` dibuja resumen, *Por pagina*, *Anterior* y *Siguiente* (region `navigation` con nombre, resumen en `role="status"`); `pag.primera()` al cambiar un filtro; `pag.ajustar(paginas)` + `pag.irA(n)` si la pagina pedida ya no existe. Se oculta con 10 filas o menos |
| Exportar | `exportarCsv(nombre, columnas, filas)` | CSV con BOM UTF-8 para Excel; neutraliza celdas que empiezan con `= + - @`. Con listas paginadas, `traerTodasLasPaginas(ruta, params)` reune todas las filas (de a 100) antes de exportar |
| Tabla apilada | `.tabla` en pantallas de hasta 40rem | Cada fila es una tarjeta; las etiquetas salen de `data-etiqueta` (`etiquetarCeldas` en `reemplazarFilas`) |
| Casilla | `<label class="casilla"><input type="checkbox"> Texto</label>` | "Mostrar contrasena" en los formularios de contrasena; el area clicable es toda la etiqueta |
| Campo con boton al lado | `.campo__fila` (input + `.btn--sm`) | El *Generar* de la contrasena provisional; el boton va despues del campo en el orden de tabulacion |
| Aviso fijo | `.aviso-fijo` (con `hidden` cuando no aplica) | Mensaje que no se cierra y explica por que la pantalla esta restringida (contrasena provisional en Mi cuenta). Distinto de `mostrarAviso`, que desaparece |
| Marca de alerta en una celda | `<span class="fecha__plazo fecha__plazo--alerta">` | Texto pequeno en rojo y negrita bajo el estado ("Bloqueado por intentos fallidos"); siempre lleva texto, no solo color |
| Celda con dos lineas | `td.celda-principal.celda-doble` con `.fecha__plazo--correo` | Nombre arriba y correo debajo, tambien en las tarjetas del celular |
| Fecha y hora | `fechaHora("2026-12-03 09:15:02")` en `bitacora.js` | "3 dic. 2026, 09:15"; la hora ya viene en la hora del servidor y no se convierte de zona. Para solo fecha, `formatearFecha` |
| Aviso | `mostrarAviso(texto, "exito" / "error" / "info")` | Reemplaza a `alert()`; los errores se leen de inmediato |
| Barra lateral | `renderLayout(pagina, titulo)` en `layout.js` | En movil es un menu desplegable |

El error de un campo se quita solo cuando la persona lo corrige (escuchador `input` global en `ui.js`); los demas siguen marcados hasta que se reenvie el formulario.

**Cerrar sesion.** `cerrarSesion()` primero avisa a `POST /auth/logout` (con un tope de 3 segundos) para que el token deje de valer en el servidor y despues borra la sesion del navegador; si no hay conexion, sale igual. Si el servidor responde 401 con `codigo: "SESION_REVOCADA"` (otro equipo salio o se cambio la contrasena), el aviso del ingreso lo explica. `errorApi` muestra los mensajes de la API con tildes (`textoVisible`).

**Contrasena provisional.** `api.js` guarda en la sesion si el usuario debe cambiar su contrasena (`debeCambiarPassword()`, `marcarCambioDePassword(bool)`). `requiereSesion()` lleva a `cuenta.html` mientras la marca este puesta, `layout.js` solo muestra *Mi cuenta* (`opcionesDeNavegacion`) y `apiFetch` trata el 403 con `codigo: "CAMBIO_PASSWORD_OBLIGATORIO"` del servidor igual (por si la marca de la sesion estaba desactualizada). La regla verdadera esta en el servidor; esto solo evita llevar a la persona a pantallas que van a fallar.

Los datos de usuario **siempre** pasan por `escapeHtml` o `textContent`; ningun script ni manejador va dentro del HTML.

**Tildes en datos antiguos:** los datos registrados sin tilde ("Declaracion", "Merceria") se muestran con `textoVisible(texto)`, que corrige solo una lista corta de palabras del oficio contable (`PALABRAS_CON_TILDE` en `ui.js`), completas y respetando mayusculas. Se usa al mostrar (tablas, listas desplegables, avisos, CSV); **no** al editar: el formulario de edicion conserva el valor guardado para no reescribirlo sin querer. Para agregar una palabra, anadirla a esa lista.

## 5. Como cambiar la marca

1. Colores: editar `--marca-*` en `css/marca.css` y ejecutar `npm run contraste` (debe decir "Todos los pares cumplen").
2. Nombre y logotipo: editar `MARCA` en `js/marca.js` (`producto`, `estudio`, `logo`) y `favicon.svg`.
3. Nada mas: el resto de las hojas lee esas variables.

## 6. Reglas de accesibilidad

- Contraste minimo: 4,5:1 en texto y 3:1 en bordes de campos, iconos y foco.
- Todo control tiene etiqueta o `aria-label`; los iconos decorativos llevan `aria-hidden="true"`.
- El foco se ve siempre (`:focus-visible`); no se quita `outline` sin reemplazo.
- Objetivos tactiles de al menos 44 x 44 px (`--objetivo-tactil`).
- Un solo `h1` por pantalla, enlace "Saltar al contenido", `lang="es"`, titulo de pagina propio.
- El viewport no bloquea el zoom.
- Textos de la interfaz en espanol con tilde y signos de apertura; los puntos suspensivos se escriben `…`.

## 7. Como ejecutar las comprobaciones

Con la API y el frontend encendidos (`npm start` en `frontend/`) y un usuario de prueba:

```powershell
cd frontend
npm test                      # pruebas automaticas (jsdom), no necesitan servidor
npm run formato               # comprueba Prettier en JS y CSS (lo mismo que hace la integracion continua)
npm run contraste             # contraste de los pares de color reales
$env:AUDIT_USUARIO="admin_prueba"; $env:AUDIT_CLAVE="<clave>"
npm run auditar               # axe (WCAG A/AA) + consola + CSP + peticiones externas
npm run auditar:simulado      # axe sobre pantallas nuevas con la API simulada (sin usuario ni clave)
npm run lighthouse            # accesibilidad >= 95 y buenas practicas >= 90 por pantalla
$env:CAPTURAS_USUARIO="admin_prueba"; $env:CAPTURAS_CLAVE="<clave>"
npm run capturas              # capturas a 1440 y 390 px
```

Las herramientas usan Microsoft Edge (o `NAVEGADOR` / `CHROME_PATH`): no descargan navegadores. Los resultados de la
ultima auditoria estan en `docs/Auditoria_Accesibilidad_Frontend.md`.

## 8. Formato del codigo

Prettier con `frontend/.prettierrc.json` (ancho 140) para JS y CSS: `npx prettier --write <archivo>`. Los HTML se
mantienen a mano. `npm run formato` solo comprueba (no cambia nada) y la integracion continua lo exige: una subida con archivos sin formato falla.
