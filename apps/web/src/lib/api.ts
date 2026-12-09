import { respuestaSaludSchema, type RespuestaSalud } from '@sgd/shared';

export async function consultarSalud(tiempoMaximoMs = 5000): Promise<RespuestaSalud> {
  // Sin límite, una red o una API colgada deja la pantalla esperando durante minutos.
  const signal = AbortSignal.timeout(tiempoMaximoMs);
  const respuesta = await fetch('/api/v1/salud', { signal });
  if (!respuesta.ok) throw new Error(`La verificación de salud respondió ${respuesta.status}`);
  return respuestaSaludSchema.parse(await respuesta.json());
}
