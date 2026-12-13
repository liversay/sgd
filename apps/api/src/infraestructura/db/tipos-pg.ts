import { and, asc, eq, ilike, or, type SQL } from 'drizzle-orm';
import type { Transaccion } from '../../aplicacion/bitacora/puertos.js';
import type {
  CampoFila,
  FiltroTipos,
  RepositorioTipos,
  SubtipoFila,
  TipoFila,
} from '../../aplicacion/tipos/puertos.js';
import type { Conexion } from './conexion.js';
import { campoDefinicion, subtipoDocumento, tipoDocumento } from './esquema.js';
import { ejecutorDe } from './unidad-de-trabajo.js';

const columnasTipo = {
  id: tipoDocumento.id,
  categoria: tipoDocumento.categoria,
  codigo: tipoDocumento.codigo,
  claseValor: tipoDocumento.claseValor,
  nombre: tipoDocumento.nombre,
  descripcion: tipoDocumento.descripcion,
  confidencialPorDefecto: tipoDocumento.confidencialPorDefecto,
  activo: tipoDocumento.activo,
};
const columnasSubtipo = {
  id: subtipoDocumento.id,
  tipoDocumentoId: subtipoDocumento.tipoDocumentoId,
  codigo: subtipoDocumento.codigo,
  nombre: subtipoDocumento.nombre,
  activo: subtipoDocumento.activo,
};
const columnasCampo = {
  id: campoDefinicion.id,
  tipoDocumentoId: campoDefinicion.tipoDocumentoId,
  clave: campoDefinicion.clave,
  etiqueta: campoDefinicion.etiqueta,
  tipoDato: campoDefinicion.tipoDato,
  obligatorio: campoDefinicion.obligatorio,
  orden: campoDefinicion.orden,
  opciones: campoDefinicion.opciones,
  validacion: campoDefinicion.validacion,
  ayuda: campoDefinicion.ayuda,
  activo: campoDefinicion.activo,
};

/** Escapa `%`, `_` y `\` para que `q` se busque como texto literal. */
const literal = (q: string) => q.replace(/[\\%_]/g, (c) => `\\${c}`);

// jsonb se lee como `Json`; el servicio solo guarda `Opcion[]` y `ValidacionCampo`.
const aCampo = (f: {
  [K in keyof typeof columnasCampo]: unknown;
}) => f as unknown as CampoFila;

export class RepositorioTiposPg implements RepositorioTipos {
  constructor(private readonly db: Conexion) {}

  listarTipos(filtro: FiltroTipos): Promise<TipoFila[]> {
    const condiciones: SQL[] = [];
    if (filtro.categoria) condiciones.push(eq(tipoDocumento.categoria, filtro.categoria));
    if (filtro.claseValor) condiciones.push(eq(tipoDocumento.claseValor, filtro.claseValor));
    if (filtro.activo !== undefined) condiciones.push(eq(tipoDocumento.activo, filtro.activo));
    if (filtro.q) {
      const patron = `%${literal(filtro.q)}%`;
      condiciones.push(
        or(ilike(tipoDocumento.nombre, patron), ilike(tipoDocumento.codigo, patron))!,
      );
    }
    return this.db
      .select(columnasTipo)
      .from(tipoDocumento)
      .where(and(...condiciones))
      .orderBy(asc(tipoDocumento.categoria), asc(tipoDocumento.codigo));
  }

  async tipoPorId(id: string): Promise<TipoFila | null> {
    const [f] = await this.db
      .select(columnasTipo)
      .from(tipoDocumento)
      .where(eq(tipoDocumento.id, id));
    return f ?? null;
  }

  async tipoTx(tx: Transaccion, id: string): Promise<TipoFila | null> {
    const [f] = await ejecutorDe(tx)
      .select(columnasTipo)
      .from(tipoDocumento)
      .where(eq(tipoDocumento.id, id));
    return f ?? null;
  }

  async existeCodigoDeTipo(tx: Transaccion, codigo: string): Promise<boolean> {
    const [f] = await ejecutorDe(tx)
      .select({ id: tipoDocumento.id })
      .from(tipoDocumento)
      .where(eq(tipoDocumento.codigo, codigo));
    return Boolean(f);
  }

  async crearTipo(tx: Transaccion, t: TipoFila, actorId: string): Promise<void> {
    await ejecutorDe(tx)
      .insert(tipoDocumento)
      .values({ ...t, creadoPor: actorId, actualizadoPor: actorId });
  }

  async actualizarTipo(
    tx: Transaccion,
    id: string,
    cambios: Partial<Omit<TipoFila, 'id' | 'categoria' | 'codigo'>>,
    actorId: string,
  ): Promise<void> {
    await ejecutorDe(tx)
      .update(tipoDocumento)
      .set({ ...cambios, actualizadoPor: actorId })
      .where(eq(tipoDocumento.id, id));
  }

  listarSubtipos(tipoId: string): Promise<SubtipoFila[]> {
    return this.db
      .select(columnasSubtipo)
      .from(subtipoDocumento)
      .where(eq(subtipoDocumento.tipoDocumentoId, tipoId))
      .orderBy(asc(subtipoDocumento.codigo));
  }

  async subtipoTx(tx: Transaccion, tipoId: string, subtipoId: string) {
    const [f] = await ejecutorDe(tx)
      .select(columnasSubtipo)
      .from(subtipoDocumento)
      .where(and(eq(subtipoDocumento.id, subtipoId), eq(subtipoDocumento.tipoDocumentoId, tipoId)));
    return f ?? null;
  }

  async existeCodigoDeSubtipo(tx: Transaccion, tipoId: string, codigo: string) {
    const [f] = await ejecutorDe(tx)
      .select({ id: subtipoDocumento.id })
      .from(subtipoDocumento)
      .where(
        and(eq(subtipoDocumento.tipoDocumentoId, tipoId), eq(subtipoDocumento.codigo, codigo)),
      );
    return Boolean(f);
  }

  async crearSubtipo(tx: Transaccion, s: SubtipoFila, actorId: string): Promise<void> {
    await ejecutorDe(tx)
      .insert(subtipoDocumento)
      .values({ ...s, creadoPor: actorId, actualizadoPor: actorId });
  }

  async actualizarSubtipo(
    tx: Transaccion,
    id: string,
    cambios: Partial<Pick<SubtipoFila, 'nombre' | 'activo'>>,
    actorId: string,
  ): Promise<void> {
    await ejecutorDe(tx)
      .update(subtipoDocumento)
      .set({ ...cambios, actualizadoPor: actorId })
      .where(eq(subtipoDocumento.id, id));
  }

  async listarCampos(tipoId: string, incluirInactivos: boolean): Promise<CampoFila[]> {
    const filas = await this.db
      .select(columnasCampo)
      .from(campoDefinicion)
      .where(
        and(
          eq(campoDefinicion.tipoDocumentoId, tipoId),
          incluirInactivos ? undefined : eq(campoDefinicion.activo, true),
        ),
      )
      .orderBy(asc(campoDefinicion.orden), asc(campoDefinicion.creadoEn), asc(campoDefinicion.id));
    return filas.map(aCampo);
  }

  async camposTx(tx: Transaccion, tipoId: string): Promise<CampoFila[]> {
    const filas = await ejecutorDe(tx)
      .select(columnasCampo)
      .from(campoDefinicion)
      .where(eq(campoDefinicion.tipoDocumentoId, tipoId))
      .orderBy(asc(campoDefinicion.orden), asc(campoDefinicion.creadoEn), asc(campoDefinicion.id));
    return filas.map(aCampo);
  }

  async crearCampo(tx: Transaccion, c: CampoFila, actorId: string): Promise<void> {
    await ejecutorDe(tx)
      .insert(campoDefinicion)
      .values({
        ...c,
        opciones: c.opciones as never,
        validacion: c.validacion as never,
        creadoPor: actorId,
        actualizadoPor: actorId,
      });
  }

  async actualizarCampo(
    tx: Transaccion,
    id: string,
    cambios: Partial<Omit<CampoFila, 'id' | 'tipoDocumentoId' | 'clave' | 'tipoDato'>>,
    actorId: string,
  ): Promise<void> {
    await ejecutorDe(tx)
      .update(campoDefinicion)
      .set({
        ...cambios,
        opciones: cambios.opciones as never,
        validacion: cambios.validacion as never,
        actualizadoPor: actorId,
      })
      .where(eq(campoDefinicion.id, id));
  }
}
