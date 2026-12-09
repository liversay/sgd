import { respuestaSaludSchema, type RespuestaSalud } from '@sgd/shared';

export async function consultarSalud(): Promise<RespuestaSalud> {
  const respuesta = await fetch('/api/v1/salud');
  if (!respuesta.ok) throw new Error(`La verificación de salud respondió ${respuesta.status}`);
  return respuestaSaludSchema.parse(await respuesta.json());
}
