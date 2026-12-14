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
import { ifMatch } from './version.js';

// Lunes 2026-12-14 09:00 en Panamá (UTC-5).
const LUNES = new Date('2026-12-14T14:00:00Z');
const MIERCOLES = new Date('2026-12-16T15:00:00Z');

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
let api: ReturnType<typeof prepararApi>;
const reloj = new RelojFalso(LUNES);

type Usuario = { id: string; cookie: string };
let admin: Usuario;
const u = {} as Record<
  | 'regAna'
  | 'revLuis'
  | 'revTomas'
  | 'aprMarta'
  | 'aprJorge'
  | 'revPedro'
  | 'multiRaul'
  | 'aprSofia'
  | 'conRosa'
  | 'conRosaOtra',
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
  ids.rolRegistrador = await rol('TRA_REGISTRADOR', [
    ['REGISTRO', 'CREAR'],
    ['REGISTRO', 'EDITAR'],
    ['REGISTRO', 'VER'],
    ['SEGUIMIENTO', 'VER'],
    ['TRAMITACION', 'REENVIAR'],
  ]);
  ids.rolRevisor = await rol('TRA_REVISOR', actuar);
  ids.rolAprobador = await rol('TRA_APROBADOR', [
    ...actuar,
    ['TRAMITACION', 'REASIGNAR'],
    ['TRAMITACION', 'ARCHIVAR'],
  ]);

  const area = async (codigo: string) => {
    const jefe = await entrar();
    const [fila] = await sql(
      `INSERT INTO area (id, codigo, nombre, jefe_usuario_id)
       VALUES (gen_random_uuid(), '${codigo}', '${codigo}', '${jefe.id}') RETURNING id`,
    );
    await sql(`UPDATE usuario SET area_id = '${fila!.id}' WHERE id = '${jefe.id}'`);
    ids[codigo] = fila!.id as string;
    return jefe;
  };
  await area('MESA');
  // Los jefes de LEG, FIN y GER son los usuarios con nombre; se reasignan al crearlos.
  await area('LEG');
  await area('FIN');
  await area('GER');
  const jefeDe = async (codigo: string, usuario: Usuario) => {
    await sql(
      `UPDATE area SET jefe_usuario_id = '${usuario.id}' WHERE id = '${ids[codigo]}'`,
      `UPDATE usuario SET area_id = '${ids[codigo]}' WHERE id = '${usuario.id}'`,
    );
  };
  u.regAna = await entrar({ roles: [ids.rolRegistrador], area: ids.MESA });
  u.conRosa = await entrar({ roles: [ids.rolRegistrador], area: ids.MESA });
  u.conRosaOtra = await entrar({ roles: [ids.rolRegistrador], area: ids.MESA });
  u.revLuis = await entrar({ roles: [ids.rolRevisor], area: ids.LEG });
  u.revTomas = await entrar({ roles: [ids.rolRevisor, ids.rolAprobador], area: ids.LEG });
  u.aprMarta = await entrar({ roles: [ids.rolAprobador!], area: ids.LEG });
  await jefeDe('LEG', u.aprMarta);
  u.aprJorge = await entrar({ roles: [ids.rolAprobador, ids.rolRegistrador], area: ids.FIN });
  await jefeDe('FIN', u.aprJorge);
  u.revPedro = await entrar({ roles: [ids.rolRevisor], area: ids.FIN });
  u.multiRaul = await entrar({ roles: [ids.rolRevisor, ids.rolAprobador], area: ids.FIN });
  u.aprSofia = await entrar({ roles: [ids.rolAprobador, ids.rolRegistrador], area: ids.GER });
  await jefeDe('GER', u.aprSofia);

  await sql(
    `INSERT INTO feriado (id, fecha, descripcion) VALUES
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
  await motivo('ANULACION', 'DUPLICADO');

  ids.MEMO = await tipo('TRAMEMO', 'ADMINISTRATIVO');
  ids.MEMOFIN = await tipo('TRAMEMOFIN', 'ADMINISTRATIVO');
  ids.OC = await tipo('TRAOC', 'VALOR', 'ORDEN_COMPRA');
  await campo(ids.OC, 'centro_costo', 'texto', false);
  ids.BIENES = await subtipo(ids.OC, 'BIENES');
  ids.papelera = await tercero('RUC-TRA-1', 'Papelera Central S.A.');

  const flujo = async (
    tipoId: string,
    etapas: {
      nombre: string;
      area: string;
      rol: string;
      comentario?: boolean;
      campos?: string[];
      adicional?: number;
    }[],
  ) => {
    const [f] = await sql(
      `INSERT INTO flujo (id, tipo_documento_id, version, vigente) VALUES (gen_random_uuid(), '${tipoId}', 1, true) RETURNING id`,
    );
    let orden = 0;
    for (const e of etapas) {
      orden += 1;
      const [fe] = await sql(
        `INSERT INTO etapa (id, flujo_id, orden, nombre, area_id, rol_id, requiere_comentario, campos_requeridos, es_adicional)
         VALUES (gen_random_uuid(), '${f!.id}', ${orden}, '${e.nombre}', '${ids[e.area]}', '${e.rol}',
                 ${e.comentario ?? false}, '${JSON.stringify(e.campos ?? [])}', ${e.adicional !== undefined})
         RETURNING id`,
      );
      if (e.adicional !== undefined) {
        await sql(
          `INSERT INTO umbral_monto (id, flujo_id, monto_desde, etapa_id)
           VALUES (gen_random_uuid(), '${f!.id}', ${e.adicional}, '${fe!.id}')`,
        );
      }
    }
    return f!.id as string;
  };
  await flujo(ids.MEMO, [
    { nombre: 'Revisión', area: 'LEG', rol: ids.rolRevisor },
    { nombre: 'Aprobación', area: 'LEG', rol: ids.rolAprobador, comentario: true },
  ]);
  ids.OC2 = await tipo('TRAOC2', 'VALOR', 'ORDEN_COMPRA');
  ids.BIENES2 = await subtipo(ids.OC2, 'BIENES');
  await flujo(ids.OC2, [
    { nombre: 'Revisión', area: 'FIN', rol: ids.rolRevisor },
    { nombre: 'Aprobación', area: 'FIN', rol: ids.rolAprobador },
    { nombre: 'Aprobación de Gerencia', area: 'GER', rol: ids.rolAprobador, adicional: 10000 },
    { nombre: 'Contabilidad', area: 'FIN', rol: ids.rolRevisor },
  ]);
  await flujo(ids.MEMOFIN, [{ nombre: 'Revisión', area: 'FIN', rol: ids.rolRevisor }]);
  await flujo(ids.OC, [
    { nombre: 'Revisión', area: 'FIN', rol: ids.rolRevisor },
    { nombre: 'Aprobación', area: 'FIN', rol: ids.rolAprobador, campos: ['centro_costo'] },
    { nombre: 'Aprobación de Gerencia', area: 'GER', rol: ids.rolAprobador, adicional: 10000 },
  ]);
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
async function subtipo(tipoId: string, codigo: string) {
  const r = await llamar(admin.cookie, 'POST', `/tipos-documento/${tipoId}/subtipos`, {
    codigo,
    nombre: codigo,
  });
  expect(r.status).toBe(201);
  return (await r.json()).datos.id as string;
}
async function campo(tipoId: string, clave: string, tipoDato: string, obligatorio: boolean) {
  const r = await llamar(admin.cookie, 'POST', `/tipos-documento/${tipoId}/campos`, {
    clave,
    etiqueta: clave,
    tipoDato,
    obligatorio,
    orden: 1,
  });
  expect(r.status).toBe(201);
}
async function tercero(identificacion: string, razonSocial: string) {
  const r = await llamar(admin.cookie, 'POST', '/terceros', {
    tipoIdentificacion: 'RUC',
    identificacion,
    razonSocial,
  });
  expect(r.status).toBe(201);
  return (await r.json()).datos.id as string;
}

let n = 0;
type Cat = 'administrativos' | 'valor';
const sql = (s: string) => consultar(base.urlApp, s);

/** Registra un MEMO como `quien` y deja el reloj en `cuando`. */
async function memo(quien = u.regAna, tipoId = ids.MEMO, cuando = LUNES) {
  reloj.fijar(cuando);
  n += 1;
  const r = await llamar(quien.cookie, 'POST', '/documentos/administrativos', {
    tipoDocumentoId: tipoId,
    remitente: 'Oficina A',
    destinatario: 'Oficina B',
    asunto: `Asunto de trámite ${n}`,
    descripcion: 'Descripción',
  });
  expect(r.status).toBe(201);
  return (await r.json()).datos.id as string;
}
async function orden(
  monto: string,
  quien = u.regAna,
  datosExtra: Record<string, unknown> = {},
  tipoId = ids.OC,
  subtipoId = ids.BIENES,
) {
  reloj.fijar(LUNES);
  const r = await llamar(quien.cookie, 'POST', '/documentos/valor', {
    tipoDocumentoId: tipoId,
    subtipoDocumentoId: subtipoId,
    monto,
    terceroId: ids.papelera,
    descripcion: 'Compra',
    datosExtra,
  });
  expect(r.status).toBe(201);
  return (await r.json()).datos.id as string;
}
/** Toda acción de trámite exige un comentario de al menos 20 caracteres (BR-33). */
const COMENTARIO = 'Comentario suficiente para el trámite';

const hacer = (
  quien: Usuario,
  cat: Cat,
  id: string,
  accion: string,
  cuerpo: Record<string, unknown> = {},
) =>
  llamar(quien.cookie, 'POST', `/documentos/${cat}/${id}/acciones/${accion}`, {
    comentario: COMENTARIO,
    ...cuerpo,
  });
const aprobar = (q: Usuario, id: string, cat: Cat = 'administrativos', c = {}) =>
  hacer(q, cat, id, 'aprobar', c);
const fila = async (id: string) =>
  (
    await sql(
      `SELECT d.*, e.orden AS etapa_orden, a.codigo AS area_codigo FROM documento d
       LEFT JOIN etapa e ON e.id = d.etapa_actual_id LEFT JOIN area a ON a.id = d.area_actual_id
       WHERE d.id = '${id}'`,
    )
  )[0]!;
const movimientos = (id: string) =>
  sql(`SELECT * FROM movimiento WHERE documento_id = '${id}' ORDER BY ocurrido_en, id`);
const acciones = async (id: string) => (await movimientos(id)).map((m) => m.accion);
const avisos = (id: string) =>
  sql(
    `SELECT usuario_id, tipo FROM notificacion WHERE documento_id = '${id}' ORDER BY creada_en, id`,
  );
const tiposDeAviso = async (id: string, usuario: Usuario) =>
  (await avisos(id)).filter((a) => a.usuario_id === usuario.id).map((a) => a.tipo);
/** Devuelve el documento a la etapa 1 como `aprMarta`. */
async function devueltoAEtapa1() {
  const id = await memo();
  expect((await aprobar(u.revLuis, id)).status).toBe(200);
  const r = await hacer(u.aprMarta, 'administrativos', id, 'devolver', {
    motivoId: ids.FALTA_INFO,
    comentario: 'Falta el anexo B en el expediente',
    etapaDestinoId: await etapaId(id, 1),
  });
  expect(r.status).toBe(200);
  return id;
}
const etapaId = async (docId: string, ordenEtapa: number) =>
  (
    await sql(
      `SELECT e.id FROM etapa e JOIN documento d ON d.flujo_id = e.flujo_id
       WHERE d.id = '${docId}' AND e.orden = ${ordenEtapa}`,
    )
  )[0]!.id as string;
const iso = (v: unknown) => new Date(v as string).toISOString();
const venceEn = async (id: string) => iso((await fila(id)).oficina_vence_en);

describe('el trámite empieza al registrar (BR-32, BR-38, BR-39, BR-45, BR-48)', () => {
  it('CA-TRA-01: el documento entra EN_TRAMITE en la etapa 1, con su movimiento y el aviso ASIGNADO (BR-32, BR-38, BR-39, BR-45, BR-48)', async () => {
    const id = await memo();
    const d = await fila(id);
    expect(d.estado).toBe('EN_TRAMITE');
    expect(d.etapa_orden).toBe(1);
    expect(d.area_codigo).toBe('LEG');
    expect(d.semaforo).toBe('EN_TIEMPO');
    expect(iso(d.oficina_ingreso_en)).toBe(LUNES.toISOString());
    const movs = await movimientos(id);
    expect(movs).toHaveLength(1);
    expect(movs[0]).toMatchObject({ accion: 'REGISTRAR', estado_nuevo: 'EN_TRAMITE' });
    expect(movs[0]!.etapa_id).toBe(d.etapa_actual_id);
    expect(await tiposDeAviso(id, u.revLuis)).toEqual(['ASIGNADO']);
    expect(await tiposDeAviso(id, u.revTomas)).toEqual(['ASIGNADO']);
    expect(await tiposDeAviso(id, u.aprMarta)).toEqual([]);

    // No hay un paso de envío aparte.
    const envio = await hacer(u.regAna, 'administrativos', id, 'enviar');
    expect(envio.status).toBe(404);

    // Una orden de compra grande también empieza en la etapa 1.
    const grande = await orden('15000.00');
    expect((await fila(grande)).etapa_orden).toBe(1);
  });
});

describe('aprobar (BR-33, BR-36, BR-39)', () => {
  it('CA-TRA-02: aprobar pasa el documento a la etapa siguiente y lo mueve de bandeja (BR-33, BR-36, BR-39)', async () => {
    const id = await memo();
    const r = await aprobar(u.revLuis, id);
    expect(r.status).toBe(200);
    const cuerpo = await r.json();
    expect(cuerpo.datos.documento.estado).toBe('EN_TRAMITE');
    expect(cuerpo.datos.documento.etapaActual.orden).toBe(2);
    expect(cuerpo.datos.movimiento.accion).toBe('APROBAR');
    expect(cuerpo.datos.movimiento.usuario.id).toBe(u.revLuis.id);
    expect((await acciones(id)).at(-1)).toBe('APROBAR');

    const bandejaLuis = await (
      await llamar(u.revLuis.cookie, 'GET', '/bandejas/administrativos')
    ).json();
    expect(bandejaLuis.datos.map((x: { id: string }) => x.id)).not.toContain(id);
    const bandejaMarta = await (
      await llamar(u.aprMarta.cookie, 'GET', '/bandejas/administrativos')
    ).json();
    expect(bandejaMarta.datos.map((x: { id: string }) => x.id)).toContain(id);
  });

  it('CA-TRA-03: aprobar la última etapa finaliza el trámite y avisa al registrador (BR-33)', async () => {
    const id = await memo();
    await aprobar(u.revLuis, id);
    const r = await aprobar(u.aprMarta, id, 'administrativos', {
      comentario: 'Comentario suficiente para el trámite',
    });
    expect(r.status).toBe(200);
    const d = await fila(id);
    expect(d).toMatchObject({
      estado: 'FINALIZADO',
      etapa_actual_id: null,
      area_actual_id: null,
      oficina_vence_en: null,
      semaforo: null,
    });
    expect(await tiposDeAviso(id, u.regAna)).toEqual(['FINALIZADO']);
  });

  it('CA-TRA-04: no se aprueba sin un comentario de 20 caracteres ni sin los campos que exige la etapa (BR-33)', async () => {
    const id = await memo();
    await aprobar(u.revLuis, id);
    const sinComentario = await aprobar(u.aprMarta, id, 'administrativos', {
      comentario: undefined,
    });
    expect(sinComentario.status).toBe(422);
    expect((await sinComentario.json()).error.mensaje).toBe('La aprobación exige un comentario');
    const corto = await aprobar(u.aprMarta, id, 'administrativos', { comentario: 'Conforme' });
    expect(corto.status).toBe(422);
    expect((await corto.json()).error.mensaje).toBe(
      'La aprobación exige un comentario de al menos 20 caracteres',
    );
    expect((await fila(id)).etapa_orden).toBe(2);
    expect(await acciones(id)).toEqual(['REGISTRAR', 'APROBAR']);

    const oc = await orden('2000.00');
    expect((await aprobar(u.revPedro, oc, 'valor')).status).toBe(200);
    const sinCampo = await aprobar(u.aprJorge, oc, 'valor');
    expect(sinCampo.status).toBe(422);
    expect((await sinCampo.json()).error.mensaje).toBe('Falta el campo requerido centro_costo');
    expect(await acciones(oc)).toEqual(['REGISTRAR', 'APROBAR']);
  });
});

describe('rechazar (BR-34, BR-39, BR-40)', () => {
  it('CA-TRA-05: rechazar con motivo y comentario cierra el trámite (BR-34, BR-39, BR-40)', async () => {
    const id = await memo();
    const r = await hacer(u.revLuis, 'administrativos', id, 'rechazar', {
      motivoId: ids.NO_CORRESPONDE,
      comentario: 'Corresponde a Recursos Humanos',
    });
    expect(r.status).toBe(200);
    expect((await fila(id)).estado).toBe('RECHAZADO');
    const m = (await movimientos(id)).at(-1)!;
    expect(m).toMatchObject({
      accion: 'RECHAZAR',
      motivo_id: ids.NO_CORRESPONDE,
      comentario: 'Corresponde a Recursos Humanos',
    });
    expect(await tiposDeAviso(id, u.regAna)).toEqual(['RECHAZADO']);
    expect((await aprobar(u.revLuis, id)).status).toBe(409);
  });

  it('CA-TRA-06: el rechazo exige un motivo del catálogo y un comentario (BR-34)', async () => {
    const id = await memo();
    const casos: [Record<string, unknown>, string][] = [
      [{ comentario: 'Comentario suficiente para el trámite' }, 'El rechazo exige un motivo'],
      [{ motivoId: ids.NO_CORRESPONDE, comentario: undefined }, 'El rechazo exige un comentario'],
      [
        { motivoId: ids.NO_CORRESPONDE, comentario: 'Muy corto' },
        'El rechazo exige un comentario de al menos 20 caracteres',
      ],
      [
        {
          motivoId: '0193a8e2-0000-7000-8000-000000000999',
          comentario: 'Comentario suficiente para el trámite',
        },
        'El rechazo exige un motivo',
      ],
      // Un motivo de otro tipo tampoco sirve.
      [
        { motivoId: ids.FALTA_INFO, comentario: 'Comentario suficiente para el trámite' },
        'El rechazo exige un motivo',
      ],
    ];
    for (const [cuerpo, mensaje] of casos) {
      const r = await hacer(u.revLuis, 'administrativos', id, 'rechazar', cuerpo);
      expect(r.status).toBe(422);
      expect((await r.json()).error.mensaje).toBe(mensaje);
    }
    expect((await fila(id)).estado).toBe('EN_TRAMITE');
  });
});

describe('devolver y reenviar (BR-35, BR-39, BR-41, BR-48, BR-49, BR-52)', () => {
  it('CA-TRA-07: devolver lleva el documento a la bandeja de una etapa anterior y reinicia el plazo (BR-35, BR-39, BR-41, BR-48, BR-49)', async () => {
    const id = await memo();
    await aprobar(u.revLuis, id);
    reloj.fijar(MIERCOLES);
    const r = await hacer(u.aprMarta, 'administrativos', id, 'devolver', {
      motivoId: ids.FALTA_INFO,
      comentario: 'Falta el anexo B en el expediente',
      etapaDestinoId: await etapaId(id, 1),
    });
    expect(r.status).toBe(200);
    const d = await fila(id);
    expect(d).toMatchObject({
      estado: 'DEVUELTO',
      etapa_orden: 1,
      area_codigo: 'LEG',
      responsable_usuario_id: null,
    });
    expect(iso(d.oficina_ingreso_en)).toBe(MIERCOLES.toISOString());
    const m = (await movimientos(id)).at(-1)!;
    expect(m).toMatchObject({
      accion: 'DEVOLVER',
      etapa_destino_id: await etapaId(id, 1),
      motivo_id: ids.FALTA_INFO,
      comentario: 'Falta el anexo B en el expediente',
    });
    expect(await tiposDeAviso(id, u.revLuis)).toContain('DEVUELTO');
    expect(await tiposDeAviso(id, u.revTomas)).toContain('DEVUELTO');
  });

  it('CA-TRA-08: la devolución exige motivo, comentario y destino (BR-35)', async () => {
    const id = await memo();
    await aprobar(u.revLuis, id);
    const e1 = await etapaId(id, 1);
    const casos: [Record<string, unknown>, string][] = [
      [
        { comentario: 'Comentario suficiente para el trámite', etapaDestinoId: e1 },
        'La devolución exige un motivo',
      ],
      [
        { motivoId: ids.FALTA_INFO, etapaDestinoId: e1, comentario: undefined },
        'La devolución exige un comentario',
      ],
      [
        { motivoId: ids.FALTA_INFO, comentario: 'Comentario suficiente para el trámite' },
        'La devolución exige un destino',
      ],
    ];
    for (const [cuerpo, mensaje] of casos) {
      const r = await hacer(u.aprMarta, 'administrativos', id, 'devolver', cuerpo);
      expect(r.status).toBe(422);
      expect((await r.json()).error.mensaje).toBe(mensaje);
    }
    expect((await fila(id)).estado).toBe('EN_TRAMITE');
  });

  it('CA-TRA-09: el destino debe ser una etapa anterior o la oficina de origen (BR-35)', async () => {
    const id = await memo();
    const base = { motivoId: ids.FALTA_INFO, comentario: 'Comentario suficiente para el trámite' };
    // Desde la etapa 1, devolver a la propia etapa 1 no es posible.
    // Desde la etapa 1 no hay etapas anteriores: el formulario solo ofrece la oficina de origen.
    const destinos = await llamar(
      u.revLuis.cookie,
      'GET',
      `/documentos/administrativos/${id}/destinos-devolucion`,
    );
    expect((await destinos.json()).datos).toEqual([]);
    const e1 = await hacer(u.revLuis, 'administrativos', id, 'devolver', {
      ...base,
      etapaDestinoId: await etapaId(id, 1),
    });
    expect(e1.status).toBe(422);
    expect((await e1.json()).error.mensaje).toBe(
      'Debe elegir una etapa anterior o la oficina de origen',
    );
    // Ni a la etapa 2, que es posterior.
    const e2 = await hacer(u.revLuis, 'administrativos', id, 'devolver', {
      ...base,
      etapaDestinoId: await etapaId(id, 2),
    });
    expect(e2.status).toBe(422);
    // La oficina de origen sí.
    const origen = await hacer(u.revLuis, 'administrativos', id, 'devolver', {
      ...base,
      etapaDestinoId: null,
    });
    expect(origen.status).toBe(200);
  });

  it('CA-TRA-10: quien queda a cargo corrige, reenvía y el documento recorre de nuevo las etapas (BR-35, BR-49, BR-52)', async () => {
    const id = await devueltoAEtapa1();
    // En DEVUELTO solo edita quien quedó a cargo.
    const edita = (q: Usuario) =>
      llamar(q.cookie, 'PATCH', `/documentos/administrativos/${id}`, { descripcion: 'Corregida' });
    expect((await edita(u.regAna)).status).toBe(403);
    expect((await edita(u.aprMarta)).status).toBe(403);
    expect((await edita(u.revLuis)).status).toBe(200);

    reloj.fijar(MIERCOLES);
    const r = await hacer(u.revLuis, 'administrativos', id, 'reenviar');
    expect(r.status).toBe(200);
    const d = await fila(id);
    expect(d).toMatchObject({ estado: 'EN_TRAMITE', etapa_orden: 1 });
    expect(iso(d.oficina_ingreso_en)).toBe(MIERCOLES.toISOString());
    expect((await acciones(id)).at(-1)).toBe('REENVIAR');
    expect((await eventosDe(id, 'documento.editar')).length).toBeGreaterThan(0);

    await aprobar(u.revLuis, id);
    expect((await fila(id)).etapa_orden).toBe(2);
    await aprobar(u.aprMarta, id, 'administrativos', {
      comentario: 'Comentario suficiente para el trámite',
    });
    expect((await fila(id)).estado).toBe('FINALIZADO');
  });

  it('CA-TRA-18: devolver a la oficina de origen deja el documento a cargo del registrador y el plazo corre allí (BR-35, BR-45, BR-48, BR-49, BR-52)', async () => {
    const id = await memo();
    await aprobar(u.revLuis, id);
    reloj.fijar(LUNES);
    const r = await hacer(u.aprMarta, 'administrativos', id, 'devolver', {
      motivoId: ids.FALTA_INFO,
      comentario: 'Falta el anexo B en el expediente',
      etapaDestinoId: null,
    });
    expect(r.status).toBe(200);
    const d = await fila(id);
    expect(d).toMatchObject({
      estado: 'DEVUELTO',
      responsable_usuario_id: u.regAna.id,
      area_codigo: 'MESA',
      etapa_actual_id: null,
    });
    expect((await movimientos(id)).at(-1)!.etapa_destino_id).toBeNull();
    expect(iso(d.oficina_ingreso_en)).toBe(LUNES.toISOString());
    expect(iso(d.oficina_vence_en)).toBe('2027-01-28T04:59:59.999Z');
    expect(await tiposDeAviso(id, u.regAna)).toContain('DEVUELTO');

    // La bandeja de devueltos del registrador lo muestra.
    const devueltos = await (
      await llamar(u.regAna.cookie, 'GET', '/bandejas/administrativos/devueltos')
    ).json();
    expect(devueltos.datos.map((x: { id: string }) => x.id)).toContain(id);

    reloj.fijar(MIERCOLES);
    expect(
      (
        await llamar(u.regAna.cookie, 'PATCH', `/documentos/administrativos/${id}`, {
          descripcion: 'Nueva',
        })
      ).status,
    ).toBe(200);
    expect((await hacer(u.regAna, 'administrativos', id, 'reenviar')).status).toBe(200);
    const re = await fila(id);
    expect(re).toMatchObject({ estado: 'EN_TRAMITE', etapa_orden: 1, area_codigo: 'LEG' });
    expect(iso(re.oficina_ingreso_en)).toBe(MIERCOLES.toISOString());
    expect(await tiposDeAviso(id, u.revLuis)).toContain('ASIGNADO');
    await aprobar(u.revLuis, id);
    expect((await fila(id)).etapa_orden).toBe(2);
  });

  it('CA-TRA-19: el umbral se reevalúa al reenviar con un monto nuevo (BR-35, BR-38, BR-52)', async () => {
    for (const [inicial, nuevoMonto, finaliza] of [
      ['9000.00', '12000.00', false],
      ['15000.00', '8000.00', true],
    ] as const) {
      const id = await orden(inicial, u.regAna, { centro_costo: 'CC-1' });
      await aprobar(u.revPedro, id, 'valor');
      const dev = await hacer(u.aprJorge, 'valor', id, 'devolver', {
        motivoId: ids.FALTA_INFO,
        comentario: 'Comentario suficiente para el trámite',
        etapaDestinoId: null,
      });
      expect(dev.status).toBe(200);
      const edita = await llamar(u.regAna.cookie, 'PATCH', `/documentos/valor/${id}`, {
        monto: nuevoMonto,
      });
      expect(edita.status).toBe(200);
      expect((await hacer(u.regAna, 'valor', id, 'reenviar')).status).toBe(200);
      await aprobar(u.revPedro, id, 'valor');
      await aprobar(u.aprJorge, id, 'valor');
      const d = await fila(id);
      if (finaliza) expect(d.estado).toBe('FINALIZADO');
      else expect(d).toMatchObject({ estado: 'EN_TRAMITE', etapa_orden: 3 });
    }

    // Si la etapa de destino era la adicional y el monto ya no la alcanza, entra en la siguiente.
    const id = await orden('15000.00', u.regAna, {}, ids.OC2, ids.BIENES2);
    await aprobar(u.revPedro, id, 'valor');
    await aprobar(u.aprJorge, id, 'valor');
    await aprobar(u.aprSofia, id, 'valor');
    expect((await fila(id)).etapa_orden).toBe(4);
    expect(
      (
        await hacer(u.revPedro, 'valor', id, 'devolver', {
          motivoId: ids.FALTA_INFO,
          comentario: 'Comentario suficiente para el trámite',
          etapaDestinoId: await etapaId(id, 3),
        })
      ).status,
    ).toBe(200);
    expect(
      (await llamar(u.aprSofia.cookie, 'PATCH', `/documentos/valor/${id}`, { monto: '8000.00' }))
        .status,
    ).toBe(200);
    expect((await hacer(u.aprSofia, 'valor', id, 'reenviar')).status).toBe(200);
    expect(await fila(id)).toMatchObject({
      estado: 'EN_TRAMITE',
      etapa_orden: 4,
      area_codigo: 'FIN',
    });
  });
});

const eventosDe = (id: string, accion: string) =>
  sql(`SELECT antes, despues FROM bitacora WHERE accion = '${accion}' AND documento_id = '${id}'`);

describe('autorización y umbrales (BR-16, BR-36, BR-38, BR-60, BR-61)', () => {
  it('CA-TRA-11: solo actúa quien tiene el rol, la oficina y el permiso de la etapa (BR-36, BR-60, BR-61)', async () => {
    const id = await memo();
    expect((await aprobar(u.revPedro, id)).status).toBe(403); // REVISOR de otra oficina
    expect((await aprobar(u.aprMarta, id)).status).toBe(403); // de LEG, sin el rol REVISOR
    await sql(
      `UPDATE permiso SET activo = false WHERE rol_id = '${ids.rolRevisor}' AND accion = 'APROBAR'`,
    );
    expect((await aprobar(u.revLuis, id)).status).toBe(403); // sin el permiso
    await sql(
      `UPDATE permiso SET activo = true WHERE rol_id = '${ids.rolRevisor}' AND accion = 'APROBAR'`,
    );
    expect(await acciones(id)).toEqual(['REGISTRAR']);
    expect((await aprobar(u.revLuis, id)).status).toBe(200);
  });

  it('CA-TRA-12: un mismo usuario aprueba etapas consecutivas del mismo documento (BR-36, BR-37)', async () => {
    const id = await orden('2000.00', u.regAna, { centro_costo: 'CC-1' });
    expect((await aprobar(u.multiRaul, id, 'valor')).status).toBe(200);
    expect((await aprobar(u.multiRaul, id, 'valor')).status).toBe(200);
    expect((await fila(id)).estado).toBe('FINALIZADO');
  });

  it('CA-TRA-13: quien registró un documento de valor también lo aprueba (BR-37)', async () => {
    const id = await orden('2000.00', u.aprJorge, { centro_costo: 'CC-1' });
    expect((await aprobar(u.revPedro, id, 'valor')).status).toBe(200);
    expect((await aprobar(u.aprJorge, id, 'valor')).status).toBe(200);
    expect((await fila(id)).estado).toBe('FINALIZADO');
  });

  it('CA-TRA-14: la etapa adicional se agrega según el monto en balboas (BR-16, BR-38)', async () => {
    for (const [monto, destino] of [
      ['15000.00', 3],
      ['10000.00', 3],
      ['9999.99', null],
    ] as const) {
      const id = await orden(monto, u.regAna, { centro_costo: 'CC-1' });
      await aprobar(u.revPedro, id, 'valor');
      await aprobar(u.aprJorge, id, 'valor');
      const d = await fila(id);
      if (destino === 3) {
        expect(d).toMatchObject({ estado: 'EN_TRAMITE', etapa_orden: 3, area_codigo: 'GER' });
        expect((await aprobar(u.aprSofia, id, 'valor')).status).toBe(200);
        expect((await fila(id)).estado).toBe('FINALIZADO');
      } else {
        expect(d.estado).toBe('FINALIZADO');
      }
    }
  });

  it('CA-TRA-20: una devolución y un reenvío no cambian quién puede aprobar (BR-35, BR-37)', async () => {
    const id = await orden('2000.00', u.regAna, { centro_costo: 'CC-1' });
    await aprobar(u.multiRaul, id, 'valor');
    const e1 = await etapaId(id, 1);
    expect(
      (
        await hacer(u.aprJorge, 'valor', id, 'devolver', {
          motivoId: ids.FALTA_INFO,
          comentario: 'Revisar el centro de costo',
          etapaDestinoId: e1,
        })
      ).status,
    ).toBe(200);
    expect((await hacer(u.multiRaul, 'valor', id, 'reenviar')).status).toBe(200);
    expect((await aprobar(u.multiRaul, id, 'valor')).status).toBe(200);
    expect((await aprobar(u.multiRaul, id, 'valor')).status).toBe(200);
  });
});

describe('bandejas y movimientos (BR-10, BR-39, BR-50)', () => {
  it('CA-TRA-15: cada categoría tiene su bandeja (BR-10)', async () => {
    const m = await memo(u.regAna, ids.MEMOFIN);
    const o = await orden('1500.00');
    const valor = await (await llamar(u.multiRaul.cookie, 'GET', '/bandejas/valor')).json();
    const adm = await (await llamar(u.multiRaul.cookie, 'GET', '/bandejas/administrativos')).json();
    const idsValor = valor.datos.map((x: { id: string }) => x.id);
    const idsAdm = adm.datos.map((x: { id: string }) => x.id);
    expect(idsValor).toContain(o);
    expect(idsValor).not.toContain(m);
    expect(idsAdm).toContain(m);
    expect(idsAdm).not.toContain(o);
  });

  it('CA-TRA-16: los movimientos no se editan ni se borran (BR-39, BR-50)', async () => {
    const id = await memo();
    const antes = await movimientos(id);
    for (const metodo of ['PATCH', 'PUT', 'DELETE']) {
      const r = await llamar(
        admin.cookie,
        metodo,
        `/documentos/administrativos/${id}/movimientos/${antes[0]!.id}`,
        {},
      );
      expect([404, 405]).toContain(r.status);
    }
    await expect(
      sql(`UPDATE movimiento SET comentario = 'x' WHERE documento_id = '${id}'`),
    ).rejects.toThrow();
    expect(await movimientos(id)).toEqual(antes);
  });
});

describe('asignar, archivar y estados terminales (BR-36, BR-40, BR-41, BR-48, BR-49, BR-61)', () => {
  it('CA-TRA-17: un documento finalizado se archiva solo con el permiso y los terminales no admiten acciones (BR-40, BR-61)', async () => {
    const id = await memo();
    await aprobar(u.revLuis, id);
    await aprobar(u.aprMarta, id, 'administrativos', {
      comentario: 'Comentario suficiente para el trámite',
    });
    expect((await hacer(u.revLuis, 'administrativos', id, 'archivar')).status).toBe(403);
    expect((await fila(id)).estado).toBe('FINALIZADO');
    expect((await hacer(u.aprMarta, 'administrativos', id, 'archivar')).status).toBe(200);
    expect((await fila(id)).estado).toBe('ARCHIVADO');
    expect((await movimientos(id)).at(-1)!.accion).toBe('ARCHIVAR');
    expect((await aprobar(u.revLuis, id)).status).toBe(409);

    const rechazado = await memo();
    await hacer(u.revLuis, 'administrativos', rechazado, 'rechazar', {
      motivoId: ids.NO_CORRESPONDE,
      comentario: 'Comentario suficiente para el trámite',
    });
    expect((await hacer(u.regAna, 'administrativos', rechazado, 'reenviar')).status).toBe(409);
    const enCurso = await memo();
    expect((await hacer(u.aprMarta, 'administrativos', enCurso, 'archivar')).status).toBe(409);
  });

  it('CA-TRA-21: el jefe asigna y reasigna sin reiniciar el plazo; solo actúa el asignado (BR-36, BR-39, BR-41, BR-48, BR-49)', async () => {
    const id = await memo();
    const vence = await venceEn(id);
    reloj.fijar(new Date('2026-12-15T16:00:00Z'));
    // El jefe ve a quién puede asignar: los usuarios con el rol de la etapa; los demás, no.
    const candidatos = await llamar(
      u.aprMarta.cookie,
      'GET',
      `/documentos/administrativos/${id}/reasignables`,
    );
    expect(candidatos.status).toBe(200);
    const nombres = (await candidatos.json()).datos.map((x: { id: string }) => x.id);
    expect(nombres).toContain(u.revTomas.id);
    expect(nombres).toContain(u.revLuis.id);
    expect(nombres).not.toContain(u.regAna.id);
    expect(
      (await llamar(u.revLuis.cookie, 'GET', `/documentos/administrativos/${id}/reasignables`))
        .status,
    ).toBe(403);
    const r = await hacer(u.aprMarta, 'administrativos', id, 'reasignar', {
      usuarioDestinoId: u.revTomas.id,
    });
    expect(r.status).toBe(200);
    const d = await fila(id);
    expect(d.responsable_usuario_id).toBe(u.revTomas.id);
    expect(iso(d.oficina_ingreso_en)).toBe(LUNES.toISOString());
    expect(await venceEn(id)).toBe(vence);
    expect((await movimientos(id)).at(-1)).toMatchObject({
      accion: 'REASIGNAR',
      usuario_destino_id: u.revTomas.id,
    });
    expect(await tiposDeAviso(id, u.revTomas)).toContain('ASIGNADO');
    const bandejaLuis = await (
      await llamar(u.revLuis.cookie, 'GET', '/bandejas/administrativos')
    ).json();
    expect(bandejaLuis.datos.map((x: { id: string }) => x.id)).not.toContain(id);
    expect((await aprobar(u.revLuis, id)).status).toBe(403);

    // Reasignaciones no permitidas.
    const intentos: [Usuario, string, number][] = [
      [u.revLuis, u.revTomas.id, 403],
      [u.aprJorge, u.revTomas.id, 403],
      [u.aprMarta, u.regAna.id, 422],
    ];
    for (const [actor, destino, codigo] of intentos) {
      const x = await hacer(actor, 'administrativos', id, 'reasignar', {
        usuarioDestinoId: destino,
      });
      expect(x.status).toBe(codigo);
    }
    expect((await fila(id)).responsable_usuario_id).toBe(u.revTomas.id);

    // El jefe reasigna a otro y el vencimiento no cambia.
    expect(
      (
        await hacer(u.aprMarta, 'administrativos', id, 'reasignar', {
          usuarioDestinoId: u.revLuis.id,
        })
      ).status,
    ).toBe(200);
    expect(await venceEn(id)).toBe(vence);
    expect((await acciones(id)).filter((a) => a === 'REASIGNAR')).toHaveLength(2);

    // También se reasigna un documento devuelto a una etapa.
    const dev = await devueltoAEtapa1();
    expect(
      (
        await hacer(u.aprMarta, 'administrativos', dev, 'reasignar', {
          usuarioDestinoId: u.revTomas.id,
        })
      ).status,
    ).toBe(200);
    expect(await fila(dev)).toMatchObject({
      estado: 'DEVUELTO',
      responsable_usuario_id: u.revTomas.id,
    });
  });

  it('CA-TRA-22: el jefe reasigna a otro usuario con rol, aunque ya haya aprobado la etapa anterior (BR-36, BR-37, BR-41)', async () => {
    const id = await orden('2000.00', u.aprJorge, { centro_costo: 'CC-1' });
    expect((await aprobar(u.multiRaul, id, 'valor')).status).toBe(200);
    expect(
      (await hacer(u.aprJorge, 'valor', id, 'reasignar', { usuarioDestinoId: u.revTomas.id }))
        .status,
    ).toBe(200);
    expect((await movimientos(id)).at(-1)).toMatchObject({
      accion: 'REASIGNAR',
      usuario_destino_id: u.revTomas.id,
    });
    expect((await aprobar(u.revTomas, id, 'valor')).status).toBe(200);
  });

  it('CA-TRA-23: al desactivar a un usuario sus documentos vuelven a la bandeja de la oficina (BR-41, BR-50, BR-52)', async () => {
    const id = await memo();
    await hacer(u.aprMarta, 'administrativos', id, 'reasignar', {
      usuarioDestinoId: u.revTomas.id,
    });
    const baja = await llamar(admin.cookie, 'PATCH', `/usuarios/${u.revTomas.id}`, {
      activo: false,
    });
    expect(baja.status).toBe(200);
    expect((await fila(id)).responsable_usuario_id).toBeNull();
    const luis = await (await llamar(u.revLuis.cookie, 'GET', '/bandejas/administrativos')).json();
    expect(luis.datos.map((x: { id: string }) => x.id)).toContain(id);
    expect((await aprobar(u.revLuis, id)).status).toBe(200);
    expect((await sql(`SELECT activo FROM usuario WHERE id = '${u.revTomas.id}'`))[0]!.activo).toBe(
      false,
    );

    // Los devueltos a la oficina de origen pasan a los usuarios de esa oficina que pueden editar.
    const dev = await memo(u.conRosaOtra);
    await hacer(u.revLuis, 'administrativos', dev, 'devolver', {
      motivoId: ids.FALTA_INFO,
      comentario: 'Falta el asunto completo',
      etapaDestinoId: null,
    });
    expect((await fila(dev)).responsable_usuario_id).toBe(u.conRosaOtra.id);
    expect(
      (await llamar(admin.cookie, 'PATCH', `/usuarios/${u.conRosaOtra.id}`, { activo: false }))
        .status,
    ).toBe(200);
    expect(await fila(dev)).toMatchObject({ responsable_usuario_id: null, estado: 'DEVUELTO' });
    const rosa = await (
      await llamar(u.conRosa.cookie, 'GET', '/bandejas/administrativos/devueltos')
    ).json();
    expect(rosa.datos.map((x: { id: string }) => x.id)).toContain(dev);
    expect(
      (
        await llamar(u.conRosa.cookie, 'PATCH', `/documentos/administrativos/${dev}`, {
          descripcion: 'Ok',
        })
      ).status,
    ).toBe(200);
    expect((await hacer(u.conRosa, 'administrativos', dev, 'reenviar')).status).toBe(200);
    // Alguien de LEG con REGISTRO · EDITAR no lo edita.
    const otro = await memo(u.conRosa);
    await hacer(u.revLuis, 'administrativos', otro, 'devolver', {
      motivoId: ids.FALTA_INFO,
      comentario: 'Comentario suficiente para el trámite',
      etapaDestinoId: null,
    });
    expect(
      (
        await llamar(u.revLuis.cookie, 'PATCH', `/documentos/administrativos/${otro}`, {
          descripcion: 'No',
        })
      ).status,
    ).toBe(403);
  });
});

describe('seguridad de las bandejas (BR-08, BR-41, BR-62, BR-65)', () => {
  it('TEC: la vista de oficina es solo para el jefe, aunque otro tenga el permiso de reasignar (BR-41, BR-65)', async () => {
    const id = await memo();
    const jefe = await llamar(u.aprMarta.cookie, 'GET', '/bandejas/administrativos?vista=oficina');
    expect(jefe.status).toBe(200);
    expect((await jefe.json()).datos.map((x: { id: string }) => x.id)).toContain(id);
    // Tener TRAMITACION · REASIGNAR no basta: hay que jefaturar la oficina.
    const sinJefatura = await entrar({ roles: [ids.rolAprobador!], area: ids.LEG });
    for (const quien of [sinJefatura, u.multiRaul]) {
      const r = await llamar(quien.cookie, 'GET', '/bandejas/administrativos?vista=oficina');
      expect(r.status).toBe(403);
    }
  });

  it('TEC: las bandejas no listan un documento confidencial que el usuario no podría abrir (BR-08, BR-62)', async () => {
    reloj.fijar(LUNES);
    const r = await llamar(u.regAna.cookie, 'POST', '/documentos/administrativos', {
      tipoDocumentoId: ids.MEMO,
      remitente: 'Oficina A',
      destinatario: 'Oficina B',
      asunto: 'Asunto reservado',
      descripcion: 'Reservado',
      confidencial: true,
    });
    expect(r.status).toBe(201);
    const id = (await r.json()).datos.id as string;
    expect(
      (
        await hacer(u.revLuis, 'administrativos', id, 'devolver', {
          motivoId: ids.FALTA_INFO,
          comentario: 'Comentario suficiente para el trámite',
          etapaDestinoId: null,
        })
      ).status,
    ).toBe(200);
    // Sin responsable, el documento pasaría a todos los de MESA con REGISTRO · EDITAR.
    await sql(`UPDATE documento SET responsable_usuario_id = NULL WHERE id = '${id}'`);
    const rosa = await (
      await llamar(u.conRosa.cookie, 'GET', '/bandejas/administrativos/devueltos')
    ).json();
    expect(rosa.datos.map((x: { id: string }) => x.id)).not.toContain(id);
    // A quien lo registró sí se le muestra en el detalle y, con él a cargo, en su bandeja.
    await sql(`UPDATE documento SET responsable_usuario_id = '${u.regAna.id}' WHERE id = '${id}'`);
    const ana = await (
      await llamar(u.regAna.cookie, 'GET', '/bandejas/administrativos/devueltos')
    ).json();
    expect(ana.datos.map((x: { id: string }) => x.id)).toContain(id);
  });
});
