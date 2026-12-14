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
const DIA_MS = 24 * 60 * 60 * 1000;
const RUTA = '/documentos/valor';

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
let api: ReturnType<typeof prepararApi>;
const reloj = new RelojFalso(LUNES);

type Usuario = { id: string; cookie: string };
let admin: Usuario;
let regAna: Usuario; // registra documentos; sin ningún permiso ADMINISTRACION
let regTercero: Usuario; // registra y tiene ADMINISTRACION · CREAR · VALOR
let regSoloAdm: Usuario; // registra y tiene ADMINISTRACION · CREAR · ADMINISTRATIVO
const ids = {} as Record<
  | 'MESA'
  | 'FIN'
  | 'GER'
  | 'OC'
  | 'CONT'
  | 'MEMO'
  | 'BIENES'
  | 'SERVICIOS'
  | 'INACTIVO'
  | 'ARRENDAMIENTO'
  | 'papelera'
  | 'tecnicos'
  | 'rolRegistrador'
  | 'rolTercero'
  | 'rolSoloAdm'
  | 'rolRevisor',
  string
>;

beforeAll(async () => {
  base = await crearBaseDeWorker();
  api = prepararApi({ urlApp: base.urlApp, reloj });
  admin = await entrar('ADMIN');

  const sql = (...s: string[]) => consultar(base.urlApp, ...s);
  const rol = async (codigo: string, permisos: [string, string, string | null][]) => {
    const [fila] = await sql(
      `INSERT INTO rol (id, codigo, nombre) VALUES (gen_random_uuid(), '${codigo}', '${codigo}') RETURNING id`,
    );
    for (const [modulo, accion, categoria] of permisos) {
      await sql(
        `INSERT INTO permiso (id, rol_id, modulo, accion, categoria, alcance_oficina)
         VALUES (gen_random_uuid(), '${fila!.id}', '${modulo}', '${accion}', ${categoria ? `'${categoria}'` : 'NULL'}, 'TODAS')`,
      );
    }
    return fila!.id as string;
  };
  const registrador: [string, string, string | null][] = [
    ['REGISTRO', 'CREAR', null],
    ['REGISTRO', 'EDITAR', null],
    ['SEGUIMIENTO', 'VER', null],
  ];
  ids.rolRegistrador = await rol('RVAL_REGISTRADOR', registrador);
  ids.rolTercero = await rol('RVAL_TERCERO', [
    ...registrador,
    ['ADMINISTRACION', 'CREAR', 'VALOR'],
  ]);
  ids.rolSoloAdm = await rol('RVAL_SOLO_ADM', [
    ...registrador,
    ['ADMINISTRACION', 'CREAR', 'ADMINISTRATIVO'],
  ]);
  ids.rolRevisor = await rol('RVAL_REVISOR', [
    ['REGISTRO', 'EDITAR', null],
    ['SEGUIMIENTO', 'VER', null],
  ]);

  const jefe = async () => (await entrar()).id;
  for (const [codigo, jefeId] of [
    ['MESA', await jefe()],
    ['FIN', await jefe()],
    ['GER', await jefe()],
  ] as const) {
    const [fila] = await sql(
      `INSERT INTO area (id, codigo, nombre, jefe_usuario_id) VALUES (gen_random_uuid(), '${codigo}', '${codigo}', '${jefeId}') RETURNING id`,
    );
    ids[codigo] = fila!.id as string;
    await sql(`UPDATE usuario SET area_id = '${fila!.id}' WHERE id = '${jefeId}'`);
  }
  regAna = await entrar({ rol: ids.rolRegistrador, area: ids.MESA });
  regTercero = await entrar({ rol: ids.rolTercero, area: ids.MESA });
  regSoloAdm = await entrar({ rol: ids.rolSoloAdm, area: ids.MESA });

  await sql(
    `INSERT INTO feriado (id, fecha, descripcion) VALUES
       (gen_random_uuid(), '2026-12-08', 'Feriado'),
       (gen_random_uuid(), '2026-12-25', 'Navidad'),
       (gen_random_uuid(), '2027-01-01', 'Año Nuevo')`,
  );

  ids.OC = await tipo('OCVAL', 'VALOR', 'ORDEN_COMPRA');
  ids.CONT = await tipo('CONTVAL', 'VALOR', 'CONTRATO');
  ids.MEMO = await tipo('MEMOVAL', 'ADMINISTRATIVO');
  await campo(ids.OC, 'centro_costo', 'texto', true);
  ids.BIENES = await subtipo(ids.OC, 'BIENES');
  ids.SERVICIOS = await subtipo(ids.OC, 'SERVICIOS');
  ids.INACTIVO = await subtipo(ids.OC, 'OBSOLETO');
  const baja = await llamar(
    admin.cookie,
    'PATCH',
    `/tipos-documento/${ids.OC}/subtipos/${ids.INACTIVO}`,
    { activo: false },
  );
  expect(baja.status).toBe(200);
  ids.ARRENDAMIENTO = await subtipo(ids.CONT, 'ARRENDAMIENTO');
  ids.papelera = await tercero('RUC-100', 'Papelera Central S.A.');
  ids.tecnicos = await tercero('RUC-200', 'Servicios Técnicos Ltda.');

  // Flujo de OC: «Revisión» (FIN) y una etapa adicional de «Gerencia» desde B/. 25,000 (BR-38).
  for (const t of [ids.OC, ids.CONT]) {
    const [f] = await sql(
      `INSERT INTO flujo (id, tipo_documento_id, version, vigente) VALUES (gen_random_uuid(), '${t}', 1, true) RETURNING id`,
    );
    await sql(
      `INSERT INTO etapa (id, flujo_id, orden, nombre, area_id, rol_id) VALUES
         (gen_random_uuid(), '${f!.id}', 1, 'Revisión', '${ids.FIN}', '${ids.rolRevisor}')`,
    );
  }
  // Los números de 2026 ya van por el 81, asignado a un documento administrativo.
  await sql(
    `INSERT INTO secuencia_documento (anio, ultimo) VALUES (2026, 81)
     ON CONFLICT (anio) DO UPDATE SET ultimo = 81`,
  );
});
afterAll(async () => {
  await api?.cerrar();
});

async function entrar(opciones?: string | { rol?: string; area?: string }) {
  const email = correoNuevo();
  const id = await crearCuenta(api.auth, base.urlApp, { email });
  if (typeof opciones === 'string') {
    await consultar(
      base.urlApp,
      `INSERT INTO usuario_rol (usuario_id, rol_id) SELECT '${id}', id FROM rol WHERE codigo = '${opciones}'`,
    );
  } else if (opciones) {
    if (opciones.rol) {
      await consultar(
        base.urlApp,
        `INSERT INTO usuario_rol (usuario_id, rol_id) VALUES ('${id}', '${opciones.rol}')`,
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
/** Un monto distinto en cada llamada: así un registro no avisa de duplicado a otro. */
const montoNuevo = () => (1000 + ++n).toFixed(2);
const oc = (extra: Record<string, unknown> = {}) => ({
  tipoDocumentoId: ids.OC,
  subtipoDocumentoId: ids.BIENES,
  monto: montoNuevo(),
  terceroId: ids.papelera,
  descripcion: 'Resmas de papel',
  datosExtra: { centro_costo: 'CC-10' },
  ...extra,
});
const sin = (cuerpo: Record<string, unknown>, clave: string) => {
  const copia = { ...cuerpo };
  delete copia[clave];
  return copia;
};
const registrar = (u: Usuario, cuerpo: Record<string, unknown>) =>
  llamar(u.cookie, 'POST', RUTA, cuerpo);
const documentoDe = async (id: string) =>
  (await consultar(base.urlApp, `SELECT * FROM documento WHERE id = '${id}'`))[0]!;
const total = async () =>
  Number((await consultar(base.urlApp, `SELECT count(*) AS n FROM documento`))[0]!.n);
const eventos = (accion: string, documentoId?: string) =>
  consultar(
    base.urlApp,
    `SELECT usuario_id, antes, despues FROM bitacora WHERE accion = '${accion}'
     ${documentoId ? `AND documento_id = '${documentoId}'` : ''} ORDER BY id`,
  );

describe('registro de documentos de valor (BR-01, BR-02, BR-04, BR-14, BR-16, BR-17, BR-32)', () => {
  it('CA-RVAL-01: registrar una orden de compra inicia su trámite (BR-01, BR-02, BR-04, BR-14, BR-16, BR-17, BR-32)', async () => {
    const r = await registrar(regAna, {
      tipoDocumentoId: ids.OC,
      subtipoDocumentoId: ids.BIENES,
      monto: '1500.00',
      terceroId: ids.papelera,
      descripcion: 'Resmas de papel',
      datosExtra: { centro_costo: 'CC-10' },
      numero: 'SGD-2026-999999',
    });
    expect(r.status).toBe(201);
    const { datos } = await r.json();
    expect(datos).toMatchObject({
      numero: 'SGD-2026-000082',
      categoria: 'VALOR',
      estado: 'EN_TRAMITE',
      monto: '1500.00',
      subtipo: { codigo: 'BIENES' },
      tercero: { identificacion: 'RUC-100', razonSocial: 'Papelera Central S.A.' },
      fechaVencimiento: null,
      areaOrigen: { codigo: 'MESA' },
      areaActual: { codigo: 'FIN' },
      etapaActual: { orden: 1, nombre: 'Revisión' },
      tipo: { codigo: 'OCVAL', claseValor: 'ORDEN_COMPRA' },
    });
    expect(datos).not.toHaveProperty('remitente');
    expect(r.headers.get('Location')).toBe(`/api/v1${RUTA}/${datos.id}`);

    const fila = await documentoDe(datos.id);
    expect(fila).toMatchObject({
      remitente: null,
      destinatario: null,
      asunto: null,
      fecha_vencimiento: null,
      monto: '1500.00',
      creado_por: regAna.id,
    });
    expect((fila.oficina_ingreso_en as Date).toISOString()).toBe('2026-12-14T14:00:00.000Z');
    const eventosRegistro = await eventos('documento.registrar', datos.id);
    expect(eventosRegistro).toHaveLength(1);
    const g = await llamar(regAna.cookie, 'GET', `${RUTA}/${datos.id}`);
    expect(g.status).toBe(200);
    expect((await g.json()).datos).toMatchObject({ numero: 'SGD-2026-000082', monto: '1500.00' });
  });

  it('CA-RVAL-02: ningún documento de valor queda sin sus datos base (BR-14)', async () => {
    const antes = await total();
    for (const [clave, campoEsperado] of [
      ['tipoDocumentoId', 'tipoDocumentoId'],
      ['subtipoDocumentoId', 'subtipoDocumentoId'],
      ['monto', 'monto'],
      ['terceroId', 'terceroId'],
      ['descripcion', 'descripcion'],
    ] as const) {
      const r = await registrar(regAna, sin(oc(), clave));
      expect(r.status, clave).toBe(422);
      const { error } = await r.json();
      expect(error.detalles.map((d: { campo: string }) => d.campo)).toContain(campoEsperado);
    }
    expect(await total()).toBe(antes);
  });

  it('CA-RVAL-03: el registro de valor no acepta un tipo administrativo ni campos administrativos (BR-10, BR-14, BR-16)', async () => {
    const antes = await total();
    const r = await registrar(regAna, oc({ tipoDocumentoId: ids.MEMO }));
    expect(r.status).toBe(422);
    const conRemitente = await registrar(regAna, oc({ remitente: 'Dirección', asunto: 'Asunto' }));
    expect(conRemitente.status).toBe(422);
    const campos = (await conRemitente.json()).error.detalles.map(
      (d: { campo: string }) => d.campo,
    );
    expect(campos).toEqual(expect.arrayContaining(['remitente', 'asunto']));
    expect(await total()).toBe(antes);

    const lista = await llamar(regAna.cookie, 'GET', '/tipos-documento');
    const tipos: { codigo: string; categoria: string }[] = (await lista.json()).datos;
    expect(tipos.filter((t) => t.categoria === 'VALOR').map((t) => t.codigo)).toEqual(
      expect.arrayContaining(['OCVAL', 'CONTVAL']),
    );
    const esquema = await llamar(
      regAna.cookie,
      'GET',
      `/tipos-documento/${ids.OC}/esquema-formulario`,
    );
    const { camposBase } = (await esquema.json()).datos;
    expect(camposBase.map((c: { clave: string }) => c.clave)).toEqual([
      'subtipoDocumentoId',
      'monto',
      'terceroId',
      'fechaVencimiento',
      'descripcion',
    ]);
  });

  it('CA-RVAL-04: el subtipo debe pertenecer al tipo elegido (BR-15)', async () => {
    const antes = await total();
    const r = await registrar(regAna, oc({ subtipoDocumentoId: ids.ARRENDAMIENTO }));
    expect(r.status).toBe(422);
    expect((await r.json()).error.detalles).toContainEqual(
      expect.objectContaining({
        campo: 'subtipoDocumentoId',
        mensaje: 'El subtipo no pertenece al tipo',
      }),
    );
    expect(await total()).toBe(antes);

    const esquema = await llamar(
      regAna.cookie,
      'GET',
      `/tipos-documento/${ids.OC}/esquema-formulario`,
    );
    const subtipos: { codigo: string }[] = (await esquema.json()).datos.subtipos;
    expect(subtipos.map((s) => s.codigo).sort()).toEqual(['BIENES', 'SERVICIOS']);
  });

  it('CA-RVAL-05: no se registra con un subtipo inactivo (BR-15, BR-23)', async () => {
    const r = await registrar(regAna, oc({ subtipoDocumentoId: ids.INACTIVO }));
    expect(r.status).toBe(422);
    expect((await r.json()).error.detalles).toContainEqual(
      expect.objectContaining({ mensaje: 'El subtipo no está activo' }),
    );
  });

  it.each([
    ['0', 422, 'El monto debe ser mayor que 0'],
    ['-10.00', 422, 'El monto debe ser mayor que 0'],
    ['10.555', 422, 'El monto admite como máximo 2 decimales'],
    ['0.01', 201, null],
    ['25000.50', 201, null],
  ])('CA-RVAL-06: el monto %s en balboas responde %s (BR-16)', async (monto, estado, mensaje) => {
    const r = await registrar(regAna, oc({ monto }));
    expect(r.status).toBe(estado);
    if (mensaje) {
      expect((await r.json()).error.detalles).toContainEqual(
        expect.objectContaining({ campo: 'monto', mensaje }),
      );
    } else {
      expect((await r.json()).datos.monto).toBe(monto.includes('.') ? monto : `${monto}.00`);
    }
  });

  it('CA-RVAL-06: no existen otras monedas: un campo moneda se rechaza (BR-16)', async () => {
    const antes = await total();
    const r = await registrar(regAna, oc({ monto: '1500.00', moneda: 'EUR' }));
    expect(r.status).toBe(422);
    expect((await r.json()).error.detalles).toContainEqual(
      expect.objectContaining({ campo: 'moneda', codigo: 'no_permitido' }),
    );
    expect(await total()).toBe(antes);
  });

  it('CA-RVAL-07: quien tiene ADMINISTRACION · CREAR · VALOR crea el tercero desde el registro (BR-17, BR-60, BR-61)', async () => {
    const r = await registrar(
      regTercero,
      oc({
        terceroId: undefined,
        tercero: {
          tipoIdentificacion: 'ruc',
          identificacion: 'ruc-400',
          razonSocial: 'Imprenta Sur',
        },
      }),
    );
    expect(r.status).toBe(201);
    const { datos } = await r.json();
    expect(datos.tercero).toMatchObject({ identificacion: 'RUC-400', razonSocial: 'Imprenta Sur' });
    const filas = await consultar(
      base.urlApp,
      `SELECT id FROM tercero WHERE identificacion = 'RUC-400'`,
    );
    expect(filas).toHaveLength(1);
    expect(datos.tercero.id).toBe(filas[0]!.id);
    expect(await eventos('tercero.crear')).toContainEqual(
      expect.objectContaining({ usuario_id: regTercero.id }),
    );

    // Otro registro con la misma identificación no la duplica.
    const repetido = await registrar(
      regTercero,
      oc({
        terceroId: undefined,
        tercero: { tipoIdentificacion: 'RUC', identificacion: 'RUC-400', razonSocial: 'Otra' },
      }),
    );
    expect(repetido.status).toBe(409);
  });

  it.each([
    ['sin ningún permiso ADMINISTRACION · CREAR', () => regAna],
    ['solo con ADMINISTRACION · CREAR · ADMINISTRATIVO', () => regSoloAdm],
  ])(
    'CA-RVAL-07: %s no crea el tercero ni desde el registro ni directo (BR-17, BR-60, BR-61)',
    async (_s, quien) => {
      const antes = await total();
      const r = await registrar(
        quien(),
        oc({
          terceroId: undefined,
          tercero: { tipoIdentificacion: 'RUC', identificacion: 'RUC-500', razonSocial: 'No' },
        }),
      );
      expect(r.status).toBe(403);
      const directo = await llamar(quien().cookie, 'POST', '/terceros', {
        tipoIdentificacion: 'RUC',
        identificacion: 'RUC-501',
        razonSocial: 'No',
      });
      expect(directo.status).toBe(403);
      expect(await total()).toBe(antes);
      expect(
        await consultar(base.urlApp, `SELECT id FROM tercero WHERE identificacion LIKE 'RUC-50%'`),
      ).toHaveLength(0);
    },
  );

  it('CA-RVAL-07: terceroId y tercero a la vez, o un tercero inactivo, responden 422 (BR-17)', async () => {
    const ambos = await registrar(
      regTercero,
      oc({ tercero: { tipoIdentificacion: 'RUC', identificacion: 'RUC-600', razonSocial: 'X' } }),
    );
    expect(ambos.status).toBe(422);
    const [inactivo] = await consultar(
      base.urlApp,
      `INSERT INTO tercero (id, tipo_identificacion, identificacion, razon_social, activo)
       VALUES (gen_random_uuid(), 'RUC', 'RUC-INACTIVO', 'Inactivo', false) RETURNING id`,
    );
    const r = await registrar(regAna, oc({ terceroId: inactivo!.id }));
    expect(r.status).toBe(422);
    const inexistente = await registrar(regAna, oc({ terceroId: crypto.randomUUID() }));
    expect(inexistente.status).toBe(422);
  });

  it('CA-RVAL-08: la misma orden de compra con el mismo proveedor y monto avisa del posible duplicado (BR-07)', async () => {
    const primera = await registrar(regAna, oc({ monto: '777.00' }));
    expect(primera.status).toBe(201);
    const { datos } = await primera.json();
    await consultar(
      base.urlApp,
      `UPDATE documento SET creado_en = '${new Date(LUNES.getTime() - 2 * DIA_MS).toISOString()}' WHERE id = '${datos.id}'`,
    );

    const previa = await llamar(regAna.cookie, 'POST', `${RUTA}/verificar-duplicados`, {
      tipoDocumentoId: ids.OC,
      terceroId: ids.papelera,
      monto: '777.00',
    });
    expect((await previa.json()).datos.advertencias).toEqual([
      `Posible duplicado de ${datos.numero}`,
    ]);

    const segunda = await registrar(regAna, oc({ monto: '777.00' }));
    expect(segunda.status).toBe(201);
    const cuerpo = await segunda.json();
    expect(cuerpo.advertencias).toEqual([`Posible duplicado de ${datos.numero}`]);
    const [registro] = await eventos('documento.registrar', cuerpo.datos.id);
    expect(registro!.despues).toMatchObject({
      advertencias: [`Posible duplicado de ${datos.numero}`],
    });
  });

  it.each([
    ['OC', 'papelera', '777.01'],
    ['OC', 'tecnicos', '777.00'],
    ['CONT', 'papelera', '777.00'],
  ] as const)(
    'CA-RVAL-08: sin coincidencia total (%s, %s, %s) no hay aviso de duplicado (BR-07)',
    async (tipoCodigo, tercero_, monto) => {
      const r = await registrar(
        regAna,
        oc({
          tipoDocumentoId: ids[tipoCodigo],
          subtipoDocumentoId: tipoCodigo === 'OC' ? ids.BIENES : ids.ARRENDAMIENTO,
          terceroId: ids[tercero_],
          monto,
          datosExtra: tipoCodigo === 'OC' ? { centro_costo: 'CC-10' } : {},
        }),
      );
      expect(r.status).toBe(201);
      expect((await r.json()).advertencias).toEqual([]);
    },
  );

  it('CA-RVAL-09: un contrato se registra con fecha de vencimiento, y sin ella también (BR-13, BR-14)', async () => {
    const con = await registrar(
      regAna,
      oc({
        tipoDocumentoId: ids.CONT,
        subtipoDocumentoId: ids.ARRENDAMIENTO,
        fechaVencimiento: '2027-12-31',
        datosExtra: {},
      }),
    );
    expect(con.status).toBe(201);
    const datos = (await con.json()).datos;
    expect(datos.fechaVencimiento).toBe('2027-12-31');
    const [fecha] = await consultar(
      base.urlApp,
      `SELECT fecha_vencimiento::text AS f FROM documento WHERE id = '${datos.id}'`,
    );
    expect(fecha!.f).toBe('2027-12-31');

    const sinFecha = await registrar(
      regAna,
      oc({ tipoDocumentoId: ids.CONT, subtipoDocumentoId: ids.ARRENDAMIENTO, datosExtra: {} }),
    );
    expect(sinFecha.status).toBe(201);
    const d2 = (await sinFecha.json()).datos;
    expect(d2).toMatchObject({ estado: 'EN_TRAMITE', fechaVencimiento: null });

    const mala = await registrar(
      regAna,
      oc({
        tipoDocumentoId: ids.CONT,
        subtipoDocumentoId: ids.ARRENDAMIENTO,
        fechaVencimiento: '2027-02-30',
        datosExtra: {},
      }),
    );
    expect(mala.status).toBe(422);
  });

  it('CA-RVAL-09: un documento administrativo no admite fecha de vencimiento (BR-13, BR-14)', async () => {
    const r = await llamar(regAna.cookie, 'POST', '/documentos/administrativos', {
      tipoDocumentoId: ids.MEMO,
      remitente: 'DG',
      destinatario: 'Legal',
      asunto: 'Con fecha',
      descripcion: 'x',
      fechaVencimiento: '2027-12-31',
    });
    expect(r.status).toBe(422);
    expect((await r.json()).error.detalles).toContainEqual(
      expect.objectContaining({ campo: 'fechaVencimiento', codigo: 'no_permitido' }),
    );
  });
});

describe('detalle y edición de documentos de valor (BR-52)', () => {
  it('TEC: un documento de valor devuelto se edita por quien lo tiene a cargo y deja antes y después (BR-52, BR-70)', async () => {
    const creado = await (await registrar(regAna, oc({ monto: '500.00' }))).json();
    const id = creado.datos.id as string;
    // Todavía EN_TRAMITE: no se edita.
    const temprano = await llamar(regAna.cookie, 'PATCH', `${RUTA}/${id}`, { monto: '600.00' });
    expect(temprano.status).toBe(409);

    await consultar(
      base.urlApp,
      `UPDATE documento SET estado = 'DEVUELTO', etapa_actual_id = NULL,
         area_actual_id = area_origen_id, responsable_usuario_id = '${regAna.id}' WHERE id = '${id}'`,
    );
    const r = await llamar(regAna.cookie, 'PATCH', `${RUTA}/${id}`, {
      monto: '600.5',
      subtipoDocumentoId: ids.SERVICIOS,
      terceroId: ids.tecnicos,
      fechaVencimiento: '2027-06-30',
    });
    expect(r.status).toBe(200);
    expect((await r.json()).datos).toMatchObject({
      monto: '600.50',
      subtipo: { codigo: 'SERVICIOS' },
      tercero: { identificacion: 'RUC-200' },
      fechaVencimiento: '2027-06-30',
    });
    const [evento] = await eventos('documento.editar', id);
    expect(evento!.antes).toMatchObject({ monto: '500.00' });
    expect(evento!.despues).toMatchObject({ monto: '600.50' });

    const mala = await llamar(regAna.cookie, 'PATCH', `${RUTA}/${id}`, { monto: '0' });
    expect(mala.status).toBe(422);
    const ajeno = await llamar(regAna.cookie, 'PATCH', `${RUTA}/${id}`, { asunto: 'No' });
    expect(ajeno.status).toBe(422);
    // El administrativo y el de valor no se cruzan en la ruta.
    const cruzado = await llamar(regAna.cookie, 'GET', `/documentos/administrativos/${id}`);
    expect(cruzado.status).toBe(404);
  });
});

describe('consulta de documentos de valor: filtros y orden (docs/05 §3, §5.3)', () => {
  it('CA-SEG-10: filtra por clase de valor y por fecha de vencimiento, y ordena por los campos declarados (BR-10, BR-14)', async () => {
    // Un tercero propio: la consulta solo ve los documentos de esta prueba.
    const terceroId = await tercero('RUC-SEG10', 'Proveedor de la consulta');
    const registro = async (cuerpo: Record<string, unknown>) => {
      const r = await registrar(regAna, { ...cuerpo, terceroId });
      expect(r.status).toBe(201);
      return (await r.json()).datos.numero as string;
    };
    const contrato = (monto: string, fechaVencimiento?: string) =>
      registro({
        tipoDocumentoId: ids.CONT,
        subtipoDocumentoId: ids.ARRENDAMIENTO,
        monto,
        descripcion: 'Arrendamiento',
        datosExtra: {},
        ...(fechaVencimiento ? { fechaVencimiento } : {}),
      });
    const marzo = await contrato('300.00', '2027-03-01');
    const septiembre = await contrato('100.00', '2027-09-30');
    const sinFecha = await contrato('200.00');
    const orden = await registro(oc({ monto: '50.00' }));

    const numeros = async (consulta: string) => {
      const r = await llamar(regAna.cookie, 'GET', `${RUTA}?terceroId=${terceroId}&${consulta}`);
      expect(r.status).toBe(200);
      return ((await r.json()).datos as { numero: string }[]).map((d) => d.numero);
    };

    expect(await numeros('claseValor=CONTRATO&orden=numero')).toEqual([
      marzo,
      septiembre,
      sinFecha,
    ]);
    expect(await numeros('claseValor=ORDEN_COMPRA')).toEqual([orden]);
    expect(
      await numeros('fechaVencimientoDesde=2027-01-01&fechaVencimientoHasta=2027-06-30'),
    ).toEqual([marzo]);
    // Los extremos se incluyen.
    expect(await numeros('fechaVencimientoDesde=2027-09-30')).toEqual([septiembre]);

    expect(await numeros('orden=monto')).toEqual([orden, septiembre, sinFecha, marzo]);
    expect(await numeros('orden=-monto')).toEqual([marzo, sinFecha, septiembre, orden]);
    // Sin fecha de vencimiento va al final en los dos sentidos.
    expect(await numeros('claseValor=CONTRATO&orden=fechaVencimiento')).toEqual([
      marzo,
      septiembre,
      sinFecha,
    ]);
    expect(await numeros('claseValor=CONTRATO&orden=-fechaVencimiento')).toEqual([
      septiembre,
      marzo,
      sinFecha,
    ]);
    // Sin `orden`, los más recientes primero; el reloj de la prueba está quieto, así que todos
    // tienen la misma hora de registro y desempata `numero`.
    expect(await numeros('')).toEqual([marzo, septiembre, sinFecha, orden]);
  });

  it('CA-SEG-11: un orden por un campo que la consulta no declara responde 400 (BR-10)', async () => {
    for (const [ruta, orden] of [
      [RUTA, 'asunto'],
      [RUTA, 'actualizadoEn'],
      [RUTA, 'monto,monto'],
      ['/documentos/administrativos', 'monto'],
      ['/documentos/administrativos', 'fechaVencimiento'],
    ] as const) {
      const r = await llamar(regAna.cookie, 'GET', `${ruta}?orden=${orden}`);
      expect(r.status, `${ruta}?orden=${orden}`).toBe(400);
      expect((await r.json()).error.codigo).toBe('SOLICITUD_INVALIDA');
    }
    for (const [ruta, orden] of [
      [RUTA, '-oficinaVenceEn,numero'],
      ['/documentos/administrativos', '-actualizadoEn'],
    ] as const) {
      expect((await llamar(regAna.cookie, 'GET', `${ruta}?orden=${orden}`)).status).toBe(200);
    }
    const mala = await llamar(regAna.cookie, 'GET', `${RUTA}?fechaVencimientoDesde=2027-02-30`);
    expect(mala.status).toBe(422);
  });
});

describe('esquema del formulario de un documento existente (docs/05 §6.7)', () => {
  it('CA-TIP-14: con documentoId suma en solo lectura los campos inactivos con valor en el documento (BR-21, BR-23)', async () => {
    const nuevo = await llamar(admin.cookie, 'POST', `/tipos-documento/${ids.OC}/campos`, {
      clave: 'referencia_vieja',
      etiqueta: 'Referencia anterior',
      tipoDato: 'texto',
      obligatorio: false,
      orden: 2,
    });
    expect(nuevo.status).toBe(201);
    const campoId = (await nuevo.json()).datos.id as string;
    const conValor = await (
      await registrar(
        regAna,
        oc({ datosExtra: { centro_costo: 'CC-10', referencia_vieja: 'REF-1' } }),
      )
    ).json();
    const sinValor = await (await registrar(regAna, oc())).json();
    const baja = await llamar(
      admin.cookie,
      'PATCH',
      `/tipos-documento/${ids.OC}/campos/${campoId}`,
      { activo: false },
    );
    expect(baja.status).toBe(200);

    const esquema = async (consulta = '', u: Usuario = regAna) => {
      const r = await llamar(
        u.cookie,
        'GET',
        `/tipos-documento/${ids.OC}/esquema-formulario${consulta}`,
      );
      return { status: r.status, cuerpo: await r.json() };
    };
    const campos = (e: { cuerpo: { datos: { camposAdicionales: unknown[] } } }) =>
      e.cuerpo.datos.camposAdicionales.map((c) => {
        const { clave, soloLectura } = c as { clave: string; soloLectura: boolean };
        return { clave, soloLectura };
      });

    // Para registrar, solo los campos activos.
    expect(campos(await esquema())).toEqual([{ clave: 'centro_costo', soloLectura: false }]);
    expect(campos(await esquema(`?documentoId=${conValor.datos.id}`))).toEqual([
      { clave: 'centro_costo', soloLectura: false },
      { clave: 'referencia_vieja', soloLectura: true },
    ]);
    expect(campos(await esquema(`?documentoId=${sinValor.datos.id}`))).toEqual([
      { clave: 'centro_costo', soloLectura: false },
    ]);

    // Un documento de otro tipo, uno que no existe o uno que no se puede ver.
    const contrato = await (
      await registrar(
        regAna,
        oc({ tipoDocumentoId: ids.CONT, subtipoDocumentoId: ids.ARRENDAMIENTO, datosExtra: {} }),
      )
    ).json();
    const otro = await esquema(`?documentoId=${contrato.datos.id}`);
    expect(otro.status).toBe(422);
    expect(otro.cuerpo.error.detalles).toContainEqual(
      expect.objectContaining({ campo: 'documentoId', codigo: 'no_corresponde' }),
    );
    expect((await esquema('?documentoId=0193a8e2-0000-7000-8000-000000000000')).status).toBe(404);
    const [rol] = await consultar(
      base.urlApp,
      `INSERT INTO rol (id, codigo, nombre) VALUES (gen_random_uuid(), 'RVAL_SOLO_CREAR', 'Solo crear') RETURNING id`,
    );
    await consultar(
      base.urlApp,
      `INSERT INTO permiso (id, rol_id, modulo, accion, alcance_oficina)
       VALUES (gen_random_uuid(), '${rol!.id}', 'REGISTRO', 'CREAR', 'TODAS')`,
    );
    const soloCrear = await entrar({ rol: rol!.id as string, area: ids.GER });
    expect((await esquema('', soloCrear)).status).toBe(200);
    expect((await esquema(`?documentoId=${conValor.datos.id}`, soloCrear)).status).toBe(404);
    expect((await esquema('?documentoId=no-es-un-id')).status).toBe(422);

    // Un tipo inactivo no se ofrece para registrar, pero sus documentos se siguen corrigiendo.
    const tipoBaja = await llamar(admin.cookie, 'PATCH', `/tipos-documento/${ids.OC}`, {
      activo: false,
    });
    expect(tipoBaja.status).toBe(200);
    const paraRegistrar = await esquema();
    expect(paraRegistrar.status).toBe(422);
    expect(paraRegistrar.cuerpo.error.regla).toBe('BR-23');
    expect((await esquema(`?documentoId=${conValor.datos.id}`)).status).toBe(200);
  });
});
