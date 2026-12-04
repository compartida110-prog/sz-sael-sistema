// Se precarga en todas las pruebas (npm test usa --import ./test/entorno.js).
// NODE_ENV=test: sin limite de intentos de login y bcrypt barato (costo 4) para no alargar las pruebas.
// JWT_SECRET de prueba: no es una clave real ni se usa fuera de las pruebas.
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = process.env.JWT_SECRET || "clave_de_prueba_solo_para_tests";
// Los valores del .env local no deben cambiar el resultado de las pruebas.
process.env.CORS_ORIGIN = "http://localhost:8080,http://127.0.0.1:8080";
delete process.env.TRUST_PROXY;
// Correo, archivos y cookie: opciones que cada persona activa en su .env. Se dejan VACIAS (dotenv no pisa un valor ya definido) para que
// las pruebas no dependan de ellas; las pruebas que las necesitan las definen ellas mismas.
for (const nombre of [
  "SMTP_HOST", "SMTP_PORT", "SMTP_CIFRADO", "SMTP_USUARIO", "SMTP_PASSWORD", "CORREO_REMITENTE", "CORREO_FIRMA", "APP_URL", "ALERTAS_COPIA",
  "RECUPERACION_MINUTOS", "RECUPERACION_MAX_SOLICITUDES", "UPLOADS_DIR", "UPLOAD_MAX_MB", "ANTIVIRUS_CMD", "COOKIE_SECURE",
]) {
  process.env[nombre] = "";
}
