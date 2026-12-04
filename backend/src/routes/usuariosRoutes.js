const express = require("express");
const {
  listarUsuarios, crearUsuarioNuevo, actualizarUsuario, restablecerPassword, desbloquearUsuario, cambiarMiPassword,
} = require("../controllers/usuariosController");
const { autenticar, autenticarPermitiendoClaveInicial, autorizar } = require("../middleware/auth");
const { crearLimitadorLogin } = require("../middleware/limiteLogin");

const router = express.Router();

// Cambio de contrasena propio: cualquier usuario con sesion, incluso con la clave inicial pendiente (es la unica
// ruta que se le permite). Lleva el mismo limite de intentos fallidos que el login: con un token robado no se
// puede adivinar la contrasena actual a fuerza bruta.
router.patch("/yo/password", crearLimitadorLogin(), autenticarPermitiendoClaveInicial, cambiarMiPassword);

// Gestion de usuarios: solo Administrador
router.use(autenticar, autorizar("Administrador"));
router.get("/", listarUsuarios);
router.post("/", crearUsuarioNuevo);
router.patch("/:id", actualizarUsuario);
router.post("/:id/restablecer-password", restablecerPassword);
router.post("/:id/desbloquear", desbloquearUsuario);

module.exports = router;
