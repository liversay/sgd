import { and, asc, eq, ilike, ne, type SQL } from 'drizzle-orm';
import type { Transaccion } from '../../aplicacion/bitacora/puertos.js';
import type {
  AreaFila,
  FiltroTerceros,
  RepositorioCatalogos,
  TerceroFila,
  UsuarioDeArea,
} from '../../aplicacion/catalogos/puertos.js';
import type { Conexion } from './conexion.js';
import { area, tercero, usuario } from './esquema.js';
import { ejecutorDe } from './unidad-de-trabajo.js';

const columnasArea = {
  id: area.id,
  codigo: area.codigo,
  nombre: area.nombre,
  areaPadreId: area.areaPadreId,
  jefeUsuarioId: area.jefeUsuarioId,
  activo: area.activo,
};
const columnasTercero = {
  id: tercero.id,
  tipoIdentificacion: tercero.tipoIdentificacion,
  identificacion: tercero.identificacion,
  razonSocial: tercero.razonSocial,
  correo: tercero.correo,
  telefono: tercero.telefono,
  activo: tercero.activo,
};

// Las lecturas fuera de transacción llevan la versión (docs/05 §1); las de `tx` no, porque su fila
// se reescribe entera en `actualizar*` y pisaría `actualizado_en`.
const areaConVersion = { ...columnasArea, actualizadoEn: area.actualizadoEn };
const terceroConVersion = { ...columnasTercero, actualizadoEn: tercero.actualizadoEn };

/** Escapa `%`, `_` y `\` para que `q` se busque como texto literal. */
const literal = (q: string) => q.replace(/[\\%_]/g, (c) => `\\${c}`);

export class RepositorioCatalogosPg implements RepositorioCatalogos {
  constructor(private readonly db: Conexion) {}

  listarAreas() {
    return this.db.select(areaConVersion).from(area).orderBy(asc(area.codigo));
  }

  async detalleDeArea(id: string) {
    const [fila] = await this.db.select(areaConVersion).from(area).where(eq(area.id, id));
    if (!fila) return null;
    const usuarios: UsuarioDeArea[] = await this.db
      .select({
        id: usuario.id,
        nombreCompleto: usuario.nombreCompleto,
        cargo: usuario.cargo,
        activo: usuario.activo,
      })
      .from(usuario)
      .where(eq(usuario.areaId, id))
      .orderBy(asc(usuario.nombreCompleto));
    return { area: fila, usuarios };
  }

  listarAreasTx(tx: Transaccion): Promise<AreaFila[]> {
    return ejecutorDe(tx).select(columnasArea).from(area);
  }

  async existeCodigoDeArea(tx: Transaccion, codigo: string): Promise<boolean> {
    const [f] = await ejecutorDe(tx)
      .select({ id: area.id })
      .from(area)
      .where(eq(area.codigo, codigo));
    return Boolean(f);
  }

  async usuarioActivoExiste(tx: Transaccion, usuarioId: string): Promise<boolean> {
    const [f] = await ejecutorDe(tx)
      .select({ id: usuario.id })
      .from(usuario)
      .where(and(eq(usuario.id, usuarioId), eq(usuario.activo, true)));
    return Boolean(f);
  }

  async crearArea(tx: Transaccion, a: AreaFila, actorId: string): Promise<void> {
    await ejecutorDe(tx)
      .insert(area)
      .values({ ...a, creadoPor: actorId, actualizadoPor: actorId });
  }

  async actualizarArea(
    tx: Transaccion,
    id: string,
    cambios: Partial<Omit<AreaFila, 'id' | 'codigo'>>,
    actorId: string,
  ): Promise<void> {
    await ejecutorDe(tx)
      .update(area)
      .set({ ...cambios, actualizadoPor: actorId })
      .where(eq(area.id, id));
  }

  listarTerceros(filtro: FiltroTerceros) {
    const condiciones: SQL[] = [];
    if (filtro.identificacion)
      condiciones.push(eq(tercero.identificacion, filtro.identificacion.toUpperCase()));
    if (filtro.q) condiciones.push(ilike(tercero.razonSocial, `%${literal(filtro.q)}%`));
    if (filtro.activo !== undefined) condiciones.push(eq(tercero.activo, filtro.activo));
    return this.db
      .select(terceroConVersion)
      .from(tercero)
      .where(and(...condiciones))
      .orderBy(asc(tercero.razonSocial))
      .limit(200);
  }

  async terceroPorId(id: string) {
    const [f] = await this.db.select(terceroConVersion).from(tercero).where(eq(tercero.id, id));
    return f ?? null;
  }

  async terceroTx(tx: Transaccion, id: string): Promise<TerceroFila | null> {
    const [f] = await ejecutorDe(tx)
      .select(columnasTercero)
      .from(tercero)
      .where(eq(tercero.id, id));
    return f ?? null;
  }

  async terceroActivoPorIdentificacion(identificacion: string): Promise<TerceroFila | null> {
    const [f] = await this.db
      .select(columnasTercero)
      .from(tercero)
      .where(and(eq(tercero.identificacion, identificacion), eq(tercero.activo, true)));
    return f ?? null;
  }

  async existeIdentificacion(
    tx: Transaccion,
    identificacion: string,
    exceptoId?: string,
  ): Promise<boolean> {
    const [f] = await ejecutorDe(tx)
      .select({ id: tercero.id })
      .from(tercero)
      .where(
        and(
          eq(tercero.identificacion, identificacion),
          exceptoId ? ne(tercero.id, exceptoId) : undefined,
        ),
      );
    return Boolean(f);
  }

  async crearTercero(tx: Transaccion, t: TerceroFila, actorId: string): Promise<void> {
    await ejecutorDe(tx)
      .insert(tercero)
      .values({ ...t, creadoPor: actorId, actualizadoPor: actorId });
  }

  async actualizarTercero(
    tx: Transaccion,
    id: string,
    cambios: Partial<Omit<TerceroFila, 'id'>>,
    actorId: string,
  ): Promise<void> {
    await ejecutorDe(tx)
      .update(tercero)
      .set({ ...cambios, actualizadoPor: actorId })
      .where(eq(tercero.id, id));
  }
}
