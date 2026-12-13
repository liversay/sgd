import { respuestaErrorSchema } from '@sgd/shared';
import { Hono } from 'hono';
import { requestId } from 'hono/request-id';
import { describe, expect, it } from 'vitest';
import { RepositorioPermisosEnMemoria } from '../../../test/falsos/repositorio-permisos-en-memoria.js';
import { crearRbac } from './rbac.js';

const permiso = (modulo: 'SEGURIDAD' | 'REGISTRO', accion: 'VER' | 'CREAR', categoria = null) => ({
  modulo,
  accion,
  categoria,
  tipoDocumentoId: null,
  alcanceOficina: 'TODAS' as const,
});

function appCon(usuarioId: string | null) {
  const repo = new RepositorioPermisosEnMemoria({
    ana: {
      roles: [{ id: 'r1', codigo: 'X', nombre: 'X' }],
      permisos: [permiso('SEGURIDAD', 'VER')],
    },
  });
  const { requierePermiso, soloSesion } = crearRbac(repo);
  const app = new Hono();
  app.use(requestId());
  app.use('*', async (c, next) => {
    if (usuarioId) c.set('usuario', { usuarioId });
    await next();
  });
  app.get('/ver', requierePermiso('SEGURIDAD', 'VER'), (c) =>
    c.json({ n: c.get('permisos').todos().length }),
  );
  app.get('/crear', requierePermiso('SEGURIDAD', 'CREAR'), (c) => c.json({}));
  app.get('/sola', soloSesion(), (c) => c.json({ roles: c.get('roles').length }));
  return app;
}

describe('requierePermiso y soloSesion (BR-61, docs/06 §6.1)', () => {
  it('BR-61: sin el permiso responde 403 SIN_PERMISO', async () => {
    const r = await appCon('ana').request('/crear');
    expect(r.status).toBe(403);
    expect(respuestaErrorSchema.parse(await r.json()).error.codigo).toBe('SIN_PERMISO');
  });

  it('BR-61: un usuario sin roles no puede nada salvo lo que solo exige sesión', async () => {
    const app = appCon('sin-roles');
    expect((await app.request('/ver')).status).toBe(403);
    expect((await app.request('/sola')).status).toBe(200);
  });

  it('BR-60: con el permiso pasa y deja los permisos en el contexto', async () => {
    const r = await appCon('ana').request('/ver');
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ n: 1 });
    expect(await (await appCon('ana').request('/sola')).json()).toEqual({ roles: 1 });
  });

  it('BR-61: sin usuario responde 401', async () => {
    const r = await appCon(null).request('/ver');
    expect(r.status).toBe(401);
  });
});
