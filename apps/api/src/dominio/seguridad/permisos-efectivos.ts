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
}
