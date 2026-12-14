import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearPdf } from '../pdf/crear-pdf.js';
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

let base: Awaited<ReturnType<typeof crearBaseDeWorker>>;
let api: ReturnType<typeof prepararApi>;
let admin: { id: string; cookie: string };
/** Registrador con `REGISTRO · CREAR` en ambas categorías: el rol ADMIN no registra documentos. */
let reg: { id: string; cookie: string };

beforeAll(async () => {
  base = await crearBaseDeWorker();
  api = prepararApi({ urlApp: base.urlApp });
  admin = await entrar('ADMIN');
  const rol = await (
    await llamar(admin.cookie, 'POST', '/roles', {
      codigo: 'REGISTRADOR_EXT',
      nombre: 'Registrador',
    })
  ).json();
  await llamar(admin.cookie, 'PUT', `/roles/${rol.datos.id}/permisos`, {
    permisos: ['ADMINISTRATIVO', 'VALOR'].map((categoria) => ({
      modulo: 'REGISTRO',
      accion: 'CREAR',
      categoria,
      alcanceOficina: 'TODAS',
    })),
  });
  reg = await entrar();
  await consultar(
    base.urlApp,
    `INSERT INTO usuario_rol (usuario_id, rol_id) VALUES ('${reg.id}', '${rol.datos.id}')`,
  );
});
afterAll(async () => {
  await api?.cerrar();
});

async function entrar(...roles: string[]) {
  const email = correoNuevo();
  const id = await crearCuenta(api.auth, base.urlApp, { email });
  for (const codigo of roles) {
    await consultar(
      base.urlApp,
      `INSERT INTO usuario_rol (usuario_id, rol_id) SELECT '${id}', id FROM rol WHERE codigo = '${codigo}'`,
    );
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
/** `multipart/form-data` con el PDF; los bytes se pasan tal cual. */
async function extraer(
  cookie: string,
  categoria: 'administrativos' | 'valor',
  tipoId: string,
  bytes: Uint8Array,
  nombre = 'memo-dg.pdf',
): Promise<Suelta> {
  const form = new FormData();
  form.set('tipoDocumentoId', tipoId);
  form.set('archivo', new File([Buffer.from(bytes)], nombre, { type: 'application/pdf' }));
  return api.app.request(`/api/v1/documentos/${categoria}/extraer`, {
    method: 'POST',
    headers: { Cookie: cookie, Origin: ORIGEN },
    body: form,
  });
}
const eventos = (accion: string) =>
  consultar(
    base.urlApp,
    `SELECT usuario_id, entidad_id, antes, despues FROM bitacora WHERE accion = '${accion}' ORDER BY id`,
  );
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

let n = 0;
const codigoNuevo = () =>
  `X${Date.now().toString(36).toUpperCase()}${(n++).toString(36)}`.slice(0, 20);
async function crearTipo(extra: Record<string, unknown> = {}) {
  const r = await llamar(admin.cookie, 'POST', '/tipos-documento', {
    categoria: 'ADMINISTRATIVO',
    codigo: codigoNuevo(),
    nombre: 'Tipo de prueba',
    confidencialPorDefecto: false,
    ...extra,
  });
  expect(r.status).toBe(201);
  return (await r.json()).datos as { id: string };
}
const regla = (tipoId: string, cuerpo: Record<string, unknown>) =>
  llamar(admin.cookie, 'POST', `/tipos-documento/${tipoId}/reglas-extraccion`, cuerpo);

const MEMO = crearPdf([
  'De: Dirección General',
  'Para: Legal',
  'Asunto: Revisión de contrato',
  'Descripción: Solicita revisión del contrato de arriendo',
]);

async function memoConReglas() {
  const tipo = await crearTipo();
  for (const [campo, etiqueta] of [
    ['remitente', 'De:'],
    ['destinatario', 'Para:'],
    ['asunto', 'Asunto:'],
  ])
    expect((await regla(tipo.id, { campo, metodo: 'ETIQUETA', etiqueta })).status).toBe(201);
  expect(
    (
      await regla(tipo.id, {
        campo: 'descripcion',
        metodo: 'PATRON',
        patron: 'Descripción:\\s*(.+)',
      })
    ).status,
  ).toBe(201);
  return tipo;
}

describe('reglas de extracción (BR-18, BR-25, BR-50, BR-63)', () => {
  it('CA-EXT-01: el administrador define reglas por etiqueta y por patrón y quedan en la bitácora (BR-18, BR-25, BR-63)', async () => {
    const tipo = await crearTipo();
    const a = await regla(tipo.id, { campo: 'asunto', metodo: 'ETIQUETA', etiqueta: 'Asunto:' });
    expect(a.status).toBe(201);
    const { datos } = await a.json();
    expect(datos).toMatchObject({ campo: 'asunto', activo: true, patron: null });
    await regla(tipo.id, {
      campo: 'descripcion',
      metodo: 'PATRON',
      patron: 'Descripción:\\s*(.+)',
    });

    const filas = await consultar(
      base.urlApp,
      `SELECT campo, activo FROM regla_extraccion WHERE tipo_documento_id = '${tipo.id}' ORDER BY campo`,
    );
    expect(filas).toEqual([
      { campo: 'asunto', activo: true },
      { campo: 'descripcion', activo: true },
    ]);
    const crear = (await eventos('regla_extraccion.crear')).filter(
      (e) => e.despues && (e.despues as { tipoDocumentoId: string }).tipoDocumentoId === tipo.id,
    );
    expect(crear).toHaveLength(2);
    expect(crear[0]).toMatchObject({ usuario_id: admin.id, entidad_id: datos.id });
    const lista = await (
      await llamar(admin.cookie, 'GET', `/tipos-documento/${tipo.id}/reglas-extraccion`)
    ).json();
    expect(lista.datos).toHaveLength(2);
    expect(
      (
        await llamar(
          admin.cookie,
          'GET',
          `/tipos-documento/${tipo.id}/reglas-extraccion/${datos.id}`,
        )
      ).status,
    ).toBe(200);
  });

  it.each([
    ['campo de otra categoría', { campo: 'monto', metodo: 'ETIQUETA', etiqueta: 'M:' }, 'campo'],
    ['campo desconocido', { campo: 'color', metodo: 'ETIQUETA', etiqueta: 'C:' }, 'campo'],
    ['patrón sin grupo', { campo: 'asunto', metodo: 'PATRON', patron: 'Asunto:.+' }, 'patron'],
    ['patrón inválido', { campo: 'asunto', metodo: 'PATRON', patron: 'Asunto:(' }, 'patron'],
    ['etiqueta ausente', { campo: 'asunto', metodo: 'ETIQUETA' }, 'etiqueta'],
  ])('CA-EXT-01: %s responde 422 y no crea la regla (BR-18, BR-25)', async (_t, cuerpo, campo) => {
    const tipo = await crearTipo();
    const r = await regla(tipo.id, cuerpo);
    expect(r.status).toBe(422);
    const { error } = await r.json();
    expect(error.codigo).toBe('VALIDACION');
    expect(error.detalles[0].campo).toBe(campo);
    expect(
      await consultar(
        base.urlApp,
        `SELECT 1 FROM regla_extraccion WHERE tipo_documento_id = '${tipo.id}'`,
      ),
    ).toEqual([]);
  });

  it('CA-EXT-01: un campo con regla responde 409 y la clave de un campo adicional sí se admite (BR-18, BR-25)', async () => {
    const tipo = await crearTipo();
    await llamar(admin.cookie, 'POST', `/tipos-documento/${tipo.id}/campos`, {
      clave: 'referencia',
      etiqueta: 'Referencia',
      tipoDato: 'texto',
      orden: 1,
    });
    expect(
      (await regla(tipo.id, { campo: 'referencia', metodo: 'ETIQUETA', etiqueta: 'Ref:' })).status,
    ).toBe(201);
    const repetida = await regla(tipo.id, {
      campo: 'referencia',
      metodo: 'ETIQUETA',
      etiqueta: 'Otra:',
    });
    expect(repetida.status).toBe(409);
    expect((await repetida.json()).error.codigo).toBe('RECURSO_DUPLICADO');
    const inexistente = await regla('0193a8e2-0000-7000-8000-000000000000', {
      campo: 'asunto',
      metodo: 'ETIQUETA',
      etiqueta: 'A:',
    });
    expect([403, 404]).toContain(inexistente.status);
  });

  it('CA-EXT-01: desactivar una regla no la borra y deja de aplicarse; no hay DELETE (BR-25, BR-50, BR-63)', async () => {
    const tipo = await memoConReglas();
    const lista = await (
      await llamar(admin.cookie, 'GET', `/tipos-documento/${tipo.id}/reglas-extraccion`)
    ).json();
    const asunto = lista.datos.find((r: { campo: string }) => r.campo === 'asunto');
    const ruta = `/tipos-documento/${tipo.id}/reglas-extraccion/${asunto.id}`;
    expect((await llamar(admin.cookie, 'PATCH', ruta, { activo: false })).status).toBe(200);
    expect((await llamar(admin.cookie, 'PATCH', ruta, { campo: 'otro' })).status).toBe(422);
    expect([404, 405]).toContain((await llamar(admin.cookie, 'DELETE', ruta)).status);

    const [fila] = await consultar(
      base.urlApp,
      `SELECT activo FROM regla_extraccion WHERE id = '${asunto.id}'`,
    );
    expect(fila!.activo).toBe(false);
    const soloActivas = await (
      await llamar(admin.cookie, 'GET', `/tipos-documento/${tipo.id}/reglas-extraccion`)
    ).json();
    expect(soloActivas.datos.map((r: { campo: string }) => r.campo)).not.toContain('asunto');
    const todas = await (
      await llamar(
        admin.cookie,
        'GET',
        `/tipos-documento/${tipo.id}/reglas-extraccion?activo=todos`,
      )
    ).json();
    expect(todas.datos.map((r: { campo: string }) => r.campo)).toContain('asunto');
    expect(
      (await eventos('regla_extraccion.desactivar')).some((e) => e.entidad_id === asunto.id),
    ).toBe(true);

    const r = await (await extraer(reg.cookie, 'administrativos', tipo.id, MEMO)).json();
    expect(r.datos.valores.asunto).toBeUndefined();
    expect(r.datos.valores.remitente).toBe('Dirección General');
  });

  it('CA-EXT-01: la base impide dos reglas del mismo campo y un método con datos incoherentes (BR-25)', async () => {
    const tipo = await crearTipo();
    const id = (n: number) => `0193a8e2-0000-7000-8000-0000000000${n}`;
    const insertar = (n: number, metodo: string, etiqueta: string | null, patron: string | null) =>
      consultar(
        base.urlOwner,
        `INSERT INTO regla_extraccion (id, tipo_documento_id, campo, metodo, etiqueta, patron)
         VALUES ('${id(n)}', '${tipo.id}', 'asunto', '${metodo}', ${etiqueta ? `'${etiqueta}'` : 'NULL'}, ${patron ? `'${patron}'` : 'NULL'})`,
      );
    await expect(insertar(11, 'PATRON', 'A:', null)).rejects.toMatchObject({ code: '23514' });
    await insertar(12, 'ETIQUETA', 'A:', null);
    await expect(insertar(13, 'ETIQUETA', 'B:', null)).rejects.toMatchObject({ code: '23505' });
  });
});

describe('extracción desde un PDF (BR-05, BR-06, BR-07, BR-25)', () => {
  it('CA-EXT-02: devuelve los valores propuestos, el nombre, el hash y la firma, sin registrar nada (BR-02, BR-06, BR-25)', async () => {
    const tipo = await memoConReglas();
    const antes = await consultar(base.urlApp, 'SELECT count(*)::int AS n FROM bitacora');
    const r = await extraer(reg.cookie, 'administrativos', tipo.id, MEMO);
    expect(r.status).toBe(200);
    const cuerpo = await r.json();
    const { datos } = cuerpo;
    expect(datos.valores).toEqual({
      remitente: 'Dirección General',
      destinatario: 'Legal',
      asunto: 'Revisión de contrato',
      descripcion: 'Solicita revisión del contrato de arriendo',
    });
    expect(datos.camposNoEncontrados).toEqual([]);
    expect(datos.pdfOrigen).toMatchObject({ nombre: 'memo-dg.pdf', sha256: sha(MEMO) });
    expect(datos.pdfOrigen.firma).toMatch(/^v1\.\d+\.[0-9a-f]{64}$/);
    expect(cuerpo.advertencias).toEqual([]);
    expect(datos.advertencias).toBeUndefined();
    // No se inserta nada: ni bitácora ni tablas de negocio (BR-06).
    expect(await consultar(base.urlApp, 'SELECT count(*)::int AS n FROM bitacora')).toEqual(antes);
  });

  it('CA-EXT-03: un campo sin valor en el texto queda fuera y se avisa; un tipo sin reglas no propone nada (BR-05, BR-25)', async () => {
    const tipo = await crearTipo();
    await regla(tipo.id, { campo: 'asunto', metodo: 'ETIQUETA', etiqueta: 'Asunto:' });
    await regla(tipo.id, { campo: 'remitente', metodo: 'ETIQUETA', etiqueta: 'Remitente:' });
    const r = await (await extraer(reg.cookie, 'administrativos', tipo.id, MEMO)).json();
    expect(r.datos.valores).toEqual({ asunto: 'Revisión de contrato' });
    expect(r.datos.camposNoEncontrados).toEqual(['remitente']);

    const sinReglas = await crearTipo();
    const vacio = await (await extraer(reg.cookie, 'administrativos', sinReglas.id, MEMO)).json();
    expect(vacio.datos.valores).toEqual({});
    expect(vacio.datos.pdfOrigen.sha256).toBe(sha(MEMO));
  });

  it('CA-EXT-02: en un tipo de valor normaliza el monto, resuelve el tercero y llena los campos adicionales (BR-06, BR-25)', async () => {
    const tipo = await crearTipo({ categoria: 'VALOR', claseValor: 'ORDEN_COMPRA' });
    const tercero = await (
      await llamar(admin.cookie, 'POST', '/terceros', {
        tipoIdentificacion: 'RUC',
        identificacion: `RUC-${Date.now()}`,
        razonSocial: 'Papelera Central S.A.',
      })
    ).json();
    await llamar(admin.cookie, 'POST', `/tipos-documento/${tipo.id}/campos`, {
      clave: 'centro_costo',
      etiqueta: 'Centro de costo',
      tipoDato: 'texto',
      orden: 1,
    });
    for (const [campo, etiqueta] of [
      ['monto', 'Total:'],
      ['tercero_id', 'Proveedor:'],
      ['centro_costo', 'Centro de costo:'],
      ['descripcion', 'Detalle:'],
    ])
      await regla(tipo.id, { campo, metodo: 'ETIQUETA', etiqueta });
    const pdf = crearPdf([
      'Total: B/. 1,500.00',
      `Proveedor: ${tercero.datos.identificacion}`,
      'Centro de costo: CC-10',
      'Detalle: Resmas de papel',
    ]);
    const r = await extraer(reg.cookie, 'valor', tipo.id, pdf, 'oc-papelera.pdf');
    expect(r.status).toBe(200);
    expect((await r.json()).datos.valores).toEqual({
      monto: '1500.00',
      terceroId: tercero.datos.id,
      descripcion: 'Resmas de papel',
      datosExtra: { centro_costo: 'CC-10' },
    });
    // Un tercero que no existe, y un monto con 3 decimales, no se proponen.
    const malo = await (
      await extraer(reg.cookie, 'valor', tipo.id, crearPdf(['Total: 12.345', 'Proveedor: RUC-999']))
    ).json();
    expect(malo.datos.valores).toEqual({});
    expect(malo.datos.camposNoEncontrados).toEqual(
      expect.arrayContaining(['terceroId', 'datosExtra.centro_costo', 'descripcion']),
    );
    expect(malo.datos.observaciones).toEqual([
      expect.objectContaining({ campo: 'monto', valorOriginal: '12.345' }),
    ]);
  });

  it('CA-EXT-04: un PDF escaneado sin texto responde 422 con la regla BR-06 (BR-05, BR-06)', async () => {
    const tipo = await memoConReglas();
    const r = await extraer(reg.cookie, 'administrativos', tipo.id, crearPdf([]), 'escaneado.pdf');
    expect(r.status).toBe(422);
    const { error } = await r.json();
    expect(error).toMatchObject({ codigo: 'REGLA_NEGOCIO', regla: 'BR-06' });
    expect(error.mensaje).toMatch(/texto seleccionable/);
  });

  it('CA-EXT-05: lo que no es PDF responde 415, lo demasiado grande 413 y un formulario incompleto 400 (BR-06, BR-90)', async () => {
    const tipo = await memoConReglas();
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);
    const foto = await extraer(reg.cookie, 'administrativos', tipo.id, jpg, 'foto.jpg');
    expect(foto.status).toBe(415);
    expect((await foto.json()).error.codigo).toBe('TIPO_ARCHIVO_NO_SOPORTADO');
    const falso = await extraer(
      reg.cookie,
      'administrativos',
      tipo.id,
      new TextEncoder().encode('esto no es un pdf'),
      'falso.pdf',
    );
    expect(falso.status).toBe(415);
    const roto = await extraer(
      reg.cookie,
      'administrativos',
      tipo.id,
      new TextEncoder().encode('%PDF-1.4 dañado'),
      'roto.pdf',
    );
    expect(roto.status).toBe(415);

    await llamar(admin.cookie, 'PATCH', '/parametros/pdf_max_mb', { valor: 1 });
    try {
      const grande = new Uint8Array(1024 * 1024 + 10);
      grande.set(new TextEncoder().encode('%PDF-1.4'));
      const r = await extraer(reg.cookie, 'administrativos', tipo.id, grande, 'grande.pdf');
      expect(r.status).toBe(413);
      expect((await r.json()).error.codigo).toBe('ARCHIVO_DEMASIADO_GRANDE');
    } finally {
      await llamar(admin.cookie, 'PATCH', '/parametros/pdf_max_mb', { valor: 20 });
    }
    expect((await extraer(reg.cookie, 'administrativos', tipo.id, MEMO)).status).toBe(200);

    const sinArchivo = new FormData();
    sinArchivo.set('tipoDocumentoId', tipo.id);
    const r = await api.app.request('/api/v1/documentos/administrativos/extraer', {
      method: 'POST',
      headers: { Cookie: reg.cookie, Origin: ORIGEN },
      body: sinArchivo,
    });
    expect(r.status).toBe(400);
  });

  it('CA-EXT-06: extraer exige REGISTRO · CREAR sobre el tipo y su categoría (BR-60, BR-61)', async () => {
    const tipo = await memoConReglas();
    const sinPermiso = await entrar();
    expect((await extraer(sinPermiso.cookie, 'administrativos', tipo.id, MEMO)).status).toBe(403);

    const rol = await (
      await llamar(admin.cookie, 'POST', '/roles', {
        codigo: `SOLO_VALOR_${codigoNuevo().toUpperCase()}`.slice(0, 29),
        nombre: 'Registrador de valor',
      })
    ).json();
    await llamar(admin.cookie, 'PUT', `/roles/${rol.datos.id}/permisos`, {
      permisos: [
        { modulo: 'REGISTRO', accion: 'CREAR', categoria: 'VALOR', alcanceOficina: 'TODAS' },
      ],
    });
    const registrador = await entrar();
    await consultar(
      base.urlApp,
      `INSERT INTO usuario_rol (usuario_id, rol_id) VALUES ('${registrador.id}', '${rol.datos.id}')`,
    );
    // Su permiso es de la categoría VALOR: no sirve en la ruta de los administrativos.
    expect((await extraer(registrador.cookie, 'administrativos', tipo.id, MEMO)).status).toBe(403);
    const valor = await crearTipo({ categoria: 'VALOR', claseValor: 'COBRO' });
    expect((await extraer(registrador.cookie, 'valor', valor.id, crearPdf(['hola']))).status).toBe(
      200,
    );
    // El tipo debe ser de la categoría de la ruta.
    expect((await extraer(registrador.cookie, 'valor', tipo.id, MEMO)).status).toBe(404);
  });

  it('CA-EXT-06: el tipo inactivo responde 422 con BR-23 y un tipo inexistente 404 (BR-10, BR-23)', async () => {
    const tipo = await crearTipo();
    await llamar(admin.cookie, 'PATCH', `/tipos-documento/${tipo.id}`, { activo: false });
    const r = await extraer(reg.cookie, 'administrativos', tipo.id, MEMO);
    expect(r.status).toBe(422);
    expect((await r.json()).error.regla).toBe('BR-23');
    const nada = await extraer(
      reg.cookie,
      'administrativos',
      '0193a8e2-0000-7000-8000-000000000000',
      MEMO,
    );
    expect(nada.status).toBe(404);
  });

  it('CA-EXT-07: no queda el archivo ni nada que lo contenga; no hay rutas de descarga (BR-06, BR-50)', async () => {
    const tipo = await memoConReglas();
    await extraer(reg.cookie, 'administrativos', tipo.id, MEMO);
    const bytes = await consultar(
      base.urlApp,
      `SELECT count(*)::int AS n FROM bitacora WHERE despues::text LIKE '%PDF-%' OR antes::text LIKE '%PDF-%'`,
    );
    expect(bytes).toEqual([{ n: 0 }]);
    for (const [metodo, ruta] of [
      ['GET', '/documentos/administrativos/extraer'],
      ['GET', '/documentos/administrativos/x/pdf'],
      ['GET', '/archivos/x'],
    ] as const)
      expect([404, 405]).toContain((await llamar(admin.cookie, metodo, ruta)).status);
  });
});

describe('límite de peticiones de la extracción (docs/06 §8.4)', () => {
  it('CA-EXT-09: más de 20 extracciones por minuto del mismo usuario responden 429 con Retry-After (BR-06)', async () => {
    const tipo = await memoConReglas();
    const rol = await (
      await llamar(admin.cookie, 'POST', '/roles', {
        codigo: `LIMITE_${codigoNuevo().toUpperCase()}`.slice(0, 29),
        nombre: 'Registrador con límite',
      })
    ).json();
    await llamar(admin.cookie, 'PUT', `/roles/${rol.datos.id}/permisos`, {
      permisos: [
        {
          modulo: 'REGISTRO',
          accion: 'CREAR',
          categoria: 'ADMINISTRATIVO',
          alcanceOficina: 'TODAS',
        },
      ],
    });
    const [ana, luis] = [await entrar(), await entrar()];
    for (const u of [ana, luis]) {
      await consultar(
        base.urlApp,
        `INSERT INTO usuario_rol (usuario_id, rol_id) VALUES ('${u.id}', '${rol.datos.id}')`,
      );
    }
    // Cuentan todas las peticiones del usuario, también las que fallan.
    const sinArchivo = () => {
      const form = new FormData();
      form.set('tipoDocumentoId', tipo.id);
      return api.app.request('/api/v1/documentos/administrativos/extraer', {
        method: 'POST',
        headers: { Cookie: ana.cookie, Origin: ORIGEN },
        body: form,
      });
    };
    for (let i = 0; i < 19; i++) expect((await sinArchivo()).status).toBe(400);
    expect((await extraer(ana.cookie, 'administrativos', tipo.id, MEMO)).status).toBe(200);

    const r = await extraer(ana.cookie, 'administrativos', tipo.id, MEMO);
    expect(r.status).toBe(429);
    expect((await r.json()).error.codigo).toBe('DEMASIADAS_SOLICITUDES');
    const espera = Number(r.headers.get('Retry-After'));
    expect(espera).toBeGreaterThanOrEqual(1);
    expect(espera).toBeLessThanOrEqual(60);
    // La ruta de la otra categoría comparte el límite del usuario.
    expect((await extraer(ana.cookie, 'valor', tipo.id, MEMO)).status).toBe(429);
    // Cada usuario tiene su propio límite.
    expect((await extraer(luis.cookie, 'administrativos', tipo.id, MEMO)).status).toBe(200);
  });
});
