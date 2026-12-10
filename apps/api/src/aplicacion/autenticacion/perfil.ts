import type { PerfilUsuario, RepositorioPerfiles } from './puertos.js';

/** BR-61: solo un `user` con perfil `usuario` activo puede usar la API (docs/06 §2.2). */
export async function obtenerPerfilActivo(
  perfiles: RepositorioPerfiles,
  usuarioId: string,
): Promise<PerfilUsuario | null> {
  const perfil = await perfiles.buscarPorId(usuarioId);
  return perfil?.activo ? perfil : null;
}
