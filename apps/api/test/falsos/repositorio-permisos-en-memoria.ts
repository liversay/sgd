import type {
  AccesoDeUsuario,
  RepositorioPermisos,
} from '../../src/aplicacion/seguridad/puertos.js';

export class RepositorioPermisosEnMemoria implements RepositorioPermisos {
  constructor(private readonly porUsuario: Record<string, AccesoDeUsuario> = {}) {}

  async efectivosDe(usuarioId: string): Promise<AccesoDeUsuario> {
    return this.porUsuario[usuarioId] ?? { roles: [], permisos: [] };
  }
}
