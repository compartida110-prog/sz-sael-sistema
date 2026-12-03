const express = require("express");
const { login } = require("../controllers/authController");
const { crearLimitadorLogin } = require("../middleware/limiteLogin");

const router = express.Router();
router.post("/login", crearLimitadorLogin(), login);

module.exports = router;
