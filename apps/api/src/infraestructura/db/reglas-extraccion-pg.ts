import { and, asc, eq } from 'drizzle-orm';
import type { Transaccion } from '../../aplicacion/bitacora/puertos.js';
import type { ReglaFila, RepositorioReglas } from '../../aplicacion/extraccion/puertos.js';
import type { Conexion } from './conexion.js';
import { reglaExtraccion } from './esquema.js';
import { ejecutorDe } from './unidad-de-trabajo.js';

const columnas = {
  id: reglaExtraccion.id,
  tipoDocumentoId: reglaExtraccion.tipoDocumentoId,
  campo: reglaExtraccion.campo,
  metodo: reglaExtraccion.metodo,
  etiqueta: reglaExtraccion.etiqueta,
  patron: reglaExtraccion.patron,
  activo: reglaExtraccion.activo,
};

// Las lecturas fuera de transacción llevan la versión (docs/05 §1).
const conVersion = { ...columnas, actualizadoEn: reglaExtraccion.actualizadoEn };

export class RepositorioReglasPg implements RepositorioReglas {
  constructor(private readonly db: Conexion) {}

  listar(tipoId: string, incluirInactivas: boolean) {
    return this.db
      .select(conVersion)
      .from(reglaExtraccion)
      .where(
        and(
          eq(reglaExtraccion.tipoDocumentoId, tipoId),
          incluirInactivas ? undefined : eq(reglaExtraccion.activo, true),
        ),
      )
      .orderBy(asc(reglaExtraccion.campo));
  }

  async porId(tipoId: string, reglaId: string) {
    const [f] = await this.db
      .select(conVersion)
      .from(reglaExtraccion)
      .where(and(eq(reglaExtraccion.id, reglaId), eq(reglaExtraccion.tipoDocumentoId, tipoId)));
    return f ?? null;
  }

  async porIdTx(tx: Transaccion, tipoId: string, reglaId: string): Promise<ReglaFila | null> {
    const [f] = await ejecutorDe(tx)
      .select(columnas)
      .from(reglaExtraccion)
      .where(and(eq(reglaExtraccion.id, reglaId), eq(reglaExtraccion.tipoDocumentoId, tipoId)));
    return f ?? null;
  }

  async existeCampoTx(tx: Transaccion, tipoId: string, campo: string): Promise<boolean> {
    const [f] = await ejecutorDe(tx)
      .select({ id: reglaExtraccion.id })
      .from(reglaExtraccion)
      .where(and(eq(reglaExtraccion.tipoDocumentoId, tipoId), eq(reglaExtraccion.campo, campo)));
    return Boolean(f);
  }

  async crear(tx: Transaccion, regla: ReglaFila, actorId: string): Promise<void> {
    await ejecutorDe(tx)
      .insert(reglaExtraccion)
      .values({ ...regla, creadoPor: actorId, actualizadoPor: actorId });
  }

  async actualizar(
    tx: Transaccion,
    id: string,
    cambios: Partial<Pick<ReglaFila, 'metodo' | 'etiqueta' | 'patron' | 'activo'>>,
    actorId: string,
  ): Promise<void> {
    await ejecutorDe(tx)
      .update(reglaExtraccion)
      .set({ ...cambios, actualizadoPor: actorId })
      .where(eq(reglaExtraccion.id, id));
  }
}
