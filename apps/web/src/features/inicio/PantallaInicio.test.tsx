import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { conSesion, montar, responderSesion } from '../../../test/api';
import { servidor } from '../../../test/setup';
import { PantallaInicio } from './PantallaInicio';
import { SECCIONES } from './secciones';

const elemento = (numero: string, venceEn: string | null, semaforo: string | null) => ({
  id: numero,
  numero,
  categoria: 'ADMINISTRATIVO',
  tipo: { id: 't', codigo: 'MEMO', nombre: 'Memorando' },
  asunto: `Asunto ${numero}`,
  estado: 'EN_TRAMITE',
  etapaActual: null,
  areaActual: null,
  responsable: null,
  oficinaIngresoEn: null,
  oficinaVenceEn: venceEn,
  semaforo,
});

function servir({ resumen = true, bandejas = true } = {}) {
  responderSesion(conSesion);
  const pedidas: string[] = [];
  servidor.use(
    http.get('*/api/v1/bandejas/resumen', () => {
      pedidas.push('resumen');
      return resumen
        ? HttpResponse.json({
            datos: {
              administrativos: {
                total: 4,
                porSemaforo: { EN_TIEMPO: 2, POR_VENCER: 1, VENCIDO: 1 },
                devueltos: 0,
              },
              valor: {
                total: 2,
                porSemaforo: { EN_TIEMPO: 1, POR_VENCER: 1, VENCIDO: 0 },
                devueltos: 1,
              },
            },
          })
        : HttpResponse.json(
            { error: { codigo: 'ERROR_INTERNO', mensaje: 'x', traceId: 't' } },
            { status: 500 },
          );
    }),
    http.get('*/api/v1/bandejas/administrativos', () =>
      HttpResponse.json({
        datos: bandejas
          ? [
              elemento('SGD-2026-000003', '2026-12-20T05:00:00Z', 'EN_TIEMPO'),
              elemento('SGD-2026-000001', '2026-12-10T05:00:00Z', 'VENCIDO'),
              elemento('SGD-2026-000009', null, null),
            ]
          : [],
      }),
    ),
    // Una bandeja que falla no impide mostrar la otra.
    http.get('*/api/v1/bandejas/valor', () =>
      HttpResponse.json(
        { error: { codigo: 'SIN_PERMISO', mensaje: 'x', traceId: 't' } },
        { status: 403 },
      ),
    ),
  );
  return pedidas;
}

const SECCION = (id: string) => SECCIONES.filter((s) => s.id === id);

describe('PantallaInicio', () => {
  it('TEC: saluda por el nombre y suma los pendientes de ambas categorías', async () => {
    servir();
    montar(
      <PantallaInicio secciones={[...SECCION('bandeja'), ...SECCION('registro')]} verBandeja />,
    );
    expect(await screen.findByRole('heading', { name: 'Hola, Ana', level: 1 })).toBeTruthy();
    const tarjetas = (await screen.findAllByRole('term')).map((dt) => [
      dt.textContent,
      dt.nextElementSibling?.textContent,
    ]);
    expect(tarjetas.map(([t]) => t)).toEqual(['Pendientes', 'Por vencer', 'Vencidos', 'Devueltos']);
    expect(tarjetas.map(([, v]) => v?.match(/^\d+/)?.[0])).toEqual(['6', '2', '1', '1']);
    expect(screen.getByRole('button', { name: 'Registrar un documento' })).toBeTruthy();
  });

  it('TEC: lista primero lo que vence antes y omite lo que no tiene plazo', async () => {
    servir();
    montar(<PantallaInicio secciones={SECCION('bandeja')} verBandeja />);
    await screen.findByRole('heading', { name: 'Lo que vence primero' });
    const filas = within(
      screen.getByRole('heading', { name: 'Lo que vence primero' }).parentElement!,
    ).getAllByRole('link');
    expect(filas.map((a) => a.textContent?.slice(0, 15))).toEqual([
      'SGD-2026-000001',
      'SGD-2026-000003',
    ]);
    expect(within(filas[0]!).getByText('Vencido')).toBeTruthy();
  });

  it('TEC: si el resumen falla lo dice y no muestra tarjetas', async () => {
    servir({ resumen: false });
    montar(<PantallaInicio secciones={SECCION('bandeja')} verBandeja />);
    expect(await screen.findByText('No se pudo cargar el resumen de la bandeja.')).toBeTruthy();
    expect(screen.queryByRole('term')).toBeNull();
  });

  it('TEC: sin bandeja no pide el resumen ni ofrece registrar', async () => {
    const pedidas = servir();
    montar(<PantallaInicio secciones={SECCION('consulta')} verBandeja={false} />);
    await screen.findByRole('heading', { name: 'Hola, Ana', level: 1 });
    expect(screen.queryByRole('heading', { name: 'Estado del sistema' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Su trabajo pendiente' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Registrar un documento' })).toBeNull();
    expect(pedidas).toEqual([]);
  });

  it('TEC: sin ninguna sección avisa que falta un rol', async () => {
    servir({ bandejas: false });
    montar(<PantallaInicio secciones={[]} verBandeja={false} />);
    expect(
      await screen.findByText(
        'Su usuario todavía no tiene permisos. Pida al administrador que le asigne un rol.',
      ),
    ).toBeTruthy();
  });
});
