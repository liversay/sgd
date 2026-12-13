import type { Transaccion } from '../../src/aplicacion/bitacora/puertos.js';
import type {
  FeriadoFila,
  FiltroFeriados,
  FiltroMotivos,
  MotivoFila,
  ParametroFila,
  RepositorioConfiguracion,
} from '../../src/aplicacion/configuracion/puertos.js';
import { PARAMETROS } from '../../src/dominio/configuracion/parametros.js';

/** Feriados, motivos y parámetros en memoria; devuelve copias, como una base de datos. */
export class RepositorioConfiguracionEnMemoria implements RepositorioConfiguracion {
  feriados: FeriadoFila[] = [];
  motivos: MotivoFila[] = [];
  parametros: ParametroFila[] = PARAMETROS.map((p) => ({
    clave: p.clave,
    valor: p.porDefecto,
    descripcion: p.descripcion,
    actualizadoEn: new Date(0),
    actualizadoPor: null,
  }));

  async listarFeriados(f: FiltroFeriados) {
    return this.feriados
      .filter((x) => (f.anio === undefined ? true : x.fecha.startsWith(`${f.anio}-`)))
      .filter((x) => (f.activo === undefined ? true : x.activo === f.activo))
      .map((x) => ({ ...x }));
  }
  async feriadoPorId(id: string) {
    const f = this.feriados.find((x) => x.id === id);
    return f ? { ...f } : null;
  }
  async feriadoTx(_tx: Transaccion, id: string) {
    return this.feriadoPorId(id);
  }
  async existeFecha(_tx: Transaccion, fecha: string, exceptoId?: string) {
    return this.feriados.some((x) => x.fecha === fecha && x.id !== exceptoId);
  }
  async crearFeriado(_tx: Transaccion, f: FeriadoFila) {
    this.feriados.push({ ...f });
  }
  async actualizarFeriado(_tx: Transaccion, id: string, cambios: Partial<FeriadoFila>) {
    Object.assign(
      this.feriados.find((x) => x.id === id)!,
      cambios,
    );
  }

  async listarMotivos(f: FiltroMotivos) {
    return this.motivos
      .filter((x) => (f.tipo ? x.tipo === f.tipo : true))
      .filter((x) => (f.activo === undefined ? true : x.activo === f.activo))
      .filter((x) => (f.q ? x.descripcion.toLowerCase().includes(f.q.toLowerCase()) : true))
      .map((x) => ({ ...x }));
  }
  async motivoTx(_tx: Transaccion, id: string) {
    const m = this.motivos.find((x) => x.id === id);
    return m ? { ...m } : null;
  }
  async existeMotivo(_tx: Transaccion, tipo: MotivoFila['tipo'], codigo: string) {
    return this.motivos.some((x) => x.tipo === tipo && x.codigo === codigo);
  }
  async crearMotivo(_tx: Transaccion, m: MotivoFila) {
    this.motivos.push({ ...m });
  }
  async actualizarMotivo(_tx: Transaccion, id: string, cambios: Partial<MotivoFila>) {
    Object.assign(
      this.motivos.find((x) => x.id === id)!,
      cambios,
    );
  }

  async listarParametros() {
    return this.parametros.map((p) => ({ ...p }));
  }
  async parametroPorClave(clave: string) {
    const p = this.parametros.find((x) => x.clave === clave);
    return p ? { ...p } : null;
  }
  async parametroTx(_tx: Transaccion, clave: string) {
    return this.parametroPorClave(clave);
  }
  async actualizarParametro(
    _tx: Transaccion,
    clave: string,
    valor: string | number,
    actorId: string,
  ) {
    Object.assign(
      this.parametros.find((x) => x.clave === clave)!,
      {
        valor,
        actualizadoPor: actorId,
      },
    );
  }
}
