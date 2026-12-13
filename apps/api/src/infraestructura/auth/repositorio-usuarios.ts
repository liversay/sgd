import { and, eq, sql } from 'drizzle-orm';
import type {
  CuentaDeAcceso,
  EstadoCuenta,
  PerfilUsuario,
  RepositorioPerfiles,
  RepositorioUsuarios,
} from '../../aplicacion/autenticacion/puertos.js';
import type { Transaccion } from '../../aplicacion/bitacora/puertos.js';
import type { Conexion } from '../db/conexion.js';
import { user, usuario } from '../db/esquema.js';
import { ejecutorDe } from '../db/unidad-de-trabajo.js';

export class RepositorioUsuariosDrizzle implements RepositorioUsuarios, RepositorioPerfiles {
  constructor(private readonly db: Conexion) {}

  async buscarPorEmail(email: string): Promise<CuentaDeAcceso | null> {
    const [fila] = await this.db
      .select({
        usuarioId: user.id,
        perfilId: usuario.id,
        activo: usuario.activo,
        intentosFallidos: usuario.intentosFallidos,
        bloqueadoHasta: usuario.bloqueadoHasta,
      })
      .from(user)
      .leftJoin(usuario, eq(usuario.id, user.id))
      .where(eq(user.email, email))
      .limit(1);
    if (!fila) return null;
    const { usuarioId, perfilId, activo, intentosFallidos, bloqueadoHasta } = fila;
    if (perfilId === null || activo === null || intentosFallidos === null) {
      return { usuarioId, perfil: null };
    }
    return { usuarioId, perfil: { activo, estado: { intentosFallidos, bloqueadoHasta } } };
  }

  async buscarPorId(usuarioId: string): Promise<PerfilUsuario | null> {
    const [fila] = await this.db
      .select({
        id: usuario.id,
        nombreCompleto: usuario.nombreCompleto,
        cargo: usuario.cargo,
        activo: usuario.activo,
        areaId: usuario.areaId,
        debeCambiarContrasena: usuario.debeCambiarContrasena,
      })
      .from(usuario)
      .where(eq(usuario.id, usuarioId));
    return fila ?? null;
  }

  async leerEstado(tx: Transaccion, usuarioId: string): Promise<EstadoCuenta | null> {
    const [fila] = await ejecutorDe(tx)
      .select({
        intentosFallidos: usuario.intentosFallidos,
        bloqueadoHasta: usuario.bloqueadoHasta,
      })
      .from(usuario)
      .where(eq(usuario.id, usuarioId));
    return fila ?? null;
  }

  /**
   * Una sola sentencia `UPDATE … WHERE <estado anterior> RETURNING`: si otro fallo cambió la fila
   * entre la lectura y la escritura, no actualiza nada y el caso de uso vuelve a leer. Así ningún
   * fallo concurrente se pierde ni el contador pasa del máximo. Dentro de `tx`, la fila queda tomada
   * hasta el COMMIT: un cambio concurrente espera y, al reevaluar la condición, no actualiza nada.
   */
  async guardarEstado(
    tx: Transaccion,
    usuarioId: string,
    anterior: EstadoCuenta,
    nuevo: EstadoCuenta,
  ): Promise<boolean> {
    const filas = await ejecutorDe(tx)
      .update(usuario)
      .set({ intentosFallidos: nuevo.intentosFallidos, bloqueadoHasta: nuevo.bloqueadoHasta })
      .where(
        and(
          eq(usuario.id, usuarioId),
          eq(usuario.intentosFallidos, anterior.intentosFallidos),
          sql`${usuario.bloqueadoHasta} IS NOT DISTINCT FROM ${anterior.bloqueadoHasta?.toISOString() ?? null}::timestamptz`,
        ),
      )
      .returning({ id: usuario.id });
    return filas.length === 1;
  }
}
