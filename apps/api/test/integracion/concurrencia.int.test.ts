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
import { etagDe } from './version.js';

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
let api: ReturnType<typeof prepararApi>;
let carlos: { id: string; cookie: string };
let lucia: { id: string; cookie: string };

beforeAll(async () => {
  base = await crearBaseDeWorker();
  api = prepararApi({ urlApp: base.urlApp });
  carlos = await entrar('ADMIN');
  lucia = await entrar('ADMIN');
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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Suelta = Omit<Response, 'json'> & { json(): Promise<any> };
/** Sin `If-Match` automático: cada prueba decide qué versión envía. */
async function llamar(
  cookie: string,
  metodo: string,
  ruta: string,
  cuerpo?: unknown,
  version?: string,
): Promise<Suelta> {
  return api.app.request(`/api/v1${ruta}`, {
    method: metodo,
    headers: {
      Cookie: cookie,
      Origin: ORIGEN,
      'Content-Type': 'application/json',
      ...(version === undefined ? {} : { 'If-Match': version }),
    },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
}

/** La versión de un elemento de una lista, como la calcula la SPA. */
const versionDe = (item: { actualizadoEn: string }) => etagDe(new Date(item.actualizadoEn));

async function oficinaNueva(codigo: string) {
  const jefe = await entrar();
  const r = await llamar(carlos.cookie, 'POST', '/areas', {
    codigo,
    nombre: `Oficina ${codigo}`,
    jefeUsuarioId: jefe.id,
  });
  expect(r.status).toBe(201);
  const id = (await r.json()).datos.id as string;
  const lista = (await (await llamar(carlos.cookie, 'GET', '/areas')).json()).datos as {
    id: string;
    nombre: string;
    actualizadoEn: string;
  }[];
  return lista.find((a) => a.id === id)!;
}

const eventosDe = (accion: string, entidadId: string) =>
  consultar(
    base.urlApp,
    `SELECT usuario_id, despues FROM bitacora WHERE accion = '${accion}' AND entidad_id = '${entidadId}' ORDER BY id`,
  );

describe('ediciones concurrentes (docs/05 §1)', () => {
  it('CA-CON-01: con la versión vigente la edición se guarda y la versión cambia', async () => {
    const oficina = await oficinaNueva('CON1');
    const r = await llamar(
      carlos.cookie,
      'PATCH',
      `/areas/${oficina.id}`,
      { nombre: 'Legal y contratos' },
      versionDe(oficina),
    );
    expect(r.status).toBe(200);
    expect((await r.json()).datos.nombre).toBe('Legal y contratos');
    const detalle = (await (await llamar(carlos.cookie, 'GET', `/areas/${oficina.id}`)).json())
      .datos;
    expect(versionDe(detalle.area)).not.toBe(versionDe(oficina));
  });

  it('CA-CON-02: BR-70 con una versión vieja responde 412, no cambia nada ni deja evento', async () => {
    const oficina = await oficinaNueva('CON2');
    const leida = versionDe(oficina);
    const primero = await llamar(
      lucia.cookie,
      'PATCH',
      `/areas/${oficina.id}`,
      { nombre: 'Nombre de Lucía' },
      leida,
    );
    expect(primero.status).toBe(200);

    const segundo = await llamar(
      carlos.cookie,
      'PATCH',
      `/areas/${oficina.id}`,
      { nombre: 'Nombre de Carlos' },
      leida,
    );
    expect(segundo.status).toBe(412);
    expect((await segundo.json()).error.codigo).toBe('EDICION_CONCURRENTE');
    const [fila] = await consultar(
      base.urlApp,
      `SELECT nombre FROM area WHERE id = '${oficina.id}'`,
    );
    expect(fila!.nombre).toBe('Nombre de Lucía');
    const eventos = await eventosDe('area.editar', oficina.id);
    expect(eventos.map((e) => e.usuario_id)).toEqual([lucia.id]);
  });

  it('CA-CON-03: sin If-Match responde 428 y la oficina no cambia', async () => {
    const oficina = await oficinaNueva('CON3');
    const r = await llamar(carlos.cookie, 'PATCH', `/areas/${oficina.id}`, { nombre: 'Otro' });
    expect(r.status).toBe(428);
    expect((await r.json()).error.codigo).toBe('PRECONDICION_REQUERIDA');
    const [fila] = await consultar(
      base.urlApp,
      `SELECT nombre FROM area WHERE id = '${oficina.id}'`,
    );
    expect(fila!.nombre).toBe('Oficina CON3');
  });

  it('CA-CON-03: un If-Match que no es una versión de la API responde 412', async () => {
    const oficina = await oficinaNueva('CON4');
    for (const valor of ['*', 'cualquiera', '"abc"']) {
      const r = await llamar(
        carlos.cookie,
        'PATCH',
        `/areas/${oficina.id}`,
        { nombre: 'Otro' },
        valor,
      );
      expect(r.status).toBe(412);
    }
  });

  it('CA-CON-04: de dos ediciones simultáneas con la misma versión, solo una se guarda', async () => {
    const creado = await llamar(carlos.cookie, 'POST', '/feriados', {
      fecha: '2026-12-25',
      descripcion: 'Navidad',
    });
    expect(creado.status).toBe(201);
    const id = (await creado.json()).datos.id as string;
    const leido = await llamar(carlos.cookie, 'GET', `/feriados/${id}`);
    const version = leido.headers.get('ETag')!;
    expect(version).toMatch(/^W\/"\d+"$/);

    const [a, b] = await Promise.all([
      llamar(carlos.cookie, 'PATCH', `/feriados/${id}`, { descripcion: 'De Carlos' }, version),
      llamar(lucia.cookie, 'PATCH', `/feriados/${id}`, { descripcion: 'De Lucía' }, version),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 412]);
    const ganadora = a.status === 200 ? 'De Carlos' : 'De Lucía';
    const [fila] = await consultar(
      base.urlApp,
      `SELECT descripcion FROM feriado WHERE id = '${id}'`,
    );
    expect(fila!.descripcion).toBe(ganadora);
  });

  it('CA-CON-05: asignar roles sube la versión del usuario y la anterior ya no sirve', async () => {
    const usuario = await entrar();
    const rol = await llamar(carlos.cookie, 'POST', '/roles', {
      codigo: 'CONCURRENCIA',
      nombre: 'Prueba de concurrencia',
    });
    const rolId = (await rol.json()).datos.id as string;
    const leido = (await (await llamar(carlos.cookie, 'GET', `/usuarios/${usuario.id}`)).json())
      .datos;
    const version = versionDe(leido);

    const asigna = await llamar(
      carlos.cookie,
      'PUT',
      `/usuarios/${usuario.id}/roles`,
      { rolIds: [rolId] },
      version,
    );
    expect(asigna.status).toBe(200);
    const despues = (await (await llamar(carlos.cookie, 'GET', `/usuarios/${usuario.id}`)).json())
      .datos;
    expect(versionDe(despues)).not.toBe(version);
    const vieja = await llamar(
      lucia.cookie,
      'PUT',
      `/usuarios/${usuario.id}/roles`,
      { rolIds: [] },
      version,
    );
    expect(vieja.status).toBe(412);
  });

  it('CA-CON-05: cambiar los permisos de un rol sube la versión del rol', async () => {
    const creado = await llamar(carlos.cookie, 'POST', '/roles', {
      codigo: 'CONCURRENCIA_PERMISOS',
      nombre: 'Permisos concurrentes',
    });
    const id = (await creado.json()).datos.id as string;
    const version = async () =>
      versionDe(
        (
          (await (await llamar(carlos.cookie, 'GET', '/roles')).json()).datos as {
            id: string;
            actualizadoEn: string;
          }[]
        ).find((r) => r.id === id)!,
      );
    const leida = await version();
    const permisos = [{ modulo: 'REGISTRO', accion: 'VER', alcanceOficina: 'PROPIA' }];
    const r = await llamar(carlos.cookie, 'PUT', `/roles/${id}/permisos`, { permisos }, leida);
    expect(r.status).toBe(200);
    expect(await version()).not.toBe(leida);
    const vieja = await llamar(
      lucia.cookie,
      'PUT',
      `/roles/${id}/permisos`,
      { permisos: [] },
      leida,
    );
    expect(vieja.status).toBe(412);
  });

  it('CA-CON-05: reordenar los campos sube la versión del tipo', async () => {
    const tipo = await llamar(carlos.cookie, 'POST', '/tipos-documento', {
      categoria: 'ADMINISTRATIVO',
      codigo: 'CONCUR',
      nombre: 'Tipo de concurrencia',
      confidencialPorDefecto: false,
    });
    expect(tipo.status).toBe(201);
    const tipoId = (await tipo.json()).datos.id as string;
    const campos: string[] = [];
    for (const [i, clave] of ['primero', 'segundo'].entries()) {
      const c = await llamar(carlos.cookie, 'POST', `/tipos-documento/${tipoId}/campos`, {
        clave,
        etiqueta: clave,
        tipoDato: 'texto',
        obligatorio: false,
        orden: i + 1,
      });
      expect(c.status).toBe(201);
      campos.push((await c.json()).datos.id);
    }
    const leida = (await llamar(carlos.cookie, 'GET', `/tipos-documento/${tipoId}`)).headers.get(
      'ETag',
    )!;
    const orden = await llamar(
      carlos.cookie,
      'PUT',
      `/tipos-documento/${tipoId}/campos/orden`,
      { orden: [...campos].reverse() },
      leida,
    );
    expect(orden.status).toBe(200);
    const nueva = (await llamar(carlos.cookie, 'GET', `/tipos-documento/${tipoId}`)).headers.get(
      'ETag',
    );
    expect(nueva).not.toBe(leida);
    const vieja = await llamar(
      lucia.cookie,
      'PATCH',
      `/tipos-documento/${tipoId}`,
      { nombre: 'Otro nombre' },
      leida,
    );
    expect(vieja.status).toBe(412);
  });

  it('CA-CON-01: un recurso que no existe responde 404 aunque la versión no coincida', async () => {
    const r = await llamar(
      carlos.cookie,
      'PATCH',
      '/areas/0193a8e2-7c4f-7a10-9b2e-3f5d1c8a9999',
      { nombre: 'Nadie' },
      etagDe(new Date(1)),
    );
    expect(r.status).toBe(404);
  });
});
