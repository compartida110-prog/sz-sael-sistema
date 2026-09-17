# Backend - Sistema de Gestion de Clientes y Expedientes Tributarios

API REST desarrollada en Node.js + Express + MySQL para GRUPO S & Z SAEL SAC.

## Requisitos
- Node.js 18+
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

## Endpoints principales

| Metodo | Ruta | Descripcion |
|---|---|---|
| POST | /api/auth/login | Inicio de sesion (usuario y password) |
| GET | /api/clientes | Listar clientes (?buscar=texto) |
| POST | /api/clientes | Registrar cliente |
| GET | /api/clientes/:id | Obtener un cliente |
| PUT | /api/clientes/:id | Actualizar un cliente |
| DELETE | /api/clientes/:id | Dar de baja un cliente |
| GET | /api/clientes/:idCliente/expedientes | Expedientes de un cliente |
| POST | /api/clientes/:idCliente/expedientes | Crear expediente |
| GET | /api/expedientes/:id/documentos | Documentos de un expediente |
| POST | /api/expedientes/:id/documentos | Registrar documento (metadata) |
| GET | /api/vencimientos | Listar vencimientos tributarios |
| POST | /api/vencimientos | Registrar vencimiento (crea alerta automatica) |
| PATCH | /api/vencimientos/:id/estado | Actualizar estado de un vencimiento |

Todas las rutas, salvo `/api/auth/login` y `/api/salud`, requieren el header `Authorization: Bearer <token>`.

## Estado del desarrollo (Actividad 2 del Plan de Trabajo)

- [x] Autenticacion con JWT
- [x] CRUD de clientes
- [x] Registro de expedientes y documentos (metadata)
- [x] Registro de vencimientos tributarios y alertas
- [ ] Carga real de archivos (almacenamiento) - siguiente etapa
- [ ] Reportes exportables en PDF/Excel - siguiente etapa
