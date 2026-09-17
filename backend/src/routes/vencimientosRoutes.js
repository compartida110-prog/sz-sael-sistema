const express = require("express");
const { listarVencimientos, crearVencimiento, actualizarEstado } = require("../controllers/vencimientosController");
const { autenticar } = require("../middleware/auth");

const router = express.Router();
router.use(autenticar);

router.get("/", listarVencimientos);
router.post("/", crearVencimiento);
router.patch("/:id/estado", actualizarEstado);

module.exports = router;
