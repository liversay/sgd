import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Transaccion } from '../../aplicacion/bitacora/puertos.js';
import type {
  AreaRef,
  EtapaConfig,
  FlujoConfig,
  RepositorioFlujos,
  RolRef,
  VersionDeFlujo,
} from '../../aplicacion/flujos/puertos.js';
import type { Conexion } from './conexion.js';
import {
  area,
  etapa,
  flujo,
  rol,
  tipoDocumento,
  umbralMonto,
  usuario,
  usuarioRol,
} from './esquema.js';
import { ejecutorDe } from './unidad-de-trabajo.js';

const columnasVersion = {
  id: flujo.id,
  tipoDocumentoId: flujo.tipoDocumentoId,
  version: flujo.version,
  vigente: flujo.vigente,
  creadoEn: flujo.creadoEn,
  creadoPor: flujo.creadoPor,
};

export class RepositorioFlujosPg implements RepositorioFlujos {
  constructor(private readonly db: Conexion) {}

  async listarVersiones(tipoId: string): Promise<VersionDeFlujo[]> {
    return this.db
      .select(columnasVersion)
      .from(flujo)
      .where(eq(flujo.tipoDocumentoId, tipoId))
      .orderBy(desc(flujo.version));
  }

  private async completar(v: VersionDeFlujo): Promise<FlujoConfig> {
    const etapas = await this.db
      .select()
      .from(etapa)
      .where(eq(etapa.flujoId, v.id))
      .orderBy(asc(etapa.orden));
    const umbrales = await this.db
      .select({
        id: umbralMonto.id,
        etapaId: umbralMonto.etapaId,
        montoDesde: umbralMonto.montoDesde,
      })
      .from(umbralMonto)
      .where(eq(umbralMonto.flujoId, v.id));
    return {
      ...v,
      etapas: etapas.map((e): EtapaConfig => ({
        id: e.id,
        orden: e.orden,
        nombre: e.nombre,
        areaId: e.areaId,
        rolId: e.rolId,
        requiereComentario: e.requiereComentario,
        camposRequeridos: e.camposRequeridos as string[],
        esAdicional: e.esAdicional,
      })),
      umbrales,
    };
  }

  async flujoPorId(id: string): Promise<FlujoConfig | null> {
    const [v] = await this.db.select(columnasVersion).from(flujo).where(eq(flujo.id, id));
    return v ? this.completar(v) : null;
  }

  async vigente(tipoId: string): Promise<FlujoConfig | null> {
    const [v] = await this.db
      .select(columnasVersion)
      .from(flujo)
      .where(and(eq(flujo.tipoDocumentoId, tipoId), eq(flujo.vigente, true)));
    return v ? this.completar(v) : null;
  }

  async ultimaVersionTx(tx: Transaccion, tipoId: string): Promise<number> {
    const ex = ejecutorDe(tx);
    // Serializa las publicaciones del mismo tipo: la segunda espera y toma la versión siguiente.
    await ex
      .select({ id: tipoDocumento.id })
      .from(tipoDocumento)
      .where(eq(tipoDocumento.id, tipoId))
      .for('update');
    const [u] = await ex
      .select({ version: flujo.version })
      .from(flujo)
      .where(eq(flujo.tipoDocumentoId, tipoId))
      .orderBy(desc(flujo.version))
      .limit(1);
    return u?.version ?? 0;
  }

  async retirarVigenteTx(tx: Transaccion, tipoId: string): Promise<void> {
    await ejecutorDe(tx)
      .update(flujo)
      .set({ vigente: false })
      .where(and(eq(flujo.tipoDocumentoId, tipoId), eq(flujo.vigente, true)));
  }

  async crearTx(tx: Transaccion, f: FlujoConfig, actorId: string): Promise<void> {
    const ex = ejecutorDe(tx);
    await ex.insert(flujo).values({
      id: f.id,
      tipoDocumentoId: f.tipoDocumentoId,
      version: f.version,
      vigente: true,
      creadoEn: f.creadoEn,
      creadoPor: actorId,
      actualizadoPor: actorId,
    });
    await ex.insert(etapa).values(f.etapas.map((e) => ({ ...e, flujoId: f.id })));
    if (f.umbrales.length) {
      await ex.insert(umbralMonto).values(f.umbrales.map((u) => ({ ...u, flujoId: f.id })));
    }
  }

  async oficinasPorId(ids: string[]): Promise<AreaRef[]> {
    if (!ids.length) return [];
    return this.db
      .select({ id: area.id, codigo: area.codigo, nombre: area.nombre, activo: area.activo })
      .from(area)
      .where(inArray(area.id, [...new Set(ids)]));
  }

  async rolesPorId(ids: string[]): Promise<RolRef[]> {
    if (!ids.length) return [];
    return this.db
      .select({ id: rol.id, codigo: rol.codigo, nombre: rol.nombre })
      .from(rol)
      .where(inArray(rol.id, [...new Set(ids)]));
  }

  async contarUsuariosActivos(areaId: string, rolId: string): Promise<number> {
    const [f] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(usuario)
      .innerJoin(usuarioRol, eq(usuarioRol.usuarioId, usuario.id))
      .where(
        and(eq(usuario.areaId, areaId), eq(usuario.activo, true), eq(usuarioRol.rolId, rolId)),
      );
    return f?.n ?? 0;
  }

  async tiposQueUsanOficina(areaId: string): Promise<string[]> {
    const filas = await this.db
      .selectDistinct({ codigo: tipoDocumento.codigo })
      .from(etapa)
      .innerJoin(flujo, eq(flujo.id, etapa.flujoId))
      .innerJoin(tipoDocumento, eq(tipoDocumento.id, flujo.tipoDocumentoId))
      .where(and(eq(etapa.areaId, areaId), eq(flujo.vigente, true)));
    return filas.map((f) => f.codigo);
  }
}
