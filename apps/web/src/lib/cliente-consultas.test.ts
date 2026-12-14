import { describe, expect, it, vi } from 'vitest';
import {
  crearClienteConsultas,
  debeReintentar,
  REINTENTOS,
  VIGENCIA_MS,
} from './cliente-consultas';
import { ErrorApi } from './seguridad-api';

describe('cliente de consultas', () => {
  it('TEC: no reintenta un 4xx', () => {
    for (const estado of [400, 401, 403, 404, 409, 412, 422, 428]) {
      expect(debeReintentar(0, new ErrorApi(estado, 'x'))).toBe(false);
    }
  });

  it(`TEC: reintenta hasta ${REINTENTOS} veces un 5xx o un fallo de red`, () => {
    expect(debeReintentar(0, new ErrorApi(503, 'x'))).toBe(true);
    expect(debeReintentar(1, new TypeError('Failed to fetch'))).toBe(true);
    expect(debeReintentar(REINTENTOS, new ErrorApi(500, 'x'))).toBe(false);
  });

  it('TEC: las respuestas valen 30 s y usan la regla de reintentos', () => {
    const opciones = crearClienteConsultas().getDefaultOptions().queries;
    expect(opciones?.staleTime).toBe(VIGENCIA_MS);
    expect(opciones?.retry).toBe(debeReintentar);
  });

  it('TEC: una edición guardada marca como vencidas todas las consultas', async () => {
    const cliente = crearClienteConsultas();
    cliente.setQueryData(['bandeja'], []);
    cliente.setQueryData(['tipos'], []);
    await cliente
      .getMutationCache()
      .build(cliente, { mutationFn: () => Promise.resolve('ok') })
      .execute(undefined);
    await vi.waitFor(() => {
      expect(cliente.getQueryState(['bandeja'])?.isInvalidated).toBe(true);
      expect(cliente.getQueryState(['tipos'])?.isInvalidated).toBe(true);
    });
  });

  it('TEC: una edición que falla por validación no invalida nada', async () => {
    const cliente = crearClienteConsultas();
    cliente.setQueryData(['bandeja'], []);
    await expect(
      cliente
        .getMutationCache()
        .build(cliente, { mutationFn: () => Promise.reject(new ErrorApi(422, 'x')) })
        .execute(undefined),
    ).rejects.toThrow();
    expect(cliente.getQueryState(['bandeja'])?.isInvalidated).toBe(false);
  });
});
