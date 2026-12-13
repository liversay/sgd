import { describe, expect, it } from 'vitest';
import { validarPermiso, type PermisoEntrada } from './permisos.js';

const base: PermisoEntrada = {
  modulo: 'REGISTRO',
  accion: 'CREAR',
  alcanceOficina: 'TODAS',
};
const TIPO = '0192f0e4-0000-7000-8000-000000000001';

describe('validarPermiso (BR-60, docs/06 §3.1)', () => {
  it('BR-60: acepta alcance todos, categoría y tipo donde se admiten', () => {
    expect(validarPermiso(base)).toEqual({ ok: true });
    expect(validarPermiso({ ...base, categoria: 'VALOR' })).toEqual({ ok: true });
    expect(validarPermiso({ ...base, tipoDocumentoId: TIPO })).toEqual({ ok: true });
  });

  it('BR-60: rechaza categoría y tipo a la vez', () => {
    expect(validarPermiso({ ...base, categoria: 'VALOR', tipoDocumentoId: TIPO })).toEqual({
      ok: false,
      mensaje: 'El alcance es una categoría, un tipo o todos',
    });
  });

  it('BR-65: PROPIA no se admite en módulos de configuración, seguridad ni auditoría', () => {
    for (const [modulo, accion] of [
      ['SEGURIDAD', 'VER'],
      ['AUDITORIA', 'VER'],
      ['TIPOS_CAMPOS', 'VER'],
      ['ADMINISTRACION', 'CONFIGURAR'],
    ] as const) {
      expect(validarPermiso({ modulo, accion, alcanceOficina: 'PROPIA' }).ok).toBe(false);
    }
    expect(validarPermiso({ ...base, alcanceOficina: 'PROPIA' }).ok).toBe(true);
  });

  it('BR-17: ADMINISTRACION · CREAR solo admite todos o la categoría VALOR', () => {
    const crear = { modulo: 'ADMINISTRACION', accion: 'CREAR', alcanceOficina: 'TODAS' } as const;
    expect(validarPermiso(crear).ok).toBe(true);
    expect(validarPermiso({ ...crear, categoria: 'VALOR' }).ok).toBe(true);
    expect(validarPermiso({ ...crear, categoria: 'ADMINISTRATIVO' }).ok).toBe(false);
    expect(validarPermiso({ ...crear, tipoDocumentoId: TIPO }).ok).toBe(false);
  });

  it('BR-60: rechaza una acción que el módulo no tiene y alcances no admitidos', () => {
    expect(validarPermiso({ ...base, modulo: 'SEGURIDAD', accion: 'APROBAR' }).ok).toBe(false);
    expect(
      validarPermiso({
        modulo: 'EXPEDIENTES',
        accion: 'VER',
        alcanceOficina: 'TODAS',
        categoria: 'VALOR',
      }).ok,
    ).toBe(false);
    expect(
      validarPermiso({
        modulo: 'EXPEDIENTES',
        accion: 'VER_CONFIDENCIAL',
        alcanceOficina: 'PROPIA',
        categoria: 'VALOR',
      }).ok,
    ).toBe(true);
  });
});
