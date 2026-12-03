# Sistema Web de Gestion de Clientes y Expedientes Tributarios

Proyecto desarrollado como parte de las Practicas Preprofesionales de Ingenieria de Software
y Sistemas (Universidad Nacional de Juliaca) en **GRUPO S & Z SAEL SOCIEDAD ANONIMA CERRADA**.

- **Luis Mario Escalante Marca** — backend, base de datos.
- **Rodrigo Betuel Quispe Charca** — frontend, diseno UI/UX.

## Estructura del repositorio

```
backend/   API REST (Node.js + Express + MySQL)
frontend/  Interfaz web (HTML + CSS + JS)
docs/      Requerimientos, diseno de base de datos, diseno UI/UX, script SQL
```

## Estado de avance

| Actividad | Estado |
|---|---|
| 1. Levantamiento de requerimientos y diseno (BD + UI/UX) | Completado |
| 2. Desarrollo de backend (API) y frontend (clientes, vencimientos) | Completado |
| 3. Autenticacion, roles y sistema de alertas / documentos y reportes | Completado |
| 4. Integracion y pruebas | En progreso |
| 5. Despliegue, documentacion y soporte | En progreso |

Ver `docs/` para el detalle de requerimientos, el modelo de base de datos y el diseno de interfaz.
Ver `backend/README.md` para instrucciones de instalacion, ejecucion de la API y el detalle de endpoints/roles.
Ver `docs/Guia_de_Despliegue.md` (instalacion en servidor) y `docs/Manual_de_Usuario.md` (uso del sistema).
Ver `docs/Trabajo_futuro.md` para las mejoras pendientes.

## Integracion continua

Cada subida a `master` y cada pull request ejecutan en GitHub Actions (`.github/workflows/pruebas.yml`) las pruebas del backend y del frontend en Node 20 y 22, y la comprobacion de formato del frontend (`npm run formato`). No usan MySQL ni secretos: las pruebas simulan la base de datos. Dependabot (`.github/dependabot.yml`) propone cada semana las actualizaciones de dependencias.

![Pruebas](https://github.com/compartida110-prog/sz-sael-sistema/actions/workflows/pruebas.yml/badge.svg)

## Modulos del frontend

| Pagina | Descripcion | A cargo de |
|---|---|---|
| `index.html` | Inicio de sesion | Rodrigo |
| `pages/dashboard.html` | Panel principal, proximos vencimientos y alertas activas | Rodrigo |
| `pages/clientes.html` | Listado, busqueda, registro, edicion y baja de clientes | Rodrigo |
| `pages/documentos.html` | Expedientes y documentos por cliente | Rodrigo |
| `pages/vencimientos.html` | Calendario tributario: lista por bloques de plazo, vistas Semana y Mes, registro y cambio de estado | Rodrigo |
| `pages/cliente.html` | Ficha del cliente: datos, vencimientos, expedientes y documentos juntos | Rodrigo |
| `pages/cronograma.html` | Cronograma de obligaciones por ultimo digito del RUC y generacion de vencimientos para todos los clientes | Rodrigo |
| `pages/reportes.html` | Reportes de vencimientos, alertas activas y marcado como enviada, con impresion | Rodrigo |

## Pruebas

- Backend: `cd backend && npm test` (unitarias y de integracion, sin necesidad de MySQL).
- Frontend: `cd frontend && npm install && npm test`. Abre cada pagina en un navegador simulado (jsdom)
  con un servidor de datos falso y comprueba tablas, formularios, permisos por rol y el inicio de sesion.

## Como ejecutar

1. Base de datos: ejecutar `docs/modelo_base_datos.sql` en MySQL/MariaDB.
2. Backend:
   ```
   cd backend
   npm install
   cp .env.example .env   # completar credenciales
   npm run dev
   ```
3. Frontend: abrir `frontend/index.html` en el navegador (o servirlo con una extension tipo Live Server).
   Por defecto apunta a `http://localhost:4000/api`; para cambiarlo, definir `window.API_BASE_URL` antes de cargar `js/api.js`.
