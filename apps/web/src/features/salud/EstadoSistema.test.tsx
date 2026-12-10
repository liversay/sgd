import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { perfil } from '../../../test/api';
import { servidor } from '../../../test/setup';
import { App } from '../../App';
import { EstadoSistema } from './EstadoSistema';

const conectada = () => HttpResponse.json({ datos: { estado: 'ok', baseDatos: 'ok' } });
const caida = () =>
  HttpResponse.json(
    { error: { codigo: 'SERVICIO_NO_DISPONIBLE', mensaje: 'Sin base de datos' } },
    { status: 503 },
  );

function responderSalud(resolver: () => Response | Promise<Response>) {
  servidor.use(http.get('*/api/v1/salud', resolver));
}

const sinReintentos = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

function montar(elemento: ReactNode = <EstadoSistema />, cliente = sinReintentos()) {
  render(<QueryClientProvider client={cliente}>{elemento}</QueryClientProvider>);
  return cliente;
}

describe('EstadoSistema', () => {
  afterEach(() => onlineManager.setOnline(true));

  it('TEC: indica que está comprobando mientras no hay respuesta', () => {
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
  ])('TEC: con %s muestra el estado correspondiente', async (_caso, resolver, estado) => {
    responderSalud(resolver);
    montar();
    expect(await screen.findByText(`Base de datos: ${estado}`)).toBeDefined();
  });

  it('TEC: deja de mostrar «conectada» si una comprobación posterior falla', async () => {
    responderSalud(conectada);
    const cliente = montar();
    await screen.findByText('Base de datos: conectada');

    responderSalud(caida);
    await cliente.refetchQueries();

    expect(await screen.findByText('Base de datos: sin conexión')).toBeDefined();
  });

  it('TEC: consulta la API aunque el navegador se declare sin red', async () => {
    onlineManager.setOnline(false);
    responderSalud(conectada);
    montar();
    expect(await screen.findByText('Base de datos: conectada')).toBeDefined();
  });

  it('TEC: muestra «sin conexión» si la API no responde a tiempo', async () => {
    responderSalud(() => new Promise<Response>(() => {}));
    montar(<EstadoSistema tiempoMaximoMs={50} />);
    expect(await screen.findByText('Base de datos: sin conexión')).toBeDefined();
  });

  it('TEC: espera como máximo 5 segundos por defecto', async () => {
    const limite = vi.spyOn(AbortSignal, 'timeout');
    responderSalud(conectada);
    montar();
    await screen.findByText('Base de datos: conectada');
    expect(limite).toHaveBeenCalledWith(5000);
    limite.mockRestore();
  });

  it('TEC: no reintenta aunque el cliente de consultas sí lo haga', async () => {
    let peticiones = 0;
    responderSalud(() => {
      peticiones += 1;
      return caida();
    });
    montar(<EstadoSistema />, new QueryClient());
    expect(await screen.findByText('Base de datos: sin conexión')).toBeDefined();
    expect(peticiones).toBe(1);
  });

  it('TEC: la página muestra el encabezado del sistema y su estado', async () => {
    responderSalud(conectada);
    servidor.use(http.get('*/api/v1/sesion', () => HttpResponse.json({ datos: perfil })));
    montar(<App />);
    expect(screen.getByRole('heading', { name: 'Sistema de Gestión Documental' })).toBeDefined();
    expect(await screen.findByText('Base de datos: conectada')).toBeDefined();
  });
});
