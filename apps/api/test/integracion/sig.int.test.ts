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

const owner = (...s: string[]) => consultar(base.urlOwner, ...s);

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
let api: ReturnType<typeof prepararApi>;
const reloj = new RelojFalso(new Date('2026-12-01T14:00:00Z'));

type Usuario = { id: string; cookie: string };
let admin: Usuario;
const u = {} as Record<
  'regAna' | 'gerElena' | 'aprMarta' | 'aprJorge' | 'jefOlga' | 'expo',
  Usuario
>;
const ids = {} as Record<string, string>;

/** Un documento del conjunto sembrado de docs/09 §20. */
type Mov = [
  accion: string,
  area: 'MESA' | 'LEG' | 'FIN',
  cuando: string,
  estadoNuevo: string,
  vencido?: boolean,
  motivo?: string,
];
type Semilla = {
  k: string;
  tipo: 'MEMO' | 'OFI' | 'OC' | 'CONT';
  estado: string;
  creado: string;
  actual: 'MESA' | 'LEG' | 'FIN' | null;
  etapa?: boolean;
  monto?: string;
  confidencial?: boolean;
  movs: Mov[];
};
const SEMILLAS: Semilla[] = [
  {
    k: 'A1',
    tipo: 'MEMO',
    estado: 'FINALIZADO',
    creado: '2026-11-02',
    actual: null,
    movs: [
      ['REGISTRAR', 'MESA', '2026-11-02', 'EN_TRAMITE'],
      ['APROBAR', 'LEG', '2026-11-03', 'EN_TRAMITE'],
      ['APROBAR', 'LEG', '2026-11-05', 'FINALIZADO'],
    ],
  },
  {
    k: 'A2',
    tipo: 'MEMO',
    estado: 'FINALIZADO',
    creado: '2026-11-03',
    actual: null,
    movs: [
      ['REGISTRAR', 'MESA', '2026-11-03', 'EN_TRAMITE'],
      ['APROBAR', 'LEG', '2026-11-04', 'EN_TRAMITE'],
      ['DEVOLVER', 'LEG', '2026-11-05', 'DEVUELTO', false, 'FALTA_INFO'],
      ['REENVIAR', 'MESA', '2026-11-06', 'EN_TRAMITE'],
      ['APROBAR', 'LEG', '2026-11-10', 'FINALIZADO', true],
    ],
  },
  {
    k: 'A3',
    tipo: 'MEMO',
    estado: 'RECHAZADO',
    creado: '2026-11-04',
    actual: null,
    movs: [
      ['REGISTRAR', 'MESA', '2026-11-04', 'EN_TRAMITE'],
      ['RECHAZAR', 'LEG', '2026-11-06', 'RECHAZADO', false, 'NO_CORRESPONDE'],
    ],
  },
  {
    k: 'A4',
    tipo: 'OFI',
    estado: 'EN_TRAMITE',
    creado: '2026-11-09',
    actual: 'LEG',
    movs: [
      ['REGISTRAR', 'MESA', '2026-11-09', 'EN_TRAMITE'],
      ['APROBAR', 'LEG', '2026-11-10', 'EN_TRAMITE'],
    ],
  },
  {
    k: 'A5',
    tipo: 'OFI',
    estado: 'DEVUELTO',
    creado: '2026-11-10',
    actual: 'MESA',
    movs: [
      ['REGISTRAR', 'MESA', '2026-11-10', 'EN_TRAMITE'],
      ['DEVOLVER', 'LEG', '2026-11-12', 'DEVUELTO', false, 'FALTA_INFO'],
    ],
  },
  {
    k: 'A6',
    tipo: 'OFI',
    estado: 'FINALIZADO',
    creado: '2026-11-04',
    actual: null,
    confidencial: true,
    movs: [
      ['REGISTRAR', 'MESA', '2026-11-04', 'EN_TRAMITE'],
      ['APROBAR', 'LEG', '2026-11-09', 'EN_TRAMITE', true],
      ['APROBAR', 'LEG', '2026-11-13', 'FINALIZADO'],
    ],
  },
  {
    k: 'V1',
    tipo: 'OC',
    estado: 'EN_TRAMITE',
    creado: '2026-11-16',
    actual: 'FIN',
    etapa: true,
    monto: '1000.00',
    movs: [
      ['REGISTRAR', 'MESA', '2026-11-16', 'EN_TRAMITE'],
      ['APROBAR', 'FIN', '2026-11-17', 'EN_TRAMITE'],
    ],
  },
  {
    k: 'V2',
    tipo: 'OC',
    estado: 'DEVUELTO',
    creado: '2026-11-17',
    actual: 'FIN',
    etapa: true,
    monto: '2500.00',
    movs: [
      ['REGISTRAR', 'MESA', '2026-11-17', 'EN_TRAMITE'],
      ['APROBAR', 'FIN', '2026-11-18', 'EN_TRAMITE'],
      ['DEVOLVER', 'FIN', '2026-11-19', 'DEVUELTO', false, 'FALTA_INFO'],
    ],
  },
  {
    k: 'V3',
    tipo: 'OC',
    estado: 'EN_TRAMITE',
    creado: '2026-11-18',
    actual: 'FIN',
    etapa: true,
    monto: '1100.00',
    movs: [
      ['REGISTRAR', 'MESA', '2026-11-18', 'EN_TRAMITE'],
      ['APROBAR', 'FIN', '2026-11-19', 'EN_TRAMITE'],
    ],
  },
  {
    k: 'V4',
    tipo: 'CONT',
    estado: 'FINALIZADO',
    creado: '2026-11-05',
    actual: null,
    monto: '5000.00',
    movs: [
      ['REGISTRAR', 'MESA', '2026-11-05', 'EN_TRAMITE'],
      ['APROBAR', 'FIN', '2026-11-06', 'EN_TRAMITE'],
      ['APROBAR', 'FIN', '2026-11-12', 'FINALIZADO', true],
    ],
  },
];
const docIds: Record<string, string> = {};
const PERIODO = 'desde=2026-11-01T00:00:00-05:00&hasta=2026-11-30T23:59:59-05:00';

beforeAll(async () => {
  base = await crearBaseDeWorker();
  api = prepararApi({ urlApp: base.urlApp, reloj });
  admin = await entrar('ADMIN');
  const sql = (...s: string[]) => consultar(base.urlApp, ...s);

  const rol = async (codigo: string, permisos: [string, string, string][]) => {
    const [fila] = await sql(
      `INSERT INTO rol (id, codigo, nombre) VALUES (gen_random_uuid(), '${codigo}', '${codigo}') RETURNING id`,
    );
    for (const [modulo, accion, alcance] of permisos) {
      await sql(
        `INSERT INTO permiso (id, rol_id, modulo, accion, alcance_oficina)
         VALUES (gen_random_uuid(), '${fila!.id}', '${modulo}', '${accion}', '${alcance}')`,
      );
    }
    return fila!.id as string;
  };
  ids.rolRegistrador = await rol('SIG_REGISTRADOR', [
    ['REGISTRO', 'CREAR', 'TODAS'],
    ['REGISTRO', 'VER', 'TODAS'],
  ]);
  ids.rolPropia = await rol('SIG_JEFE', [['SIG', 'VER', 'PROPIA']]);
  ids.rolTodas = await rol('SIG_GERENCIA', [['SIG', 'VER', 'TODAS']]);
  ids.rolExport = await rol('SIG_EXPORT', [
    ['SIG', 'VER', 'TODAS'],
    ['SIG', 'EXPORTAR', 'TODAS'],
  ]);

  for (const codigo of ['MESA', 'LEG', 'FIN']) {
    const [fila] = await sql(
      `INSERT INTO area (id, codigo, nombre, jefe_usuario_id)
       VALUES (gen_random_uuid(), '${codigo}', '${codigo}', '${admin.id}') RETURNING id`,
    );
    ids[codigo] = fila!.id as string;
  }
  u.regAna = await entrar({ roles: [ids.rolRegistrador!], area: ids.MESA });
  u.gerElena = await entrar({ roles: [ids.rolTodas!], area: ids.MESA });
  u.expo = await entrar({ roles: [ids.rolExport!], area: ids.MESA });
  u.jefOlga = await entrar({ roles: [ids.rolPropia!], area: ids.MESA });
  u.aprMarta = await entrar({ roles: [ids.rolPropia!], area: ids.LEG });
  u.aprJorge = await entrar({ roles: [ids.rolPropia!], area: ids.FIN });

  const motivo = async (tipo: string, codigo: string) => {
    const [f] = await sql(
      `INSERT INTO motivo (id, tipo, codigo, descripcion) VALUES (gen_random_uuid(), '${tipo}', '${codigo}', '${codigo}') RETURNING id`,
    );
    ids[codigo] = f!.id as string;
  };
  await motivo('RECHAZO', 'NO_CORRESPONDE');
  await motivo('DEVOLUCION', 'FALTA_INFO');
  await motivo('ANULACION', 'ERROR_REGISTRO');

  ids.MEMO = await tipo('SIGMEMO', 'ADMINISTRATIVO');
  ids.OFI = await tipo('SIGOFI', 'ADMINISTRATIVO');
  ids.OC = await tipo('SIGOC', 'VALOR', 'ORDEN_COMPRA');
  ids.CONT = await tipo('SIGCONT', 'VALOR', 'CONTRATO');
  const [tercero] = await sql(
    `INSERT INTO tercero (id, tipo_identificacion, identificacion, razon_social)
     VALUES (gen_random_uuid(), 'RUC', 'SIG-1', 'Proveedor SIG') RETURNING id`,
  );
  ids.tercero = tercero!.id as string;
  for (const t of ['OC', 'CONT']) {
    const [sub] = await sql(
      `INSERT INTO subtipo_documento (id, tipo_documento_id, codigo, nombre)
       VALUES (gen_random_uuid(), '${ids[t]}', 'GEN', 'General') RETURNING id`,
    );
    ids[`SUB_${t}`] = sub!.id as string;
  }
  const [flujo] = await sql(
    `INSERT INTO flujo (id, tipo_documento_id, version, vigente)
     VALUES (gen_random_uuid(), '${ids.OC}', 1, true) RETURNING id`,
  );
  const [et] = await sql(
    `INSERT INTO etapa (id, flujo_id, orden, nombre, area_id, rol_id, requiere_comentario, campos_requeridos, es_adicional)
     VALUES (gen_random_uuid(), '${flujo!.id}', 1, 'Compras', '${ids.FIN}', '${ids.rolRegistrador}', false, '[]', false)
     RETURNING id`,
  );
  ids.etapaOC = et!.id as string;

  // El conjunto sembrado: documentos y movimientos tal como los dejaría el trámite.
  for (const [i, d] of SEMILLAS.entries()) {
    const valor = d.monto !== undefined;
    const [doc] = await owner(
      `INSERT INTO documento (id, numero, anio, correlativo, categoria, tipo_documento_id, subtipo_documento_id,
         remitente, destinatario, asunto, monto, tercero_id, descripcion, confidencial, area_origen_id,
         area_actual_id, responsable_usuario_id, estado, flujo_id, etapa_actual_id, creado_en, creado_por)
       VALUES (gen_random_uuid(), 'SGD-2026-${String(9000 + i).padStart(6, '0')}', 2026, ${9000 + i},
         '${valor ? 'VALOR' : 'ADMINISTRATIVO'}', '${ids[d.tipo]}',
         ${valor ? `'${ids[`SUB_${d.tipo === 'CONT' ? 'CONT' : 'OC'}`]}'` : 'NULL'},
         ${valor ? 'NULL' : "'Oficina A'"}, ${valor ? 'NULL' : "'Oficina B'"}, ${valor ? 'NULL' : `'Asunto ${d.k}'`},
         ${valor ? d.monto : 'NULL'}, ${valor ? `'${ids.tercero}'` : 'NULL'}, 'Descripción ${d.k}',
         ${d.confidencial ? 'true' : 'false'}, '${ids.MESA}', ${d.actual ? `'${ids[d.actual]}'` : 'NULL'},
         NULL, '${d.estado}', ${d.etapa ? `'${flujo!.id}'` : 'NULL'}, ${d.etapa ? `'${ids.etapaOC}'` : 'NULL'},
         '${d.creado} 09:00:00-05', '${u.regAna.id}')
       RETURNING id`,
    );
    docIds[d.k] = doc!.id as string;
    let anterior: string | null = null;
    for (const [accion, area, cuando, nuevo, vencido, mot] of d.movs) {
      await owner(
        `INSERT INTO movimiento (id, documento_id, area_id, accion, motivo_id, estado_anterior, estado_nuevo,
           usuario_id, ocurrido_en, duracion_oficina_seg, vencido)
         VALUES (gen_random_uuid(), '${doc!.id}', '${ids[area]}', '${accion}', ${mot ? `'${ids[mot]}'` : 'NULL'},
           ${anterior ? `'${anterior}'` : 'NULL'}, '${nuevo}', '${u.regAna.id}', '${cuando} 09:00:00-05',
           86400, ${vencido ? 'true' : 'false'})`,
      );
      anterior = nuevo;
    }
  }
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
const indicador = async (quien: Usuario, nombre: string, query = '') => {
  const r = await llamar(quien.cookie, 'GET', `/sig/indicadores/${nombre}?${query}`);
  expect(r.status).toBe(200);
  return (await r.json()).datos;
};
const resumen = (quien: Usuario, query = PERIODO) => indicador(quien, 'resumen', query);

describe('tablero SIG (BR-16, BR-80, BR-81)', () => {
  it('CA-SIG-01: los indicadores salen de lo registrado y coinciden con SQL independiente (BR-16, BR-80, BR-81)', async () => {
    const d = await resumen(u.gerElena);
    expect(d).toMatchObject({
      documentosRegistrados: 10,
      documentosAdministrativos: 6,
      documentosDeValor: 4,
      tasaDevoluciones: 30,
      tasaRechazos: 10,
      tiempoPromedioDiasHabiles: 4,
      cumplimientoPlazos: 75,
      montosEnTramite: '4600.00',
      moneda: 'PAB',
    });
    const [q] = await sql(
      `SELECT
         (SELECT count(*) FROM documento WHERE anio = 2026) AS registrados,
         (SELECT count(DISTINCT documento_id) FROM movimiento WHERE accion = 'DEVOLVER') AS devueltos,
         (SELECT count(*) FROM documento WHERE estado = 'RECHAZADO') AS rechazados,
         (SELECT count(*) FILTER (WHERE NOT vencido) FROM movimiento WHERE accion = 'APROBAR') AS a_tiempo,
         (SELECT count(*) FROM movimiento WHERE accion = 'APROBAR') AS aprobados,
         (SELECT sum(monto) FROM documento WHERE estado IN ('EN_TRAMITE','DEVUELTO') AND categoria = 'VALOR') AS montos`,
    );
    expect(Number(q!.registrados)).toBe(d.documentosRegistrados);
    expect((Number(q!.devueltos) / Number(q!.registrados)) * 100).toBe(d.tasaDevoluciones);
    expect((Number(q!.rechazados) / Number(q!.registrados)) * 100).toBe(d.tasaRechazos);
    expect((Number(q!.a_tiempo) / Number(q!.aprobados)) * 100).toBe(d.cumplimientoPlazos);
    expect(Number(q!.montos).toFixed(2)).toBe(d.montosEnTramite);
    expect(JSON.stringify(d)).not.toMatch(/USD|EUR|tipoDeCambio/);
  });

  it('CA-SIG-03: los indicadores se recalculan con los filtros (BR-80, BR-81)', async () => {
    const casos: [string, string, string, unknown][] = [
      [`categoria=VALOR&${PERIODO}`, 'resumen', 'documentosRegistrados', 4],
      [`tipoDocumentoId=${ids.OC}&${PERIODO}`, 'montos-en-tramite', 'total', '4600.00'],
      [`tipoDocumentoId=${ids.CONT}&${PERIODO}`, 'montos-en-tramite', 'total', '0.00'],
      [
        'desde=2026-10-01T00:00:00-05:00&hasta=2026-10-31T23:59:59-05:00',
        'resumen',
        'documentosRegistrados',
        0,
      ],
    ];
    for (const [query, nombre, campo, esperado] of casos) {
      expect((await indicador(u.gerElena, nombre, query))[campo], query).toBe(esperado);
    }
  });

  it('CA-SIG-04: solo quien tiene SIG · VER ve el tablero y no hay rutas para escribir cifras (BR-61, BR-80)', async () => {
    expect((await llamar(u.regAna.cookie, 'GET', '/sig/indicadores/resumen')).status).toBe(403);
    expect((await llamar(u.regAna.cookie, 'GET', '/sig/oficinas')).status).toBe(403);
    for (const metodo of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      for (const ruta of [
        '/sig/indicadores/resumen',
        '/sig/indicadores',
        '/sig/indicadores/volumen',
      ]) {
        const r = await llamar(admin.cookie, metodo, ruta, { valor: 1 });
        expect([404, 405], `${metodo} ${ruta}`).toContain(r.status);
      }
    }
  });

  it('CA-SIG-06: los confidenciales se cuentan pero su detalle no se muestra (BR-62, BR-80)', async () => {
    const d = await resumen(u.gerElena);
    expect(d).toMatchObject({
      documentosRegistrados: 10,
      documentosAdministrativos: 6,
      tiempoPromedioDiasHabiles: 4,
    });
    // A4 está en trámite: se vuelve confidencial para ver qué muestra la carga de trabajo.
    await owner(`UPDATE documento SET confidencial = true WHERE id = '${docIds.A4}'`);
    try {
      const carga = await indicador(u.gerElena, 'carga-trabajo', PERIODO);
      const leg = carga.porOficina.find((o: { oficina: string }) => o.oficina === 'LEG');
      expect(leg.pendientes).toBe(1);
      expect(leg.documentos).toEqual([{ oculto: true, conElRegistrador: false }]);
      expect(JSON.stringify(carga)).not.toContain('Asunto A4');
      expect(JSON.stringify(carga)).not.toContain('SGD-2026-009003');
      expect((await resumen(u.gerElena)).documentosRegistrados).toBe(10);
    } finally {
      await owner(`UPDATE documento SET confidencial = false WHERE id = '${docIds.A4}'`);
    }
  });

  it('CA-SIG-07: cada jefe ve su oficina y Gerencia todas (BR-65, BR-80)', async () => {
    const casos: [Usuario, number, string][] = [
      [u.aprMarta, 6, '0.00'],
      [u.aprJorge, 4, '4600.00'],
      [u.jefOlga, 10, '4600.00'],
      [u.gerElena, 10, '4600.00'],
    ];
    for (const [quien, registrados, montos] of casos) {
      const d = await resumen(quien);
      expect(d.documentosRegistrados).toBe(registrados);
      expect(d.montosEnTramite).toBe(montos);
    }
    // Un jefe que pide otra oficina no recibe sus datos (BR-65).
    const ajena = await resumen(u.aprMarta, `${PERIODO}&areaId=${ids.FIN}`);
    expect(ajena.documentosRegistrados).toBe(0);
    const propia = await resumen(u.aprMarta, `${PERIODO}&areaId=${ids.LEG}`);
    expect(propia.documentosRegistrados).toBe(6);
    const oficinasMarta = (await (await llamar(u.aprMarta.cookie, 'GET', '/sig/oficinas')).json())
      .datos;
    expect(oficinasMarta.map((o: { codigo: string }) => o.codigo)).toEqual(['LEG']);
    const oficinasElena = (await (await llamar(u.gerElena.cookie, 'GET', '/sig/oficinas')).json())
      .datos;
    expect(oficinasElena.map((o: { codigo: string }) => o.codigo)).toEqual(['FIN', 'LEG', 'MESA']);
  });

  it('CA-SIG-08: el devuelto a la oficina de origen cuenta en ella como «con el registrador» (BR-80, BR-83)', async () => {
    const { porOficina } = await indicador(u.gerElena, 'carga-trabajo', PERIODO);
    const por = (codigo: string) =>
      porOficina.find((o: { oficina: string }) => o.oficina === codigo);
    expect([por('MESA').pendientes, por('MESA').conElRegistrador]).toEqual([1, 1]);
    expect([por('LEG').pendientes, por('LEG').conElRegistrador]).toEqual([1, 0]);
    expect([por('FIN').pendientes, por('FIN').conElRegistrador]).toEqual([3, 0]);
    expect(por('MESA').documentos).toEqual([
      expect.objectContaining({ numero: 'SGD-2026-009004', conElRegistrador: true }),
    ]);
    expect(por('LEG').documentos.map((x: { numero: string }) => x.numero)).toEqual([
      'SGD-2026-009003',
    ]);
  });

  it('CA-SIG-05: los documentos de valor se agrupan por la clase de su tipo, también un tipo nuevo (BR-24, BR-80, BR-81)', async () => {
    const claseDe = (
      d: { porClaseValor: { claseValor: string; documentosRegistrados: number }[] },
      clase: string,
    ) => d.porClaseValor.find((c) => c.claseValor === clase)!;
    let d = await indicador(u.gerElena, 'montos-en-tramite', PERIODO);
    expect(claseDe(d, 'ORDEN_COMPRA')).toMatchObject({
      documentosRegistrados: 3,
      montoEnTramite: '4600.00',
    });
    expect(claseDe(d, 'CONTRATO')).toMatchObject({
      documentosRegistrados: 1,
      montoEnTramite: '0.00',
    });
    expect(claseDe(d, 'COBRO').documentosRegistrados).toBe(0);
    expect(claseDe(d, 'OTRO').documentosRegistrados).toBe(0);

    // Un tipo nuevo con la clase ORDEN_COMPRA entra en su grupo sin tocar el código.
    ids.OC2 = await tipo('SIGOC2', 'VALOR', 'ORDEN_COMPRA');
    const [sub] = await sql(
      `INSERT INTO subtipo_documento (id, tipo_documento_id, codigo, nombre)
       VALUES (gen_random_uuid(), '${ids.OC2}', 'GEN', 'General') RETURNING id`,
    );
    const [flujo] = await sql(
      `INSERT INTO flujo (id, tipo_documento_id, version, vigente)
       VALUES (gen_random_uuid(), '${ids.OC2}', 1, true) RETURNING id`,
    );
    await sql(
      `INSERT INTO etapa (id, flujo_id, orden, nombre, area_id, rol_id, requiere_comentario, campos_requeridos, es_adicional)
       VALUES (gen_random_uuid(), '${flujo!.id}', 1, 'Compras', '${ids.FIN}', '${ids.rolRegistrador}', false, '[]', false)`,
    );
    reloj.fijar(new Date('2026-11-25T14:00:00Z'));
    const r = await llamar(u.regAna.cookie, 'POST', '/documentos/valor', {
      tipoDocumentoId: ids.OC2,
      subtipoDocumentoId: sub!.id,
      terceroId: ids.tercero,
      monto: '300.00',
      descripcion: 'Compra menor',
    });
    expect(r.status).toBe(201);
    d = await indicador(u.gerElena, 'montos-en-tramite', PERIODO);
    expect(claseDe(d, 'ORDEN_COMPRA')).toMatchObject({
      documentosRegistrados: 4,
      montoEnTramite: '4900.00',
    });
  });

  it('CA-SIG-02: los anulados no alteran tiempos ni cumplimiento y tienen su propio contador (BR-82)', async () => {
    for (const [i, vencido] of [false, true].entries()) {
      const [doc] = await owner(
        `INSERT INTO documento (id, numero, anio, correlativo, categoria, tipo_documento_id, remitente,
           destinatario, asunto, descripcion, area_origen_id, estado, creado_en, creado_por)
         VALUES (gen_random_uuid(), 'SGD-2026-0090${50 + i}', 2026, ${9050 + i}, 'ADMINISTRATIVO', '${ids.MEMO}',
           'A', 'B', 'Anulado ${i}', 'x', '${ids.MESA}', 'ANULADO', '2026-11-0${9 + i} 09:00:00-05', '${u.regAna.id}')
         RETURNING id`,
      );
      const movs: [string, string, string, boolean, number | null][] = vencido
        ? [
            ['REGISTRAR', 'EN_TRAMITE', '2026-11-10', false, null],
            ['APROBAR', 'EN_TRAMITE', '2026-11-11', true, 1_728_000],
            ['ANULAR', 'ANULADO', '2026-11-30', false, 1_728_000],
          ]
        : [
            ['REGISTRAR', 'EN_TRAMITE', '2026-11-09', false, null],
            ['ANULAR', 'ANULADO', '2026-11-12', false, 86_400],
          ];
      for (const [accion, nuevo, cuando, venc, dur] of movs) {
        await owner(
          `INSERT INTO movimiento (id, documento_id, area_id, accion, motivo_id, estado_nuevo, usuario_id,
             ocurrido_en, duracion_oficina_seg, vencido)
           VALUES (gen_random_uuid(), '${doc!.id}', '${ids.LEG}', '${accion}',
             ${accion === 'ANULAR' ? `'${ids.ERROR_REGISTRO}'` : 'NULL'}, '${nuevo}', '${u.regAna.id}',
             '${cuando} 09:00:00-05', ${dur ?? 'NULL'}, ${venc})`,
        );
      }
    }
    const d = await resumen(u.gerElena);
    expect(d.tiempoPromedioDiasHabiles).toBe(4);
    expect(d.cumplimientoPlazos).toBe(75);
    expect(d.documentosAnulados).toBe(2);
    expect((await indicador(u.gerElena, 'anulados', PERIODO)).total).toBe(2);
    expect((await indicador(u.gerElena, 'tiempos', PERIODO)).finalizados).toBe(4);
  });
});

describe('indicadores del SIG: forma y exportación (BR-74, BR-80)', () => {
  it('TEC: el volumen se agrupa por período y los vencimientos por tramo', async () => {
    const v = await indicador(u.gerElena, 'volumen', `${PERIODO}&agrupacion=mes`);
    expect(v.periodos).toEqual([expect.objectContaining({ periodo: '2026-11' })]);
    const dia = await indicador(u.gerElena, 'volumen', `${PERIODO}&agrupacion=dia`);
    expect(dia.periodos.length).toBeGreaterThan(5);
    const venc = await indicador(u.gerElena, 'vencimientos', PERIODO);
    expect(venc.tramos.map((t: { tramo: string }) => t.tramo)).toEqual([
      'VENCIDOS',
      '0_30',
      '31_60',
      '61_90',
    ]);
    expect(
      (await llamar(u.gerElena.cookie, 'GET', '/sig/indicadores/volumen?agrupacion=hora')).status,
    ).toBe(422);
  });

  it('TEC: exportar entrega el CSV del indicador y deja el evento sig.exportar', async () => {
    const antes = Number(
      (await sql(`SELECT count(*) AS n FROM bitacora WHERE accion = 'sig.exportar'`))[0]!.n,
    );
    expect(
      (await llamar(u.gerElena.cookie, 'GET', '/sig/indicadores/exportar?indicador=resumen'))
        .status,
    ).toBe(403);
    const r = await llamar(
      u.expo.cookie,
      'GET',
      `/sig/indicadores/exportar?indicador=resumen&${PERIODO}`,
    );
    expect(r.status).toBe(200);
    expect(r.headers.get('Content-Type')).toContain('text/csv');
    const bytes = new Uint8Array(await r.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const filas = new TextDecoder().decode(bytes).trim().split('\r\n');
    expect(filas).toHaveLength(2);
    expect(filas[0]).toContain('"documentosRegistrados"');
    const [e] = await sql(
      `SELECT usuario_id, despues FROM bitacora WHERE accion = 'sig.exportar' ORDER BY id DESC LIMIT 1`,
    );
    expect(e).toMatchObject({ usuario_id: u.expo.id, despues: { indicador: 'resumen' } });
    expect(
      Number((await sql(`SELECT count(*) AS n FROM bitacora WHERE accion = 'sig.exportar'`))[0]!.n),
    ).toBe(antes + 1);
  });
});
