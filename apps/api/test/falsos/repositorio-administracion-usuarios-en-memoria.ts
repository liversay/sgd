import type { Transaccion } from '../../src/aplicacion/bitacora/puertos.js';
import type {
  ContextoDeUsuario,
  Credenciales,
  CuentaNueva,
  FiltroUsuarios,
  RepositorioAdministracionUsuarios,
  UsuarioFila,
} from '../../src/aplicacion/usuarios/puertos.js';
import type { RepositorioSeguridadEnMemoria } from './repositorio-seguridad-en-memoria.js';

/** Usuarios en memoria. Comparte la lista con el repositorio de seguridad, que decide quién administra. */
export class RepositorioAdministracionUsuariosEnMemoria implements RepositorioAdministracionUsuarios {
  filas: (Omit<UsuarioFila, 'rolIds'> & { hash: string })[] = [];
  areasActivas = new Set<string>();
  jefes = new Set<string>();
  sesiones: { usuarioId: string; sesionId: string }[] = [];

  constructor(private readonly seguridad: RepositorioSeguridadEnMemoria) {}

  private vista(id: string): UsuarioFila | null {
    const f = this.filas.find((x) => x.id === id);
    if (!f) return null;
    return {
      id: f.id,
      correo: f.correo,
      nombreCompleto: f.nombreCompleto,
      cargo: f.cargo,
      areaId: f.areaId,
      activo: f.activo,
      debeCambiarContrasena: f.debeCambiarContrasena,
      intentosFallidos: f.intentosFallidos,
      bloqueadoHasta: f.bloqueadoHasta && new Date(f.bloqueadoHasta),
      rolIds: this.seguridad.asignacionesGuardadas
        .filter((a) => a.usuarioId === id && a.activo)
        .map((a) => a.rolId),
    };
  }

  async listar(filtro: FiltroUsuarios, ahora: Date) {
    return this.filas
      .map((f) => this.vista(f.id)!)
      .filter((u) => !filtro.areaId || u.areaId === filtro.areaId)
      .filter((u) => filtro.activo === undefined || u.activo === filtro.activo)
      .filter((u) => !filtro.rolId || u.rolIds.includes(filtro.rolId))
      .filter(
        (u) =>
          filtro.bloqueado === undefined ||
          Boolean(u.bloqueadoHasta && u.bloqueadoHasta > ahora) === filtro.bloqueado,
      )
      .filter((u) => !filtro.q || u.nombreCompleto.toLowerCase().includes(filtro.q.toLowerCase()));
  }
  async porId(id: string) {
    return this.vista(id);
  }
  async porIdTx(_tx: Transaccion, id: string) {
    return this.vista(id);
  }
  async correoExiste(_tx: Transaccion, correo: string) {
    return this.filas.some((f) => f.correo === correo);
  }
  async areaActivaExiste(_tx: Transaccion, areaId: string) {
    return this.areasActivas.has(areaId);
  }
  async esJefeDeAreaActiva(_tx: Transaccion, id: string) {
    return this.jefes.has(id);
  }
  async crearCuenta(_tx: Transaccion, c: CuentaNueva) {
    this.filas.push({
      id: c.id,
      correo: c.correo,
      nombreCompleto: c.nombreCompleto,
      cargo: c.cargo,
      areaId: c.areaId,
      activo: true,
      debeCambiarContrasena: true,
      intentosFallidos: 0,
      bloqueadoHasta: null,
      hash: c.hashContrasena,
    });
    this.seguridad.usuarios.push({ id: c.id, nombreCompleto: c.nombreCompleto, activo: true });
  }
  async actualizarPerfil(
    _tx: Transaccion,
    id: string,
    cambios: {
      nombreCompleto?: string;
      cargo?: string | null;
      areaId?: string | null;
      activo?: boolean;
    },
  ) {
    Object.assign(
      this.filas.find((f) => f.id === id)!,
      cambios,
    );
    Object.assign(
      this.seguridad.usuarios.find((u) => u.id === id)!,
      {
        ...(cambios.activo !== undefined && { activo: cambios.activo }),
        ...(cambios.nombreCompleto && { nombreCompleto: cambios.nombreCompleto }),
      },
    );
  }
  async desbloquear(_tx: Transaccion, id: string) {
    Object.assign(
      this.filas.find((f) => f.id === id)!,
      { intentosFallidos: 0, bloqueadoHasta: null },
    );
  }
  async hashDeContrasena(_tx: Transaccion, id: string) {
    return this.filas.find((f) => f.id === id)?.hash ?? null;
  }
  async fijarContrasena(_tx: Transaccion, id: string, hash: string, debeCambiar: boolean) {
    Object.assign(
      this.filas.find((f) => f.id === id)!,
      { hash, debeCambiarContrasena: debeCambiar },
    );
  }
  async revocarSesiones(_tx: Transaccion, id: string, exceptoSesionId?: string) {
    this.sesiones = this.sesiones.filter(
      (s) => s.usuarioId !== id || s.sesionId === exceptoSesionId,
    );
  }
  async contextoDe(): Promise<ContextoDeUsuario> {
    return { area: null, esJefeDe: [] };
  }
}

/** Contraseñas "cifradas" por prefijo: suficiente para comprobar quién llama a quién. */
export const credencialesFalsas: Credenciales = {
  temporal: async () => ({ contrasena: 'Temporal-Aleatoria-1', hash: 'hash:Temporal-Aleatoria-1' }),
  hashear: async (c) => `hash:${c}`,
  verificar: async (hash, c) => hash === `hash:${c}`,
};
