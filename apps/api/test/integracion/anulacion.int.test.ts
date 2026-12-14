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

/** Instante de una fecha y hora de Panamá (UTC-5, sin horario de verano). */
const pa = (fechaHora: string) => new Date(`${fechaHora.replace(' ', 'T')}:00-05:00`);

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
let api: ReturnType<typeof prepararApi>;
const reloj = new RelojFalso(pa('2026-12-01 09:00'));

type Usuario = { id: string; cookie: string };
let admin: Usuario;
const u = {} as Record<
  'regAna' | 'adm' | 'conRosa' | 'jefOlga' | 'revLuis' | 'revTomas' | 'aprMarta',
  Usuario
>;
const ids = {} as Record<string, string>;

beforeAll(async () => {
  base = await crearBaseDeWorker();
  api = prepararApi({ urlApp: base.urlApp, reloj });
  admin = await entrar('ADMIN');
  const sql = (...s: string[]) => consultar(base.urlApp, ...s);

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
  const actuar: [string, string][] = [
    ['SEGUIMIENTO', 'VER'],
    ['REGISTRO', 'VER'],
    ['REGISTRO', 'EDITAR'],
    ['TRAMITACION', 'VER'],
    ['TRAMITACION', 'APROBAR'],
    ['TRAMITACION', 'RECHAZAR'],
    ['TRAMITACION', 'DEVOLVER'],
    ['TRAMITACION', 'REENVIAR'],
  ];
  ids.rolRegistrador = await rol('SEG_REGISTRADOR', [
    ['REGISTRO', 'CREAR'],
    ['REGISTRO', 'EDITAR'],
    ['REGISTRO', 'VER'],
    ['SEGUIMIENTO', 'VER'],
    ['TRAMITACION', 'REENVIAR'],
  ]);
  ids.rolRevisor = await rol('SEG_REVISOR', actuar);
  ids.rolAprobador = await rol('SEG_APROBADOR', [...actuar, ['TRAMITACION', 'REASIGNAR']]);
  ids.rolConsulta = await rol('SEG_CONSULTA', [['SEGUIMIENTO', 'VER']]);

  for (const codigo of ['MESA', 'LEG']) {
    const [fila] = await sql(
      `INSERT INTO area (id, codigo, nombre, jefe_usuario_id)
       VALUES (gen_random_uuid(), '${codigo}', '${codigo}', '${admin.id}') RETURNING id`,
    );
    ids[codigo] = fila!.id as string;
  }
  const jefeDe = async (codigo: string, usuario: Usuario) => {
    await sql(`UPDATE area SET jefe_usuario_id = '${usuario.id}' WHERE id = '${ids[codigo]}'`);
  };
  u.regAna = await entrar({ roles: [ids.rolRegistrador!], area: ids.MESA });
  ids.rolAnulaAdm = await rol('ANU_ADMINISTRATIVO', []);
  await sql(
    `INSERT INTO permiso (id, rol_id, modulo, accion, categoria, alcance_oficina)
     VALUES (gen_random_uuid(), '${ids.rolAnulaAdm}', 'TRAMITACION', 'ANULAR', 'ADMINISTRATIVO', 'TODAS')`,
    `INSERT INTO usuario_rol (usuario_id, rol_id) VALUES ('${u.regAna.id}', '${ids.rolAnulaAdm}')`,
  );
  ids.rolAnulaTodos = await rol('ANU_TODOS', [
    ['TRAMITACION', 'ANULAR'],
    ['SEGUIMIENTO', 'VER'],
  ]);
  u.adm = await entrar({ roles: [ids.rolAnulaTodos!], area: ids.MESA });
  u.conRosa = await entrar({ roles: [ids.rolConsulta!], area: ids.MESA });
  u.jefOlga = await entrar({ roles: [ids.rolConsulta!], area: ids.MESA });
  await jefeDe('MESA', u.jefOlga);
  u.revLuis = await entrar({ roles: [ids.rolRevisor!], area: ids.LEG });
  u.revTomas = await entrar({ roles: [ids.rolRevisor!], area: ids.LEG });
  u.aprMarta = await entrar({ roles: [ids.rolAprobador!], area: ids.LEG });
  await jefeDe('LEG', u.aprMarta);

  await sql(
    `INSERT INTO feriado (id, fecha, descripcion) VALUES
       (gen_random_uuid(), '2026-12-08', 'Madre'),
       (gen_random_uuid(), '2026-12-25', 'Navidad'),
       (gen_random_uuid(), '2027-01-01', 'Año Nuevo')`,
  );
  const motivo = async (tipo: string, codigo: string) => {
    const [f] = await sql(
      `INSERT INTO motivo (id, tipo, codigo, descripcion) VALUES (gen_random_uuid(), '${tipo}', '${codigo}', '${codigo}') RETURNING id`,
    );
    ids[codigo] = f!.id as string;
  };
  await motivo('RECHAZO', 'NO_CORRESPONDE');
  await motivo('DEVOLUCION', 'FALTA_INFO');
  await motivo('ANULACION', 'ERROR_REGISTRO');

  ids.MEMO = await tipo('SEGMEMO', 'ADMINISTRATIVO');
  const [f] = await sql(
    `INSERT INTO flujo (id, tipo_documento_id, version, vigente) VALUES (gen_random_uuid(), '${ids.MEMO}', 1, true) RETURNING id`,
  );
  await sql(
    `INSERT INTO etapa (id, flujo_id, orden, nombre, area_id, rol_id, requiere_comentario, campos_requeridos, es_adicional)
     VALUES (gen_random_uuid(), '${f!.id}', 1, 'Revisión', '${ids.LEG}', '${ids.rolRevisor}', false, '[]', false),
            (gen_random_uuid(), '${f!.id}', 2, 'Aprobación', '${ids.LEG}', '${ids.rolAprobador}', true, '[]', false)`,
  );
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
async function tipo(codigo: string, categoria: string, claseValor?: string) {
  const r = await llamar(admin.cookie, 'POST', '/tipos-documento', {
    categoria,
    codigo,
    nombre: codigo,
    confidencialPorDefecto: false,
    ...(claseValor ? { claseValor } : {}),
  });
  expect(r.status).toBe(201);
  return (await r.json()).datos.id as string;
}

const sql = (s: string) => consultar(base.urlApp, s);
let n = 0;

/** Registra un MEMO como `quien` en el instante `cuando` (hora de Panamá). */
async function memo(cuando: string, quien = u.regAna) {
  reloj.fijar(pa(cuando));
  n += 1;
  const r = await llamar(quien.cookie, 'POST', '/documentos/administrativos', {
    tipoDocumentoId: ids.MEMO,
    remitente: 'Oficina A',
    destinatario: 'Oficina B',
    asunto: `Asunto de seguimiento ${n}`,
    descripcion: 'Descripción',
  });
  expect(r.status).toBe(201);
  return (await r.json()).datos.id as string;
}
/** Toda acción de trámite exige un comentario de al menos 20 caracteres (BR-33). */
const hacer = (quien: Usuario, id: string, accion: string, cuerpo: Record<string, unknown> = {}) =>
  llamar(quien.cookie, 'POST', `/documentos/administrativos/${id}/acciones/${accion}`, {
    comentario: 'Comentario suficiente para el trámite',
    ...cuerpo,
  });
const fila = async (id: string) =>
  (
    await sql(
      `SELECT d.*, e.orden AS etapa_orden FROM documento d
       LEFT JOIN etapa e ON e.id = d.etapa_actual_id WHERE d.id = '${id}'`,
    )
  )[0]!;
const movimientos = (id: string) =>
  sql(`SELECT * FROM movimiento WHERE documento_id = '${id}' ORDER BY ocurrido_en, id`);
const avisosDe = async (id: string, usuario: Usuario) =>
  (
    await sql(
      `SELECT tipo FROM notificacion WHERE documento_id = '${id}' AND usuario_id = '${usuario.id}' ORDER BY creada_en, id`,
    )
  ).map((a) => a.tipo as string);
const etapaId = async (docId: string, orden: number) =>
  (
    await sql(
      `SELECT e.id FROM etapa e JOIN documento d ON d.flujo_id = e.flujo_id
       WHERE d.id = '${docId}' AND e.orden = ${orden}`,
    )
  )[0]!.id as string;

const anular = (quien: Usuario, id: string, cuerpo: Record<string, unknown> = {}) =>
  hacer(quien, id, 'anular', {
    motivoId: ids.ERROR_REGISTRO,
    comentario: 'Se registró dos veces',
    ...cuerpo,
  });
const detalle = async (quien: Usuario, id: string) =>
  (await (await llamar(quien.cookie, 'GET', `/documentos/administrativos/${id}`)).json()).datos;

describe('anulación (BR-03, BR-50, BR-51)', () => {
  it('CA-ANU-01: anular conserva el número y deja el movimiento y el evento (BR-03, BR-39, BR-51, BR-70)', async () => {
    const id = await memo('2026-12-14 09:00');
    const numero = (await fila(id)).numero;
    const r = await anular(u.regAna, id);
    expect(r.status).toBe(200);
    expect(await fila(id)).toMatchObject({
      estado: 'ANULADO',
      numero,
      etapa_actual_id: null,
      area_actual_id: null,
    });
    expect((await movimientos(id)).at(-1)).toMatchObject({
      accion: 'ANULAR',
      motivo_id: ids.ERROR_REGISTRO,
      comentario: 'Se registró dos veces',
      estado_nuevo: 'ANULADO',
    });
    const [e] = await sql(
      `SELECT antes, despues FROM bitacora WHERE accion = 'documento.anular' AND documento_id = '${id}'`,
    );
    expect(e).toMatchObject({
      antes: expect.objectContaining({ estado: 'EN_TRAMITE' }),
      despues: expect.objectContaining({ estado: 'ANULADO' }),
    });
    expect(await avisosDe(id, u.regAna)).toContain('ANULADO');
  });

  it('CA-ANU-02: la anulación exige un motivo del catálogo y un comentario (BR-51)', async () => {
    const id = await memo('2026-12-14 09:00');
    const sinMotivo = await anular(u.regAna, id, { motivoId: undefined });
    expect(sinMotivo.status).toBe(422);
    expect(JSON.stringify(await sinMotivo.json())).toContain('La anulación exige un motivo');
    const sinComentario = await anular(u.regAna, id, { comentario: undefined });
    expect(sinComentario.status).toBe(422);
    expect(JSON.stringify(await sinComentario.json())).toContain(
      'La anulación exige un comentario',
    );
    expect((await fila(id)).estado).toBe('EN_TRAMITE');
  });

  it('CA-ANU-03: sin TRAMITACION · ANULAR responde 403 y la ficha no ofrece la acción (BR-51, BR-61)', async () => {
    const id = await memo('2026-12-14 09:00');
    expect((await anular(u.revLuis, id)).status).toBe(403);
    expect((await fila(id)).estado).toBe('EN_TRAMITE');
    expect((await detalle(u.revLuis, id)).accionesDisponibles).not.toContain('ANULAR');
    expect((await detalle(u.regAna, id)).accionesDisponibles).toContain('ANULAR');
  });

  it('CA-ANU-04: el alcance del permiso decide qué se puede anular y no el rol (BR-51, BR-60)', async () => {
    const [otro] = await sql(
      `INSERT INTO tipo_documento (id, categoria, codigo, nombre) VALUES (gen_random_uuid(), 'ADMINISTRATIVO', 'ANUOTRO', 'Otro')
       RETURNING id`,
    );
    const casos: [string, string, boolean][] = [
      ['categoria', 'ADMINISTRATIVO', true],
      ['categoria', 'VALOR', false],
      ['tipo', ids.MEMO!, true],
      ['tipo', otro!.id as string, false],
      ['todos', '', true],
    ];
    for (const [i, [clase, valor, debePoder]] of casos.entries()) {
      const columnas =
        clase === 'categoria'
          ? `categoria, '${valor}'`
          : clase === 'tipo'
            ? `tipo_documento_id, '${valor}'`
            : null;
      const rolId = await (async () => {
        const [r] = await sql(
          `INSERT INTO rol (id, codigo, nombre) VALUES (gen_random_uuid(), 'ANU_C${i}', 'ANU_C${i}') RETURNING id`,
        );
        await sql(
          `INSERT INTO permiso (id, rol_id, modulo, accion, alcance_oficina)
           VALUES (gen_random_uuid(), '${r!.id}', 'SEGUIMIENTO', 'VER', 'TODAS')`,
        );
        if (columnas === null)
          await sql(
            `INSERT INTO permiso (id, rol_id, modulo, accion, alcance_oficina)
             VALUES (gen_random_uuid(), '${r!.id}', 'TRAMITACION', 'ANULAR', 'TODAS')`,
          );
        else {
          const [col, val] = columnas.split(', ');
          await sql(
            `INSERT INTO permiso (id, rol_id, modulo, accion, ${col}, alcance_oficina)
             VALUES (gen_random_uuid(), '${r!.id}', 'TRAMITACION', 'ANULAR', ${val}, 'TODAS')`,
          );
        }
        return r!.id as string;
      })();
      const quien = await entrar({ roles: [rolId], area: ids.LEG });
      const id = await memo('2026-12-14 09:00');
      const r = await anular(quien, id);
      expect(r.status, `${clase} ${valor}`).toBe(debePoder ? 200 : 403);
      expect((await fila(id)).estado).toBe(debePoder ? 'ANULADO' : 'EN_TRAMITE');
    }
  });

  it('CA-ANU-05: anular no libera el número (BR-02, BR-03)', async () => {
    const id = await memo('2026-12-14 09:00');
    const numero = String((await fila(id)).numero);
    expect((await anular(u.regAna, id)).status).toBe(200);
    const siguiente = String((await fila(await memo('2026-12-14 09:00'))).numero);
    const n = (x: string) => Number(x.split('-')[2]);
    expect(n(siguiente)).toBe(n(numero) + 1);
  });

  it('CA-ANU-06: ningún documento se borra (BR-50)', async () => {
    const id = await memo('2026-12-14 09:00');
    const r = await llamar(u.adm.cookie, 'DELETE', `/documentos/administrativos/${id}`);
    expect([404, 405]).toContain(r.status);
    expect((await fila(id)).id).toBe(id);
    expect(await movimientos(id)).not.toHaveLength(0);
  });

  it('CA-ANU-07: se anula en EN_TRAMITE o DEVUELTO y los estados terminales responden 409 (BR-39, BR-40, BR-51)', async () => {
    const enTramite = await memo('2026-12-14 09:00');
    expect((await anular(u.adm, enTramite)).status).toBe(200);
    expect((await movimientos(enTramite)).at(-1)).toMatchObject({
      accion: 'ANULAR',
      estado_anterior: 'EN_TRAMITE',
      estado_nuevo: 'ANULADO',
    });

    const aEtapa = await memo('2026-12-14 09:00');
    expect((await hacer(u.revLuis, aEtapa, 'aprobar', {})).status).toBe(200);
    const d1 = await hacer(u.aprMarta, aEtapa, 'devolver', {
      motivoId: ids.FALTA_INFO,
      comentario: 'Falta información en el documento',
      etapaDestinoId: await etapaId(aEtapa, 1),
    });
    expect(d1.status).toBe(200);
    expect((await fila(aEtapa)).estado).toBe('DEVUELTO');
    const aOrigen = await memo('2026-12-14 09:00');
    expect((await hacer(u.revLuis, aOrigen, 'aprobar')).status).toBe(200);
    const d2 = await hacer(u.aprMarta, aOrigen, 'devolver', {
      motivoId: ids.FALTA_INFO,
      comentario: 'Falta información en el documento',
      etapaDestinoId: null,
    });
    expect(d2.status).toBe(200);
    expect((await fila(aOrigen)).estado).toBe('DEVUELTO');
    expect((await anular(u.adm, aOrigen)).status).toBe(200);
    expect((await movimientos(aOrigen)).at(-1)).toMatchObject({ estado_anterior: 'DEVUELTO' });
    expect((await anular(u.adm, aEtapa)).status).toBe(200);
    expect((await movimientos(aEtapa)).at(-1)).toMatchObject({ estado_anterior: 'DEVUELTO' });

    for (const estado of ['ARCHIVADO', 'RECHAZADO', 'ANULADO']) {
      const id = await memo('2026-12-14 09:00');
      await sql(`UPDATE documento SET estado = '${estado}' WHERE id = '${id}'`);
      expect((await anular(u.adm, id)).status, estado).toBe(409);
      expect((await fila(id)).estado).toBe(estado);
    }
  });

  it('CA-ANU-08: un documento finalizado no se puede anular, pero sí archivar (BR-40, BR-51)', async () => {
    const id = await memo('2026-12-14 09:00');
    await sql(`UPDATE documento SET estado = 'FINALIZADO' WHERE id = '${id}'`);
    const r = await anular(u.adm, id);
    expect(r.status).toBe(409);
    expect(JSON.stringify(await r.json())).toContain('Un documento finalizado no se puede anular');
    expect((await fila(id)).estado).toBe('FINALIZADO');
    expect((await movimientos(id)).some((m) => m.accion === 'ANULAR')).toBe(false);
    expect((await detalle(u.adm, id)).accionesDisponibles).not.toContain('ANULAR');
  });
});
