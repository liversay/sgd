import { describe, expect, it } from 'vitest';
import {
  primerCampoFaltante,
  validarComentario,
  valorDeCampo,
  type DatosDelDocumento,
} from './requisitos.js';

const doc: DatosDelDocumento = {
  remitente: 'Dirección',
  destinatario: 'Legal',
  asunto: 'Contrato',
  monto: '100.00',
  terceroId: 't1',
  subtipoDocumentoId: 's1',
  descripcion: 'Detalle',
  fechaVencimiento: '2027-01-31',
  datosExtra: { orden_compra: 'OC-1', vacio: '  ' },
};

describe('requisitos de una acción de trámite (BR-20, BR-33)', () => {
  it('TEC: las claves base se leen de sus columnas y las demás de datosExtra', () => {
    expect(
      [
        'remitente',
        'destinatario',
        'asunto',
        'monto',
        'tercero_id',
        'subtipo_documento_id',
        'descripcion',
        'fecha_vencimiento',
        'orden_compra',
      ].map((c) => valorDeCampo(doc, c)),
    ).toEqual([
      'Dirección',
      'Legal',
      'Contrato',
      '100.00',
      't1',
      's1',
      'Detalle',
      '2027-01-31',
      'OC-1',
    ]);
  });

  it('TEC: devuelve el primer campo requerido que falta (nulo, ausente o en blanco)', () => {
    expect(primerCampoFaltante(doc, ['asunto', 'orden_compra'])).toBeNull();
    expect(primerCampoFaltante(doc, ['asunto', 'vacio', 'no_existe'])).toBe('vacio');
    expect(primerCampoFaltante({ ...doc, monto: null }, ['monto'])).toBe('monto');
    expect(primerCampoFaltante(doc, ['no_existe'])).toBe('no_existe');
  });

  it('TEC: el comentario es obligatorio y tiene al menos 20 caracteres sin los espacios de los extremos', () => {
    expect(validarComentario(undefined)).toEqual({ ok: false, codigo: 'requerido' });
    expect(validarComentario(42)).toEqual({ ok: false, codigo: 'requerido' });
    expect(validarComentario('   ')).toEqual({ ok: false, codigo: 'requerido' });
    expect(validarComentario('  diecinueve letras  ')).toEqual({ ok: false, codigo: 'muy_corto' });
    expect(validarComentario('  Revisado y conforme.  ')).toEqual({
      ok: true,
      texto: 'Revisado y conforme.',
    });
  });
});
