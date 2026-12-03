// Configuracion opcional del despliegue (este archivo se carga antes de js/api.js).
//
// Por defecto el frontend llama a la API asi:
//   - en localhost / 127.0.0.1 / archivo abierto directo:  http://localhost:4000/api
//   - en un servidor real:                                  /api   (mismo dominio, nginx reenvia al backend)
//
// Solo si la API vive en OTRO dominio, descomente y ajuste la linea siguiente. Ademas hay que permitir ese
// origen en la Content-Security-Policy (directiva connect-src) y en CORS_ORIGIN del backend. Ver docs/Guia_de_Despliegue.md.
//
// window.API_BASE_URL = "https://api.tu-dominio.com/api";
