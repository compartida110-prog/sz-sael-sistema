const express = require("express");
const { listarCronograma, guardarCronograma, quitarCronograma, generarVencimientos } = require("../controllers/cronogramaController");
const { autenticar, autorizar } = require("../middleware/auth");

const router = express.Router();
router.use(autenticar);

// Lectura: cualquier usuario autenticado
router.get("/", listarCronograma);

// Carga, correccion y generacion: Administrador y Contador (los mismos que ya pueden registrar vencimientos)
router.post("/", autorizar("Administrador", "Contador"), guardarCronograma);
router.delete("/", autorizar("Administrador", "Contador"), quitarCronograma);
router.post("/generar", autorizar("Administrador", "Contador"), generarVencimientos);

module.exports = router;
