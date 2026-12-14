import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { calcularHash } from '../../src/dominio/bitacora/cadena.js';
import { RelojFalso } from '../falsos/reloj-falso.js';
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

/** Instante de una fecha y hora de Panamá (UTC-5). */
const pa = (fechaHora: string) => new Date(`${fechaHora.replace(' ', 'T')}:00-05:00`);

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
let api: ReturnType<typeof prepararApi>;
const reloj = new RelojFalso(pa('2026-12-14 09:00'));
type Usuario = { id: string; cookie: string };
let audInes: Usuario;
let gerElena: Usuario;
let regAna: Usuario;
const ids = {} as Record<string, string>;
const sql = (...s: string[]) => consultar(base.urlApp, ...s);
/** Un superusuario de PostgreSQL: el único que puede desactivar los triggers (docs/06 §8.7). */
const duenio = (...s: string[]) => consultar(base.urlOwner, ...s);

beforeAll(async () => {
  base = await crearBaseDeWorker();
  api = prepararApi({ urlApp: base.urlApp, reloj });
  const rol = async (codigo: string, permisos: [string, string][]) => {
    const [fila] = await sql(
      `INSERT INTO rol (id, codigo, nombre) VALUES (gen_random_uuid(), '${codigo}', '${codigo}') RETURNING id`,
    );
    for (const [modulo, accion] of permisos) {
      await sql(
        `INSERT INTO permiso (id, rol_id, modulo, accion, alcance_oficina)
         VALUES (gen_random_uuid(), '${fila!.id}', '${modulo}', '${accion}', 'TODAS')`,
      );
    }
    return fila!.id as string;
  };
  ids.auditor = await rol('BIT_AUDITOR', [
    ['AUDITORIA', 'VER'],
    ['AUDITORIA', 'VERIFICAR'],
    ['AUDITORIA', 'EXPORTAR'],
  ]);
  ids.gerencia = await rol('BIT_GERENCIA', [
    ['AUDITORIA', 'VER'],
    ['AUDITORIA', 'EXPORTAR'],
  ]);
  ids.registrador = await rol('BIT_REGISTRADOR', [['REGISTRO', 'VER']]);
  audInes = await entrar({ roles: [ids.auditor!] });
  gerElena = await entrar({ roles: [ids.gerencia!] });
  regAna = await entrar({ roles: [ids.registrador!] });
});
afterAll(async () => {
  await api?.cerrar();
});

async function entrar(opciones?: string | { roles?: string[]; area?: string }) {
  const email = correoNuevo();
  const id = await crearCuenta(api.auth, base.urlApp, { email });
  if (typeof opciones === 'string') {
    await consultar(
      base.urlApp,
      `INSERT INTO usuario_rol (usuario_id, rol_id) SELECT '${id}', id FROM rol WHERE codigo = '${opciones}'`,
    );
  } else if (opciones) {
    for (const rol of opciones.roles ?? []) {
      await consultar(
        base.urlApp,
        `INSERT INTO usuario_rol (usuario_id, rol_id) VALUES ('${id}', '${rol}')`,
      );
    }
    if (opciones.area) {
      await consultar(
        base.urlApp,
        `UPDATE usuario SET area_id = '${opciones.area}' WHERE id = '${id}'`,
      );
    }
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
    headers: { Cookie: cookie, Origin: ORIGEN, 'Content-Type': 'application/json' },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
}

const verificar = (quien: Usuario, cuerpo: unknown = {}) =>
  llamar(quien.cookie, 'POST', '/auditoria/bitacora/verificaciones', cuerpo);
const ultimo = async () =>
  (await sql('SELECT id, hash FROM bitacora ORDER BY id DESC LIMIT 1'))[0] as {
    id: string;
    hash: string;
  };
const eventos = async () => Number((await sql('SELECT count(*) AS n FROM bitacora'))[0]!.n);
/** Hace crecer la bitácora hasta `n` eventos con verificaciones del propio auditor. */
async function crecerHasta(n: number) {
  while ((await eventos()) < n) expect((await verificar(audInes)).status).toBe(200);
}
/** Copia de los eventos desde `desdeId`, para devolver la bitácora a su estado. */
const respaldo = async (desdeId: number) =>
  (
    await sql(
      `SELECT json_agg(b ORDER BY b.id)::text AS j FROM bitacora b WHERE b.id >= ${desdeId}`,
    )
  )[0]!.j as string;
const restaurar = (desdeId: number, copia: string) =>
  duenio(
    'ALTER TABLE bitacora DISABLE TRIGGER bitacora_solo_insercion',
    `DELETE FROM bitacora WHERE id >= ${desdeId}`,
    `INSERT INTO bitacora SELECT * FROM json_populate_recordset(null::bitacora, '${copia.replaceAll("'", "''")}')`,
    'ALTER TABLE bitacora ENABLE TRIGGER bitacora_solo_insercion',
  );

describe('verificación de integridad (BR-70, BR-72, BR-73)', () => {
  it('CA-BIT-04: una bitácora íntegra se verifica y deja el evento de la verificación (BR-70, BR-73)', async () => {
    await crecerHasta(80);
    const antes = await eventos();
    const r = await verificar(audInes);
    expect(r.status).toBe(200);
    const { datos } = await r.json();
    expect(datos).toMatchObject({
      integra: true,
      eventosVerificados: antes,
      primerEventoInvalido: null,
      sello: null,
    });
    const [e] = await sql(
      `SELECT usuario_id, despues FROM bitacora WHERE accion = 'bitacora.verificar' ORDER BY id DESC LIMIT 1`,
    );
    expect(e).toMatchObject({
      usuario_id: audInes.id,
      despues: expect.objectContaining({ resultado: 'ÍNTEGRA' }),
    });
  });

  it('CA-BIT-05: una modificación o la eliminación de un evento se detectan (BR-72, BR-73)', async () => {
    const n = await eventos();
    const medio = Math.floor(n / 2);
    const copia = await respaldo(medio);
    await duenio(
      'ALTER TABLE bitacora DISABLE TRIGGER bitacora_solo_insercion',
      `UPDATE bitacora SET despues = '{"estado":"FINALIZADO"}'::jsonb WHERE id = ${medio}`,
      'ALTER TABLE bitacora ENABLE TRIGGER bitacora_solo_insercion',
    );
    let { datos } = await (await verificar(audInes)).json();
    expect(datos.integra).toBe(false);
    expect(datos.primerEventoInvalido.id).toBe(medio);
    await restaurar(medio, copia);

    const borrado = medio + 5;
    await duenio(
      'ALTER TABLE bitacora DISABLE TRIGGER bitacora_solo_insercion',
      `DELETE FROM bitacora WHERE id = ${borrado}`,
      'ALTER TABLE bitacora ENABLE TRIGGER bitacora_solo_insercion',
    );
    ({ datos } = await (await verificar(audInes)).json());
    expect(datos.integra).toBe(false);
    expect(datos.primerEventoInvalido.id).toBe(borrado + 1);
    await restaurar(medio, await respaldoTrasBorrado(medio, copia));
    expect((await (await verificar(audInes)).json()).datos.integra).toBe(true);
  });

  it('CA-BIT-06: sin AUDITORIA · VERIFICAR responde 403 y no recalcula la cadena (BR-60, BR-61, BR-73)', async () => {
    const antes = await eventos();
    expect((await verificar(regAna)).status).toBe(403);
    expect((await verificar(gerElena)).status).toBe(403);
    expect(await eventos()).toBe(antes);
  });
});

/** El respaldo `copia` ya incluye el evento borrado: basta con devolverlo tal cual. */
async function respaldoTrasBorrado(_desde: number, copia: string) {
  return copia;
}

describe('sello diario (BR-72, BR-73, BR-75)', () => {
  it('CA-BIT-07: a las 23:59 se genera el sello, se avisa a quienes verifican y solo ellos lo descargan (BR-75)', async () => {
    reloj.fijar(pa('2026-12-14 23:58'));
    expect(await api.integridad.sellarSiCorresponde()).toBeNull();
    reloj.fijar(pa('2026-12-14 23:59'));
    const u = await ultimo();
    const sello = await api.integridad.sellarSiCorresponde();
    expect(sello).toMatchObject({ ultimoBitacoraId: Number(u.id), ultimoHash: u.hash });
    expect(sello!.generadoEn.toISOString()).toBe(pa('2026-12-14 23:59').toISOString());
    expect(sello!.notificados).toContain(audInes.id);
    expect(sello!.notificados).not.toContain(regAna.id);
    // Un segundo intento el mismo día no genera otro.
    expect(await api.integridad.sellarSiCorresponde()).toBeNull();

    const avisos = (q: Usuario) =>
      llamar(q.cookie, 'GET', '/notificaciones?tipo=SELLO_BITACORA').then((r) => r.json());
    expect((await avisos(audInes)).datos).toContainEqual(
      expect.objectContaining({ tipo: 'SELLO_BITACORA', selloId: sello!.id }),
    );
    expect((await avisos(regAna)).datos).toEqual([]);

    const d = await llamar(audInes.cookie, 'GET', `/auditoria/sellos/${sello!.id}/descarga`);
    expect(d.status).toBe(200);
    expect(d.headers.get('Content-Disposition')).toContain('sello-2026-12-14.json');
    expect(await d.json()).toEqual({
      generadoEn: pa('2026-12-14 23:59').toISOString(),
      ultimoBitacoraId: Number(u.id),
      ultimoHash: u.hash,
    });
    expect(
      (await llamar(regAna.cookie, 'GET', `/auditoria/sellos/${sello!.id}/descarga`)).status,
    ).toBe(403);
    expect((await llamar(gerElena.cookie, 'GET', '/auditoria/sellos')).status).toBe(200);
    expect((await llamar(audInes.cookie, 'GET', '/auditoria/sellos/999999')).status).toBe(404);
    // Los sellos no se pueden alterar ni borrar, ni siquiera con acceso a la base (BR-71).
    await expect(duenio(`DELETE FROM sello_bitacora`)).rejects.toThrow(/solo inserción/);
  });

  it('CA-BIT-08: el sello detecta que se eliminaron los últimos eventos (BR-72, BR-73, BR-75)', async () => {
    const [s] = await sql(
      `SELECT ultimo_bitacora_id AS id, ultimo_hash AS hash FROM sello_bitacora LIMIT 1`,
    );
    const sello = { ultimoBitacoraId: Number(s!.id), ultimoHash: s!.hash };
    const hasta = Number(s!.id) - 10;
    const copia = await respaldo(hasta + 1);
    await duenio(
      'ALTER TABLE bitacora DISABLE TRIGGER bitacora_solo_insercion',
      `DELETE FROM bitacora WHERE id > ${hasta}`,
      'ALTER TABLE bitacora ENABLE TRIGGER bitacora_solo_insercion',
    );
    const sin = (await (await verificar(audInes)).json()).datos;
    // Sin sello la cadena restante es consistente: el truncado pasa inadvertido.
    expect(sin).toMatchObject({ integra: true, primerEventoInvalido: null });
    const { datos } = await (await verificar(audInes, { sello })).json();
    expect(datos).toMatchObject({
      integra: false,
      primerEventoInvalido: null,
      sello: { ultimoBitacoraId: sello.ultimoBitacoraId, coincide: false },
    });
    // Se devuelve la bitácora a su estado: los eventos de las verificaciones nuevas se descartan.
    await restaurar(hasta + 1, copia);
  });

  it('CA-BIT-09: el sello detecta un recálculo completo de la cadena (BR-72, BR-73, BR-75)', async () => {
    const [s] = await sql(
      `SELECT ultimo_bitacora_id AS id, ultimo_hash AS hash FROM sello_bitacora LIMIT 1`,
    );
    const sello = { ultimoBitacoraId: Number(s!.id), ultimoHash: s!.hash };
    const desde = Number(s!.id) - 10;
    const copia = await respaldo(desde);
    const filas = await sql(
      `SELECT * FROM bitacora WHERE id >= ${desde} AND id <= ${sello.ultimoBitacoraId} ORDER BY id`,
    );
    let anterior = filas[0]!.hash_anterior as string;
    const sentencias = ['ALTER TABLE bitacora DISABLE TRIGGER bitacora_solo_insercion'];
    for (const [i, f] of filas.entries()) {
      const despues = i === 0 ? { estado: 'FINALIZADO' } : f.despues;
      const hash = calcularHash(anterior, {
        ocurridoEn: f.ocurrido_en as Date,
        usuarioId: f.usuario_id as string | null,
        accion: f.accion as string,
        entidad: f.entidad as string,
        entidadId: f.entidad_id as string,
        documentoId: f.documento_id as string | null,
        antes: f.antes as never,
        despues: despues as never,
        ip: f.ip as string | null,
        userAgent: f.user_agent as string | null,
      });
      sentencias.push(
        `UPDATE bitacora SET despues = '${JSON.stringify(despues)}'::jsonb, hash_anterior = '${anterior}', hash = '${hash}' WHERE id = ${f.id}`,
      );
      anterior = hash;
    }
    sentencias.push('ALTER TABLE bitacora ENABLE TRIGGER bitacora_solo_insercion');
    await duenio(...sentencias);

    // La cadena recalculada es consistente de principio a fin...
    const sin = (await (await verificar(audInes)).json()).datos;
    expect(sin.primerEventoInvalido).toBeNull();
    // ...pero el hash del último evento ya no es el del sello.
    const { datos } = await (await verificar(audInes, { sello })).json();
    expect(datos).toMatchObject({ integra: false, sello: { coincide: false } });
    await restaurar(desde, copia);
  });

  it('TEC: el sello de la petición se valida', async () => {
    const mal = await verificar(audInes, { sello: { ultimoBitacoraId: 'x', ultimoHash: 'abc' } });
    expect(mal.status).toBe(422);
    const otro = await verificar(audInes, { sello: { ultimoBitacoraId: 1, ultimoHash: 'abc' } });
    expect(otro.status).toBe(422);
  });
});

describe('procesos automáticos (docs/13 fase 4)', () => {
  it('CA-AUD-05: quien audita ve cuándo corrieron el job de plazos y el sello, y si fallaron', async () => {
    reloj.fijar(pa('2026-12-15 10:00'));
    await api.procesos.ejecutar('plazos', () => api.plazos.ejecutar());
    await api.procesos.ejecutar('sello', () => Promise.reject(new Error('lock_timeout')));

    const r = await llamar(audInes.cookie, 'GET', '/auditoria/procesos');
    expect(r.status).toBe(200);
    const { datos } = (await r.json()) as { datos: Record<string, unknown>[] };
    expect(datos).toEqual([
      expect.objectContaining({
        nombre: 'plazos',
        situacion: 'OK',
        intervaloMinutos: 15,
        ultimoExito: pa('2026-12-15 10:00').toISOString(),
        fallos: 0,
      }),
      expect.objectContaining({
        nombre: 'sello',
        situacion: 'FALLANDO',
        ultimoFallo: pa('2026-12-15 10:00').toISOString(),
        ultimoError: 'lock_timeout',
        fallos: 1,
      }),
    ]);
  });

  it('CA-AUD-06: sin AUDITORIA · VER el estado de los procesos responde 403 (BR-61)', async () => {
    const r = await llamar(regAna.cookie, 'GET', '/auditoria/procesos');
    expect(r.status).toBe(403);
  });
});
