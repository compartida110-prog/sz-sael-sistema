// Uso:
//   NUEVO_PASSWORD='clave-segura-123' npm run crear-usuario -- <usuario> "<Nombres y apellidos>" <correo> <rol>
// Ejemplo (primer administrador tras instalar la base de datos):
//   NUEVO_PASSWORD='cambiame-ya-123' npm run crear-usuario -- admin "Administrador del Sistema" admin@empresa.com Administrador
// La contrasena se lee de la variable de entorno para no dejarla en el historial de comandos.
const pool = require("../src/config/db");
const { validarConfiguracion } = require("../src/config/validarConfiguracion");
const { crearUsuario, ROLES_VALIDOS } = require("../src/utils/usuarios");

async function main() {
  // Este script solo usa la base de datos: no exige JWT_SECRET.
  const errores = validarConfiguracion(process.env, { exigirJwt: false });
  if (errores.length > 0) {
    console.error("Configuracion (.env) incompleta:");
    errores.forEach((e) => console.error(`  - ${e}`));
    process.exitCode = 1;
    await pool.end();
    return;
  }

  const [usuario, nombres_apellidos, correo, rol] = process.argv.slice(2);
  const password = process.env.NUEVO_PASSWORD;

  if (!usuario || !nombres_apellidos || !correo || !rol || !password) {
    console.error('Uso: NUEVO_PASSWORD=... npm run crear-usuario -- <usuario> "<Nombres y apellidos>" <correo> <rol>');
    console.error(`Roles: ${ROLES_VALIDOS.join(", ")}`);
    process.exitCode = 1;
    return;
  }

  try {
    const { id_usuario } = await crearUsuario(pool, { nombres_apellidos, correo, usuario, password, rol, debeCambiarPassword: true });
    console.log(`Usuario "${usuario}" creado con rol ${rol} (id ${id_usuario}). Debera elegir su propia contrasena al ingresar.`);
  } catch (err) {
    console.error("No se pudo crear el usuario:", err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main();
