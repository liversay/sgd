import type { Transaccion } from '../../src/aplicacion/bitacora/puertos.js';
import type {
  CampoFila,
  FiltroTipos,
  RepositorioTipos,
  SubtipoFila,
  TipoFila,
} from '../../src/aplicacion/tipos/puertos.js';

/** Tipos, subtipos y campos en memoria; devuelve copias, como una base de datos. */
export class RepositorioTiposEnMemoria implements RepositorioTipos {
  tipos: TipoFila[] = [];
  subtipos: SubtipoFila[] = [];
  campos: CampoFila[] = [];

  async listarTipos(f: FiltroTipos) {
    return this.tipos
      .filter((t) => (f.categoria ? t.categoria === f.categoria : true))
      .filter((t) => (f.claseValor ? t.claseValor === f.claseValor : true))
      .filter((t) => (f.activo === undefined ? true : t.activo === f.activo))
      .filter((t) =>
        f.q ? `${t.nombre} ${t.codigo}`.toLowerCase().includes(f.q.toLowerCase()) : true,
      )
      .map((t) => ({ ...t }));
  }
  async tipoPorId(id: string) {
    const t = this.tipos.find((x) => x.id === id);
    return t ? { ...t } : null;
  }
  async tipoTx(_tx: Transaccion, id: string) {
    return this.tipoPorId(id);
  }
  async existeCodigoDeTipo(_tx: Transaccion, codigo: string) {
    return this.tipos.some((t) => t.codigo === codigo);
  }
  async crearTipo(_tx: Transaccion, t: TipoFila) {
    this.tipos.push({ ...t });
  }
  async actualizarTipo(_tx: Transaccion, id: string, cambios: Partial<TipoFila>) {
    Object.assign(
      this.tipos.find((t) => t.id === id)!,
      cambios,
    );
  }

  async listarSubtipos(tipoId: string) {
    return this.subtipos.filter((s) => s.tipoDocumentoId === tipoId).map((s) => ({ ...s }));
  }
  async subtipoTx(_tx: Transaccion, tipoId: string, subtipoId: string) {
    const s = this.subtipos.find((x) => x.id === subtipoId && x.tipoDocumentoId === tipoId);
    return s ? { ...s } : null;
  }
  async existeCodigoDeSubtipo(_tx: Transaccion, tipoId: string, codigo: string) {
    return this.subtipos.some((s) => s.tipoDocumentoId === tipoId && s.codigo === codigo);
  }
  async crearSubtipo(_tx: Transaccion, s: SubtipoFila) {
    this.subtipos.push({ ...s });
  }
  async actualizarSubtipo(_tx: Transaccion, id: string, cambios: Partial<SubtipoFila>) {
    Object.assign(
      this.subtipos.find((s) => s.id === id)!,
      cambios,
    );
  }

  private delTipo(tipoId: string) {
    return this.campos
      .filter((c) => c.tipoDocumentoId === tipoId)
      .sort((a, b) => a.orden - b.orden)
      .map((c) => ({ ...c }));
  }
  async listarCampos(tipoId: string, incluirInactivos: boolean) {
    return this.delTipo(tipoId).filter((c) => incluirInactivos || c.activo);
  }
  async camposTx(_tx: Transaccion, tipoId: string) {
    return this.delTipo(tipoId);
  }
  async crearCampo(_tx: Transaccion, c: CampoFila) {
    this.campos.push({ ...c });
  }
  async actualizarCampo(_tx: Transaccion, id: string, cambios: Partial<CampoFila>) {
    Object.assign(
      this.campos.find((c) => c.id === id)!,
      cambios,
    );
  }
}
