import { ESTADOS_DOCUMENTO, type EstadoDocumento } from '@sgd/shared';
import { describe, expect, it } from 'vitest';
import { ESTADO_ORIGEN, esTerminal, transicionInvalida, type AccionDeTramite } from './estados.js';

const ACCIONES = Object.keys(ESTADO_ORIGEN) as AccionDeTramite[];

describe('máquina de estados del trámite (docs/07 §3, BR-40)', () => {
  it('TEC: cada acción se puede hacer solo desde sus estados de origen', () => {
    const permitidas = (estado: EstadoDocumento) =>
      ACCIONES.filter((a) => transicionInvalida(a, estado) === null);
    expect(permitidas('EN_TRAMITE')).toEqual([
      'APROBAR',
      'RECHAZAR',
      'DEVOLVER',
      'REASIGNAR',
      'ANULAR',
    ]);
    expect(permitidas('DEVUELTO')).toEqual(['REENVIAR', 'REASIGNAR', 'ANULAR']);
    expect(permitidas('FINALIZADO')).toEqual(['ARCHIVAR']);
    for (const e of ['RECHAZADO', 'ARCHIVADO', 'ANULADO'] as const)
      expect(permitidas(e)).toEqual([]);
  });

  it('TEC: los estados terminales son FINALIZADO, RECHAZADO, ARCHIVADO y ANULADO', () => {
    expect(ESTADOS_DOCUMENTO.filter(esTerminal)).toEqual([
      'FINALIZADO',
      'RECHAZADO',
      'ARCHIVADO',
      'ANULADO',
    ]);
  });

  it('TEC: un documento finalizado no se puede anular', () => {
    expect(transicionInvalida('ANULAR', 'FINALIZADO')).toBe(
      'Un documento finalizado no se puede anular',
    );
  });

  it('TEC: en un estado terminal distinto de FINALIZADO el mensaje lo nombra', () => {
    expect(transicionInvalida('APROBAR', 'ANULADO')).toBe(
      'El documento está ANULADO y es un estado terminal.',
    );
  });

  it('TEC: fuera de los estados de origen el mensaje nombra el estado', () => {
    expect(transicionInvalida('APROBAR', 'DEVUELTO')).toBe(
      'La acción no se puede hacer con el documento en estado DEVUELTO.',
    );
    expect(transicionInvalida('REENVIAR', 'FINALIZADO')).toBe(
      'La acción no se puede hacer con el documento en estado FINALIZADO.',
    );
  });
});
