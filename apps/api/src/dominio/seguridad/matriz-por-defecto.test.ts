import { validarPermiso, type PermisoEntrada } from '@sgd/shared';
import { describe, expect, it } from 'vitest';
import { matrizPorDefecto, ROLES_POR_DEFECTO } from './matriz-por-defecto.js';

describe('matrizPorDefecto (docs/06 §5)', () => {
  const matriz = matrizPorDefecto();
  const claves = (rol: keyof typeof matriz) => matriz[rol].map((p) => `${p.modulo}·${p.accion}`);

  it('BR-60: hay 7 roles y todos tienen permisos', () => {
    expect(ROLES_POR_DEFECTO).toHaveLength(7);
    for (const [codigo] of ROLES_POR_DEFECTO) expect(matriz[codigo].length).toBeGreaterThan(0);
  });

  it('BR-60: cada permiso sembrado cumple las combinaciones válidas', () => {
    for (const permisos of Object.values(matriz)) {
      for (const p of permisos) expect(validarPermiso(p as PermisoEntrada)).toEqual({ ok: true });
    }
  });

  it('BR-65: todos los permisos de APROBADOR (jefe de oficina) son PROPIA y los de GERENCIA, TODAS', () => {
    expect(new Set(matriz.APROBADOR.map((p) => p.alcanceOficina))).toEqual(new Set(['PROPIA']));
    expect(new Set(matriz.GERENCIA.map((p) => p.alcanceOficina))).toEqual(new Set(['TODAS']));
  });

  it('BR-61: quien configura no audita y quien audita no cambia datos', () => {
    expect(claves('ADMIN')).toContain('SEGURIDAD·CONFIGURAR');
    expect(claves('ADMIN').some((c) => c.startsWith('AUDITORIA'))).toBe(false);
    expect(claves('AUDITOR').some((c) => /·(CREAR|EDITAR|CONFIGURAR|APROBAR)$/.test(c))).toBe(
      false,
    );
  });

  it('BR-51: el registrador anula solo documentos administrativos y crea terceros de valor', () => {
    const anular = matriz.REGISTRADOR.find((p) => p.accion === 'ANULAR');
    expect(anular?.categoria).toBe('ADMINISTRATIVO');
    const tercero = matriz.REGISTRADOR.find((p) => p.modulo === 'ADMINISTRACION');
    expect(tercero).toMatchObject({ accion: 'CREAR', categoria: 'VALOR' });
  });
});
