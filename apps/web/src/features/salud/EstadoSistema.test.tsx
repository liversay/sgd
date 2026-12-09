import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { servidor } from '../../../test/setup';
import { App } from '../../App';
import { EstadoSistema } from './EstadoSistema';

const conectada = () => HttpResponse.json({ datos: { estado: 'ok', baseDatos: 'ok' } });
const caida = () =>
  HttpResponse.json(
    { error: { codigo: 'SERVICIO_NO_DISPONIBLE', mensaje: 'Sin base de datos' } },
    { status: 503 },
  );

function responderSalud(resolver: () => Response) {
  servidor.use(http.get('*/api/v1/salud', resolver));
}

function montar(elemento: ReactNode = <EstadoSistema />) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={cliente}>{elemento}</QueryClientProvider>);
  return cliente;
}

describe('EstadoSistema', () => {
  afterEach(() => onlineManager.setOnline(true));

  it('CA-INF-01: indica que está comprobando mientras no hay respuesta', () => {
    responderSalud(conectada);
    montar();
    expect(screen.getByText('Base de datos: comprobando…')).toBeDefined();
  });

  it.each([
    ['un 200 válido', conectada, 'conectada'],
    ['un 503', caida, 'sin conexión'],
    ['un error de red', () => HttpResponse.error(), 'sin conexión'],
    ['un 200 con HTML', () => HttpResponse.html('<!doctype html><p>hola</p>'), 'sin conexión'],
    ['un 200 con otro JSON', () => HttpResponse.json({ datos: {} }), 'sin conexión'],
  ])('CA-INF-01: con %s muestra el estado correspondiente', async (_caso, resolver, estado) => {
    responderSalud(resolver);
    montar();
    expect(await screen.findByText(`Base de datos: ${estado}`)).toBeDefined();
  });

  it('CA-INF-01: deja de mostrar «conectada» si una comprobación posterior falla', async () => {
    responderSalud(conectada);
    const cliente = montar();
    await screen.findByText('Base de datos: conectada');

    responderSalud(caida);
    await cliente.refetchQueries();

    expect(await screen.findByText('Base de datos: sin conexión')).toBeDefined();
  });

  it('CA-INF-01: consulta la API aunque el navegador se declare sin red', async () => {
    onlineManager.setOnline(false);
    responderSalud(conectada);
    montar();
    expect(await screen.findByText('Base de datos: conectada')).toBeDefined();
  });

  it('CA-INF-01: la página muestra el encabezado del sistema y su estado', async () => {
    responderSalud(conectada);
    montar(<App />);
    expect(screen.getByRole('heading', { name: 'Sistema de Gestión Documental' })).toBeDefined();
    expect(await screen.findByText('Base de datos: conectada')).toBeDefined();
  });
});
