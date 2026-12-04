// Configuracion del frontend dentro de Docker: nginx publica el frontend y reenvia /api a la API en la misma direccion.
// (Reemplaza a frontend/js/config.js solo en la imagen; el archivo del repositorio no cambia.)
window.API_BASE_URL = "/api";
