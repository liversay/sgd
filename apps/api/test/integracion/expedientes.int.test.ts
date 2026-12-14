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
const sql = (s: string) => consultar(base.urlApp, s);

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
let api: ReturnType<typeof prepararApi>;
const reloj = new RelojFalso(new Date('2026-12-01T14:00:00Z'));

type Usuario = { id: string; cookie: string };
let admin: Usuario;
const u = {} as Record<
  'regAna' | 'conRosa' | 'aprMarta' | 'soloAdm' | 'carlos' | 'audInes',
  Usuario
>;
const ids = {} as Record<string, string>;
const docs = {} as Record<string, string>;

async function documento(
  k: string,
  numero: string,
  correlativo: number,
  opciones: {
    tipo?: 'MEMO' | 'OC';
    estado?: string;
    confidencial?: boolean;
    areas: ('MESA' | 'LEG' | 'FIN')[];
    anulado?: boolean;
  },
) {
  const valor = opciones.tipo === 'OC';
  const [d] = await owner(
    `INSERT INTO documento (id, numero, anio, correlativo, categoria, tipo_documento_id, subtipo_documento_id,
       remitente, destinatario, asunto, monto, tercero_id, descripcion, confidencial, area_origen_id,
       area_actual_id, estado, creado_en, creado_por)
     VALUES (gen_random_uuid(), '${numero}', 2026, ${correlativo}, '${valor ? 'VALOR' : 'ADMINISTRATIVO'}',
       '${valor ? ids.OC : ids.MEMO}', ${valor ? `'${ids.SUB_OC}'` : 'NULL'},
       ${valor ? 'NULL' : "'Oficina A'"}, ${valor ? 'NULL' : "'Oficina B'"}, ${valor ? 'NULL' : `'Asunto ${k}'`},
       ${valor ? '500.00' : 'NULL'}, ${valor ? `'${ids.tercero}'` : 'NULL'}, 'Descripción ${k}',
       ${opciones.confidencial ? 'true' : 'false'}, '${ids.MESA}', NULL,
       '${opciones.estado ?? 'FINALIZADO'}', '2026-11-10 09:00:00-05', '${u.regAna.id}')
     RETURNING id`,
  );
  docs[k] = d!.id as string;
  let i = 0;
  for (const area of opciones.areas) {
    await owner(
      `INSERT INTO movimiento (id, documento_id, area_id, accion, estado_nuevo, usuario_id, ocurrido_en)
       VALUES (gen_random_uuid(), '${d!.id}', '${ids[area]}', '${i === 0 ? 'REGISTRAR' : 'APROBAR'}',
         'EN_TRAMITE', '${u.regAna.id}', '2026-11-1${i + 1} 09:00:00-05')`,
    );
    i++;
  }
  if (opciones.anulado) {
    await owner(
      `INSERT INTO movimiento (id, documento_id, area_id, accion, motivo_id, comentario, estado_nuevo, usuario_id, ocurrido_en)
       VALUES (gen_random_uuid(), '${d!.id}', '${ids.MESA}', 'ANULAR', '${ids.ERROR_REGISTRO}',
         'Se registró dos veces', 'ANULADO', '${u.regAna.id}', '2026-11-20 09:00:00-05')`,
    );
  }
}

beforeAll(async () => {
  base = await crearBaseDeWorker();
  api = prepararApi({ urlApp: base.urlApp, reloj });
  admin = await entrar('ADMIN');

  const rol = async (codigo: string, permisos: [string, string, string | null, string][]) => {
    const [fila] = await sql(
      `INSERT INTO rol (id, codigo, nombre) VALUES (gen_random_uuid(), '${codigo}', '${codigo}') RETURNING id`,
    );
    for (const [modulo, accion, categoria, alcance] of permisos) {
      await sql(
        `INSERT INTO permiso (id, rol_id, modulo, accion, categoria, alcance_oficina)
         VALUES (gen_random_uuid(), '${fila!.id}', '${modulo}', '${accion}',
           ${categoria ? `'${categoria}'` : 'NULL'}, '${alcance}')`,
      );
    }
    return fila!.id as string;
  };
  const exp = (acciones: string[], alcance = 'TODAS'): [string, string, null, string][] =>
    acciones.map((a) => ['EXPEDIENTES', a, null, alcance]);
  ids.rolGestor = await rol('EXP_GESTOR', [
    ...exp(['VER', 'CREAR', 'EDITAR', 'EXPORTAR']),
    ['SEGUIMIENTO', 'VER', null, 'TODAS'],
  ]);
  ids.rolLector = await rol('EXP_LECTOR', [...exp(['VER']), ['SEGUIMIENTO', 'VER', null, 'TODAS']]);
  ids.rolPropia = await rol('EXP_PROPIA', [
    ...exp(['VER'], 'PROPIA'),
    ['SEGUIMIENTO', 'VER', null, 'PROPIA'],
  ]);
  ids.rolSoloAdm = await rol('EXP_SOLO_ADM', [
    ...exp(['VER', 'CREAR', 'EDITAR']),
    ['SEGUIMIENTO', 'VER', 'ADMINISTRATIVO', 'TODAS'],
  ]);
  ids.rolAuditor = await rol('EXP_AUDITOR', [
    ...exp(['VER', 'VER_CONFIDENCIAL']),
    ['SEGUIMIENTO', 'VER', null, 'TODAS'],
  ]);

  for (const codigo of ['MESA', 'LEG', 'FIN']) {
    const [fila] = await sql(
      `INSERT INTO area (id, codigo, nombre, jefe_usuario_id)
       VALUES (gen_random_uuid(), '${codigo}', '${codigo}', '${admin.id}') RETURNING id`,
    );
    ids[codigo] = fila!.id as string;
  }
  u.regAna = await entrar({ roles: [ids.rolGestor!], area: ids.MESA });
  u.conRosa = await entrar({ roles: [ids.rolLector!], area: ids.MESA });
  u.aprMarta = await entrar({ roles: [ids.rolPropia!], area: ids.LEG });
  u.soloAdm = await entrar({ roles: [ids.rolSoloAdm!], area: ids.MESA });
  u.carlos = admin;
  u.audInes = await entrar({ roles: [ids.rolAuditor!], area: ids.MESA });

  const [m] = await sql(
    `INSERT INTO motivo (id, tipo, codigo, descripcion) VALUES (gen_random_uuid(), 'ANULACION', 'ERROR_REGISTRO', 'Registrado por error') RETURNING id`,
  );
  ids.ERROR_REGISTRO = m!.id as string;
  ids.MEMO = await tipo('EXPMEMO', 'ADMINISTRATIVO');
  ids.OC = await tipo('EXPOC', 'VALOR', 'ORDEN_COMPRA');
  const [t] = await sql(
    `INSERT INTO tercero (id, tipo_identificacion, identificacion, razon_social)
     VALUES (gen_random_uuid(), 'RUC', 'EXP-1', 'Proveedor') RETURNING id`,
  );
  ids.tercero = t!.id as string;
  const [sub] = await sql(
    `INSERT INTO subtipo_documento (id, tipo_documento_id, codigo, nombre)
     VALUES (gen_random_uuid(), '${ids.OC}', 'GEN', 'General') RETURNING id`,
  );
  ids.SUB_OC = sub!.id as string;

  await documento('D120', 'SGD-2026-000120', 120, { areas: ['MESA', 'LEG'] });
  await documento('D131', 'SGD-2026-000131', 131, { areas: ['MESA', 'LEG'] });
  await documento('D140', 'SGD-2026-000140', 140, {
    areas: ['MESA'],
    estado: 'ANULADO',
    anulado: true,
  });
  await documento('OC1', 'SGD-2026-000150', 150, { tipo: 'OC', areas: ['MESA', 'FIN'] });
  await documento('SECRETO', 'SGD-2026-000160', 160, {
    areas: ['MESA', 'LEG'],
    confidencial: true,
  });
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

const crear = (quien: Usuario, titulo = 'Contratación de limpieza 2027', extra = {}) =>
  llamar(quien.cookie, 'POST', '/expedientes', { titulo, ...extra });
const nuevo = async (titulo = 'Expediente de prueba') => {
  const r = await crear(u.regAna, titulo);
  expect(r.status).toBe(201);
  return (await r.json()).datos as { id: string; codigo: string };
};
const vincular = (quien: Usuario, expId: string, documentoId: string, relacion: string) =>
  llamar(quien.cookie, 'POST', `/expedientes/${expId}/documentos`, { documentoId, relacion });
const cambiar = (quien: Usuario, expId: string, documentoId: string, cuerpo: unknown) =>
  llamar(quien.cookie, 'PATCH', `/expedientes/${expId}/documentos/${documentoId}`, cuerpo);
const detalle = async (quien: Usuario, expId: string, query = '') => {
  const r = await llamar(quien.cookie, 'GET', `/expedientes/${expId}${query}`);
  expect(r.status).toBe(200);
  return (await r.json()).datos;
};
const filas = (expId: string, docId: string) =>
  owner(
    `SELECT relacion, activo FROM documento_expediente WHERE expediente_id = '${expId}' AND documento_id = '${docId}'`,
  );
const eventos = (accion: string, expId: string) =>
  owner(
    `SELECT usuario_id, antes, despues, documento_id FROM bitacora WHERE accion = '${accion}' AND entidad_id = '${expId}' ORDER BY id`,
  );

describe('crear expedientes (BR-60, BR-70, BR-95)', () => {
  it('CA-GEX-01: el sistema asigna el código con su propia secuencia y el usuario no lo elige (BR-60, BR-70, BR-95)', async () => {
    await owner(`INSERT INTO secuencia_expediente (anio, ultimo) VALUES (2026, 6)`);
    const [antes] = await owner(`SELECT ultimo FROM secuencia_documento WHERE anio = 2026`);
    const r = await crear(u.regAna);
    expect(r.status).toBe(201);
    const e = (await r.json()).datos;
    expect(e).toMatchObject({ codigo: 'EXP-2026-000007', activo: true });
    const [despues] = await owner(`SELECT ultimo FROM secuencia_documento WHERE anio = 2026`);
    expect(despues?.ultimo).toBe(antes?.ultimo);
    const [ev] = await eventos('expediente.crear', e.id);
    expect(ev).toMatchObject({
      usuario_id: u.regAna.id,
      despues: { codigo: 'EXP-2026-000007', titulo: 'Contratación de limpieza 2027', activo: true },
    });

    const forzado = await crear(u.regAna, 'Otro', { codigo: 'EXP-2026-999999' });
    expect((await forzado.json()).datos.codigo).toBe('EXP-2026-000008');

    for (const cuerpo of [{}, { titulo: '  ' }, { titulo: 'x'.repeat(201) }]) {
      expect((await llamar(u.regAna.cookie, 'POST', '/expedientes', cuerpo)).status).toBe(422);
    }

    // La secuencia se reinicia con el año de Panamá.
    await owner(`UPDATE secuencia_expediente SET ultimo = 310 WHERE anio = 2026`);
    reloj.fijar(new Date('2027-01-01T04:30:00Z'));
    expect((await (await crear(u.regAna)).json()).datos.codigo).toBe('EXP-2026-000311');
    reloj.fijar(new Date('2027-01-01T05:00:05Z'));
    expect((await (await crear(u.regAna)).json()).datos.codigo).toBe('EXP-2027-000001');
    reloj.fijar(new Date('2026-12-01T14:00:00Z'));
  });
});

describe('asociar y desvincular documentos (BR-50, BR-62, BR-70, BR-95)', () => {
  it('CA-GEX-02: se asocian documentos con su relación y se ven desde el documento (BR-62, BR-70, BR-95)', async () => {
    const e = await nuevo('Asociaciones');
    expect((await vincular(u.regAna, e.id, docs.D120!, 'PRINCIPAL')).status).toBe(201);
    expect((await vincular(u.regAna, e.id, docs.D131!, 'RESPUESTA')).status).toBe(201);
    expect(await filas(e.id, docs.D120!)).toEqual([{ relacion: 'PRINCIPAL', activo: true }]);
    expect(await filas(e.id, docs.D131!)).toEqual([{ relacion: 'RESPUESTA', activo: true }]);
    const ficha = (
      await (
        await llamar(u.regAna.cookie, 'GET', `/documentos/administrativos/${docs.D120}`)
      ).json()
    ).datos;
    expect(ficha.expedientes).toEqual([
      expect.objectContaining({
        codigo: e.codigo,
        relacion: 'PRINCIPAL',
        documentos: [{ id: docs.D131, numero: 'SGD-2026-000131', relacion: 'RESPUESTA' }],
      }),
    ]);
    expect(
      (await eventos('documento_expediente.vincular', e.id)).map((x) => x.documento_id),
    ).toEqual([docs.D120, docs.D131]);

    // Asociaciones inválidas.
    const otro = await nuevo('Otro expediente');
    expect((await vincular(u.regAna, e.id, docs.OC1!, 'COPIA')).status).toBe(422);
    expect((await vincular(u.regAna, e.id, docs.D120!, 'ANEXO')).status).toBe(409);
    expect(
      (await vincular(u.regAna, e.id, '0193a000-0000-7000-8000-000000009999', 'ANEXO')).status,
    ).toBe(404);
    expect((await vincular(u.regAna, e.id, 'SGD-2026-999999', 'ANEXO')).status).toBe(404);

    // Un documento puede estar en más de un expediente.
    expect((await vincular(u.regAna, otro.id, docs.D120!, 'REFERENCIA')).status).toBe(201);
    const dos = (
      await (
        await llamar(u.regAna.cookie, 'GET', `/documentos/administrativos/${docs.D120}`)
      ).json()
    ).datos;
    expect(dos.expedientes.map((x: { codigo: string }) => x.codigo).sort()).toEqual(
      [e.codigo, otro.codigo].sort(),
    );
  });

  it('CA-GEX-03: desvincular marca el vínculo inactivo y volver a vincular lo reactiva (BR-50, BR-70, BR-95)', async () => {
    const e = await nuevo('Desvincular');
    await vincular(u.regAna, e.id, docs.D131!, 'RESPUESTA');
    const [estado] = await owner(`SELECT estado FROM documento WHERE id = '${docs.D131}'`);

    const r = await cambiar(u.regAna, e.id, docs.D131!, { activo: false });
    expect(r.status).toBe(200);
    expect(await filas(e.id, docs.D131!)).toEqual([{ relacion: 'RESPUESTA', activo: false }]);
    expect((await detalle(u.regAna, e.id)).documentos).toEqual([]);
    expect((await detalle(u.regAna, e.id, '?incluirDesvinculados=true')).documentos).toHaveLength(
      1,
    );
    expect((await owner(`SELECT estado FROM documento WHERE id = '${docs.D131}'`))[0]).toEqual(
      estado,
    );
    const [des] = await eventos('documento_expediente.desactivar', e.id);
    expect(des).toMatchObject({ antes: { activo: true }, despues: { activo: false } });

    expect((await vincular(u.regAna, e.id, docs.D131!, 'ANEXO')).status).toBe(201);
    expect(await filas(e.id, docs.D131!)).toEqual([{ relacion: 'ANEXO', activo: true }]);
    const [vin] = (await eventos('documento_expediente.vincular', e.id)).slice(-1);
    expect(vin).toMatchObject({
      antes: { activo: false },
      despues: { activo: true, relacion: 'ANEXO' },
    });

    // El expediente muestra su historia en la línea de tiempo del documento.
    const tiempo = (
      await (
        await llamar(
          u.regAna.cookie,
          'GET',
          `/documentos/administrativos/${docs.D131}/linea-tiempo`,
        )
      ).json()
    ).datos as { clase: string; accion: string }[];
    expect(tiempo.filter((x) => x.clase === 'EXPEDIENTE').map((x) => x.accion)).toEqual(
      expect.arrayContaining(['documento_expediente.vincular', 'documento_expediente.desactivar']),
    );

    // No hay borrado físico.
    for (const ruta of [`/expedientes/${e.id}`, `/expedientes/${e.id}/documentos/${docs.D131}`]) {
      expect([404, 405]).toContain((await llamar(u.carlos.cookie, 'DELETE', ruta)).status);
    }
    expect(await filas(e.id, docs.D131!)).toHaveLength(1);
  });

  it('CA-GEX-04: la visibilidad del documento manda dentro del expediente (BR-62, BR-65, BR-95)', async () => {
    const e = await nuevo('Visibilidad');
    // Solo ve documentos administrativos: la OC «no existe» para ella.
    expect((await vincular(u.soloAdm, e.id, docs.OC1!, 'ANEXO')).status).toBe(404);
    expect(await filas(e.id, docs.OC1!)).toEqual([]);

    await vincular(u.regAna, e.id, docs.D120!, 'PRINCIPAL');
    await vincular(u.regAna, e.id, docs.SECRETO!, 'ANEXO');
    await vincular(u.regAna, e.id, docs.OC1!, 'REFERENCIA');
    // con.rosa no actuó sobre el confidencial: no aparece ni se cuenta.
    const rosa = await detalle(u.conRosa, e.id);
    expect(rosa.documentos.map((d: { numero: string }) => d.numero).sort()).toEqual([
      'SGD-2026-000120',
      'SGD-2026-000150',
    ]);
    expect(JSON.stringify(rosa)).not.toContain('SGD-2026-000160');
    // Quien tiene VER_CONFIDENCIAL sí lo ve.
    expect((await detalle(u.audInes, e.id)).documentos).toHaveLength(3);
    // La jefa de LEG ve el MEMO y el confidencial (que pasó por LEG y ella... no actuó): solo el MEMO.
    const marta = await detalle(u.aprMarta, e.id);
    expect(marta.documentos.map((d: { numero: string }) => d.numero)).toEqual(['SGD-2026-000120']);
    expect(marta.documentosOcultos).toBe(2);
  });

  it('CA-GEX-05: sin el permiso correspondiente no se gestiona el expediente (BR-60, BR-61, BR-95)', async () => {
    const e = await nuevo('Permisos');
    await vincular(u.regAna, e.id, docs.D120!, 'PRINCIPAL');
    expect((await crear(u.conRosa)).status).toBe(403);
    expect((await vincular(u.conRosa, e.id, docs.D131!, 'ANEXO')).status).toBe(403);
    expect((await cambiar(u.conRosa, e.id, docs.D120!, { activo: false })).status).toBe(403);
    expect(
      (await llamar(u.conRosa.cookie, 'PATCH', `/expedientes/${e.id}`, { titulo: 'x' })).status,
    ).toBe(403);
    expect(await filas(e.id, docs.D120!)).toEqual([{ relacion: 'PRINCIPAL', activo: true }]);
    expect((await llamar(u.conRosa.cookie, 'GET', `/expedientes/${e.id}`)).status).toBe(200);
  });
});

describe('consulta de expedientes (BR-39, BR-50, BR-51, BR-62)', () => {
  it('CA-EXP-01: buscar un documento muestra su expediente, el asociado con su relación y la línea de tiempo (BR-39, BR-62)', async () => {
    const e = await nuevo('Consulta completa');
    await vincular(u.regAna, e.id, docs.D120!, 'PRINCIPAL');
    await vincular(u.regAna, e.id, docs.D131!, 'RESPUESTA');
    const r = await llamar(
      u.conRosa.cookie,
      'GET',
      `/documentos/administrativos?numero=SGD-2026-000120`,
    );
    expect((await r.json()).datos.map((d: { numero: string }) => d.numero)).toEqual([
      'SGD-2026-000120',
    ]);
    const ficha = (
      await (
        await llamar(u.conRosa.cookie, 'GET', `/documentos/administrativos/${docs.D120}`)
      ).json()
    ).datos;
    expect(ficha.expedientes.find((x: { codigo: string }) => x.codigo === e.codigo)).toMatchObject({
      codigo: e.codigo,
      documentos: [{ numero: 'SGD-2026-000131', relacion: 'RESPUESTA' }],
    });
    const tiempo = (
      await (await llamar(u.conRosa.cookie, 'GET', `/expedientes/${e.id}/linea-tiempo`)).json()
    ).datos as {
      ocurridoEn: string;
      clase: string;
      documento: { numero: string };
    }[];
    expect(tiempo.some((x) => x.clase === 'MOVIMIENTO')).toBe(true);
    expect(tiempo.filter((x) => x.clase === 'EXPEDIENTE')).toHaveLength(2);
    const orden = tiempo.map((x) => x.ocurridoEn);
    expect(orden).toEqual([...orden].sort());
  });

  it('CA-EXP-04: un documento anulado sigue apareciendo con su marca, su motivo y su comentario (BR-50, BR-51)', async () => {
    const r = await llamar(
      u.conRosa.cookie,
      'GET',
      `/documentos/administrativos?numero=SGD-2026-000140`,
    );
    const [d] = (await r.json()).datos;
    expect(d.estado).toBe('ANULADO');
    const m = (
      await (
        await llamar(u.conRosa.cookie, 'GET', `/documentos/administrativos/${d.id}/movimientos`)
      ).json()
    ).datos;
    const anulacion = m.find((x: { accion: string }) => x.accion === 'ANULAR');
    expect(anulacion.comentario).toBe('Se registró dos veces');
    expect(JSON.stringify(anulacion.motivo)).toContain('Registrado por error');
  });

  it('TEC: la lista filtra, un jefe solo ve los expedientes de su oficina y la exportación deja evento', async () => {
    const a = await nuevo('Listado alfa');
    const b = await nuevo('Listado beta');
    await vincular(u.regAna, a.id, docs.D120!, 'PRINCIPAL');
    await vincular(u.regAna, b.id, docs.OC1!, 'PRINCIPAL');
    const lista = async (quien: Usuario, q: string) =>
      (await (await llamar(quien.cookie, 'GET', `/expedientes?${q}`)).json()).datos.map(
        (x: { id: string }) => x.id,
      );
    expect(await lista(u.regAna, 'q=alfa')).toEqual([a.id]);
    expect(await lista(u.regAna, `codigo=${b.codigo}`)).toEqual([b.id]);
    expect(await lista(u.regAna, 'numeroDocumento=000150')).toContain(b.id);
    expect(await lista(u.regAna, 'numeroDocumento=000150&q=beta')).toEqual([b.id]);
    // La jefa de LEG solo ve el expediente con un documento que pasó por su oficina (API-11).
    expect(await lista(u.aprMarta, 'q=Listado')).toEqual([a.id]);
    expect((await llamar(u.aprMarta.cookie, 'GET', `/expedientes/${b.id}`)).status).toBe(404);

    const p = await llamar(u.regAna.cookie, 'PATCH', `/expedientes/${a.id}`, { activo: false });
    expect(p.status).toBe(200);
    expect(await lista(u.regAna, 'q=alfa&activo=false')).toEqual([a.id]);
    expect(await lista(u.regAna, 'q=alfa&activo=true')).toEqual([]);
    expect((await eventos('expediente.desactivar', a.id))[0]).toMatchObject({
      antes: { activo: true },
      despues: { activo: false },
    });
    // Un expediente inactivo no admite documentos.
    expect((await vincular(u.regAna, a.id, docs.D131!, 'ANEXO')).status).toBe(409);
    expect(
      (
        await llamar(u.regAna.cookie, 'PATCH', `/expedientes/${a.id}`, {
          titulo: 'Listado alfa 2',
          activo: true,
        })
      ).status,
    ).toBe(200);
    expect((await llamar(u.regAna.cookie, 'PATCH', `/expedientes/${a.id}`, {})).status).toBe(422);

    expect((await llamar(u.conRosa.cookie, 'GET', '/expedientes/exportar')).status).toBe(403);
    const x = await llamar(u.regAna.cookie, 'GET', '/expedientes/exportar?q=Listado');
    expect(x.status).toBe(200);
    const bytes = new Uint8Array(await x.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const lineas = new TextDecoder().decode(bytes).trim().split('\r\n');
    expect(lineas).toHaveLength(3);
    expect(lineas[0]).toBe('"codigo","titulo","descripcion","activo","creadoEn"');
    const [ev] = await owner(
      `SELECT usuario_id, despues FROM bitacora WHERE accion = 'expediente.exportar' ORDER BY id DESC LIMIT 1`,
    );
    expect(ev).toMatchObject({
      usuario_id: u.regAna.id,
      despues: { filtros: { q: 'Listado' }, filas: 2 },
    });
  });
});
