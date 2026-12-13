import type { PermisoEntrada } from '@sgd/shared';
import { describe, expect, it } from 'vitest';
import { diferenciasDePermisos, hayCambios, type PermisoGuardado } from './diferencias-permisos.js';

const guardado = (p: Partial<PermisoGuardado> = {}): PermisoGuardado => ({
  id: 'p1',
  modulo: 'REGISTRO',
  accion: 'VER',
  categoria: null,
  tipoDocumentoId: null,
  alcanceOficina: 'TODAS',
  activo: true,
  ...p,
});
const entrada = (p: Partial<PermisoEntrada> = {}): PermisoEntrada => ({
  modulo: 'REGISTRO',
  accion: 'VER',
  alcanceOficina: 'TODAS',
  ...p,
});

describe('diferenciasDePermisos (BR-50, BR-60)', () => {
  it('BR-50: un permiso nuevo se inserta', () => {
    const c = diferenciasDePermisos([], [entrada()]);
    expect(c.insertar).toEqual([entrada()]);
  });

  it('BR-50: uno inactivo que se vuelve a pedir se reactiva en lugar de duplicarse', () => {
    const c = diferenciasDePermisos(
      [guardado({ activo: false })],
      [entrada({ alcanceOficina: 'PROPIA' })],
    );
    expect(c.insertar).toEqual([]);
    expect(c.reactivar).toEqual([
      { actual: guardado({ activo: false }), alcanceOficina: 'PROPIA' },
    ]);
  });

  it('BR-65: si solo cambia el alcance de oficina se edita', () => {
    const c = diferenciasDePermisos([guardado()], [entrada({ alcanceOficina: 'PROPIA' })]);
    expect(c.editar).toEqual([{ actual: guardado(), alcanceOficina: 'PROPIA' }]);
  });

  it('BR-50: el que falta se revoca (se desactiva) y el ya inactivo no se vuelve a revocar', () => {
    const c = diferenciasDePermisos(
      [guardado(), guardado({ id: 'p2', accion: 'CREAR', activo: false })],
      [],
    );
    expect(c.revocar).toEqual([guardado()]);
  });

  it('BR-60: la categoría distingue permisos; una matriz idéntica no cambia nada', () => {
    const g = [guardado(), guardado({ id: 'p2', categoria: 'VALOR' })];
    const n = [entrada(), entrada({ categoria: 'VALOR' })];
    expect(hayCambios(diferenciasDePermisos(g, n))).toBe(false);
    expect(hayCambios(diferenciasDePermisos(g, [entrada()]))).toBe(true);
  });
});
