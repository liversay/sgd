import type { VerificadorBaseDatos } from './verificador-base-datos.js';

export async function comprobarSalud(
  verificador: VerificadorBaseDatos,
  { tiempoMaximoMs }: { tiempoMaximoMs: number },
): Promise<boolean> {
  let temporizador: NodeJS.Timeout | undefined;
  const plazo = new Promise<never>((_, rechazar) => {
    temporizador = setTimeout(() => rechazar(new Error('Tiempo agotado')), tiempoMaximoMs);
  });

  try {
    await Promise.race([verificador.verificar(), plazo]);
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(temporizador);
  }
}
