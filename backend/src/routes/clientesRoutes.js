const express = require("express");
const {
  listarClientes, obtenerCliente, crearCliente, actualizarCliente, eliminarCliente,
} = require("../controllers/clientesController");
const { listarPorCliente, listarDocumentosDelCliente, crearExpediente } = require("../controllers/expedientesController");
const { autenticar, autorizar } = require("../middleware/auth");

const router = express.Router();

router.use(autenticar);

// Lectura: disponible para cualquier usuario autenticado (Administrador, Contador, Asistente)
router.get("/", listarClientes);
router.get("/:id", obtenerCliente);
router.get("/:idCliente/expedientes", listarPorCliente);
router.get("/:idCliente/documentos", listarDocumentosDelCliente);

// Escritura: solo Administrador y Contador
router.post("/", autorizar("Administrador", "Contador"), crearCliente);
router.put("/:id", autorizar("Administrador", "Contador"), actualizarCliente);
router.post("/:idCliente/expedientes", autorizar("Administrador", "Contador"), crearExpediente);

// Baja de cliente: solo Administrador
router.delete("/:id", autorizar("Administrador"), eliminarCliente);

module.exports = router;
