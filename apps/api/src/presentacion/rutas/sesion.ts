import type { RespuestaSesion } from '@sgd/shared';
import { Hono } from 'hono';
import '../contexto-usuario.js';

/** `GET /api/v1/sesion` (docs/05 §5.1): quién es el usuario actual. */
export function crearRutasSesion(): Hono {
  const rutas = new Hono();

  rutas.get('/', (c) => {
    const { id, nombreCompleto, cargo } = c.get('perfil');
    const cuerpo: RespuestaSesion = {
      datos: { id, nombreCompleto, cargo, area: null, roles: [], permisos: [] },
    };
    return c.json(cuerpo);
  });

  return rutas;
}
