import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { IndicadorSig } from '@/lib/sig-api';
import { GraficosIndicador } from './GraficosIndicador';
import { Barras, Lineas } from './graficos';

const DATOS: Record<string, unknown> = {
  volumen: {
    periodos: [{ periodo: '2026-11', registrados: 4, finalizados: 1 }],
    porTipo: [{ tipo: 'MEMO', enTramite: 2, finalizado: 1 }],
  },
  tiempos: {
    porOficina: [{ oficina: 'Legal', medianaDias: 3, p90Dias: 9 }],
    porEtapa: [{ etapa: 'Revisión', promedioDias: 4 }],
    histograma: [{ tramo: '0 a 5', documentos: 2 }],
  },
  cumplimiento: {
    meta: 90,
    porOficina: [{ oficina: 'Legal', porcentaje: 75 }],
    porPeriodo: [{ periodo: '2026-11', porcentaje: 75, meta: 90 }],
  },
  'cuellos-botella': {
    cuellos: [{ oficina: 'Legal', etapa: 'Revisión', porVencer: 1, vencidos: 2 }],
    antiguedad: [{ oficina: 'Legal', hasta45: 1, mas90: 1 }],
  },
  'carga-trabajo': {
    porOficina: [{ oficina: 'Legal', pendientes: 5, conElRegistrador: 1 }],
    pendientesYResueltos: [{ oficina: 'Legal', pendientes: 5, resueltos: 8 }],
    accionesPorUsuario: [{ nombre: 'Ana', aprobar: 3, devolver: 1 }],
  },
  'devoluciones-rechazos': {
    porMotivo: [
      { accion: 'DEVOLVER', motivo: 'Falta firma', total: 1 },
      { accion: 'RECHAZAR', motivo: 'No procede', total: 3 },
    ],
    rechazosPorTipo: [{ tipo: 'OC', rechazados: 2 }],
  },
  'montos-en-tramite': {
    porClaseValor: [{ claseValor: 'COBRO', montoEnTramite: '100.00' }],
    porSubtipo: [{ grupo: 'OC', nombre: 'Bienes', monto: '50.00' }],
    porTercero: [{ nombre: 'Papelería', monto: '50.00' }],
  },
  vencimientos: { tramos: [{ tramo: '0_30', documentos: 2, monto: '10.00' }] },
  anulados: { porMotivo: [{ motivo: 'Duplicado', total: 2 }] },
};

const ESPERADO: Record<string, string[]> = {
  volumen: ['Documentos registrados y finalizados', 'Composición por tipo y estado'],
  tiempos: ['Días promedio por etapa'],
  cumplimiento: ['Acciones a tiempo por oficina', 'Cumplimiento por mes (%)'],
  'cuellos-botella': ['Antigüedad de los vencidos (días en la oficina)'],
  'carga-trabajo': ['Pendientes frente a resueltos por oficina', 'Acciones por persona'],
  'devoluciones-rechazos': ['Motivos de devolución y de rechazo (Pareto)', 'Rechazados por tipo'],
  'montos-en-tramite': ['Monto en trámite por tipo y subtipo'],
  vencimientos: ['Cobros y contratos por fecha de vencimiento'],
  anulados: ['Anulaciones por motivo'],
};

describe('gráficos del SIG (docs/08)', () => {
  it.each(Object.keys(ESPERADO))('TEC: %s dibuja sus gráficos', (indicador) => {
    render(<GraficosIndicador indicador={indicador as IndicadorSig} datos={DATOS[indicador]} />);
    for (const titulo of ESPERADO[indicador]!) {
      expect(screen.getByRole('figure', { name: titulo })).toBeTruthy();
    }
  });

  it('TEC: sin datos no dibuja nada', () => {
    for (const indicador of [...Object.keys(ESPERADO), 'resumen']) {
      render(<GraficosIndicador indicador={indicador as IndicadorSig} datos={{}} />);
    }
    expect(screen.queryByRole('figure')).toBeNull();
  });

  it('TEC: el Pareto ordena de mayor a menor con el acumulado', () => {
    render(
      <GraficosIndicador
        indicador="devoluciones-rechazos"
        datos={DATOS['devoluciones-rechazos']}
      />,
    );
    expect(screen.getByText('3 · 75 % acum.')).toBeTruthy();
    expect(screen.getByText('1 · 100 % acum.')).toBeTruthy();
  });

  it('TEC: avisa cuando hay más barras de las que caben', () => {
    render(
      <Barras
        titulo="T"
        puntos={Array.from({ length: 14 }, (_, i) => ({ nombre: `N${i}`, valor: i }))}
      />,
    );
    expect(screen.getByText(/Se grafican 12 de 14/)).toBeTruthy();
  });

  it('TEC: al enfocar un período se leen sus valores', () => {
    render(
      <Lineas
        titulo="L"
        periodos={['ene', 'feb']}
        series={[{ nombre: 'Registrados', color: '#000', valores: [2, 7] }]}
      />,
    );
    expect(screen.getByText('feb: Registrados 7')).toBeTruthy();
    fireEvent.focus(screen.getByLabelText('ene: Registrados 2'));
    expect(screen.getByText('ene: Registrados 2')).toBeTruthy();
  });
});
