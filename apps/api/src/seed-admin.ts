import { drizzle } from 'drizzle-orm/node-postgres';
import { describirSinDatos } from './infraestructura/auth/registro-sin-datos.js';
import { sembrarAdministrador } from './infraestructura/auth/seed-admin.js';
import { leerDatosAdministrador, leerUrlMigraciones } from './infraestructura/config.js';
import { crearPool } from './infraestructura/db/conexion.js';

try {
  const admin = leerDatosAdministrador(process.env);
  if ('faltan' in admin) {
    console.log(`Seed del administrador omitido: falta ${admin.faltan.join(', ')}.`);
  } else {
    const pool = crearPool(leerUrlMigraciones(process.env));
    try {
      const resultado = await sembrarAdministrador({ db: drizzle(pool) }, admin.datos);
      console.log(
        resultado === 'creado'
          ? 'Administrador creado.'
          : 'El administrador ya existe: no se cambia nada.',
      );
    } finally {
      await pool.end();
    }
  }
} catch (error) {
  // El error de una consulta lleva sus parámetros (correo y hash): no se registran.
  console.error('No se pudo crear el administrador:', describirSinDatos(error));
  process.exitCode = 1;
}
