import type { RespuestaError, RespuestaSalud } from '@sgd/shared';
import { Hono } from 'hono';
import { comprobarSalud } from '../../aplicacion/salud/comprobar-salud.js';
import type { VerificadorBaseDatos } from '../../aplicacion/salud/verificador-base-datos.js';
import { publica } from '../middleware/rbac.js';

export function crearRutasSalud(verificadorBd: VerificadorBaseDatos, tiempoMaximoMs: number) {
  return new Hono().get('/', publica(), async (c) => {
    const disponible = await comprobarSalud(verificadorBd, {
      tiempoMaximoMs,
      // La causa va solo al log, nunca a la respuesta (docs/06-seguridad-rbac.md §8.5).
      alFallar: (causa) =>
        console.error(`[${c.get('requestId')}] Falló la verificación de salud`, causa),
    });
    if (disponible) {
      return c.json({ datos: { estado: 'ok', baseDatos: 'ok' } } satisfies RespuestaSalud);
    }

    const cuerpo: RespuestaError = {
      error: {
        codigo: 'SERVICIO_NO_DISPONIBLE',
        mensaje: 'La base de datos no responde.',
        traceId: c.get('requestId'),
      },
    };
    return c.json(cuerpo, 503);
  });
}
