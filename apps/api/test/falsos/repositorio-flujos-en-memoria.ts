import type { Transaccion } from '../../src/aplicacion/bitacora/puertos.js';
import type {
  AreaRef,
  FlujoConfig,
  RepositorioFlujos,
  RolRef,
} from '../../src/aplicacion/flujos/puertos.js';

/** Versiones de flujo en memoria; los usuarios por oficina y rol se declaran en la prueba. */
export class RepositorioFlujosEnMemoria implements RepositorioFlujos {
  flujos: FlujoConfig[] = [];
  oficinas: AreaRef[] = [];
  roles: RolRef[] = [];
  /** Cuántos usuarios activos hay por `areaId:rolId`. */
  usuarios = new Map<string, number>();

  async listarVersiones(tipoId: string) {
    return this.flujos
      .filter((f) => f.tipoDocumentoId === tipoId)
      .map((f) => ({
        id: f.id,
        tipoDocumentoId: f.tipoDocumentoId,
        version: f.version,
        vigente: f.vigente,
        creadoEn: f.creadoEn,
        creadoPor: f.creadoPor,
      }))
      .sort((a, b) => b.version - a.version);
  }
  async flujoPorId(id: string) {
    return this.flujos.find((f) => f.id === id) ?? null;
  }
  async vigente(tipoId: string) {
    return this.flujos.find((f) => f.tipoDocumentoId === tipoId && f.vigente) ?? null;
  }
  async ultimaVersionTx(_tx: Transaccion, tipoId: string) {
    return Math.max(
      0,
      ...this.flujos.filter((f) => f.tipoDocumentoId === tipoId).map((f) => f.version),
    );
  }
  async retirarVigenteTx(_tx: Transaccion, tipoId: string) {
    for (const f of this.flujos) if (f.tipoDocumentoId === tipoId) f.vigente = false;
  }
  async crearTx(_tx: Transaccion, flujo: FlujoConfig) {
    this.flujos.push(structuredClone(flujo));
  }
  async oficinasPorId(ids: string[]) {
    return this.oficinas.filter((o) => ids.includes(o.id));
  }
  async rolesPorId(ids: string[]) {
    return this.roles.filter((r) => ids.includes(r.id));
  }
  async contarUsuariosActivos(areaId: string, rolId: string) {
    return this.usuarios.get(`${areaId}:${rolId}`) ?? 0;
  }
  async tiposQueUsanOficina(areaId: string) {
    return this.flujos
      .filter((f) => f.vigente && f.etapas.some((e) => e.areaId === areaId))
      .map((f) => f.tipoDocumentoId.toUpperCase());
  }
}
