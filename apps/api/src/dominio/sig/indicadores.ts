import {
  CLASES_VALOR,
  type CategoriaDocumento,
  type ClaseValor,
  type EstadoDocumento,
  type Semaforo,
} from '@sgd/shared';
import { diasHabilesCompletos, fechaEnPanama } from '../documentos/plazo.js';

/** Un documento tal como lo lee el SIG (BR-80): solo datos registrados. */
export type DocSig = {
  id: string;
  numero: string;
  categoria: CategoriaDocumento;
  tipoDocumentoId: string;
  tipoCodigo: string;
  claseValor: ClaseValor | null;
  subtipoId: string | null;
  subtipoNombre: string | null;
  terceroId: string | null;
  terceroNombre: string | null;
  /** Decimal con 2 decimales, en balboas (BR-16, BR-81). */
  monto: string | null;
  estado: EstadoDocumento;
  confidencial: boolean;
  asunto: string | null;
  areaOrigenId: string;
  areaActualId: string | null;
  responsableId: string | null;
  responsableNombre: string | null;
  etapaActualId: string | null;
  etapaNombre: string | null;
  semaforo: Semaforo | null;
  oficinaIngresoEn: Date | null;
  fechaVencimiento: string | null;
  creadoEn: Date;
  /** Oficinas donde ocurrió alguna acción del documento (`movimiento.area_id`). */
  areasPorLasQuePaso: string[];
};

export type MovSig = {
  documentoId: string;
  accion: string;
  areaId: string | null;
  estadoNuevo: EstadoDocumento;
  motivoId: string | null;
  motivoDescripcion: string | null;
  ocurridoEn: Date;
  duracionOficinaSeg: number | null;
  vencido: boolean;
  usuarioId?: string | null;
  usuarioNombre?: string | null;
  etapaNombre?: string | null;
  etapaDestinoNombre?: string | null;
};

export type ContextoSig = {
  ahora: Date;
  feriados: ReadonlySet<string>;
  metaATiempo: number;
  /** Nombres de las oficinas, por id. */
  areas: ReadonlyMap<string, { codigo: string; nombre: string }>;
  /** Documentos confidenciales cuyo detalle el usuario no puede ver (BR-62). */
  ocultos: ReadonlySet<string>;
};

export type Fila = Record<string, string | number | boolean | null>;
export type Resultado<T> = { datos: T; filas: Fila[] };

export const EN_CURSO: readonly EstadoDocumento[] = ['EN_TRAMITE', 'DEVUELTO'];
const enCurso = (d: DocSig) => EN_CURSO.includes(d.estado);

export const aCentavos = (monto: string | null): number =>
  monto === null ? 0 : Math.round(Number(monto) * 100);
export const deCentavos = (c: number): string => (c / 100).toFixed(2);
const porcentaje = (parte: number, total: number): number =>
  total === 0 ? 0 : Math.round((parte / total) * 1000) / 10;
const promedio = (xs: number[]): number =>
  xs.length === 0 ? 0 : Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10;
/** Percentil por rango más cercano. */
const percentil = (xs: number[], p: number): number => {
  if (xs.length === 0) return 0;
  const orden = [...xs].sort((a, b) => a - b);
  return orden[Math.max(0, Math.ceil((p / 100) * orden.length) - 1)]!;
};

/** Agrupa conservando el orden de llegada de cada clave. */
function agruparPor<T>(filas: T[], clave: (f: T) => string): Map<string, T[]> {
  const grupos = new Map<string, T[]>();
  for (const f of filas) {
    const k = clave(f);
    const g = grupos.get(k);
    if (g) g.push(f);
    else grupos.set(k, [f]);
  }
  return grupos;
}

const mediana = (xs: number[]): number => Math.round(percentil(xs, 50) * 10) / 10;

const sinAnulados = (docs: DocSig[]) => docs.filter((d) => d.estado !== 'ANULADO');
const nombreArea = (c: ContextoSig, id: string | null) =>
  id === null ? null : (c.areas.get(id)?.nombre ?? id);

function movimientosDe(docs: DocSig[], movs: MovSig[]): MovSig[] {
  const ids = new Set(docs.map((d) => d.id));
  return movs.filter((m) => ids.has(m.documentoId));
}

/** Cuándo se finalizó el documento: su último movimiento a `FINALIZADO`. */
function finalizadoEn(id: string, movs: MovSig[]): Date | null {
  let ultimo: Date | null = null;
  for (const m of movs) {
    if (m.documentoId === id && m.estadoNuevo === 'FINALIZADO')
      if (!ultimo || m.ocurridoEn > ultimo) ultimo = m.ocurridoEn;
  }
  return ultimo;
}

export type Agrupacion = 'dia' | 'semana' | 'mes';

/** Clave del período de una fecha en hora de Panamá. */
export function periodoDe(fecha: Date, agrupacion: Agrupacion): string {
  const dia = fechaEnPanama(fecha);
  if (agrupacion === 'dia') return dia;
  if (agrupacion === 'mes') return dia.slice(0, 7);
  const d = new Date(`${dia}T00:00:00Z`);
  const semana = (d.getUTCDay() + 6) % 7; // lunes = 0
  d.setUTCDate(d.getUTCDate() - semana);
  return d.toISOString().slice(0, 10);
}

/** Documentos registrados, y cuántos terminaron en cada estado, por período. */
export function volumen(docs: DocSig[], agrupacion: Agrupacion): Resultado<unknown> {
  const cuenta = (xs: DocSig[]) => ({
    registrados: xs.length,
    administrativos: xs.filter((d) => d.categoria === 'ADMINISTRATIVO').length,
    valor: xs.filter((d) => d.categoria === 'VALOR').length,
    finalizados: xs.filter((d) => d.estado === 'FINALIZADO').length,
    rechazados: xs.filter((d) => d.estado === 'RECHAZADO').length,
    archivados: xs.filter((d) => d.estado === 'ARCHIVADO').length,
  });
  const grupos = new Map<string, DocSig[]>();
  for (const d of docs) {
    const k = periodoDe(d.creadoEn, agrupacion);
    grupos.set(k, [...(grupos.get(k) ?? []), d]);
  }
  const periodos = [...grupos.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([periodo, xs]) => ({ periodo, ...cuenta(xs) }));
  // IND-04: composición por tipo y estado, de mayor a menor volumen.
  const estados = (xs: DocSig[], estado: EstadoDocumento) =>
    xs.filter((d) => d.estado === estado).length;
  const porTipo = [...agruparPor(docs, (d) => d.tipoCodigo).entries()]
    .map(([tipo, xs]) => ({
      tipo,
      total: xs.length,
      enTramite: estados(xs, 'EN_TRAMITE'),
      devuelto: estados(xs, 'DEVUELTO'),
      finalizado: estados(xs, 'FINALIZADO'),
      rechazado: estados(xs, 'RECHAZADO'),
      archivado: estados(xs, 'ARCHIVADO'),
      anulado: estados(xs, 'ANULADO'),
    }))
    .sort((a, b) => b.total - a.total);
  return { datos: { ...cuenta(docs), periodos, porTipo }, filas: periodos };
}

export function tiempos(docs: DocSig[], movs: MovSig[], c: ContextoSig): Resultado<unknown> {
  const validos = sinAnulados(docs);
  const ms = movimientosDe(validos, movs);
  const dias: number[] = [];
  for (const d of validos) {
    if (d.estado !== 'FINALIZADO') continue;
    const fin = finalizadoEn(d.id, ms);
    if (fin) dias.push(diasHabilesCompletos(d.creadoEn, fin, c.feriados));
  }
  const porArea = new Map<string, number[]>();
  for (const m of ms) {
    if (m.areaId === null || m.duracionOficinaSeg === null) continue;
    porArea.set(m.areaId, [...(porArea.get(m.areaId) ?? []), m.duracionOficinaSeg / 86_400]);
  }
  const porOficina = [...porArea.entries()].map(([areaId, xs]) => ({
    areaId,
    oficina: nombreArea(c, areaId),
    acciones: xs.length,
    promedioDias: promedio(xs),
    p90Dias: Math.round(percentil(xs, 90) * 10) / 10,
    medianaDias: mediana(xs),
  }));
  const conEtapa = ms.filter((m) => m.etapaNombre && m.duracionOficinaSeg !== null);
  const porEtapa = [...agruparPor(conEtapa, (m) => m.etapaNombre!).entries()].map(([etapa, xs]) => {
    const ds = xs.map((m) => m.duracionOficinaSeg! / 86_400);
    return {
      etapa,
      acciones: xs.length,
      promedioDias: promedio(ds),
      p90Dias: Math.round(percentil(ds, 90) * 10) / 10,
    };
  });
  // IND-05: cuántos finalizados caen en cada tramo de días hábiles.
  const histograma = [
    { tramo: '0 a 5', hasta: 5 },
    { tramo: '6 a 10', hasta: 10 },
    { tramo: '11 a 20', hasta: 20 },
    { tramo: '21 a 30', hasta: 30 },
    { tramo: '31 a 60', hasta: 60 },
    { tramo: 'más de 60', hasta: Infinity },
  ].map((t, i, todos) => ({
    tramo: t.tramo,
    documentos: dias.filter((d) => d <= t.hasta && (i === 0 || d > todos[i - 1]!.hasta)).length,
  }));
  const datos = {
    finalizados: dias.length,
    promedioDiasHabiles: promedio(dias),
    p90DiasHabiles: percentil(dias, 90),
    medianaDiasHabiles: mediana(dias),
    porOficina,
    porEtapa,
    histograma,
  };
  return { datos, filas: porOficina };
}

export function cumplimiento(docs: DocSig[], movs: MovSig[], c: ContextoSig): Resultado<unknown> {
  const ms = movimientosDe(sinAnulados(docs), movs).filter((m) => m.accion === 'APROBAR');
  const porArea = new Map<string, MovSig[]>();
  for (const m of ms) {
    const k = m.areaId ?? 'sin-oficina';
    porArea.set(k, [...(porArea.get(k) ?? []), m]);
  }
  const porOficina = [...porArea.entries()].map(([areaId, xs]) => ({
    areaId: areaId === 'sin-oficina' ? null : areaId,
    oficina: areaId === 'sin-oficina' ? null : nombreArea(c, areaId),
    acciones: xs.length,
    aTiempo: xs.filter((m) => !m.vencido).length,
    porcentaje: porcentaje(xs.filter((m) => !m.vencido).length, xs.length),
  }));
  const aTiempo = ms.filter((m) => !m.vencido).length;
  const porc = porcentaje(aTiempo, ms.length);
  const porPeriodo = [...agruparPor(ms, (m) => periodoDe(m.ocurridoEn, 'mes')).entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([periodo, xs]) => ({
      periodo,
      acciones: xs.length,
      porcentaje: porcentaje(xs.filter((m) => !m.vencido).length, xs.length),
      meta: c.metaATiempo,
    }));
  return {
    datos: {
      acciones: ms.length,
      aTiempo,
      porcentaje: porc,
      meta: c.metaATiempo,
      cumpleMeta: ms.length > 0 && porc >= c.metaATiempo,
      porOficina,
      porPeriodo,
    },
    filas: porOficina,
  };
}

export function cuellosDeBotella(docs: DocSig[], c: ContextoSig): Resultado<unknown> {
  const grupos = new Map<string, { d: DocSig; espera: number }[]>();
  for (const d of docs.filter(enCurso)) {
    if (d.semaforo !== 'POR_VENCER' && d.semaforo !== 'VENCIDO') continue;
    const k = `${d.areaActualId ?? d.areaOrigenId}|${d.etapaActualId ?? ''}`;
    const espera = d.oficinaIngresoEn
      ? Math.max(0, (c.ahora.getTime() - d.oficinaIngresoEn.getTime()) / 86_400_000)
      : 0;
    grupos.set(k, [...(grupos.get(k) ?? []), { d, espera }]);
  }
  const filas = [...grupos.values()]
    .map((xs) => {
      const d = xs[0]!.d;
      const areaId = d.areaActualId ?? d.areaOrigenId;
      return {
        areaId,
        oficina: nombreArea(c, areaId),
        etapaId: d.etapaActualId,
        etapa: d.etapaNombre,
        porVencer: xs.filter((x) => x.d.semaforo === 'POR_VENCER').length,
        vencidos: xs.filter((x) => x.d.semaforo === 'VENCIDO').length,
        esperaPromedioDias: promedio(xs.map((x) => x.espera)),
      };
    })
    .sort((a, b) => b.vencidos + b.porVencer - (a.vencidos + a.porVencer));
  // IND-11: entre los vencidos, cuánto llevan en la oficina.
  const vencidos = docs.filter((d) => enCurso(d) && d.semaforo === 'VENCIDO');
  const antiguedad = [
    ...agruparPor(vencidos, (d) => d.areaActualId ?? d.areaOrigenId).entries(),
  ].map(([areaId, xs]) => {
    const espera = xs.map((d) =>
      d.oficinaIngresoEn ? (c.ahora.getTime() - d.oficinaIngresoEn.getTime()) / 86_400_000 : 0,
    );
    const entre = (desde: number, hasta: number) =>
      espera.filter((e) => e >= desde && e < hasta).length;
    return {
      areaId,
      oficina: nombreArea(c, areaId),
      hasta45: entre(0, 45),
      de45a60: entre(45, 60),
      de60a90: entre(60, 90),
      mas90: entre(90, Infinity),
    };
  });
  return { datos: { cuellos: filas, antiguedad }, filas };
}

/** Pendientes por oficina y por usuario; el devuelto al origen cuenta en su oficina (BR-83). */
export function cargaDeTrabajo(
  docs: DocSig[],
  c: ContextoSig,
  movs: MovSig[] = [],
): Resultado<unknown> {
  const pendientes = docs.filter(enCurso);
  const porArea = new Map<string, DocSig[]>();
  for (const d of pendientes) {
    const k = d.areaActualId ?? d.areaOrigenId;
    porArea.set(k, [...(porArea.get(k) ?? []), d]);
  }
  const conElRegistrador = (d: DocSig) => d.estado === 'DEVUELTO' && d.etapaActualId === null;
  const porOficina = [...porArea.entries()].map(([areaId, xs]) => ({
    areaId,
    oficina: nombreArea(c, areaId),
    pendientes: xs.length,
    conElRegistrador: xs.filter(conElRegistrador).length,
    documentos: xs.map((d) =>
      c.ocultos.has(d.id)
        ? { oculto: true, conElRegistrador: conElRegistrador(d) }
        : {
            id: d.id,
            numero: d.numero,
            asunto: d.asunto,
            estado: d.estado,
            conElRegistrador: conElRegistrador(d),
          },
    ),
  }));
  const porUsuario = new Map<string, { nombre: string; pendientes: number }>();
  for (const d of pendientes) {
    if (!d.responsableId || c.ocultos.has(d.id)) continue;
    const u = porUsuario.get(d.responsableId) ?? {
      nombre: d.responsableNombre ?? d.responsableId,
      pendientes: 0,
    };
    u.pendientes++;
    porUsuario.set(d.responsableId, u);
  }
  // IND-13: lo resuelto (aprobar o rechazar) frente a lo que sigue pendiente, por oficina.
  const acciones = movimientosDe(docs, movs);
  const resueltos = agruparPor(
    acciones.filter((m) => (m.accion === 'APROBAR' || m.accion === 'RECHAZAR') && m.areaId),
    (m) => m.areaId!,
  );
  const areas = new Set([...porArea.keys(), ...resueltos.keys()]);
  const pendientesYResueltos = [...areas].map((areaId) => ({
    areaId,
    oficina: nombreArea(c, areaId),
    pendientes: porArea.get(areaId)?.length ?? 0,
    resueltos: resueltos.get(areaId)?.length ?? 0,
  }));
  // IND-14: acciones de cada persona. Como `porUsuario`, omite los confidenciales que no puede abrir.
  const propias = acciones.filter(
    (m) =>
      m.usuarioId &&
      !c.ocultos.has(m.documentoId) &&
      ['APROBAR', 'DEVOLVER', 'RECHAZAR', 'REENVIAR'].includes(m.accion),
  );
  const accionesPorUsuario = [...agruparPor(propias, (m) => m.usuarioId!).entries()].map(
    ([usuarioId, xs]) => ({
      usuarioId,
      nombre: xs[0]!.usuarioNombre ?? usuarioId,
      aprobar: xs.filter((m) => m.accion === 'APROBAR').length,
      devolver: xs.filter((m) => m.accion === 'DEVOLVER').length,
      rechazar: xs.filter((m) => m.accion === 'RECHAZAR').length,
      reenviar: xs.filter((m) => m.accion === 'REENVIAR').length,
    }),
  );
  return {
    datos: {
      porOficina,
      porUsuario: [...porUsuario.entries()].map(([usuarioId, u]) => ({ usuarioId, ...u })),
      pendientesYResueltos,
      accionesPorUsuario,
    },
    filas: porOficina.map((o) => ({
      areaId: o.areaId,
      oficina: o.oficina,
      pendientes: o.pendientes,
      conElRegistrador: o.conElRegistrador,
    })),
  };
}

export function devolucionesYRechazos(
  docs: DocSig[],
  movs: MovSig[],
  c?: ContextoSig,
): Resultado<{
  tasaDevoluciones: number;
  tasaRechazos: number;
  porMotivo: unknown[];
  matriz: unknown[];
  rechazosPorTipo: unknown[];
}> {
  const ms = movimientosDe(docs, movs);
  const devueltos = new Set(ms.filter((m) => m.accion === 'DEVOLVER').map((m) => m.documentoId));
  const rechazados = docs.filter((d) => d.estado === 'RECHAZADO').length;
  const motivos = new Map<string, { accion: string; motivo: string; total: number }>();
  for (const m of ms) {
    if (m.accion !== 'DEVOLVER' && m.accion !== 'RECHAZAR') continue;
    const k = `${m.accion}|${m.motivoId}`;
    const g = motivos.get(k) ?? {
      accion: m.accion,
      motivo: m.motivoDescripcion ?? 'Sin motivo',
      total: 0,
    };
    g.total++;
    motivos.set(k, g);
  }
  const porMotivo = [...motivos.values()];
  // IND-15: qué oficina devuelve y a dónde.
  const devoluciones = ms.filter((m) => m.accion === 'DEVOLVER');
  const matriz = [
    ...agruparPor(devoluciones, (m) => `${m.areaId ?? ''}|${m.etapaDestinoNombre ?? ''}`).values(),
  ].map((xs) => ({
    oficina: (c && nombreArea(c, xs[0]!.areaId)) ?? 'Sin oficina',
    destino: xs[0]!.etapaDestinoNombre ?? 'Oficina de origen',
    total: xs.length,
  }));
  // IND-16
  const rechazosPorTipo = [...agruparPor(docs, (d) => d.tipoCodigo).entries()]
    .map(([tipo, xs]) => ({
      tipo,
      documentos: xs.length,
      rechazados: xs.filter((d) => d.estado === 'RECHAZADO').length,
    }))
    .filter((t) => t.rechazados > 0);
  return {
    datos: {
      tasaDevoluciones: porcentaje(devueltos.size, docs.length),
      tasaRechazos: porcentaje(rechazados, docs.length),
      porMotivo,
      matriz,
      rechazosPorTipo,
    },
    filas: porMotivo,
  };
}

/** Suma de montos en trámite, agrupada; todo en balboas, sin conversión (BR-81). */
export function montosEnTramite(
  docs: DocSig[],
  ocultos: ReadonlySet<string> = new Set(),
): Resultado<unknown> {
  const valor = docs.filter((d) => d.categoria === 'VALOR');
  const sumar = (xs: DocSig[]) => xs.filter(enCurso).reduce((s, d) => s + aCentavos(d.monto), 0);
  // Los grupos con nombre (subtipo, tercero) no incluyen los confidenciales que el usuario no puede
  // abrir: con un filtro estrecho revelarían su monto y su tercero (BR-62). Los totales sí los cuentan.
  const agrupar = (
    clave: (d: DocSig) => [string, string] | null,
    conDetalle = false,
    grupo?: (d: DocSig) => string,
  ) => {
    const g = new Map<string, { nombre: string; xs: DocSig[] }>();
    for (const d of valor.filter(enCurso)) {
      if (conDetalle && ocultos.has(d.id)) continue;
      const k = clave(d);
      if (!k) continue;
      const e = g.get(k[0]) ?? { nombre: k[1], xs: [] };
      e.xs.push(d);
      g.set(k[0], e);
    }
    return [...g.entries()].map(([id, e]) => ({
      id,
      nombre: e.nombre,
      documentos: e.xs.length,
      monto: deCentavos(sumar(e.xs)),
      // El nivel superior del treemap (IND-18).
      ...(grupo && { grupo: grupo(e.xs[0]!) }),
    }));
  };
  const porClaseValor = CLASES_VALOR.map((clase) => {
    const xs = valor.filter((d) => d.claseValor === clase);
    return {
      claseValor: clase,
      documentosRegistrados: xs.length,
      montoEnTramite: deCentavos(sumar(xs)),
    };
  });
  const datos = {
    moneda: 'PAB',
    total: deCentavos(sumar(valor)),
    porClaseValor,
    porTipo: agrupar((d) => [d.tipoDocumentoId, d.tipoCodigo]),
    porSubtipo: agrupar(
      (d) => (d.subtipoId ? [d.subtipoId, d.subtipoNombre ?? d.subtipoId] : null),
      true,
      (d) => d.tipoCodigo,
    ),
    porTercero: agrupar(
      (d) => (d.terceroId ? [d.terceroId, d.terceroNombre ?? d.terceroId] : null),
      true,
    ),
  };
  return { datos, filas: porClaseValor };
}

const TRAMOS = [
  { tramo: 'VENCIDOS', desde: -Infinity, hasta: -1 },
  { tramo: '0_30', desde: 0, hasta: 30 },
  { tramo: '31_60', desde: 31, hasta: 60 },
  { tramo: '61_90', desde: 61, hasta: 90 },
] as const;

/** Cobros y contratos en curso, por tramo de `fechaVencimiento` (BR-14, BR-24). */
export function vencimientos(docs: DocSig[], c: ContextoSig): Resultado<unknown> {
  const hoy = Date.parse(`${fechaEnPanama(c.ahora)}T00:00:00Z`);
  const aplican = docs.filter(
    (d) =>
      enCurso(d) &&
      d.fechaVencimiento !== null &&
      (d.claseValor === 'COBRO' || d.claseValor === 'CONTRATO'),
  );
  const dias = (d: DocSig) =>
    Math.round((Date.parse(`${d.fechaVencimiento}T00:00:00Z`) - hoy) / 86_400_000);
  const filas = TRAMOS.map((t) => {
    const xs = aplican.filter((d) => dias(d) >= t.desde && dias(d) <= t.hasta);
    return {
      tramo: t.tramo,
      documentos: xs.length,
      monto: deCentavos(xs.reduce((s, d) => s + aCentavos(d.monto), 0)),
    };
  });
  return { datos: { tramos: filas }, filas };
}

/** Contador propio de anulados, por motivo (BR-82). */
export function anulados(docs: DocSig[], movs: MovSig[]): Resultado<unknown> {
  const an = docs.filter((d) => d.estado === 'ANULADO');
  const ids = new Set(an.map((d) => d.id));
  const motivos = new Map<string, number>();
  for (const m of movs) {
    if (m.accion !== 'ANULAR' || !ids.has(m.documentoId)) continue;
    const k = m.motivoDescripcion ?? 'Sin motivo';
    motivos.set(k, (motivos.get(k) ?? 0) + 1);
  }
  const porMotivo = [...motivos.entries()].map(([motivo, total]) => ({ motivo, total }));
  return { datos: { total: an.length, porMotivo }, filas: porMotivo };
}

/** Los indicadores principales del tablero, en una sola respuesta. */
export function resumen(docs: DocSig[], movs: MovSig[], c: ContextoSig) {
  const dr = devolucionesYRechazos(docs, movs, c).datos;
  const t = tiempos(docs, movs, c).datos as { promedioDiasHabiles: number };
  const cu = cumplimiento(docs, movs, c).datos as { porcentaje: number; meta: number };
  const montos = montosEnTramite(docs, c.ocultos).datos as { total: string };
  const datos = {
    documentosRegistrados: docs.length,
    documentosAdministrativos: docs.filter((d) => d.categoria === 'ADMINISTRATIVO').length,
    documentosDeValor: docs.filter((d) => d.categoria === 'VALOR').length,
    documentosAnulados: docs.filter((d) => d.estado === 'ANULADO').length,
    tasaDevoluciones: dr.tasaDevoluciones,
    tasaRechazos: dr.tasaRechazos,
    tiempoPromedioDiasHabiles: t.promedioDiasHabiles,
    cumplimientoPlazos: cu.porcentaje,
    metaCumplimiento: cu.meta,
    montosEnTramite: montos.total,
    moneda: 'PAB',
  };
  return { datos, filas: [datos] as Fila[] };
}
