import { fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { errorApi, montar } from '../../../test/api';
import { servidor } from '../../../test/setup';
import { PantallaLogin } from './PantallaLogin';

const CREDENCIALES = 'Credenciales inválidas o cuenta bloqueada';

function responderInicio(resolver: (peticion: Request) => Response | Promise<Response>) {
  servidor.use(http.post('*/api/auth/sign-in/email', ({ request }) => resolver(request)));
}

function enviar() {
  fireEvent.change(screen.getByLabelText('Correo electrónico'), {
    target: { value: 'ana@sgd.test' },
  });
  fireEvent.change(screen.getByLabelText('Contraseña'), {
    target: { value: 'ficticia-de-prueba' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
}

describe('PantallaLogin', () => {
  it('BR-64: no ofrece «Crear cuenta»', () => {
    montar(<PantallaLogin />);
    expect(screen.queryByText(/crear (una )?cuenta|registr/i)).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('TEC: la contraseña va en un campo oculto y el formulario no usa GET', () => {
    const { container } = montar(<PantallaLogin />);
    expect(screen.getByLabelText('Contraseña').getAttribute('type')).toBe('password');
    expect(container.querySelector('form')?.getAttribute('method')).toBe('post');
  });

  it('BR-61: envía el correo y la contraseña, y no los conserva en la caché', async () => {
    let enviado: unknown;
    responderInicio(async (peticion) => {
      enviado = await peticion.json();
      return HttpResponse.json({ redirect: false });
    });
    const { cliente, unmount } = montar(<PantallaLogin />);
    enviar();
    await waitFor(() =>
      expect(enviado).toEqual({ email: 'ana@sgd.test', password: 'ficticia-de-prueba' }),
    );
    unmount();
    await waitFor(() => expect(cliente.getMutationCache().getAll()).toEqual([]));
  });

  it('CA-AUT-02: un inicio rechazado muestra el mensaje genérico', async () => {
    responderInicio(() => errorApi(401, 'NO_AUTENTICADO', CREDENCIALES));
    montar(<PantallaLogin />);
    enviar();
    expect((await screen.findByRole('alert')).textContent).toBe(CREDENCIALES);
  });

  it('TEC: con 429 muestra el mensaje del límite, no el de credenciales', async () => {
    const mensaje = 'Demasiados intentos. Espere un momento y vuelva a intentarlo.';
    responderInicio(() =>
      errorApi(429, 'DEMASIADAS_SOLICITUDES', mensaje, { 'Retry-After': '60' }),
    );
    montar(<PantallaLogin />);
    enviar();
    expect((await screen.findByRole('alert')).textContent).toBe(mensaje);
  });

  it.each([
    ['un error de red', () => HttpResponse.error()],
    ['un 500', () => errorApi(500, 'ERROR_INTERNO', 'Ocurrió un error inesperado.')],
    ['un 403 de CSRF', () => errorApi(403, 'CSRF_INVALIDO', 'Origen no confiable.')],
    ['un 502 sin JSON', () => new HttpResponse('Bad Gateway', { status: 502 })],
  ])('TEC: %s no se presenta como credenciales inválidas', async (_caso, resolver) => {
    responderInicio(resolver);
    montar(<PantallaLogin />);
    enviar();
    expect((await screen.findByRole('alert')).textContent).toBe(
      'No se pudo iniciar sesión. Revise la conexión e inténtelo de nuevo.',
    );
  });
});
