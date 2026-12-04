const express = require("express");
const { login, logout, renovar, listarSesiones, cerrarSesion, cerrarOtrasSesiones } = require("../controllers/authController");
const { opciones, solicitar, restablecer } = require("../controllers/recuperacionController");
const { autenticarPermitiendoClaveInicial } = require("../middleware/auth");
const { crearLimitadorLogin } = require("../middleware/limiteLogin");

const router = express.Router();
router.post("/login", crearLimitadorLogin(), login);
// Recuperacion de la contrasena por correo (publicas). Pedir el enlace siempre responde 200, asi que ahi se cuenta cada peticion.
router.get("/opciones", opciones);
router.post("/recuperar", crearLimitadorLogin({ max: Number(process.env.RECUPERACION_MAX_SOLICITUDES) || 5, contarTodo: true }), solicitar);
router.post("/restablecer", crearLimitadorLogin({ max: 10 }), restablecer);
router.post("/logout", autenticarPermitiendoClaveInicial, logout);
router.post("/renovar", autenticarPermitiendoClaveInicial, renovar);
router.get("/sesiones", autenticarPermitiendoClaveInicial, listarSesiones);
router.delete("/sesiones/:id", autenticarPermitiendoClaveInicial, cerrarSesion);
router.delete("/sesiones", autenticarPermitiendoClaveInicial, cerrarOtrasSesiones);

module.exports = router;
