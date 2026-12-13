import type { AccionPermiso, CategoriaDocumento, Modulo, PermisoEfectivo } from '@sgd/shared';

/** Alcance que exige una operación (docs/06 §6.1). */
export type Alcance =
  | { clase: 'cualquiera' } // listados: después se filtra
  | { clase: 'todos' } // catálogos generales, seguridad, auditoría
  | {
      clase: 'documento';
      categoria: CategoriaDocumento;
      tipoDocumentoId?: string;
      esDeLaOficina: boolean;
    };

/** Unión de los permisos activos de los roles activos de un usuario (docs/06 §3.4). */
export class PermisosEfectivos {
  constructor(private readonly permisos: readonly PermisoEfectivo[]) {}

  todos(): PermisoEfectivo[] {
    return [...this.permisos];
  }

  de(modulo: Modulo, accion: AccionPermiso): PermisoEfectivo[] {
    return this.permisos.filter((p) => p.modulo === modulo && p.accion === accion);
  }

  permite(modulo: Modulo, accion: AccionPermiso, alcance: Alcance): boolean {
    return this.de(modulo, accion).some((p) => {
      const esTodos = p.categoria === null && p.tipoDocumentoId === null;
      switch (alcance.clase) {
        case 'cualquiera':
          return true;
        case 'todos':
          return esTodos;
        case 'documento': {
          const cubreTipo =
            esTodos ||
            (p.tipoDocumentoId !== null && p.tipoDocumentoId === alcance.tipoDocumentoId) ||
            (p.tipoDocumentoId === null && p.categoria === alcance.categoria);
          return cubreTipo && (p.alcanceOficina === 'TODAS' || alcance.esDeLaOficina);
        }
      }
    });
  }

  /**
   * ¿Cubren estos permisos todo lo que permiten `otros`? Es la regla de "no dar ni tomar lo que no
   * se tiene": quien actúa sobre otro usuario no puede tocar a uno con más poder que él.
   * Un permiso de un tipo concreto solo lo cubre uno de *todos*, del mismo tipo o de su categoría.
   * Un permiso de la oficina propia solo cubre a otro de su oficina propia si es la misma oficina.
   */
  cubre(otros: readonly PermisoEfectivo[], mismaOficina = false): boolean {
    return otros.every((o) =>
      this.de(o.modulo, o.accion).some((p) => {
        const esTodos = p.categoria === null && p.tipoDocumentoId === null;
        const mismoTipo = p.tipoDocumentoId !== null && p.tipoDocumentoId === o.tipoDocumentoId;
        const mismaCategoria =
          p.tipoDocumentoId === null && p.categoria !== null && p.categoria === o.categoria;
        return (
          (esTodos || mismoTipo || mismaCategoria) &&
          (p.alcanceOficina === 'TODAS' || (o.alcanceOficina === 'PROPIA' && mismaOficina))
        );
      }),
    );
  }
}
