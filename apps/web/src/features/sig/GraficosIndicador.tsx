import type { IndicadorSig } from '@/lib/sig-api';
import { Apiladas, Barras, ESTADO_PLAZO, Lineas, SERIES, TRAMOS_ROJOS, Treemap } from './graficos';

type Fila = Record<string, unknown>;

const filas = (datos: unknown, clave: string): Fila[] => {
  const v = (datos as Record<string, unknown> | null)?.[clave];
  return Array.isArray(v) ? (v as Fila[]) : [];
};
const t = (v: unknown, otro = '—') => (typeof v === 'string' && v !== '' ? v : otro);
const n = (v: unknown) => Number(v ?? 0) || 0;
const dinero = (v: unknown) =>
  `B/. ${n(v).toLocaleString('es-PA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const serie = (nombres: string[], colores: readonly string[] = SERIES) =>
  nombres.map((nombre, i) => ({ nombre, color: colores[i]! }));

const CLASE: Record<string, string> = {
  ORDEN_COMPRA: 'Órdenes de compra',
  COBRO: 'Cobros',
  CONTRATO: 'Contratos',
  OTRO: 'Otros',
};
const TRAMO: Record<string, string> = {
  VENCIDOS: 'Ya vencidos',
  '0_30': '0 a 30 días',
  '31_60': '31 a 60 días',
  '61_90': '61 a 90 días',
};
const ACCION: Record<string, string> = { DEVOLVER: 'Devolución', RECHAZAR: 'Rechazo' };

/** Pareto: de mayor a menor, con el porcentaje acumulado al lado. */
function pareto(xs: Fila[], nombre: (f: Fila) => string) {
  const orden = [...xs].sort((a, b) => n(b.total) - n(a.total));
  const todo = orden.reduce((s, f) => s + n(f.total), 0) || 1;
  let acumulado = 0;
  return orden.map((f) => {
    acumulado += n(f.total);
    return {
      nombre: nombre(f),
      valor: n(f.total),
      etiqueta: `${n(f.total)} · ${Math.round((acumulado / todo) * 100)} % acum.`,
    };
  });
}

/** Los gráficos de cada indicador, según las visualizaciones de docs/08. */
export function GraficosIndicador({
  indicador,
  datos,
}: {
  indicador: IndicadorSig;
  datos: unknown;
}) {
  const d = (datos ?? {}) as Record<string, unknown>;
  switch (indicador) {
    case 'volumen': {
      const p = filas(d, 'periodos');
      const estados = ['enTramite', 'devuelto', 'finalizado', 'rechazado', 'archivado', 'anulado'];
      return (
        <>
          <Lineas
            titulo="Documentos registrados y finalizados"
            periodos={p.map((x) => t(x.periodo))}
            series={[
              { nombre: 'Registrados', color: SERIES[0], valores: p.map((x) => n(x.registrados)) },
              { nombre: 'Finalizados', color: SERIES[1], valores: p.map((x) => n(x.finalizados)) },
            ]}
          />
          <Apiladas
            titulo="Composición por tipo y estado"
            series={serie([
              'En trámite',
              'Devuelto',
              'Finalizado',
              'Rechazado',
              'Archivado',
              'Anulado',
            ])}
            filas={filas(d, 'porTipo').map((x) => ({
              nombre: t(x.tipo),
              valores: estados.map((e) => n(x[e])),
            }))}
          />
        </>
      );
    }
    case 'tiempos':
      return (
        <>
          <Barras
            titulo="Días en cada oficina (mediana; la marca es el percentil 90)"
            referencia={{ valor: 30, etiqueta: 'plazo de 30 días' }}
            puntos={filas(d, 'porOficina')
              .map((x) => ({ nombre: t(x.oficina), valor: n(x.medianaDias), marca: n(x.p90Dias) }))
              .sort((a, b) => b.valor - a.valor)}
          />
          <Barras
            titulo="Días promedio por etapa"
            puntos={filas(d, 'porEtapa').map((x) => ({
              nombre: t(x.etapa),
              valor: n(x.promedioDias),
            }))}
          />
          <Barras
            titulo="Ciclo total de los finalizados (documentos por tramo de días hábiles)"
            puntos={filas(d, 'histograma').map((x) => ({
              nombre: `${t(x.tramo)} días`,
              valor: n(x.documentos),
            }))}
          />
        </>
      );
    case 'cumplimiento': {
      const meta = n(d.meta);
      const p = filas(d, 'porPeriodo');
      return (
        <>
          <Barras
            titulo="Acciones a tiempo por oficina"
            referencia={{ valor: meta, etiqueta: `meta de ${meta} %` }}
            puntos={filas(d, 'porOficina').map((x) => ({
              nombre: t(x.oficina),
              valor: n(x.porcentaje),
              etiqueta: `${n(x.porcentaje)} %`,
            }))}
          />
          <Lineas
            titulo="Cumplimiento por mes (%)"
            periodos={p.map((x) => t(x.periodo))}
            series={[
              { nombre: 'A tiempo', color: SERIES[0], valores: p.map((x) => n(x.porcentaje)) },
              { nombre: 'Meta', color: SERIES[1], valores: p.map((x) => n(x.meta)) },
            ]}
          />
        </>
      );
    }
    case 'cuellos-botella':
      return (
        <>
          <Apiladas
            titulo="Documentos por vencer y vencidos, por oficina y etapa"
            series={serie(
              ['Por vencer', 'Vencidos'],
              [ESTADO_PLAZO.porVencer, ESTADO_PLAZO.vencido],
            )}
            filas={filas(d, 'cuellos').map((x) => ({
              nombre: `${t(x.oficina)} · ${t(x.etapa, 'oficina de origen')}`,
              valores: [n(x.porVencer), n(x.vencidos)],
            }))}
          />
          <Apiladas
            titulo="Antigüedad de los vencidos (días en la oficina)"
            series={serie(['Menos de 45', '45 a 59', '60 a 89', '90 o más'], TRAMOS_ROJOS)}
            filas={filas(d, 'antiguedad').map((x) => ({
              nombre: t(x.oficina),
              valores: [n(x.hasta45), n(x.de45a60), n(x.de60a90), n(x.mas90)],
            }))}
          />
        </>
      );
    case 'carga-trabajo':
      return (
        <>
          <Apiladas
            titulo="En trámite por oficina"
            series={serie(['En una etapa', 'Con el registrador'])}
            filas={filas(d, 'porOficina').map((x) => ({
              nombre: t(x.oficina),
              valores: [n(x.pendientes) - n(x.conElRegistrador), n(x.conElRegistrador)],
            }))}
          />
          <Apiladas
            agrupadas
            titulo="Pendientes frente a resueltos por oficina"
            series={serie(['Pendientes', 'Resueltos'])}
            filas={filas(d, 'pendientesYResueltos').map((x) => ({
              nombre: t(x.oficina),
              valores: [n(x.pendientes), n(x.resueltos)],
            }))}
          />
          <Apiladas
            titulo="Acciones por persona"
            series={serie(['Aprobar', 'Devolver', 'Rechazar', 'Reenviar'])}
            filas={filas(d, 'accionesPorUsuario').map((x) => ({
              nombre: t(x.nombre),
              valores: [n(x.aprobar), n(x.devolver), n(x.rechazar), n(x.reenviar)],
            }))}
          />
        </>
      );
    case 'devoluciones-rechazos':
      return (
        <>
          <Barras
            titulo="Motivos de devolución y de rechazo (Pareto)"
            puntos={pareto(
              filas(d, 'porMotivo'),
              (f) => `${ACCION[t(f.accion)] ?? t(f.accion)}: ${t(f.motivo)}`,
            )}
          />
          <Barras
            titulo="Rechazados por tipo"
            puntos={filas(d, 'rechazosPorTipo').map((x) => ({
              nombre: t(x.tipo),
              valor: n(x.rechazados),
            }))}
          />
        </>
      );
    case 'montos-en-tramite':
      return (
        <>
          <Barras
            titulo="Monto en trámite por clase de valor"
            puntos={filas(d, 'porClaseValor').map((x) => ({
              nombre: CLASE[t(x.claseValor)] ?? t(x.claseValor),
              valor: n(x.montoEnTramite),
              etiqueta: dinero(x.montoEnTramite),
            }))}
          />
          <Treemap
            titulo="Monto en trámite por tipo y subtipo"
            nodos={filas(d, 'porSubtipo').map((x) => ({
              grupo: t(x.grupo, 'Otros'),
              nombre: t(x.nombre),
              valor: n(x.monto),
              etiqueta: dinero(x.monto),
            }))}
          />
          <Barras
            titulo="Los diez terceros con más monto en trámite"
            puntos={filas(d, 'porTercero')
              .map((x) => ({ nombre: t(x.nombre), valor: n(x.monto), etiqueta: dinero(x.monto) }))
              .sort((a, b) => b.valor - a.valor)
              .slice(0, 10)}
          />
        </>
      );
    case 'vencimientos':
      return (
        <Barras
          titulo="Cobros y contratos por fecha de vencimiento"
          puntos={filas(d, 'tramos').map((x) => ({
            nombre: TRAMO[t(x.tramo)] ?? t(x.tramo),
            valor: n(x.documentos),
            etiqueta: `${n(x.documentos)} · ${dinero(x.monto)}`,
          }))}
        />
      );
    case 'anulados':
      return (
        <Barras
          titulo="Anulaciones por motivo"
          puntos={pareto(filas(d, 'porMotivo'), (f) => t(f.motivo))}
        />
      );
    default:
      return null;
  }
}
