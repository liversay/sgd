import { eq } from 'drizzle-orm';
import type { Transaccion } from '../../aplicacion/bitacora/puertos.js';
import type { RecursoVersionado, Versiones } from '../../aplicacion/concurrencia.js';
import {
  area,
  campoDefinicion,
  documento,
  expediente,
  feriado,
  motivo,
  parametro,
  reglaExtraccion,
  rol,
  subtipoDocumento,
  tercero,
  tipoDocumento,
  usuario,
} from './esquema.js';
import { ejecutorDe } from './unidad-de-trabajo.js';

/** Tabla y clave de cada recurso versionado; la versión es la columna `actualizado_en`. */
const TABLAS = {
  documento: { tabla: documento, clave: documento.id },
  area: { tabla: area, clave: area.id },
  tercero: { tabla: tercero, clave: tercero.id },
  usuario: { tabla: usuario, clave: usuario.id },
  rol: { tabla: rol, clave: rol.id },
  feriado: { tabla: feriado, clave: feriado.id },
  motivo: { tabla: motivo, clave: motivo.id },
  parametro: { tabla: parametro, clave: parametro.clave },
  tipo_documento: { tabla: tipoDocumento, clave: tipoDocumento.id },
  subtipo_documento: { tabla: subtipoDocumento, clave: subtipoDocumento.id },
  campo_definicion: { tabla: campoDefinicion, clave: campoDefinicion.id },
  regla_extraccion: { tabla: reglaExtraccion, clave: reglaExtraccion.id },
  expediente: { tabla: expediente, clave: expediente.id },
} as const satisfies Record<RecursoVersionado, unknown>;

/** docs/05 §1: versión de un recurso con la fila bloqueada hasta el `COMMIT`. */
export const versionesPg: Versiones = {
  async bloquear(tx: Transaccion, recurso: RecursoVersionado, id: string) {
    const { tabla, clave } = TABLAS[recurso];
    const [fila] = await ejecutorDe(tx)
      .select({ actualizadoEn: tabla.actualizadoEn })
      .from(tabla)
      .where(eq(clave, id))
      .for('update');
    return fila?.actualizadoEn ?? null;
  },

  async tocar(tx: Transaccion, recurso: RecursoVersionado, id: string, actorId: string) {
    const { tabla, clave } = TABLAS[recurso];
    await ejecutorDe(tx)
      .update(tabla)
      .set({ actualizadoEn: new Date(), actualizadoPor: actorId })
      .where(eq(clave, id));
  },
};
