// Comprueba la configuracion (.env) antes de arrancar. server.js la llama al inicio y, si hay errores, muestra
// el mensaje y termina con codigo 1: es preferible no arrancar a hacerlo con una clave de ejemplo o con root.
// No se llama desde app.js para no afectar a las pruebas, que cargan la app sin .env real.
const JWT_SECRET_EJEMPLO = "cambia_esta_clave_por_una_segura";
const JWT_SECRET_MIN = 16;

const vacio = (v) => v === undefined || v === null || String(v).trim() === "";
const enteroPositivo = (v) => /^\d+$/.test(String(v).trim()) && Number(v) > 0;

// Devuelve una lista de mensajes de error (vacia si todo esta bien).
//   exigirJwt: false para scripts que solo usan la base de datos (npm run crear-usuario).
function validarConfiguracion(env = process.env, { exigirJwt = true } = {}) {
  const errores = [];

  if (exigirJwt) {
    if (vacio(env.JWT_SECRET)) {
      errores.push("JWT_SECRET es obligatorio. Genere uno con: node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\"");
    } else if (env.JWT_SECRET === JWT_SECRET_EJEMPLO) {
      errores.push("JWT_SECRET tiene el valor de ejemplo de .env.example. Cambielo por una cadena larga y aleatoria propia.");
    } else if (env.JWT_SECRET.length < JWT_SECRET_MIN) {
      errores.push(`JWT_SECRET es demasiado corto (minimo ${JWT_SECRET_MIN} caracteres; use 48 bytes aleatorios en hexadecimal).`);
    }
  }

  if (vacio(env.DB_USER)) errores.push("DB_USER es obligatorio (el usuario de MySQL del sistema, por ejemplo sz_sael).");
  if (vacio(env.DB_NAME)) errores.push("DB_NAME es obligatorio (por ejemplo sz_sael_gestion).");

  if (env.NODE_ENV === "production") {
    if (!vacio(env.DB_USER) && String(env.DB_USER).trim().toLowerCase() === "root") {
      errores.push("En produccion DB_USER no puede ser root: cree un usuario propio con permisos solo sobre la base (ver la guia de despliegue).");
    }
    if (vacio(env.DB_PASSWORD)) errores.push("En produccion DB_PASSWORD no puede estar vacio.");
  }

  if (!vacio(env.PORT) && !(enteroPositivo(env.PORT) && Number(env.PORT) <= 65535)) {
    errores.push(`PORT debe ser un numero entre 1 y 65535 (valor actual: "${env.PORT}").`);
  }

  for (const nombre of ["LOGIN_MAX_INTENTOS", "LOGIN_VENTANA_MIN", "LOGIN_USUARIO_MAX_INTENTOS", "LOGIN_USUARIO_MAX_INTENTOS_TOTAL", "LOGIN_USUARIO_BLOQUEO_MIN"]) {
    if (!vacio(env[nombre]) && !enteroPositivo(env[nombre])) {
      errores.push(`${nombre} debe ser un numero entero mayor que 0 (valor actual: "${env[nombre]}").`);
    }
  }

  // PASSWORD_MAX_DIAS: 0 (o vacio) = las contrasenas no caducan.
  if (!vacio(env.PASSWORD_MAX_DIAS) && !/^\d+$/.test(String(env.PASSWORD_MAX_DIAS).trim())) {
    errores.push(`PASSWORD_MAX_DIAS debe ser un numero entero, 0 o mayor (valor actual: "${env.PASSWORD_MAX_DIAS}").`);
  }

  // SESION_MAX_HORAS: horas que dura una sesion desde el ingreso aunque se renueve el token (por defecto 72).
  if (!vacio(env.SESION_MAX_HORAS) && !(/^\d+$/.test(String(env.SESION_MAX_HORAS).trim()) && Number(env.SESION_MAX_HORAS) >= 1)) {
    errores.push(`SESION_MAX_HORAS debe ser un numero entero de horas, 1 o mayor (valor actual: "${env.SESION_MAX_HORAS}").`);
  }

  if (!vacio(env.COOKIE_SECURE) && !["true", "false"].includes(String(env.COOKIE_SECURE))) {
    errores.push(`COOKIE_SECURE debe ser true o false (valor actual: "${env.COOKIE_SECURE}"). Sin definirla, la cookie es Secure cuando la peticion llega por HTTPS.`);
  }

  // Correo (SMTP): opcional, pero si se define SMTP_HOST el resto debe estar completo para que no falle recien al primer envio.
  if (!vacio(env.SMTP_HOST)) {
    const cifrado = vacio(env.SMTP_CIFRADO) ? "starttls" : String(env.SMTP_CIFRADO).trim().toLowerCase();
    if (!["starttls", "implicito", "ninguno"].includes(cifrado)) {
      errores.push(`SMTP_CIFRADO debe ser starttls, implicito o ninguno (valor actual: "${env.SMTP_CIFRADO}").`);
    }
    if (!vacio(env.SMTP_PORT) && !(enteroPositivo(env.SMTP_PORT) && Number(env.SMTP_PORT) <= 65535)) {
      errores.push(`SMTP_PORT debe ser un numero entre 1 y 65535 (valor actual: "${env.SMTP_PORT}").`);
    }
    const local = /^(localhost|127\.0\.0\.1|\[?::1\]?)$/i.test(String(env.SMTP_HOST).trim());
    if (env.NODE_ENV === "production" && cifrado === "ninguno" && !local) {
      errores.push("En produccion SMTP_CIFRADO=ninguno solo se permite con un servidor de la misma maquina (localhost): las credenciales y los enlaces viajarian en claro.");
    }
    if (!vacio(env.SMTP_USUARIO) && vacio(env.SMTP_PASSWORD)) errores.push("SMTP_USUARIO esta definido pero SMTP_PASSWORD esta vacio.");
    if (vacio(env.CORREO_REMITENTE)) {
      errores.push("CORREO_REMITENTE es obligatorio con SMTP_HOST (la direccion \"De\", por ejemplo Estudio SZ SAEL <no-responder@mi-dominio.pe>).");
    } else if (!/<?[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+>?\s*$/.test(String(env.CORREO_REMITENTE).trim())) {
      errores.push(`CORREO_REMITENTE no contiene una direccion de correo valida (valor actual: "${env.CORREO_REMITENTE}").`);
    }
    if (vacio(env.APP_URL)) {
      errores.push("APP_URL es obligatorio con SMTP_HOST: la direccion publica del sistema, para armar el enlace de recuperacion (por ejemplo https://sistema.mi-dominio.pe).");
    } else if (!/^https?:\/\/[^\s/]+(\/[^\s?#]*)?$/.test(String(env.APP_URL).trim())) {
      errores.push(`APP_URL no es una direccion valida (use https://dominio, sin parametros; valor actual: "${env.APP_URL}").`);
    } else if (env.NODE_ENV === "production" && !/^https:\/\//.test(String(env.APP_URL).trim()) && !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(String(env.APP_URL).trim())) {
      errores.push("En produccion APP_URL debe empezar con https:// (el enlace de recuperacion lleva un codigo que no debe viajar en claro).");
    }
    if (!vacio(env.ALERTAS_COPIA) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(env.ALERTAS_COPIA).trim())) {
      errores.push(`ALERTAS_COPIA no es una direccion de correo valida (valor actual: "${env.ALERTAS_COPIA}").`);
    }
  }
  if (!vacio(env.RECUPERACION_MINUTOS) && !(enteroPositivo(env.RECUPERACION_MINUTOS) && Number(env.RECUPERACION_MINUTOS) <= 1440)) {
    errores.push(`RECUPERACION_MINUTOS debe ser un numero entero de minutos entre 1 y 1440 (valor actual: "${env.RECUPERACION_MINUTOS}").`);
  }

  if (!vacio(env.LOG_FORMATO) && !["texto", "json"].includes(String(env.LOG_FORMATO))) {
    errores.push(`LOG_FORMATO debe ser texto o json (valor actual: "${env.LOG_FORMATO}").`);
  }
  if (!vacio(env.LOG_PETICIONES) && !["true", "false"].includes(String(env.LOG_PETICIONES))) {
    errores.push(`LOG_PETICIONES debe ser true o false (valor actual: "${env.LOG_PETICIONES}").`);
  }

  if (!vacio(env.EXIGIR_MIGRACIONES) && !["true", "false"].includes(String(env.EXIGIR_MIGRACIONES))) {
    errores.push(`EXIGIR_MIGRACIONES debe ser true o false (valor actual: "${env.EXIGIR_MIGRACIONES}").`);
  }

  if (!vacio(env.CORS_ORIGIN)) {
    for (const origen of String(env.CORS_ORIGIN).split(",").map((s) => s.trim()).filter(Boolean)) {
      if (origen === "*") {
        errores.push('CORS_ORIGIN no puede ser "*": liste los origenes permitidos separados por comas.');
      } else if (!/^https?:\/\/[^/\s]+$/.test(origen)) {
        errores.push(`CORS_ORIGIN contiene "${origen}", que no es un origen valido (use el formato http://dominio:puerto, sin ruta ni "/" final).`);
      }
    }
  }

  return errores;
}

module.exports = { validarConfiguracion, JWT_SECRET_EJEMPLO, JWT_SECRET_MIN };
