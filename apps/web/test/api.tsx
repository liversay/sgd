import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { InterfazProvider, ZonaAvisos } from '../src/components/interfaz';
import { crearClienteConsultas } from '../src/lib/cliente-consultas';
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
    http.get('*/api/v1/notificaciones/no-leidas/conteo', () =>
      HttpResponse.json({ datos: { total: 0 } }),
    ),
    http.get('*/api/v1/bandejas/resumen', () => HttpResponse.json({ datos: {} })),
  );
  return consultas;
}

export function montar(elemento: ReactNode): {
  cliente: QueryClient;
  unmount: () => void;
  container: HTMLElement;
} {
  // El mismo cliente que la SPA: recarga los datos tras una edición concurrente (412).
  const cliente = crearClienteConsultas();
  const { container, unmount } = render(
    <QueryClientProvider client={cliente}>
      <InterfazProvider>
        <ZonaAvisos />
        {elemento}
      </InterfazProvider>
    </QueryClientProvider>,
  );
  return { cliente, container, unmount };
}

/** Responde el diálogo de confirmación que abre una acción: pulsa el botón que confirma (el último). */
export async function confirmarDialogo(nombre?: string | RegExp) {
  const dialogo = await screen.findByRole('alertdialog');
  const botones = within(dialogo).getAllByRole('button', nombre ? { name: nombre } : {});
  fireEvent.click(botones[botones.length - 1]!);
}

/** Cancela el diálogo de confirmación. */
export async function cancelarDialogo() {
  const dialogo = await screen.findByRole('alertdialog');
  fireEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
}
