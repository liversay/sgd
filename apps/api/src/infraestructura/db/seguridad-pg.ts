import { and, asc, countDistinct, eq, inArray, sql } from 'drizzle-orm';
import type { AlcanceOficina, PermisoEntrada } from '@sgd/shared';
import type { Transaccion } from '../../aplicacion/bitacora/puertos.js';
import type {
  AsignacionFila,
  RepositorioSeguridad,
  RolFila,
  UsuarioListado,
} from '../../aplicacion/seguridad/puertos.js';
import type { PermisoGuardado } from '../../dominio/seguridad/diferencias-permisos.js';
import type { Conexion } from './conexion.js';
import { permiso, rol, tipoDocumento, usuario, usuarioRol } from './esquema.js';
import { ejecutorDe, type Ejecutor } from './unidad-de-trabajo.js';

/** Clave del `pg_advisory_xact_lock` de las mutaciones de seguridad (la de la bitácora es …071). */
export const CANDADO_SEGURIDAD = 7_200_700_072;

const columnasPermiso = {
  id: permiso.id,
  modulo: permiso.modulo,
  accion: permiso.accion,
  categoria: permiso.categoria,
  tipoDocumentoId: permiso.tipoDocumentoId,
  alcanceOficina: permiso.alcanceOficina,
  activo: permiso.activo,
};
const columnasRol = { id: rol.id, codigo: rol.codigo, nombre: rol.nombre, activo: rol.activo };

export class RepositorioSeguridadPg implements RepositorioSeguridad {
  constructor(private readonly db: Conexion) {}

  async tomarCandado(tx: Transaccion): Promise<void> {
    await ejecutorDe(tx).execute(sql`SELECT pg_advisory_xact_lock(${CANDADO_SEGURIDAD})`);
  }

  listarRoles() {
    // Con la versión (docs/05 §1): cubre el nombre, el estado y los permisos del rol.
    return this.db
      .select({ ...columnasRol, actualizadoEn: rol.actualizadoEn })
      .from(rol)
      .orderBy(asc(rol.codigo));
  }

  async permisosDeRol(rolId: string, incluirInactivos: boolean): Promise<PermisoGuardado[] | null> {
    const [existe] = await this.db.select({ id: rol.id }).from(rol).where(eq(rol.id, rolId));
    if (!existe) return null;
    return this.db
      .select(columnasPermiso)
      .from(permiso)
      .where(
        incluirInactivos
          ? eq(permiso.rolId, rolId)
          : and(eq(permiso.rolId, rolId), eq(permiso.activo, true)),
      )
      .orderBy(asc(permiso.modulo), asc(permiso.accion));
  }

  async listarUsuarios(): Promise<UsuarioListado[]> {
    const filas = await this.db
      .select({
        id: usuario.id,
        nombreCompleto: usuario.nombreCompleto,
        cargo: usuario.cargo,
        activo: usuario.activo,
        rolId: usuarioRol.rolId,
      })
      .from(usuario)
      .leftJoin(usuarioRol, and(eq(usuarioRol.usuarioId, usuario.id), eq(usuarioRol.activo, true)))
      .orderBy(asc(usuario.nombreCompleto), asc(usuario.id));
    const porId = new Map<string, UsuarioListado>();
    for (const { rolId, ...u } of filas) {
      const item = porId.get(u.id) ?? { ...u, rolIds: [] };
      if (rolId) item.rolIds.push(rolId);
      porId.set(u.id, item);
    }
    return [...porId.values()];
  }

  async rolPorId(tx: Transaccion, id: string): Promise<RolFila | null> {
    const [fila] = await ejecutorDe(tx).select(columnasRol).from(rol).where(eq(rol.id, id));
    return fila ?? null;
  }

  rolesPorIds(tx: Transaccion, ids: string[]): Promise<RolFila[]> {
    if (!ids.length) return Promise.resolve([]);
    return ejecutorDe(tx).select(columnasRol).from(rol).where(inArray(rol.id, ids));
  }

  async existeCodigoDeRol(tx: Transaccion, codigo: string): Promise<boolean> {
    const [fila] = await ejecutorDe(tx)
      .select({ id: rol.id })
      .from(rol)
      .where(eq(rol.codigo, codigo));
    return Boolean(fila);
  }

  async crearRol(tx: Transaccion, r: RolFila, actorId: string): Promise<void> {
    await ejecutorDe(tx)
      .insert(rol)
      .values({ ...r, creadoPor: actorId, actualizadoPor: actorId });
  }

  async actualizarRol(
    tx: Transaccion,
    id: string,
    cambios: { nombre?: string; activo?: boolean },
    actorId: string,
  ): Promise<void> {
    await ejecutorDe(tx)
      .update(rol)
      .set({ ...cambios, actualizadoPor: actorId })
      .where(eq(rol.id, id));
  }

  permisosGuardados(tx: Transaccion, rolId: string): Promise<PermisoGuardado[]> {
    return ejecutorDe(tx).select(columnasPermiso).from(permiso).where(eq(permiso.rolId, rolId));
  }

  async insertarPermiso(
    tx: Transaccion,
    id: string,
    rolId: string,
    p: PermisoEntrada,
    actorId: string,
  ): Promise<void> {
    await ejecutorDe(tx)
      .insert(permiso)
      .values({
        id,
        rolId,
        modulo: p.modulo,
        accion: p.accion,
        categoria: p.categoria ?? null,
        tipoDocumentoId: p.tipoDocumentoId ?? null,
        alcanceOficina: p.alcanceOficina,
        creadoPor: actorId,
        actualizadoPor: actorId,
      });
  }

  async tipoDocumentoExiste(tx: Transaccion, id: string): Promise<boolean> {
    const [f] = await ejecutorDe(tx)
      .select({ id: tipoDocumento.id })
      .from(tipoDocumento)
      .where(eq(tipoDocumento.id, id));
    return Boolean(f);
  }

  async cambiarPermiso(
    tx: Transaccion,
    id: string,
    cambios: { activo?: boolean; alcanceOficina?: AlcanceOficina },
    actorId: string,
  ): Promise<void> {
    await ejecutorDe(tx)
      .update(permiso)
      .set({ ...cambios, actualizadoPor: actorId })
      .where(eq(permiso.id, id));
  }

  async usuarioExiste(tx: Transaccion, usuarioId: string): Promise<boolean> {
    const [fila] = await ejecutorDe(tx)
      .select({ id: usuario.id })
      .from(usuario)
      .where(eq(usuario.id, usuarioId));
    return Boolean(fila);
  }

  asignaciones(tx: Transaccion, usuarioId: string): Promise<AsignacionFila[]> {
    return ejecutorDe(tx)
      .select({ rolId: usuarioRol.rolId, codigo: rol.codigo, activo: usuarioRol.activo })
      .from(usuarioRol)
      .innerJoin(rol, eq(rol.id, usuarioRol.rolId))
      .where(eq(usuarioRol.usuarioId, usuarioId));
  }

  async insertarAsignacion(
    tx: Transaccion,
    usuarioId: string,
    rolId: string,
    actorId: string,
  ): Promise<void> {
    await ejecutorDe(tx)
      .insert(usuarioRol)
      .values({ usuarioId, rolId, creadoPor: actorId, actualizadoPor: actorId });
  }

  async cambiarAsignacion(
    tx: Transaccion,
    usuarioId: string,
    rolId: string,
    activo: boolean,
    actorId: string,
  ): Promise<void> {
    await ejecutorDe(tx)
      .update(usuarioRol)
      .set({ activo, actualizadoPor: actorId })
      .where(and(eq(usuarioRol.usuarioId, usuarioId), eq(usuarioRol.rolId, rolId)));
  }

  contarAdministradores(tx: Transaccion): Promise<number> {
    return contarAdministradoresEn(ejecutorDe(tx));
  }
}

/** Usuarios activos con `SEGURIDAD · CONFIGURAR`, alcance *todos* y `TODAS` (docs/06 §8.8). */
export async function contarAdministradoresEn(db: Ejecutor): Promise<number> {
  const [fila] = await db
    .select({ n: countDistinct(usuario.id) })
    .from(usuario)
    .innerJoin(usuarioRol, and(eq(usuarioRol.usuarioId, usuario.id), eq(usuarioRol.activo, true)))
    .innerJoin(rol, and(eq(rol.id, usuarioRol.rolId), eq(rol.activo, true)))
    .innerJoin(
      permiso,
      and(
        eq(permiso.rolId, rol.id),
        eq(permiso.activo, true),
        eq(permiso.modulo, 'SEGURIDAD'),
        eq(permiso.accion, 'CONFIGURAR'),
        sql`${permiso.categoria} IS NULL`,
        sql`${permiso.tipoDocumentoId} IS NULL`,
        eq(permiso.alcanceOficina, 'TODAS'),
      ),
    )
    .where(eq(usuario.activo, true));
  return Number(fila?.n ?? 0);
}
