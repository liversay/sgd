import type { AlcanceOficina, PermisoEntrada } from '@sgd/shared';
import type { Transaccion } from '../../src/aplicacion/bitacora/puertos.js';
import type {
  AsignacionFila,
  RepositorioSeguridad,
  RolFila,
  UsuarioListado,
} from '../../src/aplicacion/seguridad/puertos.js';
import type { PermisoGuardado } from '../../src/dominio/seguridad/diferencias-permisos.js';

type Asignacion = { usuarioId: string; rolId: string; activo: boolean };
type Usuario = { id: string; nombreCompleto: string; activo: boolean };

/**
 * Repositorio de seguridad en memoria: sin transacciones reales ni candado. Devuelve copias, como
 * una base de datos: quien lee no ve cambios posteriores en lo que ya leyó.
 */
export class RepositorioSeguridadEnMemoria implements RepositorioSeguridad {
  roles: RolFila[] = [];
  permisos: (PermisoGuardado & { rolId: string })[] = [];
  asignacionesGuardadas: Asignacion[] = [];
  usuarios: Usuario[] = [];
  candados = 0;

  async tomarCandado() {
    this.candados += 1;
  }
  async listarRoles() {
    return [...this.roles];
  }
  async permisosDeRol(rolId: string, incluirInactivos: boolean) {
    if (!this.roles.some((r) => r.id === rolId)) return null;
    return this.permisos
      .filter((p) => p.rolId === rolId && (incluirInactivos || p.activo))
      .map((p) => ({ ...p }));
  }
  async listarUsuarios(): Promise<UsuarioListado[]> {
    return this.usuarios.map((u) => ({
      ...u,
      cargo: null,
      rolIds: this.asignacionesGuardadas
        .filter((a) => a.usuarioId === u.id && a.activo)
        .map((a) => a.rolId),
    }));
  }
  async rolPorId(_tx: Transaccion, id: string) {
    const rol = this.roles.find((r) => r.id === id);
    return rol ? { ...rol } : null;
  }
  async rolesPorIds(_tx: Transaccion, ids: string[]) {
    return this.roles.filter((r) => ids.includes(r.id)).map((r) => ({ ...r }));
  }
  async existeCodigoDeRol(_tx: Transaccion, codigo: string) {
    return this.roles.some((r) => r.codigo === codigo);
  }
  async crearRol(_tx: Transaccion, rol: RolFila) {
    this.roles.push({ ...rol });
  }
  async actualizarRol(
    _tx: Transaccion,
    id: string,
    cambios: { nombre?: string; activo?: boolean },
  ) {
    Object.assign(
      this.roles.find((r) => r.id === id)!,
      cambios,
    );
  }
  tiposExistentes = new Set<string>();
  async tipoDocumentoExiste(_tx: Transaccion, id: string) {
    return this.tiposExistentes.has(id);
  }
  async permisosGuardados(_tx: Transaccion, rolId: string) {
    return this.permisos.filter((p) => p.rolId === rolId).map((p) => ({ ...p }));
  }
  async insertarPermiso(_tx: Transaccion, id: string, rolId: string, p: PermisoEntrada) {
    this.permisos.push({
      id,
      rolId,
      modulo: p.modulo,
      accion: p.accion,
      categoria: p.categoria ?? null,
      tipoDocumentoId: p.tipoDocumentoId ?? null,
      alcanceOficina: p.alcanceOficina,
      activo: true,
    });
  }
  async cambiarPermiso(
    _tx: Transaccion,
    id: string,
    cambios: { activo?: boolean; alcanceOficina?: AlcanceOficina },
  ) {
    Object.assign(
      this.permisos.find((p) => p.id === id)!,
      cambios,
    );
  }
  async usuarioExiste(_tx: Transaccion, usuarioId: string) {
    return this.usuarios.some((u) => u.id === usuarioId);
  }
  async asignaciones(_tx: Transaccion, usuarioId: string): Promise<AsignacionFila[]> {
    return this.asignacionesGuardadas
      .filter((a) => a.usuarioId === usuarioId)
      .map((a) => ({
        rolId: a.rolId,
        codigo: this.roles.find((r) => r.id === a.rolId)!.codigo,
        activo: a.activo,
      }));
  }
  async insertarAsignacion(_tx: Transaccion, usuarioId: string, rolId: string) {
    this.asignacionesGuardadas.push({ usuarioId, rolId, activo: true });
  }
  async cambiarAsignacion(_tx: Transaccion, usuarioId: string, rolId: string, activo: boolean) {
    const a = this.asignacionesGuardadas.find(
      (x) => x.usuarioId === usuarioId && x.rolId === rolId,
    )!;
    a.activo = activo;
  }
  async contarAdministradores() {
    return this.usuarios.filter(
      (u) =>
        u.activo &&
        this.asignacionesGuardadas.some(
          (a) =>
            a.usuarioId === u.id &&
            a.activo &&
            this.roles.find((r) => r.id === a.rolId)?.activo &&
            this.permisos.some(
              (p) =>
                p.rolId === a.rolId &&
                p.activo &&
                p.modulo === 'SEGURIDAD' &&
                p.accion === 'CONFIGURAR' &&
                !p.categoria &&
                !p.tipoDocumentoId &&
                p.alcanceOficina === 'TODAS',
            ),
        ),
    ).length;
  }
}
