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
  'regAna' | 'expo' | 'conRosa' | 'jefOlga' | 'revLuis' | 'revTomas' | 'aprMarta',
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
  ids.rolExport = await rol('SEG_EXPORT', [
    ['SEGUIMIENTO', 'VER'],
    ['SEGUIMIENTO', 'EXPORTAR'],
  ]);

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
  u.expo = await entrar({ roles: [ids.rolExport!], area: ids.MESA });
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
async function memo(cuando: string, quien = u.regAna, extra: Record<string, unknown> = {}) {
  reloj.fijar(pa(cuando));
  n += 1;
  const r = await llamar(quien.cookie, 'POST', '/documentos/administrativos', {
    tipoDocumentoId: ids.MEMO,
    remitente: 'Oficina A',
    destinatario: 'Oficina B',
    asunto: `Asunto de seguimiento ${n}`,
    descripcion: 'Descripción',
    ...extra,
  });
  expect(r.status).toBe(201);
  return (await r.json()).datos.id as string;
}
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

const listar = async (quien: Usuario, consulta: string) => {
  const r = await llamar(quien.cookie, 'GET', `/documentos/administrativos?${consulta}`);
  expect(r.status).toBe(200);
  const j = await r.json();
  return {
    ids: j.datos.map((x: { id: string }) => x.id).sort() as string[],
    total: j.paginacion.total,
  };
};

describe('consulta de documentos (BR-10, BR-62)', () => {
  it('CA-EXP-02: cada filtro devuelve exactamente los documentos sembrados que lo cumplen (BR-10, BR-62)', async () => {
    const a = await memo('2026-12-01 09:00', u.regAna, {
      remitente: 'Dirección General',
      asunto: 'Revisión de contrato marco',
    });
    const b = await memo('2026-12-01 09:00', u.regAna, {
      remitente: 'Oficina X',
      asunto: 'Otro tema',
    });
    const c = await memo('2026-12-01 09:00', u.regAna, {
      remitente: 'Oficina X',
      asunto: 'Tercer tema',
    });
    await sql(`UPDATE documento SET estado = 'DEVUELTO' WHERE id = '${b}'`);
    await sql(`UPDATE documento SET creado_en = '2026-11-15T15:00:00Z' WHERE id = '${c}'`);
    const todos = [a, b, c].sort();
    expect((await listar(u.conRosa, `tipoDocumentoId=${ids.MEMO}`)).ids).toEqual(todos);
    expect((await listar(u.conRosa, `areaActualId=${ids.LEG}`)).ids).toEqual(todos);
    expect((await listar(u.conRosa, 'estado=DEVUELTO')).ids).toEqual([b]);
    expect((await listar(u.conRosa, 'remitente=Dirección General')).ids).toEqual([a]);
    expect((await listar(u.conRosa, 'asunto=contrato')).ids).toEqual([a]);
    expect(
      (await listar(u.conRosa, 'creadoDesde=2026-11-01T00:00:00Z&creadoHasta=2026-11-30T23:59:59Z'))
        .ids,
    ).toEqual([c]);
    expect((await listar(u.conRosa, 'q=Otro tema')).ids).toEqual([b]);
    expect((await listar(u.conRosa, 'pagina=1&tamano=2')).total).toBe(3);
    const mala = await llamar(u.conRosa.cookie, 'GET', '/documentos/administrativos?estado=XX');
    expect(mala.status).toBe(422);
  });

  it('TEC: la búsqueda no distingue tildes ni mayúsculas y usa los índices trigrama (docs/04 §3.2)', async () => {
    const a = await memo('2026-12-02 09:00', u.regAna, {
      remitente: 'Dirección de Gestión Pública',
      asunto: 'Solicitud de CAPACITACIÓN',
    });
    expect((await listar(u.conRosa, 'q=capacitacion')).ids).toEqual([a]);
    expect((await listar(u.conRosa, 'asunto=Capacitación')).ids).toEqual([a]);
    expect((await listar(u.conRosa, 'remitente=direccion de gestion')).ids).toEqual([a]);
    // Los comodines de LIKE se buscan como texto.
    expect((await listar(u.conRosa, 'q=%25')).ids).toEqual([]);

    const plan = await consultar(
      base.urlApp,
      'SET enable_seqscan = off',
      `EXPLAIN SELECT id FROM documento
        WHERE public.sgd_normalizar(asunto) LIKE public.sgd_normalizar('%capacitacion%')`,
    );
    expect(JSON.stringify(plan)).toContain('documento_asunto_trgm_idx');
  });

  it('CA-EXP-03: un documento confidencial solo lo ven quienes participan (BR-62)', async () => {
    const id = await memo('2026-12-02 09:00', u.regAna, {
      asunto: 'Asunto reservado',
      confidencial: true,
    });
    reloj.fijar(pa('2026-12-02 10:00'));
    expect((await hacer(u.revLuis, id, 'aprobar')).status).toBe(200);
    const detalle = (q: Usuario) =>
      llamar(q.cookie, 'GET', `/documentos/administrativos/${id}`).then((r) => r.status);
    for (const quien of [u.regAna, u.revLuis, u.aprMarta]) {
      expect(await detalle(quien)).toBe(200);
      expect((await listar(quien, 'q=reservado')).ids).toEqual([id]);
    }
    for (const quien of [u.revTomas, u.conRosa]) {
      expect(await detalle(quien)).toBe(404);
      expect(await listar(quien, 'q=reservado')).toEqual({ ids: [], total: 0 });
    }
  });
});

describe('movimientos, línea de tiempo y exportación (BR-39, BR-74)', () => {
  it('TEC: movimientos y línea de tiempo en orden cronológico, solo para quien ve el documento', async () => {
    const id = await memo('2026-12-03 09:00');
    reloj.fijar(pa('2026-12-03 10:00'));
    expect((await hacer(u.revLuis, id, 'aprobar')).status).toBe(200);
    const mov = await (
      await llamar(u.conRosa.cookie, 'GET', `/documentos/administrativos/${id}/movimientos`)
    ).json();
    expect(mov.datos.map((m: { accion: string }) => m.accion)).toEqual(['REGISTRAR', 'APROBAR']);
    const linea = await (
      await llamar(u.conRosa.cookie, 'GET', `/documentos/administrativos/${id}/linea-tiempo`)
    ).json();
    expect(
      linea.datos.map((x: { clase: string; accion: string }) => `${x.clase}:${x.accion}`),
    ).toEqual(['MOVIMIENTO:REGISTRAR', 'MOVIMIENTO:APROBAR']);
    expect(linea.datos[1].usuario.id).toBe(u.revLuis.id);
    const ajeno = await llamar(
      u.conRosa.cookie,
      'GET',
      `/documentos/administrativos/${crypto.randomUUID()}/linea-tiempo`,
    );
    expect(ajeno.status).toBe(404);
  });

  it('TEC: exportar exige SEGUIMIENTO · EXPORTAR, entrega CSV seguro y deja el evento en la bitácora (BR-74)', async () => {
    const id = await memo('2026-12-03 09:00', u.regAna, { asunto: '=SUMA(1;1)' });
    expect(
      (await llamar(u.conRosa.cookie, 'GET', '/documentos/administrativos/exportar')).status,
    ).toBe(403);
    const r = await llamar(u.expo.cookie, 'GET', '/documentos/administrativos/exportar?q=SUMA');
    expect(r.status).toBe(200);
    expect(r.headers.get('Content-Type')).toContain('text/csv');
    const bytes = new Uint8Array(await r.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const csv = new TextDecoder().decode(bytes);
    expect(csv.startsWith('numero,')).toBe(true);
    expect(csv).toContain("'=SUMA(1;1)");
    const numero = (await fila(id)).numero as string;
    expect(csv).toContain(numero);
    const [e] = await sql(
      `SELECT count(*)::int AS n FROM bitacora WHERE accion = 'documento.exportar'`,
    );
    expect(e!.n).toBe(1);
  });
});
