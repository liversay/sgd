import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearConexion } from '../../src/infraestructura/db/conexion.js';
import { ParametrosPg } from '../../src/infraestructura/db/configuracion-pg.js';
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
import { ifMatch } from './version.js';

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
let api: ReturnType<typeof prepararApi>;
let admin: { id: string; cookie: string };

beforeAll(async () => {
  base = await crearBaseDeWorker();
  api = prepararApi({ urlApp: base.urlApp });
  admin = await entrar('ADMIN');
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
async function llamar(
  cookie: string,
  metodo: string,
  ruta: string,
  cuerpo?: unknown,
): Promise<Suelta> {
  return api.app.request(`/api/v1${ruta}`, {
    method: metodo,
    headers: {
      Cookie: cookie,
      Origin: ORIGEN,
      'Content-Type': 'application/json',
      ...(await ifMatch(base.urlApp, metodo, ruta)),
    },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
}
const eventos = (accion: string) =>
  consultar(
    base.urlApp,
    `SELECT usuario_id, entidad_id, antes, despues FROM bitacora WHERE accion = '${accion}' ORDER BY id`,
  );

describe('feriados (BR-46, BR-50, BR-63, BR-70)', () => {
  it('CA-CFG-01: registra un feriado activo y queda en la bitácora (BR-46, BR-63, BR-70)', async () => {
    const r = await llamar(admin.cookie, 'POST', '/feriados', {
      fecha: '2026-12-24',
      descripcion: 'Nochebuena',
    });
    expect(r.status).toBe(201);
    const { datos } = await r.json();
    expect(datos).toMatchObject({ fecha: '2026-12-24', activo: true });
    expect((await eventos('feriado.crear')).at(-1)).toMatchObject({
      usuario_id: admin.id,
      entidad_id: datos.id,
    });
    const lista = await (
      await llamar(admin.cookie, 'GET', '/feriados?anio=2026&activo=true')
    ).json();
    expect(lista.datos.map((f: { fecha: string }) => f.fecha)).toContain('2026-12-24');
    expect((await llamar(admin.cookie, 'GET', `/feriados/${datos.id}`)).status).toBe(200);
  });

  it('CA-CFG-01: una fecha repetida responde 409 y una fecha inexistente, 422', async () => {
    await llamar(admin.cookie, 'POST', '/feriados', { fecha: '2026-12-08', descripcion: 'Madre' });
    const repetida = await llamar(admin.cookie, 'POST', '/feriados', {
      fecha: '2026-12-08',
      descripcion: 'Otra',
    });
    expect(repetida.status).toBe(409);
    expect((await repetida.json()).error.codigo).toBe('RECURSO_DUPLICADO');
    expect(
      (await llamar(admin.cookie, 'POST', '/feriados', { fecha: '2026-02-30', descripcion: 'x' }))
        .status,
    ).toBe(422);
  });

  it('CA-CFG-01: editar deja antes y después; desactivar no borra y no hay DELETE (BR-50, BR-63)', async () => {
    const { datos } = await (
      await llamar(admin.cookie, 'POST', '/feriados', {
        fecha: '2026-12-25',
        descripcion: 'Feriado',
      })
    ).json();
    const ruta = `/feriados/${datos.id}`;
    expect((await llamar(admin.cookie, 'PATCH', ruta, { descripcion: 'Navidad' })).status).toBe(
      200,
    );
    const evento = (await eventos('feriado.editar')).find((e) => e.entidad_id === datos.id)!;
    expect(evento.antes).toMatchObject({ descripcion: 'Feriado' });
    expect(evento.despues).toMatchObject({ descripcion: 'Navidad' });

    expect((await llamar(admin.cookie, 'PATCH', ruta, { activo: false })).status).toBe(200);
    expect([404, 405]).toContain((await llamar(admin.cookie, 'DELETE', ruta)).status);
    const [fila] = await consultar(
      base.urlApp,
      `SELECT activo FROM feriado WHERE id = '${datos.id}'`,
    );
    expect(fila!.activo).toBe(false);
    expect((await eventos('feriado.desactivar')).some((e) => e.entidad_id === datos.id)).toBe(true);
  });

  it('CA-CFG-01: la base impide dos feriados en la misma fecha aunque se salte la API', async () => {
    const insertar = () =>
      consultar(
        base.urlOwner,
        `INSERT INTO feriado (id, fecha, descripcion) VALUES (gen_random_uuid(), '2030-01-01', 'Dup')`,
      );
    await insertar();
    await expect(insertar()).rejects.toMatchObject({ code: '23505' });
  });
});

describe('motivos (BR-34, BR-35, BR-50, BR-51)', () => {
  it('CA-CFG-03: crea un motivo de su tipo y el listado lo ofrece solo en ese tipo', async () => {
    const r = await llamar(admin.cookie, 'POST', '/motivos', {
      tipo: 'ANULACION',
      codigo: 'DUPLICADO',
      descripcion: 'Documento duplicado',
    });
    expect(r.status).toBe(201);
    const anulacion = await (await llamar(admin.cookie, 'GET', '/motivos?tipo=ANULACION')).json();
    expect(anulacion.datos.map((m: { codigo: string }) => m.codigo)).toContain('DUPLICADO');
    const rechazo = await (await llamar(admin.cookie, 'GET', '/motivos?tipo=RECHAZO')).json();
    expect(rechazo.datos.map((m: { codigo: string }) => m.codigo)).not.toContain('DUPLICADO');
    const repetido = await llamar(admin.cookie, 'POST', '/motivos', {
      tipo: 'ANULACION',
      codigo: 'DUPLICADO',
      descripcion: 'Otra vez',
    });
    expect(repetido.status).toBe(409);
  });

  it('CA-CFG-03: un motivo desactivado deja de ofrecerse pero sigue existiendo; tipo y código no cambian', async () => {
    const { datos } = await (
      await llamar(admin.cookie, 'POST', '/motivos', {
        tipo: 'RECHAZO',
        codigo: 'NO_CORRESPONDE',
        descripcion: 'No corresponde al área',
      })
    ).json();
    const ruta = `/motivos/${datos.id}`;
    expect((await llamar(admin.cookie, 'PATCH', ruta, { codigo: 'OTRO' })).status).toBe(422);
    expect((await llamar(admin.cookie, 'PATCH', ruta, { activo: false })).status).toBe(200);
    const activos = await (await llamar(admin.cookie, 'GET', '/motivos')).json();
    expect(activos.datos.map((m: { id: string }) => m.id)).not.toContain(datos.id);
    const todos = await (await llamar(admin.cookie, 'GET', '/motivos?activo=todos')).json();
    expect(todos.datos.map((m: { id: string }) => m.id)).toContain(datos.id);
    expect((await eventos('motivo.desactivar')).some((e) => e.entidad_id === datos.id)).toBe(true);
  });

  it('CA-CFG-03: cualquier usuario con sesión ve los activos; los inactivos exigen ADMINISTRACION · VER', async () => {
    const sinRoles = await entrar();
    expect((await llamar(sinRoles.cookie, 'GET', '/motivos')).status).toBe(200);
    expect((await llamar(sinRoles.cookie, 'GET', '/motivos?activo=todos')).status).toBe(403);
    expect(
      (
        await llamar(sinRoles.cookie, 'POST', '/motivos', {
          tipo: 'RECHAZO',
          codigo: 'X1',
          descripcion: 'x',
        })
      ).status,
    ).toBe(403);
  });
});

describe('parámetros (BR-61, BR-63, BR-70, BR-90)', () => {
  it('CA-CFG-04: una instalación nueva trae los ocho parámetros por defecto (BR-90)', async () => {
    const { datos } = await (await llamar(admin.cookie, 'GET', '/parametros')).json();
    expect(
      Object.fromEntries(datos.map((p: { clave: string; valor: unknown }) => [p.clave, p.valor])),
    ).toEqual({
      zona_horaria: 'America/Panama',
      plazo_oficina_dias: 30,
      semaforo_porcentaje_aviso: 75,
      pdf_max_mb: 20,
      job_plazos_minutos: 15,
      login_max_intentos: 5,
      login_bloqueo_minutos: 15,
      sig_meta_a_tiempo: 90,
    });
    const uno = await (await llamar(admin.cookie, 'GET', '/parametros/pdf_max_mb')).json();
    expect(uno.datos.valor).toBe(20);
    expect((await llamar(admin.cookie, 'GET', '/parametros/otra')).status).toBe(404);
  });

  it('CA-CFG-05: el cambio de un parámetro queda en la bitácora con sus valores (BR-63, BR-70, BR-90)', async () => {
    const r = await llamar(admin.cookie, 'PATCH', '/parametros/semaforo_porcentaje_aviso', {
      valor: 60,
    });
    expect(r.status).toBe(200);
    expect((await r.json()).datos.valor).toBe(60);
    const evento = (await eventos('parametro.editar')).find(
      (e) => e.entidad_id === 'semaforo_porcentaje_aviso',
    )!;
    expect(evento).toMatchObject({
      usuario_id: admin.id,
      antes: { valor: 75 },
      despues: { valor: 60 },
    });
    const sesion = await (await llamar(admin.cookie, 'GET', '/sesion')).json();
    expect(sesion.datos.configuracion.semaforoPorcentajeAviso).toBe(60);
  });

  it('CA-CFG-05: sin ADMINISTRACION · CONFIGURAR no se cambia un parámetro (BR-61)', async () => {
    const rol = await (
      await llamar(admin.cookie, 'POST', '/roles', { codigo: 'GERENTE_CFG', nombre: 'Gerente' })
    ).json();
    await llamar(admin.cookie, 'PUT', `/roles/${rol.datos.id}/permisos`, {
      permisos: [
        { modulo: 'ADMINISTRACION', accion: 'VER', alcanceOficina: 'TODAS' },
        { modulo: 'ADMINISTRACION', accion: 'CREAR', alcanceOficina: 'TODAS' },
      ],
    });
    const gerente = await entrar();
    await consultar(
      base.urlApp,
      `INSERT INTO usuario_rol (usuario_id, rol_id) VALUES ('${gerente.id}', '${rol.datos.id}')`,
    );
    const r = await llamar(gerente.cookie, 'PATCH', '/parametros/login_max_intentos', {
      valor: 10,
    });
    expect(r.status).toBe(403);
    const uno = await (await llamar(admin.cookie, 'GET', '/parametros/login_max_intentos')).json();
    expect(uno.datos.valor).toBe(5);
  });

  it.each([
    ['zona_horaria', 'UTC', 422],
    ['plazo_oficina_dias', 0, 422],
    ['plazo_oficina_dias', 366, 422],
    ['plazo_oficina_dias', 2.5, 422],
    ['pdf_max_mb', 51, 422],
    ['sig_meta_a_tiempo', 101, 422],
    ['sig_meta_a_tiempo', 100, 200],
    ['plazo_oficina_dias', 365, 200],
  ])('CA-CFG-05: %s = %s responde %s', async (clave, valor, estado) => {
    const antes = (await (await llamar(admin.cookie, 'GET', `/parametros/${clave}`)).json()).datos
      .valor;
    const r = await llamar(admin.cookie, 'PATCH', `/parametros/${clave}`, { valor });
    expect(r.status).toBe(estado);
    if (estado === 422) {
      const ahora = (await (await llamar(admin.cookie, 'GET', `/parametros/${clave}`)).json()).datos
        .valor;
      expect(ahora).toBe(antes);
    }
    if (estado === 200)
      await llamar(admin.cookie, 'PATCH', `/parametros/${clave}`, { valor: antes });
  });

  it('CA-CFG-06: el inicio de sesión usa los intentos y el bloqueo vigentes en la base (BR-64, BR-90)', async () => {
    const lector = new ParametrosPg(crearConexion(base.urlApp));
    await llamar(admin.cookie, 'PATCH', '/parametros/login_max_intentos', { valor: 3 });
    await llamar(admin.cookie, 'PATCH', '/parametros/login_bloqueo_minutos', { valor: 30 });
    expect(await lector.loginMaxIntentos()).toBe(3);
    expect(await lector.loginBloqueoMinutos()).toBe(30);
    await consultar(base.urlOwner, `DELETE FROM parametro WHERE clave = 'login_max_intentos'`);
    expect(await lector.loginMaxIntentos()).toBe(5);
  });
});
