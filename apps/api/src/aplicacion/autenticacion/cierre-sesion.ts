import type { Bitacora, ContextoAuditoria, UnidadDeTrabajo } from '../bitacora/puertos.js';

export type DependenciasCierre = { unidadDeTrabajo: UnidadDeTrabajo; bitacora: Bitacora };

/**
 * BR-70: registra `sesion.cerrar` solo si la sesión ya no existe. Se llama después de pedir el
 * cierre con la sesión leída antes: Better Auth responde `200` aunque no haya podido borrarla.
 */
export async function registrarCierreSesion(
  { unidadDeTrabajo, bitacora }: DependenciasCierre,
  contexto: ContextoAuditoria,
  sesion: { id: string; usuarioId: string },
  sigueAbierta: () => Promise<boolean>,
): Promise<void> {
  if (await sigueAbierta()) return;
  await unidadDeTrabajo.ejecutar((tx) =>
    bitacora.registrar(
      tx,
      {
        usuarioId: sesion.usuarioId,
        accion: 'sesion.cerrar',
        entidad: 'session',
        entidadId: sesion.id,
      },
      contexto,
    ),
  );
}
