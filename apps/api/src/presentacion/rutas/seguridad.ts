import {
  COMBINACIONES_VALIDAS,
  ACCIONES,
  ALCANCES_OFICINA,
  CATEGORIAS,
  MODULOS,
  permisoEntradaSchema,
} from '@sgd/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import type { ServicioSeguridad } from '../../aplicacion/seguridad/servicio-seguridad.js';
import type { Rbac } from '../middleware/rbac.js';
import { versionEsperada } from '../concurrencia.js';
import { actorDe, cuerpoDe, idDeRuta } from './http.js';
import '../contexto-usuario.js';

const cuerpoRolNuevo = z.object({ codigo: z.string(), nombre: z.string() });
const cuerpoRolEditado = z.object({
  nombre: z.string().optional(),
  activo: z.boolean().optional(),
});
const cuerpoPermisos = z.object({ permisos: z.array(permisoEntradaSchema) });
const cuerpoRoles = z.object({ rolIds: z.array(z.uuid()) });

/** docs/05 §5.13: roles, permisos y asignación de roles. */
export function crearRutasSeguridad(
  { requierePermiso, requiereAlguno }: Rbac,
  servicio: ServicioSeguridad,
): Hono {
  const rutas = new Hono();

  rutas.put('/usuarios/:id/roles', requierePermiso('SEGURIDAD', 'CONFIGURAR'), async (c) => {
    const id = idDeRuta(c);
    const version = versionEsperada(c);
    const { rolIds } = await cuerpoDe(c, cuerpoRoles);
    await servicio.reemplazarRolesDeUsuario(id, rolIds, actorDe(c), version);
    return c.json({ datos: { rolIds } });
  });

  // Quien configura flujos también elige el rol responsable de cada etapa.
  rutas.get(
    '/roles',
    requiereAlguno(
      { modulo: 'SEGURIDAD', accion: 'VER' },
      { modulo: 'ADMINISTRACION', accion: 'CONFIGURAR' },
    ),
    async (c) => c.json({ datos: await servicio.listarRoles() }),
  );
  rutas.post('/roles', requierePermiso('SEGURIDAD', 'CREAR'), async (c) => {
    const rol = await servicio.crearRol(await cuerpoDe(c, cuerpoRolNuevo), actorDe(c));
    return c.json({ datos: rol }, 201);
  });
  rutas.patch('/roles/:id', requierePermiso('SEGURIDAD', 'EDITAR'), async (c) => {
    const id = idDeRuta(c);
    const version = versionEsperada(c);
    const cambios = await cuerpoDe(c, cuerpoRolEditado);
    const rol = await servicio.editarRol(id, cambios, actorDe(c), version);
    return c.json({ datos: rol });
  });
  rutas.get('/roles/:id/permisos', requierePermiso('SEGURIDAD', 'VER'), async (c) => {
    const incluirInactivos = c.req.query('activo') === 'todos';
    return c.json({ datos: await servicio.permisosDeRol(idDeRuta(c), incluirInactivos) });
  });
  rutas.put('/roles/:id/permisos', requierePermiso('SEGURIDAD', 'CONFIGURAR'), async (c) => {
    const id = idDeRuta(c);
    const version = versionEsperada(c);
    const { permisos } = await cuerpoDe(c, cuerpoPermisos);
    await servicio.reemplazarPermisosDeRol(id, permisos, actorDe(c), version);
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
