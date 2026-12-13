import { COMBINACIONES_VALIDAS, validarPermiso, type PermisoEntrada } from '@sgd/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  matrizPorDefecto,
  ROLES_POR_DEFECTO,
} from '../../src/dominio/seguridad/matriz-por-defecto.js';
import { consultar, crearBaseDeWorker } from './entorno.js';

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;

beforeAll(async () => {
  base = await crearBaseDeWorker();
});

type Fila = {
  rol: string;
  modulo: string;
  accion: string;
  categoria: string | null;
  tipo_documento_id: string | null;
  alcance_oficina: string;
  activo: boolean;
};

describe('RBAC en la base de datos (docs/04 §3.4, docs/06 §5 y §8.7)', () => {
  it('BR-60: la migración crea los 7 roles activos', async () => {
    const filas = await consultar(base.urlApp, 'SELECT codigo, activo FROM rol ORDER BY codigo');
    expect(filas.map((f) => f.codigo)).toEqual(ROLES_POR_DEFECTO.map(([c]) => c).sort());
    expect(filas.every((f) => f.activo)).toBe(true);
  });

  it('BR-60: los permisos sembrados son exactamente la matriz de docs/06 §5', async () => {
    const filas = (await consultar(
      base.urlApp,
      `SELECT r.codigo AS rol, p.modulo, p.accion, p.categoria, p.tipo_documento_id,
              p.alcance_oficina, p.activo
       FROM permiso p JOIN rol r ON r.id = p.rol_id`,
    )) as Fila[];
    const clave = (rol: string, p: Omit<Fila, 'rol' | 'activo' | 'tipo_documento_id'>) =>
      [rol, p.modulo, p.accion, p.categoria, p.alcance_oficina].join('|');
    const sembrados = filas.map((f) => clave(f.rol, f)).sort();
    const esperados = Object.entries(matrizPorDefecto())
      .flatMap(([rol, permisos]) =>
        permisos.map((p) =>
          clave(rol, {
            modulo: p.modulo,
            accion: p.accion,
            categoria: p.categoria,
            alcance_oficina: p.alcanceOficina,
          }),
        ),
      )
      .sort();
    expect(sembrados).toEqual(esperados);
    expect(filas.every((f) => f.activo && f.tipo_documento_id === null)).toBe(true);
  });

  it('BR-60: cada permiso sembrado cumple las combinaciones válidas', () => {
    expect(COMBINACIONES_VALIDAS.length).toBeGreaterThan(0);
    for (const [rol, permisos] of Object.entries(matrizPorDefecto())) {
      for (const p of permisos) {
        expect(validarPermiso(p as PermisoEntrada), `${rol} ${p.modulo}·${p.accion}`).toEqual({
          ok: true,
        });
      }
    }
  });

  it('BR-60: un permiso no puede tener categoría y tipo a la vez', async () => {
    await expect(
      consultar(
        base.urlOwner,
        `INSERT INTO permiso (id, rol_id, modulo, accion, categoria, tipo_documento_id)
         SELECT gen_random_uuid(), id, 'REGISTRO', 'VER', 'VALOR', gen_random_uuid()
         FROM rol LIMIT 1`,
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('BR-60: no se repite un permiso aunque el alcance sea nulo', async () => {
    await expect(
      consultar(
        base.urlOwner,
        `INSERT INTO permiso (id, rol_id, modulo, accion)
         SELECT gen_random_uuid(), r.id, 'SEGURIDAD', 'CONFIGURAR'
         FROM rol r WHERE r.codigo = 'ADMIN'`,
      ),
    ).rejects.toMatchObject({ code: '23505' });
  });

  it('BR-50: sgd_app puede leer, insertar y actualizar, pero no borrar', async () => {
    await consultar(base.urlApp, `UPDATE rol SET activo = true WHERE codigo = 'ADMIN'`);
    for (const tabla of ['rol', 'permiso', 'usuario_rol']) {
      await expect(consultar(base.urlApp, `DELETE FROM ${tabla}`), tabla).rejects.toMatchObject({
        code: '42501',
      });
    }
  });
});
