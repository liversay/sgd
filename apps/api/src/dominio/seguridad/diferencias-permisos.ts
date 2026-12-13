import type { AlcanceOficina, PermisoEntrada, PermisoEfectivo } from '@sgd/shared';

/** Un permiso guardado, activo o no. */
export type PermisoGuardado = PermisoEfectivo & { id: string; activo: boolean };

export type CambiosDePermisos = {
  /** No existía: se inserta. */
  insertar: PermisoEntrada[];
  /** Existía inactivo: se reactiva (con el alcance de oficina pedido). */
  reactivar: { actual: PermisoGuardado; alcanceOficina: AlcanceOficina }[];
  /** Activo y con otro alcance de oficina. */
  editar: { actual: PermisoGuardado; alcanceOficina: AlcanceOficina }[];
  /** Activo y ausente de la nueva matriz: se desactiva. */
  revocar: PermisoGuardado[];
};

export const clavePermiso = (p: {
  modulo: string;
  accion: string;
  categoria?: string | null;
  tipoDocumentoId?: string | null;
}) => [p.modulo, p.accion, p.categoria ?? '', p.tipoDocumentoId ?? ''].join('|');

/** Diferencia entre la matriz guardada de un rol y la que se envía (docs/05 §5.13): nunca borra. */
export function diferenciasDePermisos(
  guardados: readonly PermisoGuardado[],
  nuevos: readonly PermisoEntrada[],
): CambiosDePermisos {
  const porClave = new Map(guardados.map((p) => [clavePermiso(p), p]));
  const pedidos = new Set(nuevos.map(clavePermiso));
  const cambios: CambiosDePermisos = { insertar: [], reactivar: [], editar: [], revocar: [] };

  for (const n of nuevos) {
    const actual = porClave.get(clavePermiso(n));
    if (!actual) cambios.insertar.push(n);
    else if (!actual.activo) cambios.reactivar.push({ actual, alcanceOficina: n.alcanceOficina });
    else if (actual.alcanceOficina !== n.alcanceOficina) {
      cambios.editar.push({ actual, alcanceOficina: n.alcanceOficina });
    }
  }
  for (const g of guardados) {
    if (g.activo && !pedidos.has(clavePermiso(g))) cambios.revocar.push(g);
  }
  return cambios;
}

export const hayCambios = (c: CambiosDePermisos) =>
  c.insertar.length + c.reactivar.length + c.editar.length + c.revocar.length > 0;
