import type {
  CuentaDeAcceso,
  EstadoCuenta,
  RepositorioUsuarios,
} from '../../src/aplicacion/autenticacion/puertos.js';
import type { Transaccion } from '../../src/aplicacion/bitacora/puertos.js';

type Fila = { usuarioId: string; email: string; perfil: CuentaDeAcceso['perfil'] };

export class RepositorioUsuariosEnMemoria implements RepositorioUsuarios {
  private readonly filas = new Map<string, Fila>();
  /** Cambios ajenos que se aplican justo antes de las próximas comparaciones (carreras simuladas). */
  readonly cambiosConcurrentes: ((estado: EstadoCuenta) => EstadoCuenta)[] = [];

  agregar(fila: Fila): void {
    this.filas.set(fila.usuarioId, structuredClone(fila));
  }

  estado(usuarioId: string): EstadoCuenta | undefined {
    return this.filas.get(usuarioId)?.perfil?.estado;
  }

  buscarPorEmail(email: string): Promise<CuentaDeAcceso | null> {
    const fila = [...this.filas.values()].find((f) => f.email === email);
    const cuenta = fila ? { usuarioId: fila.usuarioId, perfil: fila.perfil } : null;
    return Promise.resolve(structuredClone(cuenta));
  }

  leerEstado(_tx: Transaccion, usuarioId: string): Promise<EstadoCuenta | null> {
    const estado = this.filas.get(usuarioId)?.perfil?.estado;
    return Promise.resolve(estado ? structuredClone(estado) : null);
  }

  guardarEstado(
    _tx: Transaccion,
    usuarioId: string,
    anterior: EstadoCuenta,
    nuevo: EstadoCuenta,
  ): Promise<boolean> {
    const perfil = this.filas.get(usuarioId)?.perfil;
    if (!perfil) return Promise.resolve(false);
    const cambio = this.cambiosConcurrentes.shift();
    if (cambio) perfil.estado = cambio(perfil.estado);
    const igual =
      perfil.estado.intentosFallidos === anterior.intentosFallidos &&
      perfil.estado.bloqueadoHasta?.getTime() === anterior.bloqueadoHasta?.getTime();
    if (!igual) return Promise.resolve(false);
    perfil.estado = structuredClone(nuevo);
    return Promise.resolve(true);
  }
}
