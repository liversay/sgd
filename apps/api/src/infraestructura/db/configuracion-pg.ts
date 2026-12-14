import { and, asc, eq, ilike, ne, sql, type SQL } from 'drizzle-orm';
import type { Transaccion } from '../../aplicacion/bitacora/puertos.js';
import type {
  FeriadoFila,
  FiltroFeriados,
  FiltroMotivos,
  MotivoFila,
  ParametroFila,
  RepositorioConfiguracion,
} from '../../aplicacion/configuracion/puertos.js';
import type { Parametros } from '../../aplicacion/autenticacion/puertos.js';
import { definicionDe } from '../../dominio/configuracion/parametros.js';
import type { Conexion } from './conexion.js';
import { feriado, motivo, parametro } from './esquema.js';
import { ejecutorDe } from './unidad-de-trabajo.js';

const columnasFeriado = {
  id: feriado.id,
  fecha: feriado.fecha,
  descripcion: feriado.descripcion,
  activo: feriado.activo,
};
const columnasMotivo = {
  id: motivo.id,
  tipo: motivo.tipo,
  codigo: motivo.codigo,
  descripcion: motivo.descripcion,
  activo: motivo.activo,
};
const columnasParametro = {
  clave: parametro.clave,
  valor: parametro.valor,
  descripcion: parametro.descripcion,
  actualizadoEn: parametro.actualizadoEn,
  actualizadoPor: parametro.actualizadoPor,
};

// Las lecturas fuera de transacción llevan la versión (docs/05 §1).
const feriadoConVersion = { ...columnasFeriado, actualizadoEn: feriado.actualizadoEn };
const motivoConVersion = { ...columnasMotivo, actualizadoEn: motivo.actualizadoEn };

const literal = (q: string) => q.replace(/[\\%_]/g, (c) => `\\${c}`);
const aParametro = (f: {
  [K in keyof typeof columnasParametro]: unknown;
}): ParametroFila => f as ParametroFila;

export class RepositorioConfiguracionPg implements RepositorioConfiguracion {
  constructor(private readonly db: Conexion) {}

  listarFeriados(filtro: FiltroFeriados) {
    const condiciones: SQL[] = [];
    if (filtro.anio !== undefined)
      condiciones.push(sql`extract(year from ${feriado.fecha}) = ${filtro.anio}`);
    if (filtro.activo !== undefined) condiciones.push(eq(feriado.activo, filtro.activo));
    return this.db
      .select(feriadoConVersion)
      .from(feriado)
      .where(and(...condiciones))
      .orderBy(asc(feriado.fecha));
  }
  async feriadoPorId(id: string) {
    const [f] = await this.db.select(feriadoConVersion).from(feriado).where(eq(feriado.id, id));
    return f ?? null;
  }
  async feriadoTx(tx: Transaccion, id: string) {
    const [f] = await ejecutorDe(tx)
      .select(columnasFeriado)
      .from(feriado)
      .where(eq(feriado.id, id));
    return f ?? null;
  }
  async existeFecha(tx: Transaccion, fecha: string, exceptoId?: string) {
    const [f] = await ejecutorDe(tx)
      .select({ id: feriado.id })
      .from(feriado)
      .where(and(eq(feriado.fecha, fecha), exceptoId ? ne(feriado.id, exceptoId) : undefined));
    return Boolean(f);
  }
  async crearFeriado(tx: Transaccion, f: FeriadoFila, actorId: string) {
    await ejecutorDe(tx)
      .insert(feriado)
      .values({ ...f, creadoPor: actorId, actualizadoPor: actorId });
  }
  async actualizarFeriado(
    tx: Transaccion,
    id: string,
    cambios: Partial<Omit<FeriadoFila, 'id'>>,
    actorId: string,
  ) {
    await ejecutorDe(tx)
      .update(feriado)
      .set({ ...cambios, actualizadoPor: actorId })
      .where(eq(feriado.id, id));
  }

  listarMotivos(filtro: FiltroMotivos) {
    const condiciones: SQL[] = [];
    if (filtro.tipo) condiciones.push(eq(motivo.tipo, filtro.tipo));
    if (filtro.activo !== undefined) condiciones.push(eq(motivo.activo, filtro.activo));
    if (filtro.q) condiciones.push(ilike(motivo.descripcion, `%${literal(filtro.q)}%`));
    return this.db
      .select(motivoConVersion)
      .from(motivo)
      .where(and(...condiciones))
      .orderBy(asc(motivo.tipo), asc(motivo.codigo));
  }
  async motivoTx(tx: Transaccion, id: string) {
    const [f] = await ejecutorDe(tx).select(columnasMotivo).from(motivo).where(eq(motivo.id, id));
    return f ?? null;
  }
  async existeMotivo(tx: Transaccion, tipo: MotivoFila['tipo'], codigo: string) {
    const [f] = await ejecutorDe(tx)
      .select({ id: motivo.id })
      .from(motivo)
      .where(and(eq(motivo.tipo, tipo), eq(motivo.codigo, codigo)));
    return Boolean(f);
  }
  async crearMotivo(tx: Transaccion, m: MotivoFila, actorId: string) {
    await ejecutorDe(tx)
      .insert(motivo)
      .values({ ...m, creadoPor: actorId, actualizadoPor: actorId });
  }
  async actualizarMotivo(
    tx: Transaccion,
    id: string,
    cambios: Partial<Pick<MotivoFila, 'descripcion' | 'activo'>>,
    actorId: string,
  ) {
    await ejecutorDe(tx)
      .update(motivo)
      .set({ ...cambios, actualizadoPor: actorId })
      .where(eq(motivo.id, id));
  }

  async listarParametros() {
    const filas = await this.db
      .select(columnasParametro)
      .from(parametro)
      .orderBy(asc(parametro.clave));
    return filas.map(aParametro);
  }
  async parametroPorClave(clave: string) {
    const [f] = await this.db
      .select(columnasParametro)
      .from(parametro)
      .where(eq(parametro.clave, clave));
    return f ? aParametro(f) : null;
  }
  async parametroTx(tx: Transaccion, clave: string) {
    const [f] = await ejecutorDe(tx)
      .select(columnasParametro)
      .from(parametro)
      .where(eq(parametro.clave, clave));
    return f ? aParametro(f) : null;
  }
  async actualizarParametro(
    tx: Transaccion,
    clave: string,
    valor: string | number,
    actorId: string,
  ) {
    await ejecutorDe(tx)
      .update(parametro)
      .set({ valor, actualizadoPor: actorId })
      .where(eq(parametro.clave, clave));
  }
}

/** Los parámetros que usa la autenticación, leídos de la base en cada consulta (BR-90). */
export class ParametrosPg implements Parametros {
  constructor(private readonly db: Conexion) {}

  private async numero(clave: string): Promise<number> {
    const [f] = await this.db
      .select({ valor: parametro.valor })
      .from(parametro)
      .where(eq(parametro.clave, clave));
    return typeof f?.valor === 'number' ? f.valor : (definicionDe(clave)!.porDefecto as number);
  }
  loginMaxIntentos() {
    return this.numero('login_max_intentos');
  }
  loginBloqueoMinutos() {
    return this.numero('login_bloqueo_minutos');
  }
}
