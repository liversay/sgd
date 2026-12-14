import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { umbralDeAviso } from '../../src/dominio/documentos/plazo.js';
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
import { ifMatch } from './version.js';

/** Instante de una fecha y hora de Panamá (UTC-5, sin horario de verano). */
const pa = (fechaHora: string) => new Date(`${fechaHora.replace(' ', 'T')}:00-05:00`);

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
let api: ReturnType<typeof prepararApi>;
const reloj = new RelojFalso(pa('2026-12-01 09:00'));

type Usuario = { id: string; cookie: string };
let admin: Usuario;
const u = {} as Record<
  'regAna' | 'conRosa' | 'jefOlga' | 'revLuis' | 'revTomas' | 'aprMarta',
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
    headers: {
      Cookie: cookie,
      Origin: ORIGEN,
      'Content-Type': 'application/json',
      ...(await ifMatch(base.urlApp, metodo, ruta)),
    },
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
const iso = (f: unknown) => (f instanceof Date ? f.toISOString() : String(f));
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
/** Fija el reloj y ejecuta el job de plazos. */
async function correr(cuando: string) {
  reloj.fijar(pa(cuando));
  const r = await api.plazos.ejecutar();
  expect(r.ejecutado).toBe(true);
  return r;
}
const seguimiento = (quien: Usuario, id: string) =>
  llamar(quien.cookie, 'GET', `/documentos/administrativos/${id}/seguimiento`);

describe('seguimiento del documento (BR-45, BR-47, BR-62)', () => {
  it('CA-SEG-01: el seguimiento muestra estado, etapa, oficina, responsables, plazo y semáforo (BR-45, BR-62)', async () => {
    const id = await memo('2026-12-01 09:00');
    reloj.fijar(pa('2026-12-03 09:00'));
    const r = await seguimiento(u.conRosa, id);
    expect(r.status).toBe(200);
    const { datos } = await r.json();
    expect(datos).toMatchObject({
      estado: 'EN_TRAMITE',
      etapa: { orden: 1, nombre: 'Revisión' },
      areaActual: { codigo: 'LEG' },
      conElRegistrador: false,
      semaforo: 'EN_TIEMPO',
      oficinaIngresoEn: pa('2026-12-01 09:00').toISOString(),
      oficinaVenceEn: '2027-01-16T04:59:59.999Z',
      tiempoEnOficina: { diasHabiles: 1, plazoDias: 30, semaforo: 'EN_TIEMPO' },
      pasada: 1,
    });
    expect(datos.responsables.map((x: { id: string }) => x.id).sort()).toEqual(
      [u.revLuis.id, u.revTomas.id].sort(),
    );
    expect(datos.recorrido.map((e: { estado: string }) => e.estado)).toEqual([
      'actual',
      'pendiente',
    ]);
  });

  it('TEC: el seguimiento exige SEGUIMIENTO · VER y un documento visible (BR-62, BR-65)', async () => {
    const id = await memo('2026-12-01 09:00');
    const sinPermiso = await entrar({ roles: [], area: ids.MESA });
    expect((await seguimiento(sinPermiso, id)).status).toBe(403);
    expect((await seguimiento(u.conRosa, crypto.randomUUID())).status).toBe(404);
    const sesion = await llamar('', 'GET', `/documentos/administrativos/${id}/seguimiento`);
    expect(sesion.status).toBe(401);
  });

  it('CA-SEG-02: el vencimiento excluye el día de entrada, fines de semana y feriados; los días son de Panamá (BR-45, BR-46, BR-90)', async () => {
    const viernes = await memo('2026-12-04 10:00');
    expect(iso((await fila(viernes)).oficina_vence_en)).toBe('2027-01-21T04:59:59.999Z');
    await correr('2027-01-20 23:59');
    expect((await fila(viernes)).semaforo).not.toBe('VENCIDO');
    await correr('2027-01-21 00:01');
    expect((await fila(viernes)).semaforo).toBe('VENCIDO');

    // 22:30 de Panamá ya es el día siguiente en UTC; el día de entrada es el de Panamá.
    const tarde = await memo('2026-12-03 22:30');
    expect(iso((await fila(tarde)).oficina_vence_en)).toBe('2027-01-20T04:59:59.999Z');

    // Un día hábil en curso no cuenta.
    const lunes = await memo('2026-12-14 09:00');
    reloj.fijar(pa('2026-12-15 17:00'));
    let t = (await (await seguimiento(u.conRosa, lunes)).json()).datos.tiempoEnOficina;
    expect(t.diasHabiles).toBe(0);
    reloj.fijar(pa('2026-12-16 00:01'));
    t = (await (await seguimiento(u.conRosa, lunes)).json()).datos.tiempoEnOficina;
    expect(t.diasHabiles).toBe(1);
  });
});

describe('job de plazos y avisos (BR-47, BR-48, BR-49)', () => {
  let doc: string;

  it('CA-SEG-03: pasa a por vencer al completar 22 días hábiles y avisa al responsable una sola vez (BR-47, BR-48)', async () => {
    doc = await memo('2026-11-16 09:00');
    await correr('2026-12-17 18:00');
    expect((await fila(doc)).semaforo).toBe('EN_TIEMPO');
    await correr('2026-12-18 00:01');
    expect((await fila(doc)).semaforo).toBe('POR_VENCER');
    expect(await avisosDe(doc, u.revLuis)).toContain('POR_VENCER');
    expect(await avisosDe(doc, u.revTomas)).toContain('POR_VENCER');
    expect(await avisosDe(doc, u.aprMarta)).not.toContain('POR_VENCER');
    // Una segunda ejecución no duplica el aviso.
    await correr('2026-12-18 00:16');
    expect((await avisosDe(doc, u.revLuis)).filter((t) => t === 'POR_VENCER')).toHaveLength(1);
  });

  it('CA-SEG-04: pasa a vencido, avisa también al jefe de la oficina y el movimiento queda vencido (BR-47, BR-48)', async () => {
    await correr('2026-12-31 00:01');
    expect((await fila(doc)).semaforo).toBe('VENCIDO');
    expect(await avisosDe(doc, u.revLuis)).toContain('VENCIDO');
    expect(await avisosDe(doc, u.revTomas)).toContain('VENCIDO');
    expect(await avisosDe(doc, u.aprMarta)).toContain('VENCIDO');
    await correr('2026-12-31 00:16');
    expect((await avisosDe(doc, u.aprMarta)).filter((t) => t === 'VENCIDO')).toHaveLength(1);

    reloj.fijar(pa('2027-01-04 09:00'));
    expect((await hacer(u.revLuis, doc, 'aprobar')).status).toBe(200);
    expect((await movimientos(doc)).at(-1)).toMatchObject({ accion: 'APROBAR', vencido: true });
  });

  it('CA-SEG-05: el umbral es floor(plazo × porcentaje) y el porcentaje configurable adelanta el aviso (BR-47, BR-90)', async () => {
    for (const [plazo, porcentaje, umbral] of [
      [30, 75, 22],
      [30, 50, 15],
      [30, 99, 29],
      [10, 75, 7],
      [1, 75, 0],
    ] as const) {
      expect(umbralDeAviso(plazo, porcentaje)).toBe(umbral);
    }
    const id = await memo('2026-11-02 09:00');
    const cambiar = (valor: number) =>
      llamar(admin.cookie, 'PATCH', '/parametros/semaforo_porcentaje_aviso', { valor });
    expect((await cambiar(50)).status).toBe(200);
    expect(api.recalculosPedidos).toContain('parametro');
    // 15 días hábiles completos: del 3 de noviembre al lunes 23.
    await correr('2026-11-24 00:01');
    expect((await fila(id)).semaforo).toBe('POR_VENCER');
    expect((await cambiar(75)).status).toBe(200);
    await correr('2026-11-24 00:16');
    expect((await fila(id)).semaforo).toBe('EN_TIEMPO');
  });

  it('CA-SEG-06: el responsable es avisado al entrar el documento y, si está asignado, solo él recibe los avisos (BR-48)', async () => {
    const id = await memo('2026-11-16 09:00');
    expect((await fila(id)).semaforo).toBe('EN_TIEMPO');
    expect(await avisosDe(id, u.revLuis)).toContain('ASIGNADO');
    expect(await avisosDe(id, u.revTomas)).toContain('ASIGNADO');

    reloj.fijar(pa('2026-11-17 10:00'));
    const r = await hacer(u.aprMarta, id, 'reasignar', { usuarioDestinoId: u.revTomas.id });
    expect(r.status).toBe(200);
    await correr('2026-12-18 00:01');
    expect((await fila(id)).semaforo).toBe('POR_VENCER');
    expect(await avisosDe(id, u.revTomas)).toContain('POR_VENCER');
    expect(await avisosDe(id, u.revLuis)).not.toContain('POR_VENCER');
  });

  it('CA-SEG-07: devolver reinicia el plazo y reasignar no (BR-35, BR-41, BR-49)', async () => {
    const id = await memo('2026-10-01 09:00');
    reloj.fijar(pa('2026-10-02 09:00'));
    expect((await hacer(u.revLuis, id, 'aprobar')).status).toBe(200);
    // Pasar de etapa dentro de la misma oficina no reinicia el plazo.
    expect(iso((await fila(id)).oficina_ingreso_en)).toBe(pa('2026-10-01 09:00').toISOString());
    await correr('2026-12-14 08:00');
    expect((await fila(id)).semaforo).toBe('VENCIDO');

    reloj.fijar(pa('2026-12-14 09:00'));
    const dev = await hacer(u.aprMarta, id, 'devolver', {
      motivoId: ids.FALTA_INFO,
      comentario: 'Comentario suficiente para el trámite',
      etapaDestinoId: await etapaId(id, 1),
    });
    expect(dev.status).toBe(200);
    expect(await fila(id)).toMatchObject({ semaforo: 'EN_TIEMPO', etapa_orden: 1 });
    expect(iso((await fila(id)).oficina_ingreso_en)).toBe(pa('2026-12-14 09:00').toISOString());
    expect(iso((await fila(id)).oficina_vence_en)).toBe('2027-01-28T04:59:59.999Z');

    // Reasignar no toca el plazo.
    const otro = await memo('2026-11-16 09:00');
    await correr('2026-12-18 00:01');
    reloj.fijar(pa('2026-12-18 10:00'));
    const antes = await fila(otro);
    expect(antes.semaforo).toBe('POR_VENCER');
    const r = await hacer(u.aprMarta, otro, 'reasignar', { usuarioDestinoId: u.revTomas.id });
    expect(r.status).toBe(200);
    const despues = await fila(otro);
    expect(iso(despues.oficina_ingreso_en)).toBe(pa('2026-11-16 09:00').toISOString());
    expect(iso(despues.oficina_vence_en)).toBe(iso(antes.oficina_vence_en));
    expect(iso(despues.oficina_vence_en)).toBe('2026-12-31T04:59:59.999Z');
    expect(despues.semaforo).toBe('POR_VENCER');
  });

  it('CA-SEG-08: el plazo también corre en la oficina de origen y avisa al registrador y a su jefe (BR-45, BR-47, BR-48, BR-49)', async () => {
    const id = await memo('2026-12-14 09:00');
    reloj.fijar(pa('2026-12-14 09:00'));
    expect((await hacer(u.revLuis, id, 'aprobar')).status).toBe(200);
    const dev = await hacer(u.aprMarta, id, 'devolver', {
      motivoId: ids.FALTA_INFO,
      comentario: 'Comentario suficiente para el trámite',
      etapaDestinoId: null,
    });
    expect(dev.status).toBe(200);
    expect(iso((await fila(id)).oficina_vence_en)).toBe('2027-01-28T04:59:59.999Z');

    await correr('2027-01-16 00:01');
    expect((await fila(id)).semaforo).toBe('POR_VENCER');
    expect(await avisosDe(id, u.regAna)).toContain('POR_VENCER');
    await correr('2027-01-28 00:01');
    expect((await fila(id)).semaforo).toBe('VENCIDO');
    expect(await avisosDe(id, u.regAna)).toContain('VENCIDO');
    expect(await avisosDe(id, u.jefOlga)).toContain('VENCIDO');

    reloj.fijar(pa('2027-02-01 09:00'));
    expect((await hacer(u.regAna, id, 'reenviar')).status).toBe(200);
    expect((await movimientos(id)).at(-1)).toMatchObject({ accion: 'REENVIAR', vencido: true });
    expect(iso((await fila(id)).oficina_ingreso_en)).toBe(pa('2027-02-01 09:00').toISOString());
    expect((await fila(id)).semaforo).toBe('EN_TIEMPO');
  });

  it('CA-SEG-09: el registrador es avisado del cierre, el rechazo y la devolución a su oficina (BR-48)', async () => {
    // Finalizado.
    const fin = await memo('2026-12-14 09:00');
    expect((await hacer(u.revLuis, fin, 'aprobar')).status).toBe(200);
    expect(
      (
        await hacer(u.aprMarta, fin, 'aprobar', {
          comentario: 'Comentario suficiente para el trámite',
        })
      ).status,
    ).toBe(200);
    expect(await avisosDe(fin, u.regAna)).toContain('FINALIZADO');
    // Rechazado.
    const rech = await memo('2026-12-14 09:00');
    const r = await hacer(u.revLuis, rech, 'rechazar', {
      motivoId: ids.NO_CORRESPONDE,
      comentario: 'No es de esta oficina',
    });
    expect(r.status).toBe(200);
    expect(await avisosDe(rech, u.regAna)).toContain('RECHAZADO');
    // Devuelto a la oficina de origen.
    const dev = await memo('2026-12-14 09:00');
    expect((await hacer(u.revLuis, dev, 'aprobar')).status).toBe(200);
    const d = await hacer(u.aprMarta, dev, 'devolver', {
      motivoId: ids.FALTA_INFO,
      comentario: 'Comentario suficiente para el trámite',
      etapaDestinoId: null,
    });
    expect(d.status).toBe(200);
    expect(await avisosDe(dev, u.regAna)).toContain('DEVUELTO');
    // El aviso `ANULADO` llega con la anulación (#27).
  });
});

describe('recálculo por feriados (BR-46, BR-70)', () => {
  const crearFeriado = (fecha: string) =>
    llamar(admin.cookie, 'POST', '/feriados', { fecha, descripcion: 'Decretado' });
  const bitacoraDe = (id: string) =>
    sql(
      `SELECT antes, despues, usuario_id FROM bitacora
       WHERE documento_id = '${id}' AND accion = 'documento.recalcular_vencimiento' ORDER BY id`,
    );

  it('CA-CFG-02: un feriado nuevo extiende el vencimiento y corrige el semáforo (BR-45, BR-46, BR-47, BR-70)', async () => {
    const id = await memo('2026-12-01 09:00');
    expect(iso((await fila(id)).oficina_vence_en)).toBe('2027-01-16T04:59:59.999Z');
    await correr('2027-01-06 00:30');
    expect((await fila(id)).semaforo).toBe('POR_VENCER');

    const r = await crearFeriado('2026-12-24');
    expect(r.status).toBe(201);
    const cuerpo = await r.json();
    expect(cuerpo.recalculoPendiente).toBe(true);
    expect(api.recalculosPedidos).toContain('feriado');
    await correr('2027-01-06 00:45');
    expect(iso((await fila(id)).oficina_vence_en)).toBe('2027-01-19T04:59:59.999Z');
    expect((await fila(id)).semaforo).toBe('EN_TIEMPO');
    const eventos = await bitacoraDe(id);
    expect(eventos).toHaveLength(1);
    expect(eventos[0]).toMatchObject({
      antes: { oficinaVenceEn: '2027-01-16T04:59:59.999Z' },
      despues: { oficinaVenceEn: '2027-01-19T04:59:59.999Z' },
      usuario_id: null,
    });
    // El feriado se desactiva y el plazo vuelve a su valor.
    const des = await llamar(admin.cookie, 'PATCH', `/feriados/${cuerpo.datos.id}`, {
      activo: false,
    });
    expect(des.status).toBe(200);
    await correr('2027-01-06 01:00');
    expect(iso((await fila(id)).oficina_vence_en)).toBe('2027-01-16T04:59:59.999Z');
  });

  it('CA-CFG-02: desactivar un feriado acorta el vencimiento (BR-46)', async () => {
    const id = await memo('2026-12-04 10:00');
    expect(iso((await fila(id)).oficina_vence_en)).toBe('2027-01-21T04:59:59.999Z');
    const [f] = await sql(`SELECT id FROM feriado WHERE fecha = '2026-12-08'`);
    const r = await llamar(admin.cookie, 'PATCH', `/feriados/${f!.id}`, { activo: false });
    expect(r.status).toBe(200);
    expect((await r.json()).recalculoPendiente).toBe(true);
    await correr('2026-12-04 11:00');
    expect(iso((await fila(id)).oficina_vence_en)).toBe('2027-01-20T04:59:59.999Z');
    // Se reactiva para no afectar a lo demás.
    await llamar(admin.cookie, 'PATCH', `/feriados/${f!.id}`, { activo: true });
    await correr('2026-12-04 11:15');
    expect(iso((await fila(id)).oficina_vence_en)).toBe('2027-01-21T04:59:59.999Z');
  });

  it('CA-CFG-02: el recálculo no toca los documentos cerrados (BR-46)', async () => {
    const id = await memo('2026-12-14 09:00');
    expect((await hacer(u.revLuis, id, 'aprobar')).status).toBe(200);
    expect(
      (
        await hacer(u.aprMarta, id, 'aprobar', {
          comentario: 'Comentario suficiente para el trámite',
        })
      ).status,
    ).toBe(200);
    const antes = await fila(id);
    const movs = await movimientos(id);
    expect(movs.at(-1)!.vencido).toBe(false);
    const r = await crearFeriado('2027-02-15');
    expect(r.status).toBe(201);
    await correr('2027-02-01 09:00');
    const despues = await fila(id);
    expect(despues.estado).toBe('FINALIZADO');
    expect(iso(despues.oficina_vence_en)).toBe(iso(antes.oficina_vence_en));
    expect(despues.semaforo).toBe(antes.semaforo);
    expect(await movimientos(id)).toHaveLength(movs.length);
    expect(await bitacoraDe(id)).toHaveLength(0);
  });
});

describe('aviso de configuración (BR-43)', () => {
  it('CA-FLU-06: el job avisa a los administradores de una etapa sin usuarios y no lo repite (BR-43)', async () => {
    const [area] = await sql(
      `INSERT INTO area (id, codigo, nombre, jefe_usuario_id)
       VALUES (gen_random_uuid(), 'COM', 'COM', '${admin.id}') RETURNING id`,
    );
    const circ = await tipo('SEGCIRC', 'ADMINISTRATIVO');
    const [f] = await sql(
      `INSERT INTO flujo (id, tipo_documento_id, version, vigente) VALUES (gen_random_uuid(), '${circ}', 1, true) RETURNING id`,
    );
    const [e] = await sql(
      `INSERT INTO etapa (id, flujo_id, orden, nombre, area_id, rol_id, requiere_comentario, campos_requeridos, es_adicional)
       VALUES (gen_random_uuid(), '${f!.id}', 1, 'Revisión', '${area!.id}', '${ids.rolRevisor}', false, '[]', false)
       RETURNING id`,
    );
    await correr('2026-12-01 09:00');
    const avisos = () =>
      sql(
        `SELECT tipo FROM notificacion WHERE usuario_id = '${admin.id}' AND etapa_id = '${e!.id}'`,
      );
    expect(await avisos()).toEqual([{ tipo: 'CONFIG_FLUJO' }]);
    await correr('2026-12-01 09:15');
    expect(await avisos()).toHaveLength(1);
    const lista = await (
      await llamar(admin.cookie, 'GET', '/notificaciones?tipo=CONFIG_FLUJO')
    ).json();
    expect(lista.datos).toContainEqual(
      expect.objectContaining({
        configuracion: expect.objectContaining({ tipoDocumento: 'SEGCIRC' }),
      }),
    );
  });
});

describe('notificaciones (BR-48, BR-62)', () => {
  it('TEC: cada usuario ve, cuenta y marca solo sus avisos', async () => {
    const id = await memo('2026-12-14 09:00');
    const lista = await llamar(u.revLuis.cookie, 'GET', '/notificaciones?leida=false');
    expect(lista.status).toBe(200);
    const { datos, paginacion } = await lista.json();
    const mio = datos.find((x: { documento: { id: string } | null }) => x.documento?.id === id);
    expect(mio).toMatchObject({ tipo: 'ASIGNADO', leida: false, documento: { id } });
    expect(paginacion.total).toBeGreaterThan(0);

    const total = async (q: Usuario) =>
      (await (await llamar(q.cookie, 'GET', '/notificaciones/no-leidas/conteo')).json()).datos
        .total as number;
    const antes = await total(u.revLuis);
    expect(antes).toBeGreaterThan(0);
    // Otro usuario no puede marcar el aviso ajeno: responde 404.
    expect((await llamar(u.conRosa.cookie, 'POST', `/notificaciones/${mio.id}/leer`)).status).toBe(
      404,
    );
    expect(await total(u.revLuis)).toBe(antes);
    expect((await llamar(u.revLuis.cookie, 'POST', `/notificaciones/${mio.id}/leer`)).status).toBe(
      204,
    );
    expect(await total(u.revLuis)).toBe(antes - 1);
    expect((await llamar(u.revLuis.cookie, 'POST', '/notificaciones/leer-todas')).status).toBe(204);
    expect(await total(u.revLuis)).toBe(0);
    const filtro = await llamar(
      u.revLuis.cookie,
      'GET',
      '/notificaciones?tipo=ASIGNADO&leida=true',
    );
    expect((await filtro.json()).datos.length).toBeGreaterThan(0);
    expect((await llamar(u.revLuis.cookie, 'GET', '/notificaciones?tipo=NO_EXISTE')).status).toBe(
      422,
    );
  });
});
