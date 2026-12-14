import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
  ids.gerencia = await rol('BIT_GERENCIA', [['AUDITORIA', 'VER']]);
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

const eventos = async () => Number((await sql('SELECT count(*) AS n FROM bitacora'))[0]!.n);
const ID_DOC = '0193a000-0000-7000-8000-000000000082';
const OTRO_DOC = '0193a000-0000-7000-8000-000000000099';
const sembrados: Record<string, number[]> = { doc: [], marta: [], campo: [], anular: [], dic: [] };
let martaId: string;

async function sembrar() {
  martaId = (await entrar({ roles: [ids.registrador!] })).id;
  const filas: {
    usuario: string;
    accion: string;
    entidad: string;
    doc: string | null;
    fecha: string;
    marcas: string[];
  }[] = [];
  for (let i = 0; i < 7; i++)
    filas.push({
      usuario: martaId,
      accion: i === 0 ? 'documento.anular' : 'documento.aprobar',
      entidad: 'documento',
      doc: ID_DOC,
      fecha: `2026-12-0${(i % 5) + 1}T15:00:00Z`,
      marcas: ['doc', 'marta', ...(i === 0 ? ['anular'] : []), 'dic'],
    });
  for (let i = 0; i < 3; i++)
    filas.push({
      usuario: audInes.id,
      accion: 'campo.crear',
      entidad: 'campo_definicion',
      doc: null,
      fecha: '2026-11-20T15:00:00Z',
      marcas: ['campo'],
    });
  filas.push({
    usuario: audInes.id,
    accion: 'documento.aprobar',
    entidad: 'documento',
    doc: OTRO_DOC,
    fecha: '2026-12-02T15:00:00Z',
    marcas: ['dic'],
  });
  for (const [i, f] of filas.entries()) {
    const [r] = await duenio(
      `INSERT INTO bitacora (ocurrido_en, usuario_id, accion, entidad, entidad_id, documento_id, despues, hash_anterior, hash)
       VALUES ('${f.fecha}', '${f.usuario}', '${f.accion}', '${f.entidad}', 'e${i}', ${f.doc ? `'${f.doc}'` : 'NULL'},
               '{"estado":"X"}'::jsonb, lpad('${i + 1}', 64, '0'), lpad('${i + 1}', 64, 'f')) RETURNING id`,
    );
    for (const m of f.marcas) sembrados[m]!.push(Number(r!.id));
  }
}
const consulta = async (quien: Usuario, q: string) => {
  const r = await llamar(quien.cookie, 'GET', `/auditoria/bitacora?${q}`);
  expect(r.status).toBe(200);
  return r.json();
};
const idsDe = (cuerpo: { datos: { id: number }[] }) => cuerpo.datos.map((e) => e.id);

describe('consulta de la bitácora (BR-74)', () => {
  it('CA-AUD-01: cada filtro devuelve exactamente los eventos sembrados que lo cumplen, ordenados por id (BR-74)', async () => {
    await sembrar();
    const desc = (v: number[]) => [...v].sort((a, b) => b - a);
    // La sesión de la usuaria también deja eventos: los sembrados están entre ellos, y solo suyos.
    const deMarta = await consulta(audInes, `usuarioId=${martaId}`);
    expect(idsDe(deMarta)).toEqual(expect.arrayContaining(sembrados.marta!));
    expect(deMarta.datos.every((e: { usuario: { id: string } }) => e.usuario.id === martaId)).toBe(
      true,
    );
    expect(idsDe(await consulta(audInes, 'entidad=campo_definicion'))).toEqual(
      desc(sembrados.campo!),
    );
    expect(idsDe(await consulta(audInes, `documentoId=${ID_DOC}`))).toEqual(desc(sembrados.doc!));
    expect(idsDe(await consulta(audInes, 'accion=documento.anular'))).toEqual(sembrados.anular);
    expect(
      idsDe(
        await consulta(
          audInes,
          'ocurridoDesde=2026-12-01T00:00:00Z&ocurridoHasta=2026-12-05T23:59:59Z&entidad=documento',
        ),
      ),
    ).toEqual(desc(sembrados.dic!));
    expect(idsDe(await consulta(audInes, 'numeroDocumento=SGD-2026-999999'))).toEqual([]);
    const asc = await consulta(audInes, `documentoId=${ID_DOC}&orden=asc`);
    expect(idsDe(asc)).toEqual([...sembrados.doc!].sort((a, b) => a - b));
  });

  it('TEC: el cursor recorre todos los eventos sin repetir y el detalle trae los hashes', async () => {
    const vistos: number[] = [];
    let cursor: number | null = null;
    do {
      const q: string = `limite=4${cursor === null ? '' : `&despuesDeId=${cursor}`}`;
      const { datos, siguiente } = await consulta(audInes, q);
      vistos.push(...datos.map((e: { id: number }) => e.id));
      cursor = siguiente;
    } while (cursor !== null);
    expect(vistos).toEqual([...vistos].sort((a, b) => b - a));
    expect(new Set(vistos).size).toBe(vistos.length);
    expect(vistos.length).toBe(await eventos());
    const d = await llamar(audInes.cookie, 'GET', `/auditoria/bitacora/${sembrados.doc![0]}`);
    expect(d.status).toBe(200);
    expect((await d.json()).datos).toMatchObject({
      accion: 'documento.anular',
      despues: { estado: 'X' },
      hash: expect.stringMatching(/^f+\d$/),
    });
    expect((await llamar(audInes.cookie, 'GET', '/auditoria/bitacora/9999999')).status).toBe(404);
    expect((await llamar(audInes.cookie, 'GET', '/auditoria/bitacora?limite=0')).status).toBe(422);
  });
});

describe('exportación de la bitácora (BR-61, BR-70, BR-74)', () => {
  it('CA-AUD-02: exporta a CSV lo filtrado, con los mismos valores, y deja constancia (BR-70, BR-74)', async () => {
    const consultado = await consulta(audInes, `documentoId=${ID_DOC}&orden=asc`);
    expect(consultado.datos).toHaveLength(7);
    const r = await llamar(
      audInes.cookie,
      'GET',
      `/auditoria/bitacora/exportar?documentoId=${ID_DOC}`,
    );
    expect(r.status).toBe(200);
    expect(r.headers.get('Content-Type')).toContain('text/csv');
    const bytes = new Uint8Array(await r.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const filas = new TextDecoder().decode(bytes).trim().split('\r\n');
    expect(filas[0]).toBe(
      'id,ocurridoEn,usuario,accion,entidad,entidadId,documentoNumero,antes,despues,ip,hash',
    );
    expect(filas).toHaveLength(8);
    expect(filas.slice(1).map((f) => Number(f.split(',')[0]))).toEqual(idsDe(consultado));
    const [e] = await sql(
      `SELECT usuario_id, despues FROM bitacora WHERE accion = 'bitacora.exportar' ORDER BY id DESC LIMIT 1`,
    );
    expect(e).toMatchObject({
      usuario_id: audInes.id,
      despues: { filtros: { documentoId: ID_DOC } },
    });
  });

  it('CA-AUD-03: sin AUDITORIA · EXPORTAR responde 403 aunque pueda consultar (BR-61, BR-74)', async () => {
    const antes = await eventos();
    expect((await llamar(gerElena.cookie, 'GET', '/auditoria/bitacora/exportar')).status).toBe(403);
    expect((await llamar(gerElena.cookie, 'GET', '/auditoria/bitacora')).status).toBe(200);
    expect(await eventos()).toBe(antes);
    expect((await llamar(regAna.cookie, 'GET', '/auditoria/bitacora')).status).toBe(403);
  });

  it('CA-AUD-04: la exportación de la bitácora deja un evento con el usuario y los filtros (BR-70, BR-74)', async () => {
    const r = await llamar(
      audInes.cookie,
      'GET',
      '/auditoria/bitacora/exportar?accion=campo.crear',
    );
    expect(r.status).toBe(200);
    expect((await r.text()).trim().split('\r\n')).toHaveLength(4);
    const [e] = await sql(
      `SELECT usuario_id, despues FROM bitacora WHERE accion = 'bitacora.exportar' ORDER BY id DESC LIMIT 1`,
    );
    expect(e).toMatchObject({
      usuario_id: audInes.id,
      despues: { filtros: { accion: 'campo.crear' } },
    });
  });
});
