import { describe, expect, it } from 'vitest';
import { aprobadorDeLaEtapaAnterior, etapaAplica, siguienteEtapa } from './tramitacion.js';

const etapas = [
  { id: 'e1', orden: 1, esAdicional: false },
  { id: 'e2', orden: 2, esAdicional: false },
  { id: 'e3', orden: 3, esAdicional: true },
  { id: 'e4', orden: 4, esAdicional: false },
];
const umbrales = [{ etapaId: 'e3', montoDesde: '10000.00' }];

describe('etapas que aplican (BR-38)', () => {
  it('BR-38: la adicional aplica con monto igual o mayor al umbral y no con uno menor', () => {
    expect(etapaAplica(etapas[2]!, umbrales, '10000.00')).toBe(true);
    expect(etapaAplica(etapas[2]!, umbrales, '15000.00')).toBe(true);
    expect(etapaAplica(etapas[2]!, umbrales, '9999.99')).toBe(false);
  });

  it('BR-38: sin monto la adicional no aplica y la base siempre aplica', () => {
    expect(etapaAplica(etapas[2]!, umbrales, null)).toBe(false);
    expect(etapaAplica(etapas[0]!, umbrales, null)).toBe(true);
  });

  it('BR-33: la siguiente etapa salta la adicional que no aplica y devuelve undefined al final', () => {
    expect(siguienteEtapa(etapas, umbrales, '5000.00', 2)?.id).toBe('e4');
    expect(siguienteEtapa(etapas, umbrales, '12000.00', 2)?.id).toBe('e3');
    expect(siguienteEtapa(etapas, umbrales, '5000.00', 4)).toBeUndefined();
    expect(siguienteEtapa(etapas, umbrales, '5000.00')?.id).toBe('e1');
  });
});

describe('segregación por pasada (BR-37)', () => {
  it('BR-37: la última aprobación de la pasada es la de la etapa anterior', () => {
    expect(
      aprobadorDeLaEtapaAnterior([
        { accion: 'REGISTRAR', usuarioId: 'ana' },
        { accion: 'APROBAR', usuarioId: 'raul' },
      ]),
    ).toBe('raul');
  });

  it('BR-37: una pasada nueva no hereda aprobaciones y reenviar no cuenta como aprobar', () => {
    expect(
      aprobadorDeLaEtapaAnterior([
        { accion: 'REGISTRAR', usuarioId: 'ana' },
        { accion: 'APROBAR', usuarioId: 'raul' },
        { accion: 'DEVOLVER', usuarioId: 'jorge' },
        { accion: 'REENVIAR', usuarioId: 'pedro' },
      ]),
    ).toBeNull();
    expect(
      aprobadorDeLaEtapaAnterior([
        { accion: 'REGISTRAR', usuarioId: 'ana' },
        { accion: 'REENVIAR', usuarioId: 'raul' },
        { accion: 'REASIGNAR', usuarioId: 'marta' },
      ]),
    ).toBeNull();
  });
});
