import { focusManager } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { conSesion, errorApi, montar, responderSesion, sinSesion } from '../../../test/api';
import { servidor } from '../../../test/setup';
import { App } from '../../App';

const MINUTO = 60_000;
const formulario = () => screen.findByRole('button', { name: 'Iniciar sesión' });
const botonCerrar = () => screen.findByRole('button', { name: 'Cerrar sesión' });

/** Sesión con estado: `sign-in` la abre y `sign-out` la cierra. */
function servidorConSesion(abierta: boolean) {
  const estado = { abierta, cierres: 0 };
  const consultas = responderSesion(() => (estado.abierta ? conSesion() : sinSesion()));
  servidor.use(
    http.post('*/api/auth/sign-in/email', () => {
      estado.abierta = true;
      return HttpResponse.json({ redirect: false });
    }),
    http.post('*/api/auth/sign-out', () => {
      estado.abierta = false;
      estado.cierres += 1;
      return HttpResponse.json({ success: true });
    }),
  );
  return { estado, consultas };
}

describe('GuardiaSesion', () => {
  afterEach(() => {
    vi.useRealTimers();
    focusManager.setFocused(undefined);
    localStorage.clear();
  });

  it('BR-61: sin sesión (401) muestra el formulario, consulta una sola vez y no el estado', async () => {
    const { consultas } = servidorConSesion(false);
    montar(<App />);
    expect(await formulario()).toBeDefined();
    expect(screen.queryByText(/Base de datos/)).toBeNull();
    await new Promise((listo) => setTimeout(listo, 50));
    expect(consultas.total).toBe(1);
  });

  it('TEC: indica que está comprobando la sesión mientras no hay respuesta', () => {
    servidorConSesion(true);
    montar(<App />);
    expect(screen.getByText('Comprobando la sesión…')).toBeDefined();
  });

  it('TEC: si no se puede consultar la sesión lo avisa y permite reintentar', async () => {
    let caida = true;
    responderSesion(() => (caida ? errorApi(500, 'ERROR_INTERNO', 'Error.') : conSesion()));
    montar(<App />);
    expect((await screen.findByRole('alert')).textContent).toBe(
      'No se pudo comprobar la sesión. Revise la conexión.',
    );
    expect(screen.queryByLabelText('Contraseña')).toBeNull();

    caida = false;
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await botonCerrar()).toBeDefined();
  });

  it('BR-61: al iniciar sesión se ve el estado del sistema y el botón de cierre', async () => {
    servidorConSesion(false);
    montar(<App />);
    await formulario();
    fireEvent.change(screen.getByLabelText('Correo electrónico'), {
      target: { value: 'ana@sgd.test' },
    });
    fireEvent.change(screen.getByLabelText('Contraseña'), {
      target: { value: 'ficticia-de-prueba' },
    });
    fireEvent.click(await formulario());

    expect(await screen.findByText('Base de datos: conectada')).toBeDefined();
    expect(await botonCerrar()).toBeDefined();
  });

  it('CA-AUT-04: cerrar sesión llama a sign-out, limpia la caché y vuelve al formulario', async () => {
    const { estado } = servidorConSesion(true);
    const { cliente } = montar(<App />);
    await screen.findByText('Base de datos: conectada');
    cliente.setQueryData(['documentos'], ['secreto']);

    fireEvent.click(await botonCerrar());

    expect(await formulario()).toBeDefined();
    expect(estado.cierres).toBe(1);
    expect(cliente.getQueryData(['documentos'])).toBeUndefined();
    expect(cliente.getQueryData(['salud'])).toBeUndefined();
    expect(cliente.getQueryData(['sesion'])).toBeNull();
  });

  it('TEC: si sign-out falla lo avisa y no aparenta haber cerrado la sesión', async () => {
    servidorConSesion(true);
    servidor.use(http.post('*/api/auth/sign-out', () => HttpResponse.error()));
    montar(<App />);
    fireEvent.click(await botonCerrar());
    expect((await screen.findByRole('alert')).textContent).toBe(
      'No se pudo cerrar la sesión. Inténtelo de nuevo.',
    );
    expect(await botonCerrar()).toBeDefined();
    expect(screen.queryByLabelText('Contraseña')).toBeNull();
  });

  it('BR-61: si la sesión deja de valer, la siguiente comprobación vuelve al formulario', async () => {
    const { estado } = servidorConSesion(true);
    montar(<App />);
    await botonCerrar();

    estado.abierta = false;
    act(() => focusManager.setFocused(false));
    act(() => focusManager.setFocused(true));

    expect(await formulario()).toBeDefined();
  });

  it('BR-61: al iniciar sesión no quedan datos de la sesión anterior en la caché', async () => {
    servidorConSesion(false);
    const { cliente } = montar(<App />);
    await formulario();
    cliente.setQueryData(['documentos'], ['de otra persona']);
    fireEvent.change(screen.getByLabelText('Correo electrónico'), {
      target: { value: 'ana@sgd.test' },
    });
    fireEvent.change(screen.getByLabelText('Contraseña'), {
      target: { value: 'ficticia-de-prueba' },
    });
    fireEvent.click(await formulario());

    await botonCerrar();
    await waitFor(() => expect(cliente.getQueryData(['documentos'])).toBeUndefined());
  });

  it('BR-61: 30 minutos sin actividad cierran la sesión; 29 no', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], shouldAdvanceTime: true });
    const { estado } = servidorConSesion(true);
    montar(<App />);
    await botonCerrar();

    await act(() => vi.advanceTimersByTimeAsync(29 * MINUTO));
    expect(estado.cierres).toBe(0);

    await act(() => vi.advanceTimersByTimeAsync(MINUTO));
    expect(await formulario()).toBeDefined();
    expect(estado.cierres).toBe(1);
  });
});
