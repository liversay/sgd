import { describirSinDatos } from './infraestructura/auth/registro-sin-datos.js';
import { sembrarAdministrador } from './infraestructura/auth/seed-admin.js';
import { leerDatosAdministrador, leerUrlMigraciones } from './infraestructura/config.js';
import { crearBitacoraPg } from './infraestructura/db/bitacora-pg.js';
import { crearPool, LIMITES_SERVIDOR } from './infraestructura/db/conexion.js';
import { crearUnidadDeTrabajo } from './infraestructura/db/unidad-de-trabajo.js';
import { RelojSistema } from './infraestructura/reloj-sistema.js';

try {
  const admin = leerDatosAdministrador(process.env);
  if ('faltan' in admin) {
    console.log(`Seed del administrador omitido: falta ${admin.faltan.join(', ')}.`);
  } else {
    const pool = crearPool(leerUrlMigraciones(process.env), LIMITES_SERVIDOR);
    try {
      const resultado = await sembrarAdministrador(
        {
          unidadDeTrabajo: crearUnidadDeTrabajo(pool),
          bitacora: crearBitacoraPg(new RelojSistema()),
        },
        admin.datos,
      );
      console.log(
        {
          creado: 'Administrador creado.',
          'ya-existe': 'El administrador ya existe: no se cambia nada.',
          'rol-restablecido':
            'Ningún usuario activo podía configurar la seguridad: se devolvió el rol ADMIN al administrador.',
        }[resultado],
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
