import type { ConVersion } from '../../aplicacion/concurrencia.js';
import { and, asc, eq, gt, ilike, isNull, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import type { Transaccion } from '../../aplicacion/bitacora/puertos.js';
import type {
  ContextoDeUsuario,
  CuentaNueva,
  FiltroUsuarios,
  RepositorioAdministracionUsuarios,
  UsuarioFila,
} from '../../aplicacion/usuarios/puertos.js';
import type { Conexion } from './conexion.js';
import { account, area, session, user, usuario, usuarioRol } from './esquema.js';
import { ejecutorDe } from './unidad-de-trabajo.js';

const columnas = {
  id: usuario.id,
  correo: user.email,
  nombreCompleto: usuario.nombreCompleto,
  cargo: usuario.cargo,
  areaId: usuario.areaId,
  activo: usuario.activo,
  debeCambiarContrasena: usuario.debeCambiarContrasena,
  intentosFallidos: usuario.intentosFallidos,
  bloqueadoHasta: usuario.bloqueadoHasta,
};

// Las lecturas fuera de transacción llevan la versión (docs/05 §1).
const conVersion = { ...columnas, actualizadoEn: usuario.actualizadoEn };

/** Escapa `%`, `_` y `\` para que `q` se busque como texto literal. */
const literal = (q: string) => q.replace(/[\\%_]/g, (c) => `\\${c}`);

export class RepositorioAdministracionUsuariosPg implements RepositorioAdministracionUsuarios {
  constructor(private readonly db: Conexion) {}

  async listar(filtro: FiltroUsuarios, ahora: Date): Promise<ConVersion<UsuarioFila>[]> {
    const condiciones: SQL[] = [];
    if (filtro.areaId) condiciones.push(eq(usuario.areaId, filtro.areaId));
    if (filtro.activo !== undefined) condiciones.push(eq(usuario.activo, filtro.activo));
    if (filtro.rolId) {
      condiciones.push(
        sql`EXISTS (SELECT 1 FROM usuario_rol ur WHERE ur.usuario_id = ${usuario.id}
              AND ur.rol_id = ${filtro.rolId} AND ur.activo)`,
      );
    }
    if (filtro.bloqueado !== undefined) {
      const vigente = and(gt(usuario.bloqueadoHasta, ahora))!;
      condiciones.push(
        filtro.bloqueado
          ? vigente
          : or(isNull(usuario.bloqueadoHasta), lte(usuario.bloqueadoHasta, ahora))!,
      );
    }
    if (filtro.q) {
      const patron = `%${literal(filtro.q)}%`;
      condiciones.push(or(ilike(usuario.nombreCompleto, patron), ilike(user.email, patron))!);
    }
    const filas = await this.db
      .select({ ...conVersion, rolId: usuarioRol.rolId })
      .from(usuario)
      .innerJoin(user, eq(user.id, usuario.id))
      .leftJoin(usuarioRol, and(eq(usuarioRol.usuarioId, usuario.id), eq(usuarioRol.activo, true)))
      .where(and(...condiciones))
      .orderBy(asc(usuario.nombreCompleto), asc(usuario.id));
    const porId = new Map<string, ConVersion<UsuarioFila>>();
    for (const { rolId, ...u } of filas) {
      const item = porId.get(u.id) ?? { ...u, rolIds: [] };
      if (rolId) item.rolIds.push(rolId);
      porId.set(u.id, item);
    }
    return [...porId.values()];
  }

  private async leer(
    ejecutor: Conexion | ReturnType<typeof ejecutorDe>,
    id: string,
  ): Promise<ConVersion<UsuarioFila> | null> {
    // Dentro de una transacción no hace falta la versión: la comprueba `Versiones`.
    const [fila] = await ejecutor
      .select(ejecutor === this.db ? conVersion : columnas)
      .from(usuario)
      .innerJoin(user, eq(user.id, usuario.id))
      .where(eq(usuario.id, id));
    if (!fila) return null;
    const roles = await ejecutor
      .select({ rolId: usuarioRol.rolId })
      .from(usuarioRol)
      .where(and(eq(usuarioRol.usuarioId, id), eq(usuarioRol.activo, true)));
    return { ...fila, rolIds: roles.map((r) => r.rolId) };
  }

  porId(id: string): Promise<UsuarioFila | null> {
    return this.leer(this.db, id);
  }
  porIdTx(tx: Transaccion, id: string): Promise<UsuarioFila | null> {
    return this.leer(ejecutorDe(tx), id);
  }

  async correoExiste(tx: Transaccion, correo: string): Promise<boolean> {
    const [f] = await ejecutorDe(tx)
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, correo));
    return Boolean(f);
  }

  async areaActivaExiste(tx: Transaccion, areaId: string): Promise<boolean> {
    const [f] = await ejecutorDe(tx)
      .select({ id: area.id })
      .from(area)
      .where(and(eq(area.id, areaId), eq(area.activo, true)));
    return Boolean(f);
  }

  async esJefeDeAreaActiva(tx: Transaccion, usuarioId: string): Promise<boolean> {
    const [f] = await ejecutorDe(tx)
      .select({ id: area.id })
      .from(area)
      .where(and(eq(area.jefeUsuarioId, usuarioId), eq(area.activo, true)))
      .limit(1);
    return Boolean(f);
  }

  async crearCuenta(tx: Transaccion, c: CuentaNueva, actorId: string): Promise<void> {
    const e = ejecutorDe(tx);
    await e.insert(user).values({ id: c.id, name: c.nombreCompleto, email: c.correo });
    await e.insert(account).values({
      id: c.cuentaId,
      userId: c.id,
      providerId: 'credential',
      accountId: c.id,
      password: c.hashContrasena,
    });
    await e.insert(usuario).values({
      id: c.id,
      nombreCompleto: c.nombreCompleto,
      cargo: c.cargo,
      areaId: c.areaId,
      debeCambiarContrasena: true,
      creadoPor: actorId,
      actualizadoPor: actorId,
    });
  }

  async actualizarPerfil(
    tx: Transaccion,
    id: string,
    cambios: {
      nombreCompleto?: string;
      cargo?: string | null;
      areaId?: string | null;
      activo?: boolean;
    },
    actorId: string,
  ): Promise<void> {
    const e = ejecutorDe(tx);
    await e
      .update(usuario)
      .set({ ...cambios, actualizadoPor: actorId })
      .where(eq(usuario.id, id));
    if (cambios.nombreCompleto)
      await e.update(user).set({ name: cambios.nombreCompleto }).where(eq(user.id, id));
  }

  async desbloquear(tx: Transaccion, id: string, actorId: string): Promise<void> {
    await ejecutorDe(tx)
      .update(usuario)
      .set({ intentosFallidos: 0, bloqueadoHasta: null, actualizadoPor: actorId })
      .where(eq(usuario.id, id));
  }

  async hashDeContrasena(tx: Transaccion, id: string): Promise<string | null> {
    const [f] = await ejecutorDe(tx)
      .select({ password: account.password })
      .from(account)
      .where(and(eq(account.userId, id), eq(account.providerId, 'credential')));
    return f?.password ?? null;
  }

  async fijarContrasena(
    tx: Transaccion,
    id: string,
    hash: string,
    debeCambiar: boolean,
    actorId: string,
  ): Promise<void> {
    const e = ejecutorDe(tx);
    await e
      .update(account)
      .set({ password: hash })
      .where(and(eq(account.userId, id), eq(account.providerId, 'credential')));
    await e
      .update(usuario)
      .set({ debeCambiarContrasena: debeCambiar, actualizadoPor: actorId })
      .where(eq(usuario.id, id));
  }

  async revocarSesiones(tx: Transaccion, id: string, exceptoSesionId?: string): Promise<void> {
    await ejecutorDe(tx)
      .delete(session)
      .where(
        and(eq(session.userId, id), exceptoSesionId ? ne(session.id, exceptoSesionId) : undefined),
      );
  }

  async contextoDe(usuarioId: string): Promise<ContextoDeUsuario> {
    const [propia] = await this.db
      .select({ id: area.id, codigo: area.codigo, nombre: area.nombre })
      .from(usuario)
      .innerJoin(area, eq(area.id, usuario.areaId))
      .where(eq(usuario.id, usuarioId));
    const jefaturas = await this.db
      .select({ id: area.id })
      .from(area)
      .where(and(eq(area.jefeUsuarioId, usuarioId), eq(area.activo, true)));
    return { area: propia ?? null, esJefeDe: jefaturas.map((a) => a.id) };
  }
}
