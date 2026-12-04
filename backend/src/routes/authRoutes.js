const express = require("express");
const { login, logout, renovar, listarSesiones, cerrarSesion, cerrarOtrasSesiones } = require("../controllers/authController");
const { autenticarPermitiendoClaveInicial } = require("../middleware/auth");
const { crearLimitadorLogin } = require("../middleware/limiteLogin");

const router = express.Router();
router.post("/login", crearLimitadorLogin(), login);
router.post("/logout", autenticarPermitiendoClaveInicial, logout);
router.post("/renovar", autenticarPermitiendoClaveInicial, renovar);
router.get("/sesiones", autenticarPermitiendoClaveInicial, listarSesiones);
router.delete("/sesiones/:id", autenticarPermitiendoClaveInicial, cerrarSesion);
router.delete("/sesiones", autenticarPermitiendoClaveInicial, cerrarOtrasSesiones);

module.exports = router;
