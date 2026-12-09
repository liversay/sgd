import type { VerificadorBaseDatos } from './verificador-base-datos.js';

export async function comprobarSalud(
  verificador: VerificadorBaseDatos,
  { tiempoMaximoMs, alFallar }: { tiempoMaximoMs: number; alFallar?: (causa: unknown) => void },
): Promise<boolean> {
  let temporizador: NodeJS.Timeout | undefined;
  const plazo = new Promise<never>((_, rechazar) => {
    const agotado = new Error(`La base de datos no respondió en ${tiempoMaximoMs} ms`);
    temporizador = setTimeout(() => rechazar(agotado), tiempoMaximoMs);
  });

  try {
    await Promise.race([verificador.verificar(), plazo]);
    return true;
  } catch (causa) {
    alFallar?.(causa);
    return false;
  } finally {
    clearTimeout(temporizador);
  }
}
