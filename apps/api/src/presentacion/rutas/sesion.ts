import type { RespuestaSesion } from '@sgd/shared';
import { Hono } from 'hono';
import type { Rbac } from '../middleware/rbac.js';
import '../contexto-usuario.js';

/** `GET /api/v1/sesion` (docs/05 §5.1): quién es el usuario actual y qué puede hacer. */
export function crearRutasSesion({ soloSesion }: Rbac): Hono {
  const rutas = new Hono();

  rutas.get('/', soloSesion(), (c) => {
    const { id, nombreCompleto, cargo } = c.get('perfil');
    const cuerpo: RespuestaSesion = {
      datos: {
        id,
        nombreCompleto,
        cargo,
        area: null,
        roles: c.get('roles'),
        permisos: c.get('permisos').todos(),
      },
    };
    return c.json(cuerpo);
  });

  return rutas;
}
