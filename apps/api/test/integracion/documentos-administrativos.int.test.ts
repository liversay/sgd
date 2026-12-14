import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearPdf } from '../pdf/crear-pdf.js';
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
const RUTA = '/documentos/administrativos';

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
let api: ReturnType<typeof prepararApi>;
const reloj = new RelojFalso(LUNES);

type Usuario = { id: string; cookie: string };
let admin: Usuario;
let regAna: Usuario; // registradora de MESA
let regSinEditar: Usuario; // registra, pero se le revocó REGISTRO · EDITAR
let conRosa: Usuario; // MESA, con REGISTRO · EDITAR · ADMINISTRATIVO
let revLuis: Usuario; // LEG, con REGISTRO · EDITAR · todos
let consulta: Usuario; // MESA, solo SEGUIMIENTO · VER
const ids = {} as Record<
  | 'MESA'
  | 'LEG'
  | 'MEMO'
  | 'OFI'
  | 'CONF'
  | 'SINFLUJO'
  | 'OC'
  | 'rolRegistrador'
  | 'rolSoloCrear'
  | 'rolRosa'
  | 'rolConsulta'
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
  ids.rolRegistrador = await rol('RADM_REGISTRADOR', [
    ['REGISTRO', 'CREAR', null],
    ['REGISTRO', 'EDITAR', null],
    ['SEGUIMIENTO', 'VER', null],
  ]);
  ids.rolSoloCrear = await rol('RADM_SOLO_CREAR', [
    ['REGISTRO', 'CREAR', null],
    ['SEGUIMIENTO', 'VER', null],
  ]);
  ids.rolRosa = await rol('RADM_ROSA', [
    ['REGISTRO', 'EDITAR', 'ADMINISTRATIVO'],
    ['SEGUIMIENTO', 'VER', null],
  ]);
  ids.rolConsulta = await rol('RADM_CONSULTA', [['SEGUIMIENTO', 'VER', null]]);
  ids.rolRevisor = await rol('RADM_REVISOR', [
    ['REGISTRO', 'EDITAR', null],
    ['SEGUIMIENTO', 'VER', null],
  ]);

  // Las oficinas necesitan jefe: se crean dos usuarios para eso y luego se les asigna oficina.
  const jefe = async () => (await entrar()).id;
  const jefMesa = await jefe();
  const jefLeg = await jefe();
  for (const [codigo, jefeId] of [
    ['MESA', jefMesa],
    ['LEG', jefLeg],
  ] as const) {
    const [fila] = await sql(
      `INSERT INTO area (id, codigo, nombre, jefe_usuario_id) VALUES (gen_random_uuid(), '${codigo}', '${codigo}', '${jefeId}') RETURNING id`,
    );
    ids[codigo] = fila!.id as string;
    await sql(`UPDATE usuario SET area_id = '${fila!.id}' WHERE id = '${jefeId}'`);
  }

  regAna = await entrar({ rol: ids.rolRegistrador, area: ids.MESA });
  regSinEditar = await entrar({ rol: ids.rolSoloCrear, area: ids.MESA });
  conRosa = await entrar({ rol: ids.rolRosa, area: ids.MESA });
  consulta = await entrar({ rol: ids.rolConsulta, area: ids.MESA });
  revLuis = await entrar({ rol: ids.rolRevisor, area: ids.LEG });

  await sql(
    `INSERT INTO feriado (id, fecha, descripcion) VALUES
       (gen_random_uuid(), '2026-12-08', 'Feriado'),
       (gen_random_uuid(), '2026-12-25', 'Navidad'),
       (gen_random_uuid(), '2027-01-01', 'Año Nuevo')`,
  );

  ids.MEMO = await tipo('MEMO');
  await campo(ids.MEMO, 'prioridad', 'lista', true, [
    { valor: 'alta', etiqueta: 'Alta' },
    { valor: 'media', etiqueta: 'Media' },
    { valor: 'baja', etiqueta: 'Baja' },
  ]);
  for (const [campoRegla, etiqueta] of [
    ['remitente', 'De:'],
    ['destinatario', 'Para:'],
    ['asunto', 'Asunto:'],
    ['descripcion', 'Descripción:'],
  ] as const) {
    await llamar(admin.cookie, 'POST', `/tipos-documento/${ids.MEMO}/reglas-extraccion`, {
      campo: campoRegla,
      metodo: 'ETIQUETA',
      etiqueta,
    });
  }
  ids.OFI = await tipo('OFI');
  ids.CONF = await tipo('CONFRADM', { confidencialPorDefecto: true });
  ids.SINFLUJO = await tipo('SINFLUJO');
  ids.OC = await tipo('OCRADM', { categoria: 'VALOR', claseValor: 'ORDEN_COMPRA' });

  // Flujo vigente v1: «Revisión» en LEG y «Aprobación» en LEG (docs/09 §2).
  for (const t of [ids.MEMO, ids.OFI, ids.CONF]) {
    const [f] = await sql(
      `INSERT INTO flujo (id, tipo_documento_id, version, vigente) VALUES (gen_random_uuid(), '${t}', 1, true) RETURNING id`,
    );
    await sql(
      `INSERT INTO etapa (id, flujo_id, orden, nombre, area_id, rol_id) VALUES
         (gen_random_uuid(), '${f!.id}', 1, 'Revisión', '${ids.LEG}', '${ids.rolRevisor}'),
         (gen_random_uuid(), '${f!.id}', 2, 'Aprobación', '${ids.LEG}', '${ids.rolRevisor}')`,
    );
  }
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
async function extraer(cookie: string, tipoId: string, bytes: Uint8Array, nombre: string) {
  const form = new FormData();
  form.set('tipoDocumentoId', tipoId);
  form.set('archivo', new File([Buffer.from(bytes)], nombre, { type: 'application/pdf' }));
  return api.app.request(`/api/v1${RUTA}/extraer`, {
    method: 'POST',
    headers: { Cookie: cookie, Origin: ORIGEN },
    body: form,
  }) as Promise<Suelta>;
}

async function tipo(codigo: string, extra: Record<string, unknown> = {}) {
  const r = await llamar(admin.cookie, 'POST', '/tipos-documento', {
    categoria: 'ADMINISTRATIVO',
    codigo,
    nombre: codigo,
    confidencialPorDefecto: false,
    ...extra,
  });
  expect(r.status).toBe(201);
  return (await r.json()).datos.id as string;
}
async function campo(
  tipoId: string,
  clave: string,
  tipoDato: string,
  obligatorio: boolean,
  opciones?: unknown,
) {
  const r = await llamar(admin.cookie, 'POST', `/tipos-documento/${tipoId}/campos`, {
    clave,
    etiqueta: clave,
    tipoDato,
    obligatorio,
    orden: 1,
    opciones,
  });
  expect(r.status).toBe(201);
}

let n = 0;
/** Un asunto distinto en cada llamada: así un registro no avisa de duplicado a otro. */
const asuntoNuevo = () => `Asunto de prueba ${++n}`;
const memo = (extra: Record<string, unknown> = {}) => ({
  tipoDocumentoId: ids.MEMO,
  remitente: 'Dirección General',
  destinatario: 'Legal',
  asunto: asuntoNuevo(),
  descripcion: 'Solicita revisión',
  datosExtra: { prioridad: 'alta' },
  ...extra,
});
const registrar = (u: Usuario, cuerpo: Record<string, unknown>) =>
  llamar(u.cookie, 'POST', RUTA, cuerpo);
const documentoDe = async (id: string) =>
  (await consultar(base.urlApp, `SELECT * FROM documento WHERE id = '${id}'`))[0]!;
const eventos = (accion: string, documentoId?: string) =>
  consultar(
    base.urlApp,
    `SELECT usuario_id, antes, despues FROM bitacora WHERE accion = '${accion}'
     ${documentoId ? `AND documento_id = '${documentoId}'` : ''} ORDER BY id`,
  );
const ultimoCorrelativo = async (anio: number) =>
  Number(
    (await consultar(base.urlApp, `SELECT ultimo FROM secuencia_documento WHERE anio = ${anio}`))[0]
      ?.ultimo ?? 0,
  );
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
/** Deja el documento DEVUELTO a la oficina de origen, a cargo de `usuario`. */
const devolverAOrigen = (id: string, usuarioId: string) =>
  consultar(
    base.urlApp,
    `UPDATE documento SET estado = 'DEVUELTO', etapa_actual_id = NULL,
       area_actual_id = area_origen_id, responsable_usuario_id = '${usuarioId}' WHERE id = '${id}'`,
  );
const detalleDe = (u: Usuario, id: string) => llamar(u.cookie, 'GET', `${RUTA}/${id}`);

describe('registro manual (BR-01, BR-04, BR-05, BR-13, BR-32, BR-39, BR-45, BR-70)', () => {
  it('CA-RADM-01: registrar un memorando a mano inicia su trámite (BR-01, BR-04, BR-05, BR-13, BR-32, BR-39, BR-45, BR-70)', async () => {
    const r = await registrar(
      regAna,
      memo({ asunto: 'Revisión de contrato', datosExtra: { prioridad: 'alta' } }),
    );
    expect(r.status).toBe(201);
    const { datos } = await r.json();
    expect(datos).toMatchObject({
      numero: 'SGD-2026-000001',
      categoria: 'ADMINISTRATIVO',
      estado: 'EN_TRAMITE',
      pdfOrigenNombre: null,
      pdfOrigenSha256: null,
      semaforo: 'EN_TIEMPO',
      areaOrigen: { codigo: 'MESA' },
      areaActual: { codigo: 'LEG' },
      etapaActual: { orden: 1, nombre: 'Revisión' },
      flujo: { version: 1 },
      tipo: { codigo: 'MEMO' },
    });
    expect(r.headers.get('Location')).toBe(`/api/v1${RUTA}/${datos.id}`);

    const fila = await documentoDe(datos.id);
    expect(fila.numero).toBe('SGD-2026-000001');
    expect((fila.oficina_ingreso_en as Date).toISOString()).toBe('2026-12-14T14:00:00.000Z');
    // Fin del miércoles 2027-01-27 en Panamá: 30 días hábiles sin los tres feriados.
    expect((fila.oficina_vence_en as Date).toISOString()).toBe('2027-01-28T04:59:59.999Z');
    expect(fila.creado_por).toBe(regAna.id);
    expect(fila.actualizado_por).toBe(regAna.id);
    expect((fila.creado_en as Date).toISOString()).toBe(LUNES.toISOString());
    expect(fila.datos_extra).toEqual({ prioridad: 'alta' });

    const movimientos = await consultar(
      base.urlApp,
      `SELECT m.accion, m.estado_nuevo, m.usuario_id, e.orden FROM movimiento m
       JOIN etapa e ON e.id = m.etapa_id WHERE m.documento_id = '${datos.id}'`,
    );
    expect(movimientos).toEqual([
      { accion: 'REGISTRAR', estado_nuevo: 'EN_TRAMITE', usuario_id: regAna.id, orden: 1 },
    ]);
    const eventosRegistro = await eventos('documento.registrar', datos.id);
    expect(eventosRegistro).toHaveLength(1);
    expect(eventosRegistro[0]).toMatchObject({ usuario_id: regAna.id });
  });

  it('CA-RADM-02: registrar a partir de un PDF guarda su nombre y su hash, sin archivo (BR-05, BR-06, BR-32)', async () => {
    const pdf = crearPdf([
      'De: Dirección General',
      'Para: Legal',
      'Asunto: Revisión de contrato del PDF',
      'Descripción: Solicita revisión del contrato de arriendo',
    ]);
    const paso1 = await extraer(regAna.cookie, ids.MEMO, pdf, 'memo-dg.pdf');
    expect(paso1.status).toBe(200);
    const { datos } = await paso1.json();
    expect(datos.valores).toMatchObject({ asunto: 'Revisión de contrato del PDF' });

    const r = await registrar(regAna, {
      tipoDocumentoId: ids.MEMO,
      ...datos.valores,
      datosExtra: { prioridad: 'alta' },
      pdfOrigen: datos.pdfOrigen,
    });
    expect(r.status).toBe(201);
    const creado = (await r.json()).datos;
    expect(creado).toMatchObject({ estado: 'EN_TRAMITE', etapaActual: { orden: 1 } });
    const fila = await documentoDe(creado.id);
    expect(fila.pdf_origen_nombre).toBe('memo-dg.pdf');
    expect(fila.pdf_origen_sha256).toBe(sha(pdf));
    expect(Object.keys(fila).filter((c) => /archivo|bytes|contenido/.test(c))).toEqual([]);
  });

  it('CA-RADM-02: una firma del PDF que no es del servidor se rechaza y no se registra (BR-06)', async () => {
    const antes = await ultimoCorrelativo(2026);
    const r = await registrar(
      regAna,
      memo({ pdfOrigen: { nombre: 'falso.pdf', sha256: 'a'.repeat(64), firma: 'v1.mala' } }),
    );
    expect(r.status).toBe(422);
    expect((await r.json()).error.detalles[0]).toMatchObject({ campo: 'pdfOrigen' });
    expect(await ultimoCorrelativo(2026)).toBe(antes);
  });
});

describe('campos obligatorios y menú (BR-05, BR-10, BR-13, BR-18, BR-19)', () => {
  it('CA-RADM-03: sin tipo, de, para, asunto o descripción la API responde 422 indicando el campo (BR-05, BR-13)', async () => {
    for (const clave of ['tipoDocumentoId', 'remitente', 'destinatario', 'asunto', 'descripcion']) {
      const cuerpo: Record<string, unknown> = memo();
      delete cuerpo[clave];
      const r = await registrar(regAna, cuerpo);
      expect(r.status).toBe(422);
      const { error } = await r.json();
      expect(error.codigo).toBe('VALIDACION');
      expect(error.detalles.map((d: { campo: string }) => d.campo)).toContain(clave);
    }
  });

  it('CA-RADM-04: la API rechaza datos de valor y tipos de valor en el registro administrativo (BR-10, BR-13)', async () => {
    const conMonto = await registrar(regAna, memo({ monto: '100.00' }));
    expect(conMonto.status).toBe(422);
    expect((await conMonto.json()).error.detalles[0]).toMatchObject({ campo: 'monto' });
    const deValor = await registrar(regAna, memo({ tipoDocumentoId: ids.OC }));
    expect(deValor.status).toBe(422);
    expect((await deValor.json()).error.detalles[0]).toMatchObject({ campo: 'tipoDocumentoId' });
  });

  it('CA-RADM-04: el registrador elige entre los tipos administrativos activos y no ve los de valor (BR-10)', async () => {
    const r = await llamar(
      regAna.cookie,
      'GET',
      '/tipos-documento?categoria=ADMINISTRATIVO&activo=true',
    );
    expect(r.status).toBe(200);
    const codigos = (await r.json()).datos.map((t: { codigo: string }) => t.codigo);
    expect(codigos).toEqual(expect.arrayContaining(['MEMO', 'OFI']));
    expect(codigos).not.toContain('OCRADM');
    // Quien no registra ni administra tipos no recibe el catálogo.
    expect((await llamar(consulta.cookie, 'GET', '/tipos-documento')).status).toBe(403);
  });

  it('CA-RADM-04: el esquema del formulario trae los campos base y los adicionales, sin campos de valor (BR-10, BR-13, BR-18)', async () => {
    const r = await llamar(regAna.cookie, 'GET', `/tipos-documento/${ids.MEMO}/esquema-formulario`);
    expect(r.status).toBe(200);
    const { datos } = await r.json();
    expect(datos.tipo).toMatchObject({
      codigo: 'MEMO',
      categoria: 'ADMINISTRATIVO',
      tieneReglasExtraccion: true,
    });
    expect(datos.camposBase.map((c: { clave: string }) => c.clave)).toEqual([
      'remitente',
      'destinatario',
      'asunto',
      'descripcion',
    ]);
    expect(datos.camposAdicionales).toMatchObject([
      { clave: 'prioridad', obligatorio: true, tipoDato: 'lista' },
    ]);
    expect(datos.subtipos).toEqual([]);
    expect(
      (await llamar(consulta.cookie, 'GET', `/tipos-documento/${ids.MEMO}/esquema-formulario`))
        .status,
    ).toBe(403);
    expect(
      (
        await llamar(
          regAna.cookie,
          'GET',
          `/tipos-documento/${crypto.randomUUID()}/esquema-formulario`,
        )
      ).status,
    ).toBe(404);
  });

  it('CA-RADM-05: falta un campo adicional obligatorio y uno válido se guarda en datos_extra (BR-18)', async () => {
    const sin = await registrar(regAna, memo({ datosExtra: {} }));
    expect(sin.status).toBe(422);
    expect((await sin.json()).error.detalles[0]).toMatchObject({ campo: 'datosExtra.prioridad' });

    const ok = await registrar(regAna, memo({ datosExtra: { prioridad: 'media' } }));
    expect(ok.status).toBe(201);
    expect((await documentoDe((await ok.json()).datos.id)).datos_extra).toEqual({
      prioridad: 'media',
    });
  });

  it('CA-RADM-06: la prioridad responde según sus opciones: «alta» se acepta y «urgente» se rechaza (BR-18, BR-19)', async () => {
    for (const [valor, estado] of [
      ['alta', 201],
      ['urgente', 422],
    ] as const) {
      const r = await registrar(regAna, memo({ datosExtra: { prioridad: valor } }));
      expect(r.status, valor).toBe(estado);
    }
  });

  it('TEC: un tipo sin flujo vigente no se registra y responde 409 (BR-30)', async () => {
    const antes = await ultimoCorrelativo(2026);
    const r = await registrar(regAna, memo({ tipoDocumentoId: ids.SINFLUJO, datosExtra: {} }));
    expect(r.status).toBe(409);
    expect((await r.json()).error).toMatchObject({ codigo: 'TRANSICION_INVALIDA', regla: 'BR-30' });
    expect(await ultimoCorrelativo(2026)).toBe(antes);
  });
});

describe('numeración (BR-01, BR-02, BR-03, BR-90)', () => {
  it('CA-RADM-07: 20 registros en paralelo reciben números consecutivos, sin huecos ni repetidos (BR-01, BR-02)', async () => {
    const antes = await ultimoCorrelativo(2026);
    const respuestas = await Promise.all(
      Array.from({ length: 20 }, () => registrar(regAna, memo())),
    );
    expect(respuestas.map((r) => r.status)).toEqual(Array(20).fill(201));
    const numeros = (await Promise.all(respuestas.map((r) => r.json()))).map((j) => j.datos.numero);
    const esperados = Array.from(
      { length: 20 },
      (_, i) => `SGD-2026-${String(antes + i + 1).padStart(6, '0')}`,
    );
    expect([...numeros].sort()).toEqual(esperados);
    expect(await ultimoCorrelativo(2026)).toBe(antes + 20);
  });

  it('CA-RADM-09: el usuario no elige el número y un registro fallido no consume uno (BR-02, BR-03)', async () => {
    const antes = await ultimoCorrelativo(2026);
    const elegido = await registrar(regAna, memo({ numero: 'SGD-2026-999999' }));
    expect(elegido.status).toBe(201);
    expect((await elegido.json()).datos.numero).toBe(
      `SGD-2026-${String(antes + 1).padStart(6, '0')}`,
    );

    const fallido = await registrar(regAna, memo({ asunto: '' }));
    expect(fallido.status).toBe(422);
    const siguiente = await registrar(regAna, memo());
    expect((await siguiente.json()).datos.numero).toBe(
      `SGD-2026-${String(antes + 2).padStart(6, '0')}`,
    );
  });

  it('CA-RADM-10: el número no se edita, ni siquiera en un documento devuelto (BR-03)', async () => {
    const { datos } = await (await registrar(regAna, memo())).json();
    await devolverAOrigen(datos.id, regAna.id);
    const r = await llamar(regAna.cookie, 'PATCH', `${RUTA}/${datos.id}`, {
      numero: 'SGD-2026-000777',
    });
    expect(r.status).toBe(422);
    expect((await documentoDe(datos.id)).numero).toBe(datos.numero);
  });
});

describe('aviso de posible duplicado (BR-07, BR-70)', () => {
  async function registrarHaceDias(dias: number, extra: Record<string, unknown>) {
    const { datos } = await (await registrar(regAna, memo(extra))).json();
    await consultar(
      base.urlApp,
      `UPDATE documento SET creado_en = '${new Date(LUNES.getTime() - dias * DIA_MS).toISOString()}' WHERE id = '${datos.id}'`,
    );
    return datos as { id: string; numero: string };
  }

  it('CA-RADM-11: se advierte un posible duplicado sin bloquear y queda en la bitácora (BR-07, BR-70)', async () => {
    const previo = await registrarHaceDias(3, { asunto: 'Duplicado A' });
    const r = await registrar(regAna, memo({ asunto: 'Duplicado A' }));
    expect(r.status).toBe(201);
    const cuerpo = await r.json();
    expect(cuerpo.advertencias).toEqual([`Posible duplicado de ${previo.numero}`]);
    expect(cuerpo.datos.numero).not.toBe(previo.numero);
    const [evento] = await eventos('documento.registrar', cuerpo.datos.id);
    expect(evento!.despues).toMatchObject({
      advertencias: [`Posible duplicado de ${previo.numero}`],
    });

    const previa = await llamar(regAna.cookie, 'POST', `${RUTA}/verificar-duplicados`, {
      tipoDocumentoId: ids.MEMO,
      remitente: 'Dirección General',
      asunto: 'Duplicado A',
    });
    expect((await previa.json()).datos.advertencias).toHaveLength(2);
  });

  it.each([
    [8, 'MEMO', 'Dirección General', true, 'fuera de los 7 días'],
    [3, 'OFI', 'Dirección General', true, 'otro tipo'],
    [3, 'MEMO', 'Recursos Humanos', true, 'otro remitente'],
    [3, 'MEMO', 'Dirección General', false, 'otro asunto'],
  ])(
    'CA-RADM-11: hace %i días, %s de «%s», mismo asunto: %s → no avisa (%s) (BR-07)',
    async (dias, tipoCodigo, de, mismoAsunto) => {
      const asuntoPrevio = asuntoNuevo();
      await registrarHaceDias(dias, { asunto: asuntoPrevio });
      const nuevo = await registrar(
        regAna,
        memo({
          asunto: mismoAsunto ? asuntoPrevio : asuntoNuevo(),
          remitente: de,
          tipoDocumentoId: tipoCodigo === 'OFI' ? ids.OFI : ids.MEMO,
          datosExtra: tipoCodigo === 'OFI' ? {} : { prioridad: 'alta' },
        }),
      );
      expect(nuevo.status).toBe(201);
      expect((await nuevo.json()).advertencias).toEqual([]);
    },
  );

  it('CA-EXT-08: un PDF que ya originó un registro advierte por su hash, con otro nombre (BR-07, BR-70)', async () => {
    const pdf = crearPdf(['De: Dirección General', 'Para: Legal', 'Asunto: Contrato con hash']);
    const paso1 = (await (await extraer(regAna.cookie, ids.MEMO, pdf, 'memo-dg.pdf')).json()).datos;
    const original = await registrar(regAna, {
      tipoDocumentoId: ids.MEMO,
      ...paso1.valores,
      descripcion: 'Con PDF',
      datosExtra: { prioridad: 'alta' },
      pdfOrigen: paso1.pdfOrigen,
    });
    expect(original.status).toBe(201);
    const { numero } = (await original.json()).datos;
    await consultar(
      base.urlApp,
      `UPDATE documento SET creado_en = '${new Date(LUNES.getTime() - 30 * DIA_MS).toISOString()}' WHERE numero = '${numero}'`,
    );

    const otra = await extraer(regAna.cookie, ids.MEMO, pdf, 'copia.pdf');
    expect((await otra.json()).advertencias).toEqual([
      `Posible duplicado: el PDF ya originó ${numero}`,
    ]);
    const distinto = await extraer(
      regAna.cookie,
      ids.MEMO,
      crearPdf(['De: Otra', 'Para: Legal']),
      'otro.pdf',
    );
    expect((await distinto.json()).advertencias).toEqual([]);
  });
});

describe('edición y confidencialidad (BR-08, BR-12, BR-35, BR-52, BR-62, BR-70)', () => {
  async function devuelto(extra: Record<string, unknown> = {}, quien = regAna) {
    const { datos } = await (await registrar(quien, memo(extra))).json();
    await devolverAOrigen(datos.id, quien.id);
    return datos as { id: string; numero: string };
  }

  it('CA-RADM-12: editar un documento devuelto deja antes y después en la bitácora (BR-35, BR-52, BR-70)', async () => {
    const d = await devuelto({ asunto: 'Revisión de contrato X' });
    const r = await llamar(regAna.cookie, 'PATCH', `${RUTA}/${d.id}`, {
      asunto: 'Revisión de contrato de arriendo',
    });
    expect(r.status).toBe(200);
    expect((await r.json()).datos).toMatchObject({
      asunto: 'Revisión de contrato de arriendo',
      actualizadoPor: { id: regAna.id },
    });
    const [evento] = await eventos('documento.editar', d.id);
    expect(evento).toMatchObject({
      usuario_id: regAna.id,
      antes: { asunto: 'Revisión de contrato X' },
      despues: { asunto: 'Revisión de contrato de arriendo' },
    });
  });

  it.each([
    ['la registradora con REGISTRO · EDITAR', 'regAna', 200],
    ['la registradora sin REGISTRO · EDITAR', 'regSinEditar', 403],
    [
      'otra persona de MESA con REGISTRO · EDITAR · ADMINISTRATIVO, sin tenerlo a cargo',
      'conRosa',
      403,
    ],
    ['quien tiene REGISTRO · EDITAR · todos pero no lo tiene a cargo', 'revLuis', 403],
  ])('CA-RADM-12: %s → %i (BR-35, BR-52)', async (_quien, clave, esperado) => {
    const usuarios: Record<string, Usuario> = { regAna, regSinEditar, conRosa, revLuis };
    const registradora = clave === 'regSinEditar' ? regSinEditar : regAna;
    const d = await devuelto({}, registradora);
    const r = await llamar(usuarios[clave]!.cookie, 'PATCH', `${RUTA}/${d.id}`, {
      descripcion: 'Descripción corregida',
    });
    expect(r.status).toBe(esperado);
  });

  it.each([
    ['EN_TRAMITE', 'regAna'],
    ['EN_TRAMITE', 'revLuis'],
    ['FINALIZADO', 'regAna'],
  ])(
    'CA-RADM-12: en %s, %s no edita los datos y la API responde 409 (BR-52)',
    async (estado, clave) => {
      const { datos } = await (await registrar(regAna, memo())).json();
      if (estado === 'FINALIZADO') {
        await consultar(
          base.urlApp,
          `UPDATE documento SET estado = 'FINALIZADO', etapa_actual_id = NULL, area_actual_id = NULL,
           oficina_ingreso_en = NULL, oficina_vence_en = NULL, semaforo = NULL WHERE id = '${datos.id}'`,
        );
      }
      const usuario = clave === 'regAna' ? regAna : revLuis;
      const r = await llamar(usuario.cookie, 'PATCH', `${RUTA}/${datos.id}`, { asunto: 'Nuevo' });
      expect(r.status).toBe(409);
      expect((await r.json()).error).toMatchObject({
        codigo: 'TRANSICION_INVALIDA',
        regla: 'BR-52',
      });
    },
  );

  it('CA-RADM-12: no se cambia el tipo ni la categoría después del registro (BR-12)', async () => {
    const d = await devuelto();
    for (const cambio of [{ tipoDocumentoId: ids.OFI }, { categoria: 'VALOR' }]) {
      const r = await llamar(regAna.cookie, 'PATCH', `${RUTA}/${d.id}`, cambio);
      expect(r.status).toBe(422);
    }
    const fila = await documentoDe(d.id);
    expect(fila.tipo_documento_id).toBe(ids.MEMO);
    expect(fila.categoria).toBe('ADMINISTRATIVO');
  });

  it('CA-RADM-13: el tipo confidencial por defecto marca el documento y nadie puede quitarlo (BR-08, BR-62)', async () => {
    const sinMarca = await registrar(regAna, memo({ tipoDocumentoId: ids.CONF, datosExtra: {} }));
    expect((await sinMarca.json()).datos.confidencial).toBe(true);

    const antes = await ultimoCorrelativo(2026);
    const quitada = await registrar(
      regAna,
      memo({ tipoDocumentoId: ids.CONF, datosExtra: {}, confidencial: false }),
    );
    expect(quitada.status).toBe(422);
    expect((await quitada.json()).error).toMatchObject({
      regla: 'BR-08',
      mensaje: 'El tipo exige que el documento sea confidencial',
    });
    expect(await ultimoCorrelativo(2026)).toBe(antes);
  });

  it('CA-RADM-13: quien registra puede marcar un documento como confidencial y los demás no lo encuentran (BR-08, BR-62)', async () => {
    const { datos } = await (await registrar(regAna, memo({ confidencial: true }))).json();
    expect(datos.confidencial).toBe(true);
    expect((await detalleDe(regAna, datos.id)).status).toBe(200);
    expect((await detalleDe(consulta, datos.id)).status).toBe(404);
    // El administrador tiene EXPEDIENTES · VER_CONFIDENCIAL (docs/09 §2).
    expect((await detalleDe(admin, datos.id)).status).toBe(200);

    const libre = (await (await registrar(regAna, memo())).json()).datos;
    expect(libre.confidencial).toBe(false);
    expect((await detalleDe(consulta, libre.id)).status).toBe(200);
  });

  it('CA-RADM-14: quien puede editar cambia la marca y queda en la bitácora (BR-08, BR-52, BR-70)', async () => {
    const d = await devuelto();
    const r = await llamar(regAna.cookie, 'PATCH', `${RUTA}/${d.id}`, { confidencial: true });
    expect(r.status).toBe(200);
    const [evento] = await eventos('documento.editar', d.id);
    expect(evento).toMatchObject({
      antes: { confidencial: false },
      despues: { confidencial: true },
    });
  });

  it('CA-RADM-14: quien no puede editar no cambia la marca (BR-08, BR-52)', async () => {
    const d = await devuelto();
    const ajeno = await llamar(revLuis.cookie, 'PATCH', `${RUTA}/${d.id}`, { confidencial: true });
    expect(ajeno.status).toBe(403);
    const { datos } = await (await registrar(regAna, memo())).json();
    const enTramite = await llamar(regAna.cookie, 'PATCH', `${RUTA}/${datos.id}`, {
      confidencial: true,
    });
    expect(enTramite.status).toBe(409);
    expect((await documentoDe(d.id)).confidencial).toBe(false);
    expect((await documentoDe(datos.id)).confidencial).toBe(false);
  });
});

describe('reinicio anual (BR-01, BR-02, BR-90)', () => {
  afterAll(() => reloj.fijar(LUNES));

  it('CA-RADM-08: el año y el correlativo salen de la hora de Panamá (BR-01, BR-02, BR-90)', async () => {
    const ultimo2026 = await ultimoCorrelativo(2026);

    reloj.fijar(new Date('2027-01-01T04:30:00Z')); // 2026-12-31 23:30 en Panamá
    const aun2026 = (await (await registrar(regAna, memo())).json()).datos.numero;
    expect(aun2026).toBe(`SGD-2026-${String(ultimo2026 + 1).padStart(6, '0')}`);

    reloj.fijar(new Date('2027-01-01T05:00:05Z')); // 2027-01-01 00:00:05 en Panamá
    const primero = (await (await registrar(regAna, memo())).json()).datos.numero;
    const segundo = (await (await registrar(regAna, memo())).json()).datos.numero;
    expect([primero, segundo]).toEqual(['SGD-2027-000001', 'SGD-2027-000002']);
    expect(await ultimoCorrelativo(2026)).toBe(ultimo2026 + 1);
  });

  it('CA-RADM-08: los primeros registros del año, en paralelo, crean la secuencia sin errores (BR-02)', async () => {
    reloj.fijar(new Date('2028-01-04T13:00:00Z'));
    const respuestas = await Promise.all(
      Array.from({ length: 10 }, () => registrar(regAna, memo())),
    );
    expect(respuestas.map((r) => r.status)).toEqual(Array(10).fill(201));
    const numeros = (await Promise.all(respuestas.map((r) => r.json()))).map((j) => j.datos.numero);
    expect([...numeros].sort()).toEqual(
      Array.from({ length: 10 }, (_, i) => `SGD-2028-${String(i + 1).padStart(6, '0')}`),
    );
    expect(
      await consultar(base.urlApp, 'SELECT ultimo FROM secuencia_documento WHERE anio = 2028'),
    ).toEqual([{ ultimo: 10 }]);
  });
});

describe('restricciones de la base de datos (BR-02, BR-13, BR-14, BR-16, BR-32)', () => {
  let contador = 900_000;
  const insertar = (columnas: Record<string, string | null>) => {
    const fila: Record<string, string | null> = {
      id: 'gen_random_uuid()',
      numero: `'SGD-9999-${String(++contador).slice(-6)}'`,
      anio: '9999',
      correlativo: String(contador),
      categoria: `'ADMINISTRATIVO'`,
      tipo_documento_id: `'${ids.MEMO}'`,
      remitente: `'De'`,
      destinatario: `'Para'`,
      asunto: `'Asunto'`,
      descripcion: `'Descripción'`,
      area_origen_id: `'${ids.MESA}'`,
      estado: `'EN_TRAMITE'`,
      creado_por: `'${regAna.id}'`,
      actualizado_por: `'${regAna.id}'`,
      ...columnas,
    };
    const claves = Object.keys(fila);
    return `INSERT INTO documento (${claves.join(', ')}) VALUES (${claves.map((c) => fila[c] ?? 'NULL').join(', ')})`;
  };
  const total = async () =>
    Number((await consultar(base.urlApp, 'SELECT count(*)::int AS n FROM documento'))[0]!.n);

  it.each([
    ['un documento ADMINISTRATIVO sin asunto', { asunto: null }],
    ['un documento ADMINISTRATIVO con monto', { monto: '10.00' }],
    ['un documento ADMINISTRATIVO con fecha_vencimiento', { fecha_vencimiento: `'2027-01-01'` }],
    [
      'un documento VALOR con monto 0',
      { categoria: `'VALOR'`, monto: '0', remitente: null, destinatario: null, asunto: null },
    ],
    [
      'un documento VALOR sin tercero_id',
      { categoria: `'VALOR'`, monto: '10.00', remitente: null, destinatario: null, asunto: null },
    ],
    ['un documento con estado REGISTRADO', { estado: `'REGISTRADO'` }],
  ])(
    'CA-INF-02: la base rechaza insertar %s y la tabla no cambia (BR-13, BR-14, BR-16, BR-32)',
    async (_o, columnas) => {
      const antes = await total();
      await expect(consultar(base.urlApp, insertar(columnas))).rejects.toThrow();
      expect(await total()).toBe(antes);
    },
  );

  it('CA-INF-02: la base rechaza dos documentos con el mismo par (anio, correlativo) (BR-02)', async () => {
    await consultar(
      base.urlApp,
      insertar({ anio: '9998', correlativo: '1', numero: `'SGD-9998-000001'` }),
    );
    const antes = await total();
    await expect(
      consultar(
        base.urlApp,
        insertar({ anio: '9998', correlativo: '1', numero: `'SGD-9998-000002'` }),
      ),
    ).rejects.toThrow();
    expect(await total()).toBe(antes);
  });
});
