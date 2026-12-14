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

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
let api: ReturnType<typeof prepararApi>;
const reloj = new RelojFalso(LUNES);

type Usuario = { id: string; cookie: string };
let admin: Usuario; // ADMIN: todo, incluido ADMINISTRACION · CONFIGURAR
let soloVer: Usuario; // ADMINISTRACION · VER, sin CONFIGURAR
let regAna: Usuario; // registra documentos
const ids = {} as Record<
  | 'MESA'
  | 'LEG'
  | 'GER'
  | 'COM'
  | 'REVISOR'
  | 'APROBADOR'
  | 'rolSoloVer'
  | 'rolRegistrador'
  | 'CIRC'
  | 'MEMO'
  | 'OC'
  | 'SINFLUJO',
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
  ids.REVISOR = await rol('FLU_REVISOR', [['SEGUIMIENTO', 'VER', null]]);
  ids.APROBADOR = await rol('FLU_APROBADOR', [['SEGUIMIENTO', 'VER', null]]);
  ids.rolSoloVer = await rol('FLU_SOLO_VER', [['ADMINISTRACION', 'VER', null]]);
  ids.rolRegistrador = await rol('FLU_REGISTRADOR', [
    ['REGISTRO', 'CREAR', null],
    ['SEGUIMIENTO', 'VER', null],
  ]);

  const jefe = async () => (await entrar()).id;
  for (const [codigo, jefeId] of [
    ['MESA', await jefe()],
    ['LEG', await jefe()],
    ['GER', await jefe()],
    ['COM', await jefe()],
  ] as const) {
    const [fila] = await sql(
      `INSERT INTO area (id, codigo, nombre, jefe_usuario_id) VALUES (gen_random_uuid(), '${codigo}', '${codigo}', '${jefeId}') RETURNING id`,
    );
    ids[codigo] = fila!.id as string;
    await sql(`UPDATE usuario SET area_id = '${fila!.id}' WHERE id = '${jefeId}'`);
    // Los jefes de LEG y de GER tienen los dos roles de las etapas: así no hay advertencias.
    if (codigo === 'LEG' || codigo === 'GER') {
      await sql(
        `INSERT INTO usuario_rol (usuario_id, rol_id) VALUES ('${jefeId}', '${ids.REVISOR}'), ('${jefeId}', '${ids.APROBADOR}')`,
      );
    }
  }
  soloVer = await entrar({ rol: ids.rolSoloVer, area: ids.MESA });
  regAna = await entrar({ rol: ids.rolRegistrador, area: ids.MESA });

  ids.CIRC = await tipo('CIRC', 'ADMINISTRATIVO');
  ids.MEMO = await tipo('MEMOFLU', 'ADMINISTRATIVO');
  ids.SINFLUJO = await tipo('SINFLUJO', 'ADMINISTRATIVO');
  ids.OC = await tipo('OCFLU', 'VALOR', 'ORDEN_COMPRA');
  await campo(ids.OC, 'plazo_entrega', 'numero');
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
async function campo(tipoId: string, clave: string, tipoDato: string) {
  const r = await llamar(admin.cookie, 'POST', `/tipos-documento/${tipoId}/campos`, {
    clave,
    etiqueta: clave,
    tipoDato,
    obligatorio: false,
    orden: 1,
  });
  expect(r.status).toBe(201);
}

const etapa = (orden: number, nombre: string, areaId: string, rolId: string, extra = {}) => ({
  orden,
  nombre,
  areaId,
  rolId,
  ...extra,
});
const publicar = (tipoId: string, cuerpo: unknown, u: Usuario = admin) =>
  llamar(u.cookie, 'POST', `/tipos-documento/${tipoId}/flujos`, cuerpo);
const dosEtapas = () => ({
  etapas: [
    etapa(1, 'Revisión', ids.LEG, ids.REVISOR, { requiereComentario: true }),
    etapa(2, 'Aprobación', ids.GER, ids.APROBADOR),
  ],
});
const eventos = (accion: string) =>
  consultar(
    base.urlApp,
    `SELECT usuario_id, antes, despues FROM bitacora WHERE accion = '${accion}' ORDER BY id`,
  );
const memo = (asunto: string) => ({
  tipoDocumentoId: ids.MEMO,
  remitente: 'Dirección',
  destinatario: 'Legal',
  asunto,
  descripcion: 'x',
});

describe('configuración de flujos (BR-30, BR-31, BR-38, BR-43, BR-45, BR-63)', () => {
  it('CA-FLU-01: el administrador define un flujo con etapas en orden y sin plazo propio (BR-30, BR-45, BR-63)', async () => {
    const r = await publicar(ids.CIRC, dosEtapas());
    expect(r.status).toBe(201);
    const { datos, advertencias } = await r.json();
    expect(datos).toMatchObject({ version: 1, vigente: true });
    expect(datos.etapas.map((e: { orden: number; nombre: string }) => [e.orden, e.nombre])).toEqual(
      [
        [1, 'Revisión'],
        [2, 'Aprobación'],
      ],
    );
    expect(datos.etapas[0]).toMatchObject({ requiereComentario: true, esAdicional: false });
    expect(advertencias).toEqual([]);
    expect(r.headers.get('Location')).toBe(`/api/v1/flujos/${datos.id}`);
    const [evento] = await eventos('flujo.configurar');
    expect(evento).toMatchObject({ usuario_id: admin.id, antes: null });

    const vigente = await llamar(
      admin.cookie,
      'GET',
      `/tipos-documento/${ids.CIRC}/flujos/vigente`,
    );
    expect((await vigente.json()).datos.id).toBe(datos.id);

    const conPlazo = await publicar(ids.CIRC, {
      etapas: [{ ...etapa(1, 'R', ids.LEG, ids.REVISOR), plazoDiasHabiles: 5 }],
    });
    expect(conPlazo.status).toBe(422);
    expect((await conPlazo.json()).error.detalles).toContainEqual(
      expect.objectContaining({ campo: 'etapas.0.plazoDiasHabiles', codigo: 'no_permitido' }),
    );
  });

  it('CA-FLU-02: toda etapa indica oficina y rol responsable: sin uno de los dos responde 422 indicando el dato (BR-30)', async () => {
    for (const [clave, campoEsperado] of [
      ['areaId', 'etapas.0.areaId'],
      ['rolId', 'etapas.0.rolId'],
    ] as const) {
      const e: Record<string, unknown> = etapa(1, 'Revisión', ids.LEG, ids.REVISOR);
      delete e[clave];
      const r = await publicar(ids.CIRC, { etapas: [e] });
      expect(r.status, clave).toBe(422);
      expect(
        (await r.json()).error.detalles.map((d: { campo: string }) => d.campo),
        clave,
      ).toContain(campoEsperado);
    }
  });

  it('CA-FLU-03: modificar un flujo crea una versión y no afecta a los documentos en trámite (BR-30, BR-31)', async () => {
    expect((await publicar(ids.MEMO, dosEtapas())).status).toBe(201);
    const enCurso = (
      await (
        await llamar(regAna.cookie, 'POST', '/documentos/administrativos', memo('En curso'))
      ).json()
    ).datos;
    expect(enCurso.flujo.version).toBe(1);

    const v2 = await publicar(ids.MEMO, {
      etapas: [...dosEtapas().etapas, etapa(3, 'Visto bueno de Dirección', ids.GER, ids.APROBADOR)],
    });
    expect(v2.status).toBe(201);
    const nuevo = (await v2.json()).datos;
    expect(nuevo.version).toBe(2);

    const versiones = (
      await (await llamar(admin.cookie, 'GET', `/tipos-documento/${ids.MEMO}/flujos`)).json()
    ).datos;
    expect(
      versiones.map((v: { version: number; vigente: boolean }) => [v.version, v.vigente]),
    ).toEqual([
      [2, true],
      [1, false],
    ]);
    const detalle = await llamar(regAna.cookie, 'GET', `/documentos/administrativos/${enCurso.id}`);
    const doc = (await detalle.json()).datos;
    expect(doc.flujo.version).toBe(1);
    const v1 = versiones.find((v: { version: number }) => v.version === 1);
    const etapasV1 = (await (await llamar(admin.cookie, 'GET', `/flujos/${v1.id}/etapas`)).json())
      .datos;
    expect(etapasV1).toHaveLength(2);

    const posterior = (
      await (
        await llamar(regAna.cookie, 'POST', '/documentos/administrativos', memo('Después'))
      ).json()
    ).datos;
    expect(posterior.flujo.version).toBe(2);
    expect(
      (await (await llamar(admin.cookie, 'GET', `/flujos/${nuevo.id}`)).json()).datos.etapas,
    ).toHaveLength(3);
  });

  it('CA-FLU-04: el administrador define la etapa adicional por monto (BR-16, BR-38, BR-63)', async () => {
    const r = await publicar(ids.OC, {
      etapas: [
        etapa(1, 'Revisión', ids.LEG, ids.REVISOR),
        etapa(2, 'Aprobación', ids.LEG, ids.APROBADOR),
        etapa(3, 'Aprobación de Gerencia', ids.GER, ids.APROBADOR, { esAdicional: true }),
      ],
      umbrales: [{ montoDesde: '10000', etapaOrden: 3 }],
    });
    expect(r.status).toBe(201);
    const { datos } = await r.json();
    expect(datos.umbrales).toEqual([
      expect.objectContaining({ montoDesde: '10000.00', etapaOrden: 3 }),
    ]);
    const filas = await consultar(
      base.urlApp,
      `SELECT u.monto_desde, e.es_adicional, e.orden FROM umbral_monto u JOIN etapa e ON e.id = u.etapa_id WHERE u.flujo_id = '${datos.id}'`,
    );
    expect(filas).toEqual([{ monto_desde: '10000.00', es_adicional: true, orden: 3 }]);
    expect((await eventos('flujo.configurar')).length).toBeGreaterThanOrEqual(4);

    const umbrales = await llamar(admin.cookie, 'GET', `/flujos/${datos.id}/umbrales`);
    expect((await umbrales.json()).datos).toHaveLength(1);
  });

  it('CA-FLU-04: un flujo mal armado responde 422 indicando el campo y no deja evento (BR-30, BR-38)', async () => {
    const e = (orden: number, extra = {}, areaId = ids.LEG, rolId = ids.REVISOR) =>
      etapa(orden, `E${orden}`, areaId, rolId, extra);
    const casos: [string, string, unknown, string][] = [
      [
        'etapa adicional sin umbral',
        ids.OC,
        { etapas: [e(1), e(2, { esAdicional: true })] },
        'umbrales',
      ],
      [
        'umbral sobre una etapa que no es adicional',
        ids.OC,
        { etapas: [e(1)], umbrales: [{ montoDesde: '5', etapaOrden: 1 }] },
        'umbrales.0.etapaOrden',
      ],
      [
        'umbral con monto en cero',
        ids.OC,
        {
          etapas: [e(1), e(2, { esAdicional: true })],
          umbrales: [{ montoDesde: '0', etapaOrden: 2 }],
        },
        'umbrales.0.montoDesde',
      ],
      [
        'sin ninguna etapa base',
        ids.OC,
        { etapas: [e(1, { esAdicional: true })], umbrales: [{ montoDesde: '5', etapaOrden: 1 }] },
        'etapas',
      ],
      ['orden con huecos', ids.CIRC, { etapas: [e(1), e(3)] }, 'etapas'],
      [
        'oficina inexistente',
        ids.CIRC,
        { etapas: [e(1, {}, crypto.randomUUID())] },
        'etapas.0.areaId',
      ],
      [
        'rol inexistente',
        ids.CIRC,
        { etapas: [e(1, {}, ids.LEG, crypto.randomUUID())] },
        'etapas.0.rolId',
      ],
      [
        'campo requerido inexistente',
        ids.CIRC,
        { etapas: [e(1, { camposRequeridos: ['no_existe'] })] },
        'etapas.0.camposRequeridos',
      ],
      ['sin etapas', ids.CIRC, { etapas: [] }, 'etapas'],
    ];
    for (const [nombre, tipoId, cuerpo, campoEsperado] of casos) {
      const antes = (await eventos('flujo.configurar')).length;
      const r = await publicar(tipoId, cuerpo);
      expect(r.status, nombre).toBe(422);
      expect(
        (await r.json()).error.detalles.map((d: { campo: string }) => d.campo),
        nombre,
      ).toContain(campoEsperado);
      expect(await eventos('flujo.configurar'), nombre).toHaveLength(antes);
    }
  });

  it('CA-FLU-04: un tipo administrativo no admite etapas adicionales ni umbrales (BR-38)', async () => {
    const r = await publicar(ids.CIRC, {
      etapas: [
        etapa(1, 'A', ids.LEG, ids.REVISOR),
        etapa(2, 'B', ids.GER, ids.APROBADOR, { esAdicional: true }),
      ],
      umbrales: [{ montoDesde: '10', etapaOrden: 2 }],
    });
    expect(r.status).toBe(422);
  });

  it('CA-FLU-05: un tipo sin flujo vigente no se registra y no consume correlativo (BR-02, BR-30, BR-32)', async () => {
    await consultar(
      base.urlApp,
      `INSERT INTO secuencia_documento (anio, ultimo) VALUES (2026, 150) ON CONFLICT (anio) DO UPDATE SET ultimo = 150`,
    );
    const r = await llamar(regAna.cookie, 'POST', '/documentos/administrativos', {
      ...memo('Sin flujo'),
      tipoDocumentoId: ids.SINFLUJO,
    });
    expect(r.status).toBe(409);
    expect((await r.json()).error).toMatchObject({
      regla: 'BR-30',
      mensaje: 'El tipo no tiene un flujo vigente',
    });
    const [fila] = await consultar(
      base.urlApp,
      `SELECT ultimo FROM secuencia_documento WHERE anio = 2026`,
    );
    expect(Number(fila!.ultimo)).toBe(150);
    const siguiente = await llamar(
      regAna.cookie,
      'POST',
      '/documentos/administrativos',
      memo('Con flujo'),
    );
    expect((await siguiente.json()).datos.numero).toBe('SGD-2026-000151');
  });

  it('CA-FLU-06: una etapa sin usuarios con su rol genera una advertencia que no bloquea (BR-43)', async () => {
    const r = await publicar(ids.CIRC, {
      etapas: [etapa(1, 'Revisión', ids.COM, ids.REVISOR)],
    });
    expect(r.status).toBe(201);
    const { advertencias } = await r.json();
    expect(advertencias).toEqual([
      expect.objectContaining({
        codigo: 'ETAPA_SIN_USUARIOS',
        regla: 'BR-43',
        etapaOrden: 1,
        mensaje: 'La etapa 1 no tiene usuarios activos con el rol FLU_REVISOR en COM',
      }),
    ]);
    const vigente = await llamar(
      admin.cookie,
      'GET',
      `/tipos-documento/${ids.CIRC}/flujos/vigente`,
    );
    expect((await vigente.json()).advertencias).toHaveLength(1);
  });

  it('CA-FLU-06: desactivar una oficina que usa un flujo vigente se guarda y avisa (BR-43)', async () => {
    const r = await llamar(admin.cookie, 'PATCH', `/areas/${ids.GER}`, { activo: false });
    expect(r.status).toBe(200);
    const cuerpo = await r.json();
    expect(cuerpo.datos.activo).toBe(false);
    expect(cuerpo.advertencias).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          regla: 'BR-43',
          mensaje: 'La oficina GER la usa el flujo vigente de OCFLU',
        }),
      ]),
    );
    const publicada = await publicar(ids.MEMO, dosEtapas());
    expect(publicada.status).toBe(201);
    expect((await publicada.json()).advertencias).toContainEqual(
      expect.objectContaining({ codigo: 'OFICINA_INACTIVA', etapaOrden: 2 }),
    );
    // Una oficina que ningún flujo vigente usa se desactiva sin aviso.
    const libre = await llamar(admin.cookie, 'PATCH', `/areas/${ids.MESA}`, { activo: false });
    expect((await libre.json()).advertencias).toEqual([]);
  });

  it('TEC: solo ADMINISTRACION · CONFIGURAR publica; VER consulta; un tipo o versión inexistente da 404 (BR-63)', async () => {
    expect((await publicar(ids.CIRC, dosEtapas(), soloVer)).status).toBe(403);
    expect((await publicar(ids.CIRC, dosEtapas(), regAna)).status).toBe(403);
    expect(
      (await llamar(soloVer.cookie, 'GET', `/tipos-documento/${ids.CIRC}/flujos`)).status,
    ).toBe(200);
    expect((await llamar(regAna.cookie, 'GET', `/tipos-documento/${ids.CIRC}/flujos`)).status).toBe(
      403,
    );
    expect(
      (await llamar(admin.cookie, 'GET', `/tipos-documento/${crypto.randomUUID()}/flujos`)).status,
    ).toBe(404);
    expect((await llamar(admin.cookie, 'GET', `/flujos/${crypto.randomUUID()}`)).status).toBe(404);
    expect(
      (await llamar(admin.cookie, 'GET', `/tipos-documento/${ids.SINFLUJO}/flujos/vigente`)).status,
    ).toBe(404);
    expect(
      (await llamar(admin.cookie, 'GET', `/flujos/${crypto.randomUUID()}/etapas`)).status,
    ).toBe(404);
  });

  it('TEC: dos publicaciones simultáneas del mismo tipo reciben versiones distintas (BR-31)', async () => {
    const [a, b] = await Promise.all([
      publicar(ids.CIRC, dosEtapas()),
      publicar(ids.CIRC, dosEtapas()),
    ]);
    expect([a.status, b.status]).toEqual([201, 201]);
    const versiones = [(await a.json()).datos.version, (await b.json()).datos.version].sort();
    expect(new Set(versiones).size).toBe(2);
    const vigentes = await consultar(
      base.urlApp,
      `SELECT count(*)::int AS n FROM flujo WHERE tipo_documento_id = '${ids.CIRC}' AND vigente`,
    );
    expect(vigentes[0]!.n).toBe(1);
  });
});
