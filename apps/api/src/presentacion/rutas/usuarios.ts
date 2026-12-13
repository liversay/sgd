import { Hono } from 'hono';
import { z } from 'zod';
import type { ServicioUsuarios } from '../../aplicacion/usuarios/servicio-usuarios.js';
import type { Rbac } from '../middleware/rbac.js';
import type { Context } from 'hono';
import { actorDe, cuerpoDe, idDeRuta, validar } from './http.js';
import '../contexto-usuario.js';

const crear = z.object({
  correo: z.string(),
  nombreCompleto: z.string(),
  cargo: z.string().nullish(),
  areaId: z.uuid().nullish(),
  rolIds: z.array(z.uuid()),
});
const editar = z.object({
  nombreCompleto: z.string().optional(),
  cargo: z.string().nullable().optional(),
  areaId: z.uuid().nullable().optional(),
  activo: z.boolean().optional(),
});
const booleano = z.enum(['true', 'false']).optional();
const filtro = z.object({
  areaId: z.uuid().optional(),
  rolId: z.uuid().optional(),
  activo: booleano,
  bloqueado: booleano,
  q: z.string().optional(),
});
const conPermisos = (c: Context) => ({ ...actorDe(c), permisos: c.get('permisos') });
const comoBooleano = (v?: 'true' | 'false') => (v === undefined ? undefined : v === 'true');

/** docs/05 §5.13: alta, edición, desbloqueo y restablecimiento de contraseña de usuarios. */
export function crearRutasUsuarios({ requierePermiso }: Rbac, servicio: ServicioUsuarios): Hono {
  const rutas = new Hono();

  rutas.get('/usuarios', requierePermiso('SEGURIDAD', 'VER'), async (c) => {
    const f = validar(filtro, c.req.query());
    return c.json({
      datos: await servicio.listar({
        areaId: f.areaId,
        rolId: f.rolId,
        q: f.q,
        activo: comoBooleano(f.activo),
        bloqueado: comoBooleano(f.bloqueado),
      }),
    });
  });
  rutas.post('/usuarios', requierePermiso('SEGURIDAD', 'CREAR'), async (c) => {
    const resultado = await servicio.crear(await cuerpoDe(c, crear), conPermisos(c));
    // La contraseña temporal se muestra una sola vez: que ningún intermediario la guarde.
    c.header('Cache-Control', 'no-store');
    return c.json({ datos: resultado }, 201);
  });
  rutas.get('/usuarios/:id', requierePermiso('SEGURIDAD', 'VER'), async (c) =>
    c.json({ datos: await servicio.detalle(idDeRuta(c)) }),
  );
  rutas.patch('/usuarios/:id', requierePermiso('SEGURIDAD', 'EDITAR'), async (c) => {
    const id = idDeRuta(c);
    return c.json({ datos: await servicio.editar(id, await cuerpoDe(c, editar), actorDe(c)) });
  });
  rutas.post('/usuarios/:id/desbloquear', requierePermiso('SEGURIDAD', 'EDITAR'), async (c) => {
    await servicio.desbloquear(idDeRuta(c), actorDe(c));
    return c.body(null, 204);
  });
  rutas.post(
    '/usuarios/:id/restablecer-contrasena',
    requierePermiso('SEGURIDAD', 'EDITAR'),
    async (c) => {
      const resultado = await servicio.restablecerContrasena(idDeRuta(c), conPermisos(c));
      c.header('Cache-Control', 'no-store');
      return c.json({ datos: resultado });
    },
  );

  return rutas;
}
