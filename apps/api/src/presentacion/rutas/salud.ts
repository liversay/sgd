import type { RespuestaError, RespuestaSalud } from '@sgd/shared';
import { Hono } from 'hono';
import { comprobarSalud } from '../../aplicacion/salud/comprobar-salud.js';
import type { VerificadorBaseDatos } from '../../aplicacion/salud/verificador-base-datos.js';

export function crearRutasSalud(verificadorBd: VerificadorBaseDatos, tiempoMaximoMs: number) {
  return new Hono().get('/', async (c) => {
    if (await comprobarSalud(verificadorBd, { tiempoMaximoMs })) {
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
