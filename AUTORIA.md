# Autoria del trabajo

Proyecto desarrollado en equipo durante las Practicas Preprofesionales en GRUPO S & Z SAEL SAC.
Cada commit conserva el nombre y el correo de quien lo escribio (`git log --format="%h %an %s"`).

| Integrante | Rol | Carpetas principales |
|---|---|---|
| **Luis Mario Escalante Marca** | Backend, base de datos, pruebas y despliegue | `backend/`, `docs/modelo_base_datos.sql`, `docs/Guia_de_Despliegue.md`, `docs/Manual_de_Usuario.md`, `frontend/test/` |
| **Rodrigo Betuel Quispe Charca** | Frontend y diseno UI/UX | `frontend/` (paginas, estilos y cliente de la API), `docs/mockups/`, `docs/Diseno_Interfaz_UIUX.docx` |

## Aporte de Rodrigo Betuel Quispe Charca

Marcado en GitHub con las etiquetas (tags) `rodrigo/...`. Para verlas: pestana *Tags* del repositorio, o
`git tag -n1 -l "rodrigo/*"`. Para ver solo sus commits: `git log --author="Rodrigo"`.

| Commit | Fecha | Descripcion |
|---|---|---|
| `89f0fb1` | 2026-09-17 | Actividad 1-2 (frontend y diseno UI/UX): mockups de interfaz, pagina de login, dashboard, clientes y calendario de vencimientos |
| `55f61a4` | 2026-10-16 | Actividad 3 (frontend): modulo de expedientes/documentos, reportes y tarjetas de alertas en el dashboard |
| `0def740` | 2026-10-20 | Actividad 3 (frontend): alta y cambio de estado de vencimientos, edicion/baja de clientes, marcar alertas como enviadas |

Etiquetas: `rodrigo/actividad-1-2-frontend-uiux`, `rodrigo/actividad-3-frontend-expedientes-reportes`, `rodrigo/actividad-3-frontend-crud`.

## Aporte de Luis Mario Escalante Marca

| Commit | Fecha | Descripcion |
|---|---|---|
| `900e147` | 2026-09-17 | Actividad 1-2 (backend y diseno de BD): estructura del proyecto, API de autenticacion/clientes/expedientes/vencimientos, modelo de base de datos y documento de requerimientos |
| `b7adc2b` | 2026-10-16 | Actividad 3 (backend): roles y permisos por middleware, endpoint de alertas, validaciones de datos |
| `ac13e40` | 2026-10-20 | Actividad 3 (backend): bitacora de auditoria, manejo global de errores y pruebas unitarias de validaciones |
| `fa2005b` | 2026-11-05 | Actividad 4 (backend): separacion app/server y pruebas de integracion de autenticacion y clientes |
| `8af47e3` | 2026-11-06 | Actividad 4 (backend): pruebas de integracion de expedientes, documentos y vencimientos |
| `752d338` | 2026-12-02 | Actividad 4 (backend): pruebas de integracion de alertas - backend de la Actividad 4 completo |
| `46ce69c` | 2026-12-02 | Actividad 4 (pruebas e integracion, revision cruzada del frontend): escapar HTML en las tablas y corregir el onclick que se rompia con comillas en el nombre |
| `0075705` | 2026-12-02 | Actividad 5 (backend): script para crear usuarios y URL de la API configurable segun el entorno |
| `50db9cd` | 2026-12-02 | Actividad 5 (documentacion): guia de despliegue y manual de usuario |
| `bc3696c` | 2026-12-02 | Actividad 4 (frontend): botones segun el rol, pruebas automaticas de las pantallas y correccion del login |

## Notas

- Los commits de diciembre de Luis incluyen una revision cruzada del frontend (correccion de bugs de escape de HTML,
  del boton de edicion y del mensaje del login, y botones segun el rol). Son cambios sobre el codigo de Rodrigo,
  registrados a nombre de quien los hizo.
- Parte de esos commits se elaboro con ayuda de Claude (asistente de IA); figura como coautor en el mensaje del commit.
