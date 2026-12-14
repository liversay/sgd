import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CONTRASENA,
  ORIGEN,
  cookieDe,
  correoNuevo,
  crearCuenta,
  iniciarSesion,
  prepararApi,
} from './auth-prueba.js';
import { consultar, crearBaseDeWorker } from './entorno.js';

/** Los límites por usuario de docs/06 §8.4, con sus valores reales. */
let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
let api: ReturnType<typeof prepararApi>;

beforeAll(async () => {
  base = await crearBaseDeWorker();
  api = prepararApi({ urlApp: base.urlApp });
});
afterAll(async () => {
  await api?.cerrar();
});

async function entrar(...roles: string[]) {
  const email = correoNuevo();
  const id = await crearCuenta(api.auth, base.urlApp, { email });
  for (const codigo of roles) {
    await consultar(
      base.urlApp,
      `INSERT INTO usuario_rol (usuario_id, rol_id) SELECT '${id}', id FROM rol WHERE codigo = '${codigo}'`,
    );
  }
  return { id, cookie: cookieDe(await iniciarSesion(api.app, email, CONTRASENA)) };
}

const llamar = (cookie: string, metodo: string, ruta: string, cuerpo?: unknown) =>
  api.app.request(`/api/v1${ruta}`, {
    method: metodo,
    headers: { Cookie: cookie, Origin: ORIGEN, 'Content-Type': 'application/json' },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });

/** `429 DEMASIADAS_SOLICITUDES` con `Retry-After` entre 1 y `maximo` segundos. */
async function esperarLimite(r: Response, maximo: number) {
  expect(r.status).toBe(429);
  expect(((await r.json()) as { error: { codigo: string } }).error.codigo).toBe(
    'DEMASIADAS_SOLICITUDES',
  );
  const segundos = Number(r.headers.get('Retry-After'));
  expect(segundos).toBeGreaterThanOrEqual(1);
  expect(segundos).toBeLessThanOrEqual(maximo);
}

describe('límites de peticiones por usuario (docs/06 §8.4)', () => {
  it('CA-AUT-09: más de 3 cambios de contraseña por minuto responden 429 antes de verificar la actual (BR-64)', async () => {
    const [ana, luis] = [await entrar(), await entrar()];
    const cambiar = (cookie: string) =>
      llamar(cookie, 'POST', '/sesion/contrasena', {
        actual: 'incorrecta-1234',
        nueva: 'caballo-grapa-nube-77',
      });
    for (let i = 0; i < 3; i++) expect((await cambiar(ana.cookie)).status).toBe(422);
    await esperarLimite(await cambiar(ana.cookie), 60);
    // El intento limitado no llega a contarse como fallido para el bloqueo de la cuenta.
    const [fila] = await consultar(
      base.urlApp,
      `SELECT intentos_fallidos FROM usuario WHERE id = '${ana.id}'`,
    );
    expect(fila!.intentos_fallidos).toBe(3);
    // El resto de la API y los demás usuarios siguen igual.
    expect((await llamar(ana.cookie, 'GET', '/sesion')).status).toBe(200);
    expect((await cambiar(luis.cookie)).status).toBe(422);
  });

  it('CA-AUD-07: más de 10 exportaciones CSV por hora, sumando todas, responden 429 (BR-74)', async () => {
    const [carlos, lucia] = [await entrar('AUDITOR'), await entrar('AUDITOR')];
    const rutas = [
      '/documentos/administrativos/exportar',
      '/documentos/valor/exportar',
      '/expedientes/exportar',
      '/auditoria/bitacora/exportar',
    ];
    for (let i = 0; i < 10; i++) {
      expect((await llamar(carlos.cookie, 'GET', rutas[i % rutas.length]!)).status).toBe(200);
    }
    await esperarLimite(await llamar(carlos.cookie, 'GET', '/expedientes/exportar'), 3600);
    await esperarLimite(await llamar(carlos.cookie, 'GET', '/sig/indicadores/exportar'), 3600);
    // La consulta del mismo listado no es una exportación.
    expect((await llamar(carlos.cookie, 'GET', '/expedientes')).status).toBe(200);
    expect((await llamar(lucia.cookie, 'GET', '/expedientes/exportar')).status).toBe(200);
  });

  it('CA-AUT-10: más de 300 peticiones por minuto de un usuario responden 429 (BR-61)', async () => {
    const [ana, luis] = [await entrar(), await entrar()];
    for (let i = 0; i < 300; i++) {
      const r = await llamar(ana.cookie, 'GET', '/sesion');
      if (r.status !== 200) throw new Error(`La petición ${i + 1} respondió ${r.status}`);
    }
    await esperarLimite(await llamar(ana.cookie, 'GET', '/sesion'), 60);
    // `salud` es pública y no cuenta.
    expect((await api.app.request('/api/v1/salud')).status).toBe(200);
    expect((await llamar(luis.cookie, 'GET', '/sesion')).status).toBe(200);
  });
});
