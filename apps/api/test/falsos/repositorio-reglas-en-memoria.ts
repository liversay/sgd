import type { Transaccion } from '../../src/aplicacion/bitacora/puertos.js';
import type { ReglaFila, RepositorioReglas } from '../../src/aplicacion/extraccion/puertos.js';

export class RepositorioReglasEnMemoria implements RepositorioReglas {
  reglas: ReglaFila[] = [];

  async listar(tipoId: string, incluirInactivas: boolean) {
    return this.reglas
      .filter((r) => r.tipoDocumentoId === tipoId && (incluirInactivas || r.activo))
      .map((r) => ({ ...r }));
  }
  async porId(tipoId: string, reglaId: string) {
    const r = this.reglas.find((x) => x.id === reglaId && x.tipoDocumentoId === tipoId);
    return r ? { ...r } : null;
  }
  async porIdTx(_tx: Transaccion, tipoId: string, reglaId: string) {
    return this.porId(tipoId, reglaId);
  }
  async existeCampoTx(_tx: Transaccion, tipoId: string, campo: string) {
    return this.reglas.some((r) => r.tipoDocumentoId === tipoId && r.campo === campo);
  }
  async crear(_tx: Transaccion, regla: ReglaFila) {
    this.reglas.push({ ...regla });
  }
  async actualizar(_tx: Transaccion, id: string, cambios: Partial<ReglaFila>) {
    Object.assign(
      this.reglas.find((r) => r.id === id)!,
      cambios,
    );
  }
}
