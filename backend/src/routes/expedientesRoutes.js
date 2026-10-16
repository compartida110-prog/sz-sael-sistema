const express = require("express");
const { listarDocumentos, registrarDocumento } = require("../controllers/expedientesController");
const { autenticar, autorizar } = require("../middleware/auth");

const router = express.Router();
router.use(autenticar);

router.get("/:id/documentos", listarDocumentos);
router.post("/:id/documentos", autorizar("Administrador", "Contador"), registrarDocumento);

module.exports = router;
