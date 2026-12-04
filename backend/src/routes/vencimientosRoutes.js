const express = require("express");
const { listarVencimientos, resumenVencimientos, calendarioVencimientos, crearVencimiento, actualizarEstado } = require("../controllers/vencimientosController");
const { autenticar, autorizar } = require("../middleware/auth");

const router = express.Router();
router.use(autenticar);

router.get("/", listarVencimientos);
router.get("/resumen", resumenVencimientos);
router.get("/calendario", calendarioVencimientos);
router.post("/", autorizar("Administrador", "Contador"), crearVencimiento);
router.patch("/:id/estado", autorizar("Administrador", "Contador"), actualizarEstado);

module.exports = router;
