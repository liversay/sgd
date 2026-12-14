/** Quien actúa: su usuario, su oficina y sus roles activos. */
export type Actuante = { usuarioId: string; areaId: string | null; rolesIds: readonly string[] };
/** La oficina y el rol que atienden una etapa del flujo. */
export type EtapaAtendida = { areaId: string; rolId: string };

/**
 * ¿Le toca actuar sobre la etapa? (BR-35, BR-36). Si el jefe asignó un responsable, solo esa
 * persona; si no, cualquiera de la oficina de la etapa con el rol de la etapa.
 */
export function leCorrespondeLaEtapa(
  responsableUsuarioId: string | null,
  etapa: EtapaAtendida,
  actor: Actuante,
): boolean {
  if (responsableUsuarioId) return responsableUsuarioId === actor.usuarioId;
  return actor.areaId === etapa.areaId && actor.rolesIds.includes(etapa.rolId);
}

/**
 * ¿Tiene a cargo el documento devuelto? (BR-35, BR-41, BR-52). Devuelto a una etapa, como
 * cualquier etapa; devuelto a la oficina de origen, quien puede editar en esa oficina.
 */
export function tieneACargoElDevuelto(
  doc: { responsableUsuarioId: string | null; areaOrigenId: string },
  etapa: EtapaAtendida | null,
  actor: Actuante,
  puedeEditar: boolean,
): boolean {
  if (doc.responsableUsuarioId) return doc.responsableUsuarioId === actor.usuarioId;
  if (!etapa) return puedeEditar && actor.areaId === doc.areaOrigenId;
  return leCorrespondeLaEtapa(null, etapa, actor);
}
