import type { PermisoEfectivo } from '@sgd/shared';
import { describe, expect, it } from 'vitest';
import { tienePermiso } from './permisos';

const permiso = (p: Partial<PermisoEfectivo>): PermisoEfectivo => ({
  modulo: 'REGISTRO',
  accion: 'CREAR',
  categoria: null,
  tipoDocumentoId: null,
  alcanceOficina: 'TODAS',
  ...p,
});

describe('tienePermiso (BR-60, BR-61)', () => {
  it('BR-61: sin permisos no se muestra nada', () => {
    expect(tienePermiso([], 'REGISTRO', 'CREAR')).toBe(false);
  });

  it('BR-60: coincide por módulo y acción', () => {
    expect(tienePermiso([permiso({})], 'REGISTRO', 'CREAR')).toBe(true);
    expect(tienePermiso([permiso({})], 'REGISTRO', 'EDITAR')).toBe(false);
    expect(tienePermiso([permiso({})], 'TRAMITACION', 'CREAR' as never)).toBe(false);
  });

  it('BR-10: por categoría, solo si el permiso es de esa categoría o de todas', () => {
    const valor = [permiso({ categoria: 'VALOR' })];
    expect(tienePermiso(valor, 'REGISTRO', 'CREAR', 'VALOR')).toBe(true);
    expect(tienePermiso(valor, 'REGISTRO', 'CREAR', 'ADMINISTRATIVO')).toBe(false);
    expect(tienePermiso([permiso({})], 'REGISTRO', 'CREAR', 'ADMINISTRATIVO')).toBe(true);
  });

  it('BR-65: un permiso PROPIA se muestra: la API decide por oficina', () => {
    expect(tienePermiso([permiso({ alcanceOficina: 'PROPIA' })], 'REGISTRO', 'CREAR')).toBe(true);
  });
});
