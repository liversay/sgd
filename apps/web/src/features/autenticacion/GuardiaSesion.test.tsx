import { focusManager, useQuery } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { conSesion, errorApi, montar, perfil, responderSesion, sinSesion } from '../../../test/api';
import { servidor } from '../../../test/setup';
import { App } from '../../App';
import { GuardiaSesion } from './GuardiaSesion';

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

const revalidar = () => {
  act(() => focusManager.setFocused(false));
  act(() => focusManager.setFocused(true));
};
const marcarHace = (minutos: number) =>
  localStorage.setItem('sgd.ultimaActividad', String(Date.now() - minutos * MINUTO));
function iniciarSesion() {
  fireEvent.change(screen.getByLabelText('Correo electrónico'), {
    target: { value: 'ana@sgd.test' },
  });
  fireEvent.change(screen.getByLabelText('Contraseña'), {
    target: { value: 'ficticia-de-prueba' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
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

  it('BR-61: al reabrir con la inactividad vencida cierra sin mostrar el contenido', async () => {
    marcarHace(31);
    const { estado } = servidorConSesion(true);
    const hijo = vi.fn(() => <p>contenido protegido</p>);
    const Hijo = hijo;
    montar(
      <GuardiaSesion>
        <Hijo />
      </GuardiaSesion>,
    );
    expect(await formulario()).toBeDefined();
    expect(estado.cierres).toBe(1);
    expect(hijo).not.toHaveBeenCalled();
  });

  it('BR-61: una marca antigua no cierra una sesión recién iniciada', async () => {
    marcarHace(24 * 60);
    const { estado } = servidorConSesion(false);
    montar(<App />);
    await formulario();
    iniciarSesion();
    expect(await botonCerrar()).toBeDefined();
    expect(estado.cierres).toBe(0);
  });

  it('BR-61: al cerrar sesión se borra la marca de actividad', async () => {
    servidorConSesion(true);
    montar(<App />);
    fireEvent.click(await botonCerrar());
    await formulario();
    expect(localStorage.getItem('sgd.ultimaActividad')).toBeNull();
  });

  it('BR-61: si vence la inactividad y sign-out falla, oculta el contenido y permite reintentar', async () => {
    marcarHace(31);
    const { estado } = servidorConSesion(true);
    let caida = true;
    servidor.use(
      http.post('*/api/auth/sign-out', () => {
        if (caida) return HttpResponse.error();
        estado.abierta = false;
        return HttpResponse.json({ success: true });
      }),
    );
    // Como en main.tsx: los efectos de montaje se ejecutan dos veces.
    montar(
      <StrictMode>
        <App />
      </StrictMode>,
    );

    expect((await screen.findByRole('alert')).textContent).toBe(
      'La sesión venció por inactividad, pero no se pudo cerrar. Revise la conexión.',
    );
    expect(screen.queryByText(/Base de datos/)).toBeNull();
    expect(screen.queryByLabelText('Contraseña')).toBeNull();

    caida = false;
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await formulario()).toBeDefined();
  });

  it('BR-61: si la sesión pasa a nula se limpia la caché', async () => {
    const { estado } = servidorConSesion(true);
    const { cliente } = montar(<App />);
    await botonCerrar();
    cliente.setQueryData(['documentos'], ['secreto']);

    estado.abierta = false;
    revalidar();

    await formulario();
    expect(cliente.getQueryData(['documentos'])).toBeUndefined();
  });

  it('BR-61: si cambia el usuario se limpia la caché y se vuelve a montar el contenido', async () => {
    let usuario = perfil.id;
    responderSesion(() => HttpResponse.json({ datos: { ...perfil, id: usuario } }));
    function Documentos() {
      const { data } = useQuery({
        queryKey: ['documentos'],
        queryFn: () => Promise.resolve(`documentos de ${usuario}`),
        staleTime: Infinity,
      });
      return <p>{data}</p>;
    }
    const { cliente } = montar(
      <GuardiaSesion>
        <Documentos />
      </GuardiaSesion>,
    );
    await screen.findByText(`documentos de ${perfil.id}`);
    cliente.setQueryData(['otros'], ['secreto']);

    usuario = '0193a8e2-7c4f-7a10-9b2e-3f5d1c8a0002';
    revalidar();

    expect(await screen.findByText(`documentos de ${usuario}`)).toBeDefined();
    expect(cliente.getQueryData(['otros'])).toBeUndefined();
  });
});
