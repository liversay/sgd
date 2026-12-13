import type { Transaccion } from '../bitacora/puertos.js';
import type { RepositorioTramitacion } from './puertos.js';

/**
 * El aviso `ASIGNADO` a los usuarios de la oficina con el rol de la etapa cuando un documento
 * entra en ella al registrarse (BR-32, BR-48).
 */
export function crearAvisoDeEtapa(
  repo: Pick<RepositorioTramitacion, 'usuariosConRolTx' | 'notificarTx'>,
  nuevoId: () => string,
) {
  return async (
    tx: Transaccion,
    datos: { documentoId: string; areaId: string; rolId: string; ahora: Date },
  ): Promise<void> => {
    const usuarios = await repo.usuariosConRolTx(tx, datos.areaId, datos.rolId);
    await repo.notificarTx(
      tx,
      usuarios.map((usuarioId) => ({
        id: nuevoId(),
        usuarioId,
        documentoId: datos.documentoId,
        tipo: 'ASIGNADO' as const,
        creadaEn: datos.ahora,
      })),
    );
  };
}
