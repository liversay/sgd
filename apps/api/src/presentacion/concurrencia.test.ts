import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { ErrorEdicionConcurrente } from '../aplicacion/errores.js';
import { conEtag, etagDe, versionEsperada } from './concurrencia.js';
import { responderErrorDeAplicacion } from './errores-aplicacion.js';

/** Una ruta mínima que lee la versión y responde con el mismo mapeo de errores que la API. */
function app(alEditar: (version: Date) => void = () => undefined) {
  const a = new Hono();
  a.onError((e, c) => responderErrorDeAplicacion(c, e) ?? c.text('otro', 500));
  a.patch('/recurso', (c) => {
    const version = versionEsperada(c);
    alEditar(version);
    conEtag(c, new Date(version.getTime() + 1));
    return c.json({ datos: { version: version.getTime() } });
  });
  return a;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Suelta = Omit<Response, 'json'> & { json(): Promise<any> };
const patch = (a: Hono, ifMatch?: string): Promise<Suelta> =>
  Promise.resolve(
    a.request('/recurso', { method: 'PATCH', headers: ifMatch ? { 'If-Match': ifMatch } : {} }),
  );

describe('TEC: If-Match y ETag (docs/05 §1, §2.1)', () => {
  it('el ETag es débil y lleva los milisegundos de actualizadoEn', () => {
    expect(etagDe(new Date('2026-12-14T15:00:00.123Z'))).toBe('W/"1797260400123"');
  });

  it('acepta el ETag débil, también sin W/, y devuelve la versión nueva', async () => {
    for (const valor of ['W/"1797260400123"', '"1797260400123"', '  W/"1797260400123" ']) {
      const r = await patch(app(), valor);
      expect(r.status).toBe(200);
      expect((await r.json()).datos.version).toBe(1797260400123);
      expect(r.headers.get('ETag')).toBe('W/"1797260400124"');
    }
  });

  it('sin If-Match responde 428 PRECONDICION_REQUERIDA', async () => {
    const r = await patch(app());
    expect(r.status).toBe(428);
    expect((await r.json()).error.codigo).toBe('PRECONDICION_REQUERIDA');
  });

  it('un valor que no es un ETag de la API responde 412 EDICION_CONCURRENTE', async () => {
    for (const valor of ['*', 'W/1797260400123', '"abc"', 'W/"1", W/"2"']) {
      const r = await patch(app(), valor);
      expect(r.status).toBe(412);
      expect((await r.json()).error.codigo).toBe('EDICION_CONCURRENTE');
    }
  });

  it('la edición concurrente del servicio responde 412 con su mensaje', async () => {
    const r = await patch(
      app(() => {
        throw new ErrorEdicionConcurrente();
      }),
      'W/"1"',
    );
    expect(r.status).toBe(412);
    expect((await r.json()).error.mensaje).toMatch(/Otra persona modificó este registro/);
  });
});
