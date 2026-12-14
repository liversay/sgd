import { describe, expect, it } from 'vitest';
import { crearRegistroJson } from './registro-json.js';

function preparar() {
  const lineas = { info: [] as string[], error: [] as string[] };
  const escribir = crearRegistroJson(
    { info: (l) => lineas.info.push(l), error: (l) => lineas.error.push(l) },
    () => new Date('2026-12-14T15:00:00.000Z'),
  );
  return { escribir, lineas };
}

describe('registro JSON', () => {
  it('TEC: escribe una línea JSON con hora, nivel, mensaje y los campos', () => {
    const { escribir, lineas } = preparar();
    escribir('info', 'Proceso plazos terminado', { proceso: 'plazos', revisados: 3 });
    expect(lineas.error).toEqual([]);
    expect(JSON.parse(lineas.info[0]!)).toEqual({
      hora: '2026-12-14T15:00:00.000Z',
      nivel: 'info',
      mensaje: 'Proceso plazos terminado',
      proceso: 'plazos',
      revisados: 3,
    });
  });

  it('TEC: los errores van a la salida de errores con nombre, mensaje, código y pila', () => {
    const { escribir, lineas } = preparar();
    const error = Object.assign(new Error('canceling statement due to lock timeout'), {
      code: '55P03',
    });
    escribir('error', 'Proceso sello falló', { proceso: 'sello', error });
    expect(lineas.info).toEqual([]);
    const linea = JSON.parse(lineas.error[0]!) as { error: Record<string, unknown> };
    expect(linea.error).toMatchObject({
      nombre: 'Error',
      mensaje: 'canceling statement due to lock timeout',
      codigo: '55P03',
    });
    expect(linea.error.pila).toContain('registro-json.test.ts');
  });
});
