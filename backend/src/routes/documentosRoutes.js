const express = require("express");
const { descargarArchivo } = require("../controllers/archivosController");
const { autenticar } = require("../middleware/auth");

const router = express.Router();
router.use(autenticar);

router.get("/:id/archivo", descargarArchivo);

module.exports = router;
