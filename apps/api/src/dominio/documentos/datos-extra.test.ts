import { describe, expect, it } from 'vitest';
import type { CampoFila } from '../../aplicacion/tipos/puertos.js';
import { validarDatosExtra } from './datos-extra.js';

const campo = (c: Partial<CampoFila> & Pick<CampoFila, 'clave' | 'tipoDato'>): CampoFila => ({
  id: c.clave,
  tipoDocumentoId: 't',
  etiqueta: c.clave,
  obligatorio: false,
  orden: 1,
  opciones: null,
  validacion: null,
  ayuda: null,
  activo: true,
  ...c,
});
const OPCIONES = [
  { valor: 'alta', etiqueta: 'Alta' },
  { valor: 'media', etiqueta: 'Media' },
];
const prioridad = campo({
  clave: 'prioridad',
  tipoDato: 'lista',
  obligatorio: true,
  opciones: OPCIONES,
});

describe('TEC: validarDatosExtra (BR-18, BR-19, BR-21, BR-22)', () => {
  it('acepta un valor válido y lo devuelve', () => {
    expect(validarDatosExtra([prioridad], { prioridad: 'media' })).toEqual({
      ok: true,
      datos: { prioridad: 'media' },
    });
  });

  it('exige el campo obligatorio activo', () => {
    const r = validarDatosExtra([prioridad], {});
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.detalles[0]).toMatchObject({
      campo: 'datosExtra.prioridad',
      codigo: 'requerido',
      regla: 'BR-18',
    });
  });

  it('rechaza una opción que no existe', () => {
    const r = validarDatosExtra([prioridad], { prioridad: 'urgente' });
    expect(r.ok === false && r.detalles[0]?.regla).toBe('BR-19');
  });

  it('rechaza una clave que no es de un campo activo del tipo', () => {
    const r = validarDatosExtra([prioridad], { prioridad: 'alta', otra: 'x' });
    expect(r.ok === false && r.detalles[0]).toMatchObject({
      campo: 'datosExtra.otra',
      codigo: 'no_permitido',
    });
  });

  it('un campo opcional vacío no se guarda', () => {
    const cc = campo({ clave: 'centro', tipoDato: 'texto' });
    expect(validarDatosExtra([cc], { centro: '' })).toEqual({ ok: true, datos: {} });
  });

  it.each([
    ['texto', 'abc', 'abc', true],
    ['texto', 5, null, false],
    ['numero', 3, 3, true],
    ['numero', 3.5, null, false],
    ['decimal', 3.5, 3.5, true],
    ['decimal', '3.5', null, false],
    ['fecha', '2026-12-05', '2026-12-05', true],
    ['fecha', '2026-02-30', null, false],
    ['booleano', true, true, true],
    ['booleano', 'si', null, false],
  ] as const)('tipo %s con %j', (tipoDato, valor, esperado, ok) => {
    const r = validarDatosExtra([campo({ clave: 'c', tipoDato })], { c: valor });
    expect(r.ok).toBe(ok);
    if (r.ok) expect(r.datos.c).toEqual(esperado);
  });

  it('aplica longitud máxima, rango y expresión regular', () => {
    const t = campo({ clave: 't', tipoDato: 'texto', validacion: { longitudMax: 3, regex: '^a' } });
    expect(validarDatosExtra([t], { t: 'abc' }).ok).toBe(true);
    expect(validarDatosExtra([t], { t: 'abcd' }).ok).toBe(false);
    expect(validarDatosExtra([t], { t: 'bcd' }).ok).toBe(false);
    const n = campo({ clave: 'n', tipoDato: 'numero', validacion: { min: 1, max: 5 } });
    expect(validarDatosExtra([n], { n: 6 }).ok).toBe(false);
    expect(validarDatosExtra([n], { n: 0 }).ok).toBe(false);
  });

  it('lista múltiple exige un arreglo de opciones válidas', () => {
    const m = campo({ clave: 'm', tipoDato: 'lista_multiple', opciones: OPCIONES });
    expect(validarDatosExtra([m], { m: ['alta', 'media'] }).ok).toBe(true);
    expect(validarDatosExtra([m], { m: ['alta', 'x'] }).ok).toBe(false);
    expect(validarDatosExtra([m], { m: 'alta' }).ok).toBe(false);
  });

  it('un campo desactivado no se valida ni se acepta, y sus valores previos se conservan (BR-21)', () => {
    const viejo = campo({ clave: 'v', tipoDato: 'texto', obligatorio: true, activo: false });
    expect(validarDatosExtra([viejo], {}).ok).toBe(true);
    expect(validarDatosExtra([viejo], { v: 'x' }).ok).toBe(false);
    expect(validarDatosExtra([viejo], { v: 'x' }, { v: 'x' })).toEqual({
      ok: true,
      datos: { v: 'x' },
    });
  });

  it('datosExtra debe ser un objeto', () => {
    expect(validarDatosExtra([], 'x').ok).toBe(false);
    expect(validarDatosExtra([], [1]).ok).toBe(false);
  });
});
