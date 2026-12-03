const express = require("express");
const { listarBitacora } = require("../controllers/bitacoraController");
const { autenticar, autorizar } = require("../middleware/auth");

const router = express.Router();

// La bitacora (quien hizo que y cuando) es solo de lectura y solo para el Administrador.
router.get("/", autenticar, autorizar("Administrador"), listarBitacora);

module.exports = router;
