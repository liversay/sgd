import type { CategoriaDocumento, ClaseValor } from '@sgd/shared';
import type { DocSig, MovSig } from '../../dominio/sig/indicadores.js';

/** Filtros que se resuelven al leer (docs/05 §5.16). */
export type FiltroLecturaSig = {
  desde?: Date;
  hasta?: Date;
  categoria?: CategoriaDocumento;
  tipoDocumentoId?: string;
  claseValor?: ClaseValor;
};

export interface RepositorioSig {
  /** Los documentos que cumplen el filtro y sus movimientos, hasta `tope` documentos. */
  leer(filtro: FiltroLecturaSig, tope: number): Promise<{ docs: DocSig[]; movs: MovSig[] }>;
  areas(): Promise<{ id: string; codigo: string; nombre: string; activo: boolean }[]>;
}
