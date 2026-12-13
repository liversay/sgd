import {
  COMBINACIONES_VALIDAS,
  ACCIONES,
  ALCANCES_OFICINA,
  CATEGORIAS,
  MODULOS,
  permisoEntradaSchema,
} from '@sgd/shared';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import type { ContextoAuditoria } from '../../aplicacion/bitacora/puertos.js';
import { ErrorDeValidacion, ErrorNoEncontrado } from '../../aplicacion/errores.js';
import type { Actor, ServicioSeguridad } from '../../aplicacion/seguridad/servicio-seguridad.js';
import { CABECERA_IP_CLIENTE } from '../../infraestructura/auth/crear-auth.js';
import type { Rbac } from '../middleware/rbac.js';
import '../contexto-usuario.js';

const idSchema = z.uuid();
const cuerpoRolNuevo = z.object({ codigo: z.string(), nombre: z.string() });
const cuerpoRolEditado = z.object({
  nombre: z.string().optional(),
  activo: z.boolean().optional(),
});
const cuerpoPermisos = z.object({ permisos: z.array(permisoEntradaSchema) });
const cuerpoRoles = z.object({ rolIds: z.array(z.uuid()) });

function actorDe(c: Context): Actor {
  const contexto: ContextoAuditoria = {
    ip: c.req.header(CABECERA_IP_CLIENTE) ?? null,
    userAgent: c.req.header('User-Agent') ?? null,
    requestId: c.get('requestId') ?? null,
  };
  return { usuarioId: c.get('usuario').usuarioId, contexto };
}

function idDeRuta(c: Context): string {
  const id = idSchema.safeParse(c.req.param('id'));
  // Un identificador mal formado no existe.
  if (!id.success) throw new ErrorNoEncontrado();
  return id.data;
}

async function cuerpoDe<T>(c: Context, esquema: z.ZodType<T>): Promise<T> {
  const bruto = await c.req.json().catch(() => undefined);
  const r = esquema.safeParse(bruto);
  if (r.success) return r.data;
  throw new ErrorDeValidacion(
    r.error.issues.map((i) => ({ campo: i.path.join('.'), codigo: i.code, mensaje: i.message })),
  );
}

/** docs/05 §5.13: roles, permisos y asignación de roles. */
export function crearRutasSeguridad({ requierePermiso }: Rbac, servicio: ServicioSeguridad): Hono {
  const rutas = new Hono();

  rutas.get('/usuarios', requierePermiso('SEGURIDAD', 'VER'), async (c) =>
    c.json({ datos: await servicio.listarUsuarios() }),
  );
  rutas.put('/usuarios/:id/roles', requierePermiso('SEGURIDAD', 'CONFIGURAR'), async (c) => {
    const id = idDeRuta(c);
    const { rolIds } = await cuerpoDe(c, cuerpoRoles);
    await servicio.reemplazarRolesDeUsuario(id, rolIds, actorDe(c));
    return c.json({ datos: { rolIds } });
  });

  rutas.get('/roles', requierePermiso('SEGURIDAD', 'VER'), async (c) =>
    c.json({ datos: await servicio.listarRoles() }),
  );
  rutas.post('/roles', requierePermiso('SEGURIDAD', 'CREAR'), async (c) => {
    const rol = await servicio.crearRol(await cuerpoDe(c, cuerpoRolNuevo), actorDe(c));
    return c.json({ datos: rol }, 201);
  });
  rutas.patch('/roles/:id', requierePermiso('SEGURIDAD', 'EDITAR'), async (c) => {
    const id = idDeRuta(c);
    const rol = await servicio.editarRol(id, await cuerpoDe(c, cuerpoRolEditado), actorDe(c));
    return c.json({ datos: rol });
  });
  rutas.get('/roles/:id/permisos', requierePermiso('SEGURIDAD', 'VER'), async (c) => {
    const incluirInactivos = c.req.query('activo') === 'todos';
    return c.json({ datos: await servicio.permisosDeRol(idDeRuta(c), incluirInactivos) });
  });
  rutas.put('/roles/:id/permisos', requierePermiso('SEGURIDAD', 'CONFIGURAR'), async (c) => {
    const id = idDeRuta(c);
    const { permisos } = await cuerpoDe(c, cuerpoPermisos);
    await servicio.reemplazarPermisosDeRol(id, permisos, actorDe(c));
    return c.json({ datos: await servicio.permisosDeRol(id, false) });
  });

  rutas.get('/permisos/catalogo', requierePermiso('SEGURIDAD', 'VER'), (c) =>
    c.json({
      datos: {
        modulos: MODULOS,
        acciones: ACCIONES,
        categorias: CATEGORIAS,
        alcancesOficina: ALCANCES_OFICINA,
        combinaciones: COMBINACIONES_VALIDAS,
      },
    }),
  );

  return rutas;
}
