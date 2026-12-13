import type { Transaccion } from '../../src/aplicacion/bitacora/puertos.js';
import type {
  AreaFila,
  FiltroTerceros,
  RepositorioCatalogos,
  TerceroFila,
} from '../../src/aplicacion/catalogos/puertos.js';

/** Oficinas y terceros en memoria; devuelve copias, como una base de datos. */
export class RepositorioCatalogosEnMemoria implements RepositorioCatalogos {
  areas: AreaFila[] = [];
  terceros: TerceroFila[] = [];
  usuariosActivos = new Set<string>();

  async listarAreas() {
    return this.areas.map((a) => ({ ...a }));
  }
  async detalleDeArea(id: string) {
    const area = this.areas.find((a) => a.id === id);
    return area ? { area: { ...area }, usuarios: [] } : null;
  }
  async listarAreasTx() {
    return this.listarAreas();
  }
  async existeCodigoDeArea(_tx: Transaccion, codigo: string) {
    return this.areas.some((a) => a.codigo === codigo);
  }
  async usuarioActivoExiste(_tx: Transaccion, id: string) {
    return this.usuariosActivos.has(id);
  }
  async crearArea(_tx: Transaccion, area: AreaFila) {
    this.areas.push({ ...area });
  }
  async actualizarArea(_tx: Transaccion, id: string, cambios: Partial<AreaFila>) {
    Object.assign(
      this.areas.find((a) => a.id === id)!,
      cambios,
    );
  }

  async listarTerceros(f: FiltroTerceros) {
    return this.terceros
      .filter((t) => (f.activo === undefined ? true : t.activo === f.activo))
      .filter((t) =>
        f.identificacion ? t.identificacion === f.identificacion.toUpperCase() : true,
      )
      .filter((t) => (f.q ? t.razonSocial.toLowerCase().includes(f.q.toLowerCase()) : true))
      .map((t) => ({ ...t }));
  }
  async terceroPorId(id: string) {
    const t = this.terceros.find((x) => x.id === id);
    return t ? { ...t } : null;
  }
  async terceroTx(_tx: Transaccion, id: string) {
    return this.terceroPorId(id);
  }
  async terceroActivoPorIdentificacion(identificacion: string) {
    const t = this.terceros.find((x) => x.identificacion === identificacion && x.activo);
    return t ? { ...t } : null;
  }
  async existeIdentificacion(_tx: Transaccion, identificacion: string, exceptoId?: string) {
    return this.terceros.some((t) => t.identificacion === identificacion && t.id !== exceptoId);
  }
  async crearTercero(_tx: Transaccion, t: TerceroFila) {
    this.terceros.push({ ...t });
  }
  async actualizarTercero(_tx: Transaccion, id: string, cambios: Partial<TerceroFila>) {
    Object.assign(
      this.terceros.find((t) => t.id === id)!,
      cambios,
    );
  }
}
