const express = require("express");
const {
  listarClientes, obtenerCliente, crearCliente, actualizarCliente, eliminarCliente,
} = require("../controllers/clientesController");
const { listarPorCliente, crearExpediente } = require("../controllers/expedientesController");
const { autenticar } = require("../middleware/auth");

const router = express.Router();

router.use(autenticar);

router.get("/", listarClientes);
router.post("/", crearCliente);
router.get("/:id", obtenerCliente);
router.put("/:id", actualizarCliente);
router.delete("/:id", eliminarCliente);

router.get("/:idCliente/expedientes", listarPorCliente);
router.post("/:idCliente/expedientes", crearExpediente);

module.exports = router;
