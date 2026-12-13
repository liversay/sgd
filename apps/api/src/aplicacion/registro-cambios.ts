import type { Bitacora, JsonEstructurado, Transaccion } from './bitacora/puertos.js';
import type { Actor } from './seguridad/servicio-seguridad.js';

const json = (fila: object): JsonEstructurado => ({ ...fila }) as JsonEstructurado;

/** Registro en la bitácora de los cambios de un catálogo (BR-63, BR-70), en la misma transacción. */
export function crearRegistroDeCambios(bitacora: Bitacora) {
  const registrar = (
    tx: Transaccion,
    actor: Actor,
    accion: string,
    entidad: string,
    entidadId: string,
    antes: object | null,
    despues: object | null,
  ) =>
    bitacora.registrar(
      tx,
      {
        usuarioId: actor.usuarioId,
        accion,
        entidad,
        entidadId,
        antes: antes && json(antes),
        despues: despues && json(despues),
      },
      actor.contexto,
    );

  /** Un evento por cada aspecto que cambió: activar/desactivar y editar. */
  async function registrarCambio<T extends { id: string; activo: boolean }>(
    tx: Transaccion,
    actor: Actor,
    entidad: string,
    antes: T,
    despues: T,
  ) {
    const { activo: aa, ...restoAntes } = antes;
    const { activo: da, ...restoDespues } = despues;
    if (JSON.stringify(restoAntes) !== JSON.stringify(restoDespues)) {
      await registrar(tx, actor, `${entidad}.editar`, entidad, antes.id, antes, despues);
    }
    if (aa !== da) {
      await registrar(
        tx,
        actor,
        `${entidad}.${da ? 'activar' : 'desactivar'}`,
        entidad,
        antes.id,
        antes,
        despues,
      );
    }
  }

  return { registrar, registrarCambio };
}
