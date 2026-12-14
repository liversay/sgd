import { fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { confirmarDialogo, errorApi, montar, perfil, responderSesion } from '../../../test/api';
import { servidor } from '../../../test/setup';
import { GuardiaSesion } from './GuardiaSesion';

describe('cambio de la contraseña temporal (docs/06 §2.4)', () => {
  it('BR-64: con una contraseña temporal solo se ofrece cambiarla, no el contenido', async () => {
    responderSesion(() => HttpResponse.json({ datos: { ...perfil, debeCambiarContrasena: true } }));
    montar(
      <GuardiaSesion>
        <p>Contenido protegido</p>
      </GuardiaSesion>,
    );

    expect(await screen.findByRole('heading', { name: 'Cambie su contraseña' })).toBeTruthy();
    expect(screen.queryByText('Contenido protegido')).toBeNull();
  });

  it('BR-64: la confirmación debe coincidir y no se llama a la API si no', async () => {
    responderSesion(() => HttpResponse.json({ datos: { ...perfil, debeCambiarContrasena: true } }));
    let llamadas = 0;
    servidor.use(
      http.post('*/api/v1/sesion/contrasena', () => {
        llamadas += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    montar(
      <GuardiaSesion>
        <p>Contenido</p>
      </GuardiaSesion>,
    );
    fireEvent.change(await screen.findByLabelText('Contraseña actual'), {
      target: { value: 'Temporal-Abc-123' },
    });
    fireEvent.change(screen.getByLabelText('Nueva contraseña'), {
      target: { value: 'caballo-grapa-nube-77' },
    });
    fireEvent.change(screen.getByLabelText('Repita la nueva contraseña'), {
      target: { value: 'otra-distinta-12345' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));

    expect((await screen.findByRole('alert')).textContent).toContain('no coincide');
    expect(llamadas).toBe(0);
  });

  it('BR-64: muestra el rechazo de la política y, al cambiarla, entra al contenido', async () => {
    let temporal = true;
    responderSesion(() =>
      HttpResponse.json({ datos: { ...perfil, debeCambiarContrasena: temporal } }),
    );
    let intentos = 0;
    servidor.use(
      http.post('*/api/v1/sesion/contrasena', () => {
        intentos += 1;
        if (intentos === 1)
          return errorApi(422, 'VALIDACION', 'Es una contraseña demasiado común.');
        temporal = false;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    montar(
      <GuardiaSesion>
        <p>Contenido protegido</p>
      </GuardiaSesion>,
    );
    const llenar = async (nueva: string) => {
      fireEvent.change(await screen.findByLabelText('Nueva contraseña'), {
        target: { value: nueva },
      });
      fireEvent.change(screen.getByLabelText('Repita la nueva contraseña'), {
        target: { value: nueva },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
      await confirmarDialogo('Cambiar contraseña');
    };
    fireEvent.change(await screen.findByLabelText('Contraseña actual'), {
      target: { value: 'Temporal-Abc-123' },
    });
    await llenar('passwordpassword');
    expect((await screen.findByRole('alert')).textContent).toContain('demasiado común');

    await llenar('caballo-grapa-nube-77');
    await waitFor(() => expect(screen.getByText('Contenido protegido')).toBeTruthy());
  });
});
