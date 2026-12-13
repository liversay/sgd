import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { servidor } from './setup';

export const perfil = {
  id: '0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0001',
  nombreCompleto: 'Ana Pérez',
  cargo: null,
  area: null,
  esJefeDe: [],
  debeCambiarContrasena: false,
  roles: [],
  configuracion: {
    zonaHoraria: 'America/Panama',
    plazoOficinaDias: 30,
    semaforoPorcentajeAviso: 75,
    pdfMaxMb: 20,
  },
  permisos: [],
};

export const conSesion = () => HttpResponse.json({ datos: perfil });
export const errorApi = (status: number, codigo: string, mensaje: string, headers = {}) =>
  HttpResponse.json({ error: { codigo, mensaje, traceId: 't1' } }, { status, headers });
export const sinSesion = () => errorApi(401, 'NO_AUTENTICADO', 'Debe iniciar sesión.');

/** Responde `GET /api/v1/sesion` y `salud`; devuelve cuántas veces se consultó la sesión. */
export function responderSesion(resolver: () => Response) {
  const consultas = { total: 0 };
  servidor.use(
    http.get('*/api/v1/sesion', () => {
      consultas.total += 1;
      return resolver();
    }),
    http.get('*/api/v1/salud', () =>
      HttpResponse.json({ datos: { estado: 'ok', baseDatos: 'ok' } }),
    ),
  );
  return consultas;
}

export function montar(elemento: ReactNode): {
  cliente: QueryClient;
  unmount: () => void;
  container: HTMLElement;
} {
  const cliente = new QueryClient();
  const { container, unmount } = render(
    <QueryClientProvider client={cliente}>{elemento}</QueryClientProvider>,
  );
  return { cliente, container, unmount };
}
