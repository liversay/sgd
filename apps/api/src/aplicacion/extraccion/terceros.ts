import type { TerceroFila } from '../catalogos/puertos.js';

/** Lo único que la extracción necesita del catálogo de terceros (BR-17). */
export interface CatalogosRepositorioTerceros {
  terceroActivoPorIdentificacion(identificacion: string): Promise<TerceroFila | null>;
}
