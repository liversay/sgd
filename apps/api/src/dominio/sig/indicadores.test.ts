import { describe, expect, it } from 'vitest';
import {
  anulados,
  cargaDeTrabajo,
  cuellosDeBotella,
  cumplimiento,
  devolucionesYRechazos,
  montosEnTramite,
  periodoDe,
  resumen,
  tiempos,
  vencimientos,
  volumen,
  type ContextoSig,
  type DocSig,
  type MovSig,
} from './indicadores.js';

const AHORA = new Date('2026-12-14T14:00:00Z');
const contexto = (ocultos: string[] = []): ContextoSig => ({
  ahora: AHORA,
  feriados: new Set(),
  metaATiempo: 90,
  areas: new Map([['mesa', { codigo: 'MESA', nombre: 'Mesa' }]]),
  ocultos: new Set(ocultos),
});
let n = 0;
const doc = (extra: Partial<DocSig> = {}): DocSig => ({
  id: `d${++n}`,
  numero: `SGD-2026-${String(n).padStart(6, '0')}`,
  categoria: 'ADMINISTRATIVO',
  tipoDocumentoId: 't',
  tipoCodigo: 'MEMO',
  claseValor: null,
  subtipoId: null,
  subtipoNombre: null,
  terceroId: null,
  terceroNombre: null,
  monto: null,
  estado: 'EN_TRAMITE',
  confidencial: false,
  asunto: 'x',
  areaOrigenId: 'mesa',
  areaActualId: 'mesa',
  responsableId: null,
  responsableNombre: null,
  etapaActualId: 'e1',
  etapaNombre: 'Revisión',
  semaforo: 'EN_TIEMPO',
  oficinaIngresoEn: new Date('2026-12-07T14:00:00Z'),
  fechaVencimiento: null,
  creadoEn: new Date('2026-12-01T14:00:00Z'),
  areasPorLasQuePaso: ['mesa'],
  ...extra,
});
const mov = (documentoId: string, extra: Partial<MovSig> = {}): MovSig => ({
  documentoId,
  accion: 'APROBAR',
  areaId: 'mesa',
  estadoNuevo: 'EN_TRAMITE',
  motivoId: null,
  motivoDescripcion: null,
  ocurridoEn: new Date('2026-12-02T14:00:00Z'),
  duracionOficinaSeg: 86_400,
  vencido: false,
  ...extra,
});

describe('TEC: indicadores del SIG (BR-80 a BR-83)', () => {
  it('periodoDe agrupa por día, semana (lunes) y mes en hora de Panamá', () => {
    const f = new Date('2026-12-10T03:00:00Z'); // 9 de diciembre, 22:00 en Panamá
    expect(periodoDe(f, 'dia')).toBe('2026-12-09');
    expect(periodoDe(f, 'mes')).toBe('2026-12');
    expect(periodoDe(f, 'semana')).toBe('2026-12-07');
  });

  it('volumen cuenta por categoría y estado, y ordena los períodos', () => {
    const docs = [
      doc({ estado: 'FINALIZADO' }),
      doc({ categoria: 'VALOR', estado: 'RECHAZADO', creadoEn: new Date('2026-11-05T14:00:00Z') }),
      doc({ estado: 'ARCHIVADO' }),
    ];
    const v = volumen(docs, 'mes').datos as {
      registrados: number;
      periodos: { periodo: string }[];
    };
    expect(v.registrados).toBe(3);
    expect(v.periodos.map((p) => p.periodo)).toEqual(['2026-11', '2026-12']);
  });

  it('tiempos usa solo finalizados, sin anulados, con promedio y percentil 90', () => {
    const a = doc({ estado: 'FINALIZADO' });
    const b = doc({ estado: 'FINALIZADO' });
    const sinMov = doc({ estado: 'FINALIZADO' });
    const x = doc({ estado: 'ANULADO' });
    const movs = [
      mov(a.id, { estadoNuevo: 'FINALIZADO', ocurridoEn: new Date('2026-12-04T14:00:00Z') }),
      mov(b.id, { estadoNuevo: 'FINALIZADO', ocurridoEn: new Date('2026-12-08T14:00:00Z') }),
      mov(b.id, { estadoNuevo: 'FINALIZADO', ocurridoEn: new Date('2026-12-09T14:00:00Z') }),
      mov(x.id, { duracionOficinaSeg: 99_999_999 }),
      mov(a.id, { areaId: null, duracionOficinaSeg: null }),
    ];
    const t = tiempos([a, b, sinMov, x], movs, contexto()).datos as {
      finalizados: number;
      promedioDiasHabiles: number;
      p90DiasHabiles: number;
      porOficina: { promedioDias: number }[];
    };
    expect(t.finalizados).toBe(2);
    expect(t.promedioDiasHabiles).toBe(3.5);
    expect(t.p90DiasHabiles).toBe(5);
    expect(t.porOficina[0]!.promedioDias).toBe(1);
  });

  it('cumplimiento cuenta las aprobaciones a tiempo y compara con la meta; sin acciones, 0 %', () => {
    const a = doc();
    const x = doc({ estado: 'ANULADO' });
    const movs = [
      mov(a.id),
      mov(a.id),
      mov(a.id, { vencido: true }),
      mov(a.id, { areaId: null }),
      mov(x.id, { vencido: true }),
      mov(a.id, { accion: 'DEVOLVER' }),
    ];
    const c = cumplimiento([a, x], movs, contexto()).datos as {
      acciones: number;
      porcentaje: number;
      cumpleMeta: boolean;
    };
    expect(c).toMatchObject({ acciones: 4, porcentaje: 75, cumpleMeta: false });
    expect(cumplimiento([], [], contexto()).datos).toMatchObject({
      porcentaje: 0,
      cumpleMeta: false,
    });
  });

  it('cuellos de botella agrupa por oficina y etapa los documentos por vencer o vencidos', () => {
    const docs = [
      doc({ semaforo: 'VENCIDO' }),
      doc({ semaforo: 'POR_VENCER' }),
      doc({ semaforo: 'EN_TIEMPO' }),
      doc({ semaforo: 'VENCIDO', areaActualId: null, etapaActualId: null, oficinaIngresoEn: null }),
      doc({ semaforo: 'VENCIDO', estado: 'FINALIZADO' }),
    ];
    const r = cuellosDeBotella(docs, contexto()).datos as {
      cuellos: { porVencer: number; vencidos: number; esperaPromedioDias: number }[];
    };
    expect(r.cuellos).toHaveLength(2);
    expect(r.cuellos[0]).toMatchObject({ porVencer: 1, vencidos: 1, esperaPromedioDias: 7 });
  });

  it('la carga de trabajo cuenta al devuelto sin etapa en su oficina y oculta los confidenciales sin permiso', () => {
    const conRegistrador = doc({
      estado: 'DEVUELTO',
      etapaActualId: null,
      responsableId: 'ana',
      responsableNombre: 'Ana',
    });
    const normal = doc({ responsableId: 'ana', responsableNombre: 'Ana' });
    const secreto = doc({ confidencial: true });
    const sinResponsable = doc();
    const r = cargaDeTrabajo(
      [conRegistrador, normal, secreto, sinResponsable, doc({ estado: 'FINALIZADO' })],
      contexto([secreto.id]),
    ).datos as {
      porOficina: { pendientes: number; conElRegistrador: number; documentos: unknown[] }[];
      porUsuario: { usuarioId: string; pendientes: number }[];
    };
    expect(r.porOficina[0]).toMatchObject({ pendientes: 4, conElRegistrador: 1 });
    expect(r.porOficina[0]!.documentos).toContainEqual({ oculto: true, conElRegistrador: false });
    expect(JSON.stringify(r)).not.toContain(secreto.numero);
    expect(r.porUsuario).toEqual([{ usuarioId: 'ana', nombre: 'Ana', pendientes: 2 }]);
  });

  it('devoluciones y rechazos son tasas sobre los documentos, agrupadas por motivo', () => {
    const docs = [doc(), doc({ estado: 'RECHAZADO' }), doc(), doc()];
    const movs = [
      mov(docs[0]!.id, { accion: 'DEVOLVER', motivoId: 'm', motivoDescripcion: 'Falta' }),
      mov(docs[0]!.id, { accion: 'DEVOLVER', motivoId: 'm', motivoDescripcion: 'Falta' }),
      mov(docs[1]!.id, { accion: 'RECHAZAR', motivoId: 'r' }),
    ];
    const r = devolucionesYRechazos(docs, movs).datos;
    expect(r).toMatchObject({ tasaDevoluciones: 25, tasaRechazos: 25 });
    expect(r.porMotivo).toEqual([
      { accion: 'DEVOLVER', motivo: 'Falta', total: 2 },
      { accion: 'RECHAZAR', motivo: 'Sin motivo', total: 1 },
    ]);
    expect(devolucionesYRechazos([], []).datos.tasaDevoluciones).toBe(0);
  });

  it('montos en trámite suma solo los de valor en curso, en balboas y por grupo', () => {
    const valor = (extra: Partial<DocSig>) =>
      doc({
        categoria: 'VALOR',
        claseValor: 'ORDEN_COMPRA',
        monto: '100.10',
        subtipoId: 's',
        subtipoNombre: 'Bienes',
        terceroId: 't1',
        terceroNombre: 'Proveedor',
        ...extra,
      });
    const docs = [
      valor({}),
      valor({ estado: 'DEVUELTO', monto: '200.20' }),
      valor({ estado: 'FINALIZADO', monto: '999.00' }),
      valor({ subtipoId: null, terceroId: null, claseValor: 'CONTRATO', monto: '0.05' }),
      doc(),
    ];
    const m = montosEnTramite(docs).datos as {
      total: string;
      porClaseValor: {
        claseValor: string;
        documentosRegistrados: number;
        montoEnTramite: string;
      }[];
      porSubtipo: { documentos: number }[];
      porTercero: { monto: string }[];
    };
    expect(m.total).toBe('300.35');
    expect(m.porClaseValor.find((c) => c.claseValor === 'ORDEN_COMPRA')).toMatchObject({
      documentosRegistrados: 3,
      montoEnTramite: '300.30',
    });
    expect(m.porClaseValor.find((c) => c.claseValor === 'COBRO')!.documentosRegistrados).toBe(0);
    expect(m.porSubtipo).toHaveLength(1);
    expect(m.porTercero[0]!.monto).toBe('300.30');
  });

  it('los grupos con nombre omiten los confidenciales ocultos pero el total los cuenta (BR-62)', () => {
    const base = {
      categoria: 'VALOR' as const,
      claseValor: 'ORDEN_COMPRA' as const,
      monto: '50.00',
      subtipoId: 's',
      subtipoNombre: 'Bienes',
      terceroId: 't1',
      terceroNombre: 'Proveedor',
    };
    const secreto = doc({ ...base, confidencial: true });
    const abierto = doc(base);
    const m = montosEnTramite([secreto, abierto], new Set([secreto.id])).datos as {
      total: string;
      porTercero: { documentos: number; monto: string }[];
      porSubtipo: { documentos: number }[];
    };
    expect(m.total).toBe('100.00');
    expect(m.porTercero).toEqual([expect.objectContaining({ documentos: 1, monto: '50.00' })]);
    expect(m.porSubtipo[0]!.documentos).toBe(1);
    const carga = cargaDeTrabajo(
      [doc({ responsableId: 'x', responsableNombre: 'X', id: 'oculto' })],
      contexto(['oculto']),
    );
    expect((carga.datos as { porUsuario: unknown[] }).porUsuario).toEqual([]);
  });

  it('los vencimientos agrupan cobros y contratos en curso por tramo de días', () => {
    const v = (dias: number | null, extra: Partial<DocSig> = {}) =>
      doc({
        categoria: 'VALOR',
        claseValor: 'COBRO',
        monto: '10.00',
        fechaVencimiento:
          dias === null
            ? null
            : new Date(Date.parse('2026-12-14T00:00:00Z') + dias * 86_400_000)
                .toISOString()
                .slice(0, 10),
        ...extra,
      });
    const r = vencimientos(
      [
        v(-3),
        v(0),
        v(30),
        v(31),
        v(90),
        v(120),
        v(null),
        v(5, { claseValor: 'OTRO' }),
        v(5, { estado: 'FINALIZADO' }),
      ],
      contexto(),
    ).datos as { tramos: { tramo: string; documentos: number; monto: string }[] };
    expect(r.tramos.map((t) => [t.tramo, t.documentos])).toEqual([
      ['VENCIDOS', 1],
      ['0_30', 2],
      ['31_60', 1],
      ['61_90', 1],
    ]);
    expect(r.tramos[1]!.monto).toBe('20.00');
  });

  it('los anulados tienen su contador y su motivo', () => {
    const a = doc({ estado: 'ANULADO' });
    const b = doc({ estado: 'ANULADO' });
    const r = anulados(
      [a, b, doc()],
      [
        mov(a.id, { accion: 'ANULAR', motivoDescripcion: 'Error' }),
        mov(b.id, { accion: 'ANULAR' }),
        mov(a.id, { accion: 'APROBAR' }),
      ],
    ).datos;
    expect(r).toEqual({
      total: 2,
      porMotivo: [
        { motivo: 'Error', total: 1 },
        { motivo: 'Sin motivo', total: 1 },
      ],
    });
  });

  it('el resumen reúne los indicadores principales', () => {
    const a = doc({ estado: 'FINALIZADO' });
    const r = resumen(
      [a, doc({ estado: 'ANULADO' })],
      [mov(a.id, { estadoNuevo: 'FINALIZADO' })],
      contexto(),
    );
    expect(r.datos).toMatchObject({
      documentosRegistrados: 2,
      documentosAnulados: 1,
      cumplimientoPlazos: 100,
      metaCumplimiento: 90,
      montosEnTramite: '0.00',
      moneda: 'PAB',
    });
  });
});

describe('TEC: series para los gráficos (docs/08)', () => {
  it('BR-80: composición por tipo y estado, de mayor a menor', () => {
    const docs = [
      doc({ tipoCodigo: 'B', estado: 'EN_TRAMITE' }),
      doc({ tipoCodigo: 'A', estado: 'FINALIZADO' }),
      doc({ tipoCodigo: 'A', estado: 'DEVUELTO' }),
    ];
    const d = volumen(docs, 'mes').datos as { porTipo: Record<string, unknown>[] };
    expect(d.porTipo.map((t) => [t.tipo, t.total])).toEqual([
      ['A', 2],
      ['B', 1],
    ]);
    expect(d.porTipo[0]).toMatchObject({ finalizado: 1, devuelto: 1, enTramite: 0 });
  });

  it('BR-82: tiempos por etapa, mediana e histograma', () => {
    const a = doc({ estado: 'FINALIZADO', creadoEn: new Date('2026-12-01T14:00:00Z') });
    const movs = [
      mov(a.id, { etapaNombre: 'Revisión', duracionOficinaSeg: 2 * 86_400 }),
      mov(a.id, {
        etapaNombre: 'Revisión',
        estadoNuevo: 'FINALIZADO',
        duracionOficinaSeg: 4 * 86_400,
        ocurridoEn: new Date('2026-12-04T14:00:00Z'),
      }),
    ];
    const d = tiempos([a], movs, contexto()).datos as {
      porEtapa: unknown[];
      histograma: { tramo: string; documentos: number }[];
    };
    expect(d.porEtapa).toEqual([{ etapa: 'Revisión', acciones: 2, promedioDias: 3, p90Dias: 4 }]);
    expect(d.histograma[0]).toEqual({ tramo: '0 a 5', documentos: 1 });
    expect(d.histograma.slice(1).every((h) => h.documentos === 0)).toBe(true);
  });

  it('BR-90: cumplimiento por mes con la meta', () => {
    const a = doc({});
    const d = cumplimiento([a], [mov(a.id), mov(a.id, { vencido: true })], contexto()).datos as {
      porPeriodo: unknown[];
    };
    expect(d.porPeriodo).toEqual([{ periodo: '2026-12', acciones: 2, porcentaje: 50, meta: 90 }]);
  });

  it('BR-83: la antigüedad de los vencidos se reparte por tramos de días en la oficina', () => {
    const hace = (dias: number) => new Date(AHORA.getTime() - dias * 86_400_000);
    const docs = [10, 50, 70, 100].map((n) =>
      doc({ semaforo: 'VENCIDO', oficinaIngresoEn: hace(n), areaActualId: 'mesa' }),
    );
    const d = cuellosDeBotella(docs, contexto()).datos as { antiguedad: unknown[] };
    expect(d.antiguedad).toEqual([
      { areaId: 'mesa', oficina: 'Mesa', hasta45: 1, de45a60: 1, de60a90: 1, mas90: 1 },
    ]);
  });

  it('BR-62: las acciones por persona omiten los documentos que no se pueden abrir', () => {
    const a = doc({});
    const b = doc({ estado: 'FINALIZADO' });
    const quien = { usuarioId: 'u1', usuarioNombre: 'Ana' };
    const movs = [mov(a.id, quien), mov(b.id, { ...quien, accion: 'RECHAZAR' })];
    const d = cargaDeTrabajo([a, b], contexto([b.id]), movs).datos as {
      accionesPorUsuario: unknown[];
      pendientesYResueltos: unknown[];
    };
    expect(d.accionesPorUsuario).toEqual([
      { usuarioId: 'u1', nombre: 'Ana', aprobar: 1, devolver: 0, rechazar: 0, reenviar: 0 },
    ]);
    expect(d.pendientesYResueltos).toEqual([
      { areaId: 'mesa', oficina: 'Mesa', pendientes: 1, resueltos: 2 },
    ]);
  });

  it('BR-35: la matriz de devoluciones dice quién devuelve y a dónde; los rechazos, por tipo', () => {
    const a = doc({ tipoCodigo: 'MEMO', estado: 'RECHAZADO' });
    const movs = [
      mov(a.id, { accion: 'DEVOLVER' }),
      mov(a.id, { accion: 'DEVOLVER', etapaDestinoNombre: 'Revisión' }),
    ];
    const d = devolucionesYRechazos([a], movs, contexto()).datos;
    expect(d.matriz).toEqual([
      { oficina: 'Mesa', destino: 'Oficina de origen', total: 1 },
      { oficina: 'Mesa', destino: 'Revisión', total: 1 },
    ]);
    expect(d.rechazosPorTipo).toEqual([{ tipo: 'MEMO', documentos: 1, rechazados: 1 }]);
  });
});
