import type { CategoriaDocumento } from '@sgd/shared';
import type { PermisosEfectivos } from '../../dominio/seguridad/permisos-efectivos.js';
import { ErrorNoEncontrado } from '../errores.js';
import type { DocumentoDetalle, RepositorioDocumentos } from './puertos.js';
import type { ActorDocumento } from './servicio-documentos.js';

/** Quién ve un documento (BR-62, BR-65) y a quién le toca uno devuelto (BR-35, BR-41). */
export function crearVisibilidad(documentos: RepositorioDocumentos) {
  /** ¿Le toca el documento devuelto al usuario? (BR-35, BR-41, docs/06 §4.3). */
  function aCargo(doc: DocumentoDetalle, actor: ActorDocumento): boolean {
    if (doc.responsableUsuarioId) return doc.responsableUsuarioId === actor.usuarioId;
    if (!doc.etapaActual) return actor.areaId !== null && actor.areaId === doc.areaOrigenId;
    return (
      actor.areaId !== null &&
      actor.areaId === doc.etapaActual.areaId &&
      actor.rolesIds.includes(doc.etapaActual.rolId)
    );
  }

  /** BR-62 y BR-65: el documento que el usuario no puede ver «no existe». */
  async function visible(
    doc: DocumentoDetalle,
    actor: ActorDocumento,
    permisos: PermisosEfectivos,
  ): Promise<boolean> {
    const area = actor.areaId;
    const esDeLaOficina =
      doc.responsableUsuarioId === actor.usuarioId ||
      (area !== null &&
        (doc.areaOrigenId === area ||
          doc.areaActualId === area ||
          (await documentos.pasoPorOficina(doc.id, area))));
    const alcance = {
      clase: 'documento',
      categoria: doc.categoria,
      tipoDocumentoId: doc.tipoDocumentoId,
      esDeLaOficina,
    } as const;
    if (!permisos.permite('SEGUIMIENTO', 'VER', alcance)) return false;
    if (!doc.confidencial) return true;
    return (
      doc.creadoPor === actor.usuarioId ||
      doc.responsableUsuarioId === actor.usuarioId ||
      (doc.etapaActual !== null &&
        area === doc.etapaActual.areaId &&
        actor.rolesIds.includes(doc.etapaActual.rolId)) ||
      permisos.permite('EXPEDIENTES', 'VER_CONFIDENCIAL', alcance) ||
      (await documentos.actuoSobre(doc.id, actor.usuarioId))
    );
  }

  async function visibleOFalla(
    id: string,
    categoria: CategoriaDocumento,
    actor: ActorDocumento,
    permisos: PermisosEfectivos,
  ): Promise<DocumentoDetalle> {
    const doc = await documentos.detalle(id);
    if (!doc || doc.categoria !== categoria || !(await visible(doc, actor, permisos))) {
      throw new ErrorNoEncontrado('El documento no existe.');
    }
    return doc;
  }

  return { aCargo, visible, visibleOFalla };
}
