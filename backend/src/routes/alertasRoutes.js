const express = require("express");
const { listarAlertas, marcarEnviada } = require("../controllers/alertasController");
const { autenticar, autorizar } = require("../middleware/auth");

const router = express.Router();
router.use(autenticar);

router.get("/", listarAlertas);
router.patch("/:id/enviar", autorizar("Administrador", "Contador"), marcarEnviada);

module.exports = router;
