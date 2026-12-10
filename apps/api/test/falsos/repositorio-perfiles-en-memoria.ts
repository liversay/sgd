import type {
  PerfilUsuario,
  RepositorioPerfiles,
} from '../../src/aplicacion/autenticacion/puertos.js';

export class RepositorioPerfilesEnMemoria implements RepositorioPerfiles {
  private readonly perfiles: PerfilUsuario[];

  constructor(...perfiles: PerfilUsuario[]) {
    this.perfiles = perfiles;
  }

  async buscarPorId(usuarioId: string): Promise<PerfilUsuario | null> {
    return this.perfiles.find((perfil) => perfil.id === usuarioId) ?? null;
  }
}
