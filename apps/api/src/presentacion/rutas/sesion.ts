import type { RespuestaSesion } from '@sgd/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import type { ServicioConfiguracion } from '../../aplicacion/configuracion/servicio-configuracion.js';
import type { ServicioUsuarios } from '../../aplicacion/usuarios/servicio-usuarios.js';
import type { Rbac } from '../middleware/rbac.js';
import { actorDe, cuerpoDe } from './http.js';
import '../contexto-usuario.js';

const cuerpoContrasena = z.object({ actual: z.string().max(128), nueva: z.string().max(128) });

/** `/api/v1/sesion` (docs/05 §5.1): quién es el usuario actual, qué puede hacer y cambio de contraseña. */
export function crearRutasSesion(
  { soloSesion }: Rbac,
  usuarios: ServicioUsuarios,
  configuracion: ServicioConfiguracion,
): Hono {
  const rutas = new Hono();

  rutas.get('/', soloSesion(), async (c) => {
    const { id, nombreCompleto, cargo, debeCambiarContrasena } = c.get('perfil');
    const { area, esJefeDe } = await usuarios.contexto(id);
    const parametros = new Map(
      (await configuracion.listarParametros()).map((p) => [p.clave, p.valor]),
    );
    const cuerpo: RespuestaSesion = {
      datos: {
        id,
        nombreCompleto,
        cargo,
        area,
        esJefeDe,
        debeCambiarContrasena,
        roles: c.get('roles'),
        configuracion: {
          zonaHoraria: String(parametros.get('zona_horaria')),
          plazoOficinaDias: Number(parametros.get('plazo_oficina_dias')),
          semaforoPorcentajeAviso: Number(parametros.get('semaforo_porcentaje_aviso')),
          pdfMaxMb: Number(parametros.get('pdf_max_mb')),
        },
        permisos: c.get('permisos').todos(),
      },
    };
    return c.json(cuerpo);
  });

  // Sin permiso propio: cualquier usuario con sesión cambia la suya (docs/06 §2.4).
  rutas.post('/contrasena', soloSesion(), async (c) => {
    const { actual, nueva } = await cuerpoDe(c, cuerpoContrasena);
    await usuarios.cambiarContrasena({ actual, nueva, sesionId: c.get('sesionId') }, actorDe(c));
    return c.body(null, 204);
  });

  return rutas;
}
