import type { PermisoEfectivo } from '@sgd/shared';
import { describe, expect, it } from 'vitest';
import { PermisosEfectivos } from './permisos-efectivos.js';

const permiso = (p: Partial<PermisoEfectivo>): PermisoEfectivo => ({
  modulo: 'TRAMITACION',
  accion: 'APROBAR',
  categoria: null,
  tipoDocumentoId: null,
  alcanceOficina: 'TODAS',
  ...p,
});
const doc = (categoria: 'ADMINISTRATIVO' | 'VALOR', tipoDocumentoId = 't1', esDeLaOficina = true) =>
  ({ clase: 'documento', categoria, tipoDocumentoId, esDeLaOficina }) as const;

describe('PermisosEfectivos.permite (BR-60, BR-61, BR-65)', () => {
  it('BR-61: sin permisos no se permite nada', () => {
    const vacio = new PermisosEfectivos([]);
    expect(vacio.permite('SEGURIDAD', 'VER', { clase: 'cualquiera' })).toBe(false);
  });

  it('BR-60: el alcance «todos» cubre cualquier tipo y categoría', () => {
    const p = new PermisosEfectivos([permiso({})]);
    expect(p.permite('TRAMITACION', 'APROBAR', doc('VALOR'))).toBe(true);
    expect(p.permite('TRAMITACION', 'RECHAZAR', doc('VALOR'))).toBe(false);
    expect(p.permite('REGISTRO', 'APROBAR' as never, doc('VALOR'))).toBe(false);
  });

  it('BR-60: el permiso por categoría cubre solo esa categoría', () => {
    const p = new PermisosEfectivos([permiso({ categoria: 'VALOR' })]);
    expect(p.permite('TRAMITACION', 'APROBAR', doc('VALOR'))).toBe(true);
    expect(p.permite('TRAMITACION', 'APROBAR', doc('ADMINISTRATIVO'))).toBe(false);
  });

  it('BR-60: el permiso por tipo cubre solo ese tipo', () => {
    const p = new PermisosEfectivos([permiso({ tipoDocumentoId: 't1' })]);
    expect(p.permite('TRAMITACION', 'APROBAR', doc('VALOR', 't1'))).toBe(true);
    expect(p.permite('TRAMITACION', 'APROBAR', doc('VALOR', 't2'))).toBe(false);
  });

  it('BR-60: una ruta que exige alcance «todos» no la cumple un permiso acotado', () => {
    const acotado = new PermisosEfectivos([permiso({ categoria: 'VALOR' })]);
    expect(acotado.permite('TRAMITACION', 'APROBAR', { clase: 'todos' })).toBe(false);
    expect(acotado.permite('TRAMITACION', 'APROBAR', { clase: 'cualquiera' })).toBe(true);
    expect(
      new PermisosEfectivos([permiso({})]).permite('TRAMITACION', 'APROBAR', { clase: 'todos' }),
    ).toBe(true);
  });

  it('BR-65: PROPIA solo cubre documentos de la oficina del usuario', () => {
    const p = new PermisosEfectivos([permiso({ alcanceOficina: 'PROPIA' })]);
    expect(p.permite('TRAMITACION', 'APROBAR', doc('VALOR', 't1', true))).toBe(true);
    expect(p.permite('TRAMITACION', 'APROBAR', doc('VALOR', 't1', false))).toBe(false);
  });

  it('BR-60: los permisos de varios roles se suman y TODAS prevalece sobre PROPIA', () => {
    const p = new PermisosEfectivos([
      permiso({ alcanceOficina: 'PROPIA' }),
      permiso({ alcanceOficina: 'TODAS' }),
      permiso({ modulo: 'REGISTRO', accion: 'CREAR', categoria: 'ADMINISTRATIVO' }),
    ]);
    expect(p.permite('TRAMITACION', 'APROBAR', doc('VALOR', 't1', false))).toBe(true);
    expect(p.permite('REGISTRO', 'CREAR', doc('ADMINISTRATIVO'))).toBe(true);
    expect(p.permite('REGISTRO', 'CREAR', doc('VALOR'))).toBe(false);
  });

  it('BR-60: `de` y `todos` exponen los permisos para filtrar y para la sesión', () => {
    const a = permiso({});
    const b = permiso({ accion: 'RECHAZAR' });
    const p = new PermisosEfectivos([a, b]);
    expect(p.de('TRAMITACION', 'RECHAZAR')).toEqual([b]);
    expect(p.todos()).toEqual([a, b]);
  });
});

describe('PermisosEfectivos.cubre (BR-60, BR-61)', () => {
  it('BR-61: no cubre lo que no tiene y cubre un conjunto vacío', () => {
    expect(new PermisosEfectivos([]).cubre([permiso({})])).toBe(false);
    expect(new PermisosEfectivos([]).cubre([])).toBe(true);
  });

  it('BR-60: «todos» cubre una categoría y un tipo; una categoría cubre sus tipos; no al revés', () => {
    const todos = new PermisosEfectivos([permiso({})]);
    const valor = new PermisosEfectivos([permiso({ categoria: 'VALOR' })]);
    const tipo = new PermisosEfectivos([permiso({ tipoDocumentoId: 't1' })]);
    expect(todos.cubre([permiso({ categoria: 'VALOR' }), permiso({ tipoDocumentoId: 't1' })])).toBe(
      true,
    );
    expect(valor.cubre([permiso({ categoria: 'VALOR' })])).toBe(true);
    expect(valor.cubre([permiso({ tipoDocumentoId: 't1', categoria: 'VALOR' })])).toBe(true);
    expect(valor.cubre([permiso({})])).toBe(false);
    expect(valor.cubre([permiso({ categoria: 'ADMINISTRATIVO' })])).toBe(false);
    expect(tipo.cubre([permiso({ tipoDocumentoId: 't1' })])).toBe(true);
    expect(tipo.cubre([permiso({ tipoDocumentoId: 't2' })])).toBe(false);
    expect(tipo.cubre([permiso({ categoria: 'VALOR' })])).toBe(false);
  });

  it('BR-65: PROPIA no cubre TODAS; cubre PROPIA solo si es la misma oficina', () => {
    const propia = new PermisosEfectivos([permiso({ alcanceOficina: 'PROPIA' })]);
    expect(propia.cubre([permiso({ alcanceOficina: 'TODAS' })], true)).toBe(false);
    expect(propia.cubre([permiso({ alcanceOficina: 'PROPIA' })], true)).toBe(true);
    expect(propia.cubre([permiso({ alcanceOficina: 'PROPIA' })])).toBe(false);
    expect(propia.cubre([permiso({ alcanceOficina: 'PROPIA' })], false)).toBe(false);
    expect(
      new PermisosEfectivos([permiso({})]).cubre([permiso({ alcanceOficina: 'PROPIA' })]),
    ).toBe(true);
  });
});
