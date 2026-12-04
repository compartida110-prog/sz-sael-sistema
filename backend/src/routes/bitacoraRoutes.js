const express = require("express");
const { listarBitacora, registrarExportacion } = require("../controllers/bitacoraController");
const { autenticar, autorizar } = require("../middleware/auth");

const router = express.Router();

// La bitacora (quien hizo que y cuando) solo se LEE por el Administrador; la unica escritura externa es anotar una exportacion.
router.get("/", autenticar, autorizar("Administrador"), listarBitacora);

// Dejar constancia de una exportacion a CSV: la hace cualquier rol (cada uno exporta lo que ya puede ver).
router.post("/exportaciones", autenticar, registrarExportacion);

module.exports = router;
