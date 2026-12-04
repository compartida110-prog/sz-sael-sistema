# Manual de usuario

Sistema Web de Gestion de Clientes y Expedientes Tributarios — GRUPO S & Z SAEL SAC.

## 1. Ingreso al sistema

1. Abrir la direccion del sistema en el navegador.
2. Escribir el **usuario** y la **contrasena** entregados por el administrador y pulsar *Iniciar sesion*.
3. Tras **5 contrasenas incorrectas seguidas** de un mismo usuario **desde un mismo equipo**, se **bloquea 15 minutos desde ese equipo** (aunque despues escriba la clave correcta) y el sistema lo dice con los minutos que faltan ("Demasiados intentos fallidos desde este equipo"); desde otro equipo el usuario sigue entrando con normalidad, de modo que nadie puede dejarlo fuera a proposito. Si hubo muchos intentos fallidos (25) desde distintos equipos, el usuario se bloquea en todos ("Usuario bloqueado por demasiados intentos fallidos"). Un administrador puede levantar el bloqueo antes desde *Usuarios*. Si los datos son incorrectos aparece "Credenciales invalidas" (por seguridad el mensaje es el mismo cuando el usuario no existe, esta inactivo o la clave es otra). Tras varios intentos fallidos seguidos aparece "Demasiados intentos, intente mas tarde": espere unos minutos antes de volver a probar.
4. La sesion se guarda de forma que ninguna pagina puede leerla (cookie protegida) y dura 8 horas. Al vencer (o si el administrador da de baja su usuario), el sistema vuelve solo a la pantalla de ingreso y muestra un aviso: "Su sesion expiro. Inicie sesion de nuevo."
5. Para salir, pulsar **Salir** en la barra superior (arriba a la derecha, junto a su nombre y rol). **Salir cierra la sesion de ese equipo**; si tenia el sistema abierto en otro lado, esa otra sesion sigue abierta (se puede cerrar desde [Mi cuenta](#12-mi-cuenta-y-contrasena), *Sesiones abiertas*). Mientras trabaja, el sistema renueva su sesion solo: no hace falta volver a escribir la contrasena durante el dia; al cabo de 3 dias desde el ingreso (el plazo lo define el administrador del sistema) se pide de nuevo.
6. **Olvido de la contrasena**: si el estudio tiene el correo configurado, la pantalla de ingreso muestra *¿Olvido su contrasena?*. Escriba el correo de su usuario y pulse *Enviar enlace*: le llegara un correo con un enlace (vale 30 minutos y se usa una sola vez) para elegir una contrasena nueva. Por seguridad el sistema responde lo mismo aunque el correo no exista. Al guardar la nueva se cierran las sesiones abiertas y, si su usuario estaba bloqueado por intentos fallidos, queda libre. Si el enlace venció, pida otro. Si esa opcion no aparece, pida al administrador que restablezca su contrasena.
7. **Contrasena provisional**: la que entrega el administrador al crear su usuario (o al restablecerla) es solo para el primer ingreso. Al entrar, el sistema lo lleva a [Mi cuenta](#12-mi-cuenta-y-contrasena) y mantiene cerrado el resto hasta que elija una contrasena propia.

## 2. Roles y permisos

| Accion | Administrador | Contador | Asistente |
|---|:---:|:---:|:---:|
| Ver clientes, expedientes, documentos, vencimientos, alertas y reportes | Si | Si | Si |
| Registrar y editar clientes | Si | Si | No |
| Dar de baja y reactivar un cliente | Si | No | No |
| Crear expedientes y registrar documentos | Si | Si | No |
| Registrar vencimientos y cambiar su estado | Si | Si | No |
| Marcar alertas como enviadas | Si | Si | No |
| Cargar el cronograma y generar vencimientos | Si | Si | No |
| Cambiar su propia contrasena (*Mi cuenta*) | Si | Si | Si |
| Crear usuarios, cambiar su rol, darlos de baja y restablecer su contrasena (*Usuarios*) | Si | No | No |
| Consultar la bitacora de acciones (*Bitacora*) | Si | No | No |

Si se intenta una accion sin permiso, el sistema muestra "No tiene permisos para esta accion".

## 3. Panel principal

Resume la situacion del estudio al dia de hoy (la fecha aparece bajo el titulo): tarjetas con el numero de **alertas activas**, las que estan **por vencer** y las **ya vencidas**,
las alertas activas con sus dias restantes y los proximos vencimientos, **lo mas urgente primero** (vencido, luego lo que vence antes; lo ya cumplido no aparece). Bajo el titulo de esa lista, una frase resume la semana (por ejemplo, *Esta semana: 2 vencimientos en los proximos 7 dias y 1 ya vencido*). Las cifras cubren todo lo registrado; las tablas muestran solo los primeros (8 vencimientos y 6 alertas): para ver el resto, usar *Reportes* o el *Calendario*.

## 4. Clientes

- **Buscar**: escribir en el cuadro de busqueda parte del nombre, RUC o DNI; la lista se filtra mientras se escribe. La busqueda, el filtro de estado y el orden los hace el servidor sobre **todos** los clientes, no solo los que se ven.
- **Nuevo cliente**: pulsar *+ Nuevo cliente* y completar tipo (persona natural o juridica), nombre o razon social, documento,
  telefono y correo. El **DNI debe tener 8 digitos** y el **RUC 11 digitos**; el correo es opcional pero debe tener formato valido.
  No pueden existir dos clientes con el mismo documento.
- **Ordenar**: la lista *Ordenar por* (o un clic en los encabezados *Cliente* y *RUC / DNI*) ordena por nombre o documento; otro clic en el mismo encabezado invierte el orden.
- **Paginas**: la lista muestra 25 clientes por pagina. Bajo la tabla, *Anterior* y *Siguiente* cambian de pagina, el resumen dice cuantos hay (*Mostrando 26-50 de 134 clientes*) y *Por pagina* permite ver 10, 25, 50 o 100. Al buscar, filtrar u ordenar se vuelve a la primera pagina. Si hay 10 clientes o menos, el control no aparece.
- **Exportar CSV**: descarga **todos** los clientes que cumplen la busqueda y el filtro (con el orden elegido), no solo los de la pagina que se ve, en un archivo que se abre en Excel.
- **Editar**: cambia nombre, telefono y correo. El tipo de cliente y el documento no se pueden modificar una vez registrados.
- **Dar de baja**: marca al cliente como inactivo (no se borra su informacion). Solo el Administrador puede hacerlo. Antes de aplicarlo, el sistema pide confirmacion en un cuadro propio (se cancela con *Cancelar* o *Esc*).
- **Reactivar**: un cliente inactivo muestra el boton *Reactivar* (solo Administrador, tambien con confirmacion); vuelve a poder elegirse al registrar vencimientos.
- **Errores en el formulario**: cada problema aparece junto a su campo (campo vacio, DNI o RUC con otra cantidad de digitos, documento con letras o guiones, correo mal escrito, documento repetido) y el cursor va al primero.

## 5. Expedientes y documentos

### 5.1 Ficha del cliente

Al pulsar el nombre de un cliente (en *Clientes* o en el *Calendario tributario*) se abre su **ficha**: sus datos, cuatro cifras (pendientes, vencidos, cumplidos y expedientes), sus vencimientos (lo mas urgente primero, con *Marcar cumplido* para quien puede editar) y todos sus documentos juntos, indicando de que expediente es cada uno; ambas listas se leen **por paginas** (*Anterior* / *Siguiente*), asi la ficha abre igual de rapido con un cliente de muchos anos. Las cuatro cifras cuentan todos los vencimientos, no solo los de la pagina. Sus expedientes salen con la cantidad de documentos. *Volver a Clientes* regresa a la lista. Es solo de consulta: para editar los datos del cliente se usa la lista de Clientes.


1. Elegir un cliente en la lista desplegable: se muestran sus expedientes.
2. Con *+ Nuevo expediente* se crea uno (nombre obligatorio, descripcion opcional).
3. Al hacer clic en un expediente se muestran sus documentos; con *+ Registrar documento* se agrega uno indicando nombre del archivo,
   tipo (Declaracion, Comprobante, Contrato u Otro) y, o bien **el archivo** (PDF, imagen PNG o JPG, Word o Excel, de hasta 10 MB), o bien la ruta o referencia donde se guarda.
4. Los documentos con archivo tienen el boton **Descargar**; los que son solo una referencia no.

> Subir el archivo requiere que el administrador de sistemas lo haya activado (`UPLOADS_DIR`); si no lo esta, el sistema avisa al intentar subir y sigue sirviendo registrar solo la referencia. El archivo se revisa antes de guardarse: debe ser realmente de un tipo aceptado (no basta con el nombre) y, si el servidor tiene antivirus, se rechaza lo que este detecte. Cada subida y cada descarga queda en la Bitacora.

## 6. Calendario tributario

Lista todos los vencimientos con cliente, obligacion, fecha, estado y observaciones. Bajo cada fecha se lee el plazo (*Faltan 3 dias*, *Vence hoy*, *Hace 5 dias*). El nombre del cliente abre su [ficha](#51-ficha-del-cliente).

Hay tres **vistas**, que se eligen con los botones *Lista*, *Semana* y *Mes*:

- **Lista**: la tabla de siempre. Con el orden por urgencia (el de partida) se divide en bloques con su encabezado y cantidad: *Vencidos*, *Vencen hoy*, *Proximos 7 dias*, *Resto de este mes*, *Mas adelante* y *Cumplidos*.
- **Semana** y **Mes**: un calendario de lunes a domingo. Cada dia muestra sus vencimientos (en el celular, solo cuantos hay) con el color de su estado: ambar pendiente, rojo vencido y verde cumplido; si en un dia hay de ambos, manda el peor. *Anterior*, *Hoy* y *Siguiente* mueven el calendario. Al elegir un dia (clic, o Enter) sus vencimientos aparecen bajo el calendario, con *Marcar cumplido* para quien puede editar. Una celda muestra los 3 mas urgentes del dia y, si hay mas, *+N mas*; el detalle bajo el calendario trae todos, **de a 10** (con *Anterior* y *Siguiente* si son mas). Con el teclado, las flechas pasan de un dia a otro (izquierda y derecha un dia, arriba y abajo una semana) y cruzan al mes o la semana vecina. En estas vistas solo se usa el filtro de *Estado*.

- **Orden** (vista Lista): por defecto lo mas urgente primero (lo vencido mas atrasado arriba, luego lo pendiente mas cercano y al final lo cumplido). Se puede cambiar con *Ordenar por* o con un clic en los encabezados *Cliente*, *Obligacion* y *Vence*.
- **Plazo**: filtra por los proximos 7 dias, este mes o el proximo mes (se combina con el filtro de estado).
- **Paginas**: en la vista Lista se muestran 25 vencimientos por pagina, con los mismos controles que en Clientes (*Anterior*, *Siguiente*, *Por pagina*). Con mas de una pagina, los encabezados de bloque (*Vencidos*, *Vencen hoy*...) ya no indican cantidad, porque solo contarian las filas de esa pagina. Cambiar el estado, el plazo o el orden vuelve a la primera pagina. Las vistas Semana y Mes no se paginan: traen todos los vencimientos de los dias que se ven.
- **Exportar CSV**: descarga **todos** los vencimientos que cumplen los filtros de la vista Lista, no solo los de la pagina que se ve.
- **Nuevo vencimiento**: elegir cliente (solo activos; la lista muestra los primeros 50 por nombre y, si hay mas, avisa cuantos son: escriba parte del nombre o del RUC en *Buscar cliente* para acotarla; el cliente que ya eligio no se pierde al buscar), escribir la obligacion, la fecha y los **dias de anticipacion** de la alerta
  (por defecto 5). Al guardarlo se crea automaticamente su alerta.
- **Marcar cumplido**: disponible en los vencimientos pendientes y tambien en los **vencidos** (una obligacion presentada con retraso se deja registrada como cumplida). El sistema pregunta **que dia se cumplio**: viene elegido el de hoy, se puede poner uno anterior (nunca uno futuro) y *Cancelar* o Escape no cambia nada. El dia queda a la vista bajo la fecha de vencimiento ("Cumplido el 30 nov. 2026"), en la ficha del cliente, en la *Bitacora* y en el CSV (columna *Fecha de cumplimiento*). Los vencimientos que ya estaban cumplidos antes de esta mejora no muestran fecha: no se inventa una.
- **Estados**: *Pendiente* (en ambar) aun no llega su fecha; *Vencido* (en rojo) paso la fecha sin cumplirse; *Cumplido* (en verde) ya se atendio. Cada estado lleva siempre su texto, no solo el color.

## 7. Cronograma de obligaciones

Sirve para no registrar los vencimientos de cada cliente uno por uno. SUNAT fija cada mes una fecha segun el **ultimo digito del RUC**; el contador la carga una sola vez y el sistema crea el vencimiento (con su alerta) de todos los clientes.

1. Elegir el **periodo tributario** (por defecto, el mes anterior). Se listan las fechas ya cargadas para ese mes.
2. **Cargar fechas**: escribir la obligacion (por ejemplo *Declaracion mensual IGV-Renta*), elegir **Se aplica a** (empresas o personas naturales con RUC; cada tipo lleva sus propias fechas aunque la obligacion se llame igual) y, en cada fila, los digitos y la fecha. Los digitos se escriben como `5`, `2, 3`, `2 y 3` o un rango `4-6`; cada digito va en una sola fila, y se pueden agregar hasta 10 filas. La fecha no puede ser anterior al periodo. Si una fecha estaba mal, se vuelve a cargar y reemplaza la anterior.
3. **Generar vencimientos**: indicar los *dias antes* de la alerta (por defecto 5) y pulsar el boton. Antes de crear nada, el sistema muestra un resumen (cuantos vencimientos, para cuantos clientes) y pide confirmacion. Los vencimientos aparecen en el [Calendario tributario](#6-calendario-tributario) con la observacion *Periodo MM/AAAA (cronograma), RUC termina en D*.
4. **Quitar** borra una fila del cronograma (con confirmacion).

Reglas que conviene conocer:

- Solo reciben vencimientos los **clientes activos con RUC de 11 digitos**, segun el tipo al que se aplico la fecha: las fechas cargadas para empresas van a los clientes juridicos y las cargadas para personas naturales, a los naturales con RUC (los que empiezan en 10). Los clientes con DNI y los dados de baja se omiten.
- Las obligaciones **anuales o trimestrales** se cargan solo en los meses en que vencen (por ejemplo, la declaracion anual en marzo o abril); no hace falta nada mas.
- Se puede generar mas de una vez: lo que ya existe (mismo cliente, obligacion y fecha) **no se duplica**. Sirve para completar el cronograma a medias o para clientes nuevos.
- Si algun digito no tiene fecha ese mes, el resumen avisa que clientes quedan sin vencimiento.
- Si despues **corriges la fecha** de un digito (la vuelves a cargar), los vencimientos ya generados con la fecha anterior pasan a la nueva y el aviso te dice cuantos. No se mueven los que ya estan **Cumplidos**, los que editaste a mano en el Calendario, ni los de un cliente que ya tendria otro vencimiento de esa obligacion en la fecha nueva. **Quitar** una fecha del cronograma no borra los vencimientos ya generados.
- Solo Administrador y Contador cargan y generan; el Asistente solo consulta.

Las fechas del cronograma las ingresa el estudio; el sistema no las trae de SUNAT, asi que conviene copiarlas del cronograma oficial vigente.

## 8. Reportes

- Elegir un rango **Desde / Hasta** y pulsar *Filtrar* para ver el total de vencimientos y cuantos estan pendientes, cumplidos y vencidos.
- El detalle del periodo y las alertas se muestran **de a 25** (se puede cambiar a 10, 50 o 100); *Anterior* y *Siguiente* cambian de pagina. Las cifras de arriba cuentan siempre todo el periodo, no solo la pagina que se ve.
- La tabla de **alertas activas** muestra los vencimientos que ya entraron en su ventana de aviso; con *Enviar por correo* (si el estudio tiene el correo configurado) se le escribe al cliente a su correo registrado y la alerta queda enviada; con *Marcar enviada* se registra que el cliente ya fue avisado por otro medio y la alerta sale de esa lista (y deja de contarse en el Panel).
- La tabla del periodo tambien va por urgencia, se puede reordenar y se descarga con *Exportar CSV* (el archivo lleva **todos** los vencimientos del periodo, no solo la pagina que se ve).
- *Imprimir reporte* abre la impresion del navegador con **todos** los vencimientos y alertas, no solo la pagina que se ve (los botones de accion y el control de paginas no se imprimen); puede tardar un momento si hay muchos. Desde ahi tambien se puede guardar como PDF.

## 9. Problemas frecuentes

| Situacion | Que hacer |
|---|---|
| "No se pudo cargar" en una tabla | Revisar la conexion a internet; si persiste, avisar al responsable tecnico (el servidor puede estar detenido). |
| Vuelve a la pantalla de ingreso con el aviso "Su sesion expiro" | La sesion vencio; volver a iniciar sesion. Si el aviso dice que su usuario ya no esta activo, consultar con el administrador. |
| "Demasiados intentos, intente mas tarde" al ingresar | Se supero el limite de intentos; esperar unos minutos. |
| "No se pudo conectar con el servidor" | Revisar la conexion; si persiste, avisar al responsable tecnico. |
| "Ya existe un cliente con ese numero de documento" | El cliente ya esta registrado; buscarlo en la lista. |
| Aparece "No tiene permisos para esta accion" al guardar o dar de baja | Su rol no permite esa operacion (ver tabla de roles); pedir el cambio de rol o la gestion al administrador. |
| Solo aparece *Mi cuenta* en el menu y un aviso pide elegir contrasena | Es la contrasena provisional: escribirla como "actual" y elegir una propia (ver [Mi cuenta](#12-mi-cuenta-y-contrasena)). |
| "La contrasena es demasiado comun" o "demasiado simple" al crear, restablecer o cambiar una clave | Elegir otra: mejor una frase de varias palabras con un numero, o usar *Generar* (en *Usuarios*). |
| "La contrasena actual no es correcta" al cambiarla | Revisar mayusculas y la contrasena que esta usando hoy; si la olvido, el administrador la restablece desde *Usuarios*. |
| "Demasiados intentos fallidos desde este equipo" al ingresar | Esperar los minutos que indica, o ingresar desde otro equipo; un administrador tambien puede desbloquearlo (*Usuarios*, *Desbloquear*). |
| "Usuario bloqueado por demasiados intentos fallidos" al ingresar | Esperar los minutos que indica, o pedir a un administrador que lo desbloquee (*Usuarios*, *Desbloquear*). |
| "Su sesion se cerro (cambio la contrasena o salio desde otro equipo)" | Fue un cierre de sesion hecho a proposito (Salir, cierre desde *Mi cuenta*, cambio o restablecimiento de contrasena, baja); volver a ingresar. |
| "Su sesion llego a su duracion maxima" | La sesion tiene un limite de dias aunque se use todos los dias; volver a ingresar con su contrasena. |
| Olvido de contrasena | Pedir al administrador que la restablezca (*Usuarios*, *Restablecer contrasena*); recibira una provisional. |

## 10. Soporte

Los usuarios y las contrasenas los administra el Administrador desde la pantalla *Usuarios*. Para reportar fallas, o si ningun administrador puede ingresar, contactar al equipo desarrollador:
Luis Mario Escalante Marca (backend y base de datos) y Rodrigo Betuel Quispe Charca (frontend y diseno).

## 11. Uso con teclado y en el celular

- La primera tecla **Tab** de cada pantalla ofrece *Saltar al contenido*. Los dialogos se cierran con **Esc** y devuelven el foco al boton que los abrio.
- En el celular el menu lateral se abre con el boton de la barra superior y cada fila de las tablas se muestra como una **tarjeta** (nombre arriba, cada dato con su etiqueta y los botones al pie), de modo que el estado y las acciones se ven sin desplazar de lado.

## 12. Mi cuenta y contrasena

*Mi cuenta* (ultima opcion del menu, para todos los roles) muestra su nombre, usuario y rol, y permite cambiar su contrasena:

1. Escribir la **contrasena actual**, la **nueva** y repetir la nueva. *Mostrar contrasenas* deja ver lo escrito.
2. La nueva debe tener **al menos 8 y como maximo 72 caracteres**, ser distinta de la actual y no contener su nombre de usuario. Tampoco se aceptan claves **demasiado conocidas** (123456, password, contrasena2026, el nombre del estudio...) ni **demasiado simples** (aaaaaaaa, 12345678, qwertyui); el sistema lo explica junto al campo. Una frase con varias palabras y un numero (por ejemplo, *tomate-azul-77*) funciona bien. Cada problema aparece junto a su campo; si la actual es incorrecta, el error sale en ese campo y la sesion sigue abierta.
3. Al guardar aparece "Contrasena actualizada". La proxima vez se ingresa con la nueva. Por seguridad, **cambiar la contrasena cierra las demas sesiones abiertas** de su usuario (la de este equipo sigue abierta); quien conociera la clave anterior queda fuera.

Mas abajo, *Sesiones abiertas* lista los equipos donde su usuario tiene el sistema abierto (navegador, direccion IP, cuando ingreso y su ultima actividad) y marca el actual con *Este equipo*. **Cerrar** termina la sesion de otro equipo (por ejemplo, la de una computadora compartida que dejo abierta) y **Cerrar las demas** deja abierta solo la de este equipo. Si no reconoce una sesion, cierrela y cambie su contrasena.

Si ingreso con una **contrasena provisional**, un aviso arriba lo indica, el menu solo muestra *Mi cuenta* y cualquier otra direccion lo devuelve aqui. Al cambiarla, el sistema lo lleva al panel principal.

Si el administrador activo la **caducidad de contrasenas**, al cumplirse el plazo desde el ultimo cambio el aviso dice que la contrasena **vencio**; se ingresa igual con la contrasena de siempre y el sistema pide elegir otra antes de seguir (la nueva no puede ser la misma).

## 13. Usuarios (solo Administrador)

La pantalla *Usuarios* (menu lateral, solo para el Administrador) lista a todas las personas con acceso: nombre y correo, usuario, rol y estado. Se puede **buscar** por nombre, usuario o correo, filtrar por rol y estado, ordenar y recorrer por paginas, igual que en Clientes.

- **Nuevo usuario**: nombre y apellidos, correo, usuario (de 3 a 50 caracteres: letras, numeros, punto, guion o guion bajo, sin espacios), rol y una contrasena provisional. *Generar* propone una de 12 caracteres sin letras que se confundan (0/O, 1/l/I); *Mostrar* la deja ver para entregarla. Esa contrasena **no se vuelve a mostrar**: entreguela por un medio seguro. El usuario y el correo no pueden repetirse.
- **Editar**: cambia nombre, correo y rol. El usuario (el nombre con el que ingresa) no se puede cambiar.
- **Restablecer contrasena**: para quien la olvido. Se escribe o genera una provisional y, al ingresar, esa persona debera elegir una propia. Sus sesiones abiertas se cierran.
- **Desbloquear**: un usuario bloqueado por intentos fallidos desde muchos equipos muestra "Bloqueado por intentos fallidos" en *Estado* y el boton *Desbloquear*, que lo deja ingresar de inmediato sin cambiar su contrasena. *Restablecer contrasena* tambien levanta el bloqueo. Un bloqueo de un solo equipo no aparece en la lista (el usuario puede ingresar desde otro), pero *Desbloquear* tambien lo levanta.
- **Dar de baja / Reactivar** (con confirmacion): un usuario dado de baja no puede ingresar y su sesion abierta se corta en su siguiente accion. No se borra, para conservar el historial; se puede reactivar.
- **Proteccion**: en su propia fila aparece "Usted" y no puede darse de baja, quitarse el rol de Administrador ni restablecer su contrasena aqui (use *Mi cuenta*). Asi el estudio nunca se queda sin administrador por un descuido.
- Un cambio de rol se aplica de inmediato: en su siguiente accion la persona ya tiene los permisos nuevos. En la columna *Estado*, "Contrasena provisional" indica que esa persona aun no eligio la suya.
- Cada alta, cambio de rol, baja, reactivacion y restablecimiento queda en la bitacora.

## 14. Bitacora (solo Administrador)

La pantalla *Bitacora* (menu lateral, solo para el Administrador) muestra **quien hizo que y cuando**: cada ingreso al sistema, cada cambio importante (clientes, vencimientos, alertas, cronograma, usuarios y contrasenas), cada vez que alguien **abre los documentos de un expediente** y cada **descarga a CSV** (quien, que lista y cuantas filas; no el contenido). Es solo de consulta: no se puede editar ni borrar nada.

- **Columnas**: *Fecha y hora* (la hora del servidor), *Accion*, *Persona* (nombre y usuario) y *Sobre* (que registro: "Cliente 12", "Vencimiento 8", "Usuario mquispe Asistente → Contador"). El numero de un cliente lleva a su [ficha](#51-ficha-del-cliente).
- **Cambios**: cuando una accion modifico datos, debajo de su nombre aparece **que cambio**, una linea por campo y con el valor de antes y el de despues ("Telefono: 900000001 → 911111111", "Estado: Pendiente → Cumplido", "Rol: Asistente → Contador"). Un campo vacio se muestra como "(vacio)". Se anotan las ediciones de un cliente (nombre, telefono, correo, direccion y estado), el cambio de estado de un vencimiento y, en usuarios, el cambio de rol y la edicion de nombre y correo. Si al guardar no se cambio nada, no se anota ningun cambio. Las acciones anteriores a esta mejora, las altas, las bajas y todo lo de contrasenas no muestran lineas de cambios.
- **Datos de lo creado**: las altas (cliente, vencimiento, usuario, expediente, documento), las descargas y la carga del cronograma muestran debajo de la accion los datos que corresponden, por ejemplo "Obligacion: PDT 621" o "Filas: 31". No se copian el telefono, el correo ni la direccion de un cliente nuevo ni la ruta de un documento.
- **Buscar** en la accion, el registro, el nombre de la persona **o los datos del cambio** (por ejemplo, un telefono anterior); **Persona** (una de las que tienen acceso), **Sobre** (clientes, vencimientos, alertas, cronograma, usuarios y accesos, expedientes y documentos o descargas a CSV), **Desde** y **Hasta** (el dia de *Hasta* entra completo). Los filtros se combinan. Si *Desde* es posterior a *Hasta*, el sistema lo avisa y no consulta.
- **Orden**: lo mas reciente primero; *Ordenar por* o un clic en *Fecha y hora* lo invierte.
- **Paginas**: 25 por pagina, con los mismos controles que en Clientes (*Anterior*, *Siguiente*, *Por pagina*). La bitacora solo crece, por eso nunca se muestra entera de una vez.
- **Exportar CSV**: descarga **todos** los registros que cumplen los filtros (no solo la pagina que se ve), con una columna final *Cambios* que trae las mismas lineas separadas por punto y coma.
- Nunca se anota una contrasena; solo el hecho de que se cambio o se restablecio.

## Anexo: capturas de pantalla

Capturas del sistema funcionando con los datos de ejemplo (`docs/datos_de_prueba.sql`):
[ingreso](capturas/01_login.png), [panel principal](capturas/02_dashboard.png),
[clientes](capturas/03_clientes.png), [nuevo cliente](capturas/04_nuevo_cliente.png),
[expedientes y documentos](capturas/05_expedientes_documentos.png),
[calendario de vencimientos](capturas/06_vencimientos.png), [reportes](capturas/07_reportes.png),
[clientes vistos por un Asistente, sin botones de edicion](capturas/08_clientes_asistente.png) y, en el celular,
[panel principal](capturas/09_dashboard_movil.png), [menu](capturas/10_menu_movil.png), [clientes](capturas/11_clientes_movil.png) y [calendario](capturas/14_vencimientos_movil.png) (cada fila como tarjeta).
Tambien: [errores junto a cada campo del formulario](capturas/12_errores_por_campo.png) y [confirmacion al reactivar un cliente](capturas/13_confirmar_reactivar.png).
Calendario: [lista por bloques de plazo](capturas/06_vencimientos.png), [vista semana](capturas/20_calendario_semana.png), [vista mes](capturas/21_calendario_mes.png) y [mes en el celular](capturas/22_calendario_mes_movil.png). Ficha del cliente: [escritorio](capturas/23_ficha_cliente.png) y [celular](capturas/24_ficha_cliente_movil.png).
Cronograma de obligaciones: [pantalla con fechas cargadas](capturas/15_cronograma.png), [cargar fechas](capturas/16_cargar_fechas.png), [errores al cargar](capturas/19_cronograma_errores.png), [confirmar la generacion](capturas/17_generar_vencimientos.png) y [vista en el celular](capturas/18_cronograma_movil.png).
Usuarios y cuenta: [lista de usuarios](capturas/25_usuarios.png), [en el celular](capturas/27_usuarios_movil.png) y [Mi cuenta](capturas/26_mi_cuenta.png). Bitacora: [escritorio](capturas/28_bitacora.png) y [celular](capturas/29_bitacora_movil.png).
