const express = require("express");
const { login, logout } = require("../controllers/authController");
const { autenticarPermitiendoClaveInicial } = require("../middleware/auth");
const { crearLimitadorLogin } = require("../middleware/limiteLogin");

const router = express.Router();
router.post("/login", crearLimitadorLogin(), login);
router.post("/logout", autenticarPermitiendoClaveInicial, logout);

module.exports = router;
