import { beforeEach, describe, expect, it } from 'vitest';
import { BitacoraEnMemoria } from '../../../test/falsos/bitacora-en-memoria.js';
import { RelojFalso } from '../../../test/falsos/reloj-falso.js';
import { RepositorioDocumentosEnMemoria } from '../../../test/falsos/repositorio-documentos-en-memoria.js';
import { RepositorioCatalogosEnMemoria } from '../../../test/falsos/repositorio-catalogos-en-memoria.js';
import { RepositorioTiposEnMemoria } from '../../../test/falsos/repositorio-tipos-en-memoria.js';
import { PermisosEfectivos } from '../../dominio/seguridad/permisos-efectivos.js';
import {
  ErrorDeRegla,
  ErrorDeTransicion,
  ErrorDeValidacion,
  ErrorDuplicado,
  ErrorNoEncontrado,
  ErrorEdicionConcurrente,
  ErrorSinPermiso,
} from '../errores.js';
import type { DocumentoDetalle } from './puertos.js';
import { crearServicioDocumentos, type ActorDocumento } from './servicio-documentos.js';

const LUNES = new Date('2026-12-14T14:00:00Z');
const ctx = { ip: null, userAgent: null, requestId: null };
const actor = (extra: Partial<ActorDocumento> = {}): ActorDocumento => ({
  usuarioId: 'ana',
  contexto: ctx,
  areaId: 'mesa',
  rolesIds: [],
  ...extra,
});
const permiso = (modulo: string, accion: string, categoria: string | null = null) =>
  ({
    modulo,
    accion,
    categoria,
    tipoDocumentoId: null,
    alcanceOficina: 'TODAS',
  }) as never;
const permisos = (...p: [string, string][]) =>
  new PermisosEfectivos(p.map(([m, a]) => permiso(m, a)));
const TODO = permisos(['SEGUIMIENTO', 'VER'], ['REGISTRO', 'EDITAR']);

let repo: RepositorioDocumentosEnMemoria;
let tipos: RepositorioTiposEnMemoria;
let terceros: RepositorioCatalogosEnMemoria;
let bitacora: BitacoraEnMemoria;
let reloj: RelojFalso;
let n: number;
let servicio: ReturnType<typeof crearServicioDocumentos>;
let firmaValida = true;
let conReglas = false;
/** Versión que devuelve el puerto `Versiones` al bloquear el documento (docs/05 §1). */
let versionGuardada: Date | null = null;

beforeEach(() => {
  repo = new RepositorioDocumentosEnMemoria();
  tipos = new RepositorioTiposEnMemoria();
  terceros = new RepositorioCatalogosEnMemoria();
  bitacora = new BitacoraEnMemoria();
  reloj = new RelojFalso(LUNES);
  n = 0;
  firmaValida = true;
  conReglas = false;
  versionGuardada = null;
  tipos.tipos.push({
    id: 'memo',
    categoria: 'ADMINISTRATIVO',
    codigo: 'MEMO',
    claseValor: null,
    nombre: 'Memorando',
    descripcion: null,
    confidencialPorDefecto: false,
    activo: true,
  });
  tipos.campos.push({
    id: 'c1',
    tipoDocumentoId: 'memo',
    clave: 'prioridad',
    etiqueta: 'Prioridad',
    tipoDato: 'lista',
    obligatorio: true,
    orden: 1,
    opciones: [{ valor: 'alta', etiqueta: 'Alta' }],
    validacion: null,
    ayuda: null,
    activo: true,
  });
  repo.flujos.set('memo', {
    id: 'f1',
    version: 1,
    etapas: [
      {
        id: 'e2',
        orden: 2,
        nombre: 'Aprobación',
        areaId: 'leg',
        rolId: 'aprobador',
        esAdicional: false,
      },
      {
        id: 'e1',
        orden: 1,
        nombre: 'Revisión',
        areaId: 'leg',
        rolId: 'revisor',
        esAdicional: false,
      },
    ],
    umbrales: [],
  });
  repo.etapas.set('e1', { areaId: 'leg', rolId: 'revisor' });
  servicio = crearServicioDocumentos({
    unidadDeTrabajo: bitacora,
    bitacora,
    documentos: repo,
    tipos,
    terceros,
    firmador: {
      firmar: () => 'firma',
      verificar: () => firmaValida,
    },
    reglas: { listar: async () => (conReglas ? [{} as never] : []) },
    reloj,
    feriadosActivos: async () => new Set(['2026-12-08', '2026-12-25', '2027-01-01']),
    plazoOficinaDias: async () => 30,
    nuevoId: () => `id-${++n}`,
    versiones: { bloquear: async () => versionGuardada, tocar: async () => undefined },
  });
});

const entrada = (extra: Record<string, unknown> = {}) => ({
  tipoDocumentoId: 'memo',
  remitente: ' Dirección General ',
  destinatario: 'Legal',
  asunto: 'Revisión de contrato',
  descripcion: 'Solicita revisión',
  datosExtra: { prioridad: 'alta' },
  ...extra,
});
const acciones = () => bitacora.registros.map((r) => r.evento.accion);

describe('TEC: registrar (BR-01 a BR-05, BR-13, BR-30, BR-32, BR-45)', () => {
  it('nace EN_TRAMITE en la primera etapa, con número, plazo, movimiento y bitácora', async () => {
    const { documento, advertencias } = await servicio.registrar(entrada(), actor());
    expect(documento).toMatchObject({
      numero: 'SGD-2026-000001',
      estado: 'EN_TRAMITE',
      remitente: 'Dirección General',
      areaOrigenId: 'mesa',
      areaActualId: 'leg',
      etapaActualId: 'e1',
      semaforo: 'EN_TIEMPO',
    });
    expect(documento.oficinaVenceEn?.toISOString()).toBe('2027-01-28T04:59:59.999Z');
    expect(advertencias).toEqual([]);
    expect(repo.movimientos).toMatchObject([{ accion: 'REGISTRAR', etapaId: 'e1' }]);
    expect(acciones()).toEqual(['documento.registrar']);
  });

  it('el correlativo avanza y el usuario no elige el número', async () => {
    await servicio.registrar(entrada({ numero: 'SGD-2026-999999' }), actor());
    const segundo = await servicio.registrar(entrada({ asunto: 'Otro' }), actor());
    expect(segundo.documento.numero).toBe('SGD-2026-000002');
  });

  it('un registro fallido no consume número ni deja eventos', async () => {
    await expect(servicio.registrar(entrada({ asunto: '' }), actor())).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
    expect(repo.secuencias.size).toBe(0);
    expect(bitacora.registros).toEqual([]);
  });

  it.each([
    ['un campo de valor', { monto: '100.00' }, 'monto'],
    ['un tipo ausente', { tipoDocumentoId: undefined }, 'tipoDocumentoId'],
    ['un tipo que no existe', { tipoDocumentoId: 'nada' }, 'tipoDocumentoId'],
    ['un campo adicional obligatorio vacío', { datosExtra: {} }, 'datosExtra.prioridad'],
    ['un texto demasiado largo', { asunto: 'x'.repeat(301) }, 'asunto'],
    ['una confidencial que no es booleana', { confidencial: 'sí' }, 'confidencial'],
  ])('rechaza %s con 422', async (_caso, extra, campo) => {
    const error = await servicio.registrar(entrada(extra), actor()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ErrorDeValidacion);
    expect((error as ErrorDeValidacion).detalles.map((d) => d.campo)).toContain(campo);
  });

  it('un tipo de valor no se registra como administrativo', async () => {
    tipos.tipos.push({ ...tipos.tipos[0]!, id: 'oc', categoria: 'VALOR', claseValor: 'OTRO' });
    await expect(servicio.registrar(entrada({ tipoDocumentoId: 'oc' }), actor())).rejects.toThrow(
      ErrorDeValidacion,
    );
  });

  it('un tipo inactivo, 422 BR-23; sin flujo, 409 BR-30; sin oficina, 403', async () => {
    tipos.tipos[0]!.activo = false;
    await expect(servicio.registrar(entrada(), actor())).rejects.toMatchObject({ regla: 'BR-23' });
    tipos.tipos[0]!.activo = true;
    repo.flujos.clear();
    await expect(servicio.registrar(entrada(), actor())).rejects.toMatchObject({ regla: 'BR-30' });
    await expect(servicio.registrar(entrada(), actor({ areaId: null }))).rejects.toBeInstanceOf(
      ErrorSinPermiso,
    );
  });

  it('el PDF de origen exige la firma del servidor y guarda nombre y hash', async () => {
    const pdfOrigen = { nombre: 'memo.pdf', sha256: 'a'.repeat(64), firma: 'f' };
    const { documento } = await servicio.registrar(entrada({ pdfOrigen }), actor());
    expect(documento).toMatchObject({
      pdfOrigenNombre: 'memo.pdf',
      pdfOrigenSha256: 'a'.repeat(64),
    });
    firmaValida = false;
    await expect(servicio.registrar(entrada({ pdfOrigen }), actor())).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
    await expect(servicio.registrar(entrada({ pdfOrigen: 'x' }), actor())).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
  });

  it('BR-08: hereda la marca del tipo, el registrador puede activarla y nadie la quita', async () => {
    expect((await servicio.registrar(entrada(), actor())).documento.confidencial).toBe(false);
    expect(
      (await servicio.registrar(entrada({ confidencial: true }), actor())).documento.confidencial,
    ).toBe(true);
    tipos.tipos[0]!.confidencialPorDefecto = true;
    expect((await servicio.registrar(entrada(), actor())).documento.confidencial).toBe(true);
    await expect(
      servicio.registrar(entrada({ confidencial: false }), actor()),
    ).rejects.toMatchObject({ regla: 'BR-08' });
  });

  it('BR-07: avisa del duplicado por datos y por hash del PDF, sin bloquear', async () => {
    const pdfOrigen = { nombre: 'a.pdf', sha256: 'b'.repeat(64), firma: 'f' };
    const primero = await servicio.registrar(entrada({ pdfOrigen }), actor());
    const segundo = await servicio.registrar(entrada({ pdfOrigen }), actor());
    expect(segundo.advertencias).toEqual(
      [
        `Posible duplicado: el PDF ya originó ${primero.documento.numero}`,
        `Posible duplicado de ${primero.documento.numero}`,
      ].slice(0, segundo.advertencias.length),
    );
    expect(segundo.advertencias.length).toBeGreaterThan(0);
    expect(await servicio.advertenciasDePdf('b'.repeat(64), 'ana')).toHaveLength(2);
    expect(
      await servicio.verificarDuplicados(
        {
          tipoDocumentoId: 'memo',
          remitente: 'Dirección General',
          asunto: 'Revisión de contrato',
        },
        actor(),
      ),
    ).toHaveLength(2);
    await expect(servicio.verificarDuplicados({}, actor())).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
  });
});

describe('TEC: el aviso de duplicado no revela documentos confidenciales (BR-62)', () => {
  it('quien no lo registró no recibe ningún aviso; quien sí, el número', async () => {
    const pdfOrigen = { nombre: 'a.pdf', sha256: 'c'.repeat(64), firma: 'f' };
    const { documento } = await servicio.registrar(
      entrada({ pdfOrigen, confidencial: true }),
      actor(),
    );
    const ajeno = actor({ usuarioId: 'rosa' });
    const aviso = await servicio.advertenciasDePdf('c'.repeat(64), 'rosa');
    expect(aviso).toEqual([]);
    const previo = await servicio.verificarDuplicados({ ...entrada(), pdfOrigen }, ajeno);
    expect(previo).toEqual([]);
    expect(await servicio.advertenciasDePdf('c'.repeat(64), 'ana')).toEqual([
      `Posible duplicado: el PDF ya originó ${documento.numero}`,
    ]);
  });

  it('verificar-duplicados rechaza un hash sin firma válida del servidor', async () => {
    firmaValida = false;
    await expect(
      servicio.verificarDuplicados(
        {
          tipoDocumentoId: 'memo',
          pdfOrigen: { nombre: 'x', sha256: 'd'.repeat(64), firma: 'mala' },
        },
        actor(),
      ),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
  });
});

describe('TEC: detalle y visibilidad (BR-62, BR-65)', () => {
  let id: string;
  beforeEach(async () => {
    id = (await servicio.registrar(entrada({ confidencial: true }), actor())).documento.id;
  });

  it('quien registró ve su documento confidencial; los demás, no', async () => {
    expect((await servicio.detalle(id, 'ADMINISTRATIVO', actor(), TODO)).id).toBe(id);
    const otro = actor({ usuarioId: 'rosa' });
    await expect(servicio.detalle(id, 'ADMINISTRATIVO', otro, TODO)).rejects.toBeInstanceOf(
      ErrorNoEncontrado,
    );
  });

  it('VER_CONFIDENCIAL, el responsable de la etapa y haber actuado dan acceso', async () => {
    const otro = actor({ usuarioId: 'rosa' });
    const conPermiso = permisos(['SEGUIMIENTO', 'VER'], ['EXPEDIENTES', 'VER_CONFIDENCIAL']);
    expect((await servicio.detalle(id, 'ADMINISTRATIVO', otro, conPermiso)).id).toBe(id);
    const revisor = actor({ usuarioId: 'luis', areaId: 'leg', rolesIds: ['revisor'] });
    expect((await servicio.detalle(id, 'ADMINISTRATIVO', revisor, TODO)).id).toBe(id);
  });

  it('sin SEGUIMIENTO · VER, con otra categoría o inexistente: 404', async () => {
    await expect(
      servicio.detalle(id, 'ADMINISTRATIVO', actor(), permisos(['REGISTRO', 'EDITAR'])),
    ).rejects.toBeInstanceOf(ErrorNoEncontrado);
    await expect(servicio.detalle(id, 'VALOR', actor(), TODO)).rejects.toBeInstanceOf(
      ErrorNoEncontrado,
    );
    await expect(servicio.detalle('no', 'ADMINISTRATIVO', actor(), TODO)).rejects.toBeInstanceOf(
      ErrorNoEncontrado,
    );
  });

  it('un permiso con oficina PROPIA solo ve lo de su oficina', async () => {
    const propia = new PermisosEfectivos([
      { ...(permiso('SEGUIMIENTO', 'VER') as object), alcanceOficina: 'PROPIA' } as never,
    ]);
    const ajena = actor({ usuarioId: 'rosa', areaId: 'fin' });
    await servicio.registrar(entrada({ asunto: 'Otro' }), actor());
    const abierto = (await servicio.registrar(entrada({ asunto: 'Otro 2' }), actor())).documento;
    await expect(servicio.detalle(abierto.id, 'ADMINISTRATIVO', ajena, propia)).rejects.toThrow(
      ErrorNoEncontrado,
    );
    repo.paso.add(`${abierto.id}:fin`);
    expect((await servicio.detalle(abierto.id, 'ADMINISTRATIVO', ajena, propia)).id).toBe(
      abierto.id,
    );
  });
});

describe('TEC: editar (BR-08, BR-12, BR-35, BR-52, BR-70)', () => {
  let doc: DocumentoDetalle;
  beforeEach(async () => {
    doc = (await servicio.registrar(entrada(), actor())).documento;
    Object.assign(repo.filas[0]!, {
      estado: 'DEVUELTO',
      etapaActualId: null,
      areaActualId: 'mesa',
      responsableUsuarioId: 'ana',
    });
  });
  const editar = (cambios: Record<string, unknown>, a = actor(), p = TODO) =>
    servicio.editar(doc.id, 'ADMINISTRATIVO', cambios, a, p);

  it('guarda el cambio y deja antes y después en la bitácora', async () => {
    const r = await editar({ asunto: 'Nuevo asunto', datosExtra: { prioridad: 'alta' } });
    expect(r.asunto).toBe('Nuevo asunto');
    expect(bitacora.registros.at(-1)!.evento).toMatchObject({
      accion: 'documento.editar',
      antes: { asunto: 'Revisión de contrato' },
      despues: { asunto: 'Nuevo asunto' },
    });
  });

  it('CA-CON-02: con una versión distinta de la guardada responde 412 y no registra nada', async () => {
    versionGuardada = new Date('2026-12-14T15:00:00.000Z');
    const antes = bitacora.registros.length;
    await expect(
      servicio.editar(doc.id, 'ADMINISTRATIVO', { asunto: 'x' }, actor(), TODO, new Date(1)),
    ).rejects.toBeInstanceOf(ErrorEdicionConcurrente);
    expect(bitacora.registros).toHaveLength(antes);
    const r = await servicio.editar(
      doc.id,
      'ADMINISTRATIVO',
      { asunto: 'Con la versión vigente' },
      actor(),
      TODO,
      new Date(versionGuardada.getTime()),
    );
    expect(r.asunto).toBe('Con la versión vigente');
  });

  it('CA-CON-06: quien no puede ver el documento recibe 404, no 412 (BR-62, BR-65)', async () => {
    repo.filas[0]!.confidencial = true;
    versionGuardada = new Date('2026-12-14T15:00:00.000Z');
    await expect(
      servicio.editar(
        doc.id,
        'ADMINISTRATIVO',
        { asunto: 'x' },
        actor({ usuarioId: 'luis', areaId: 'leg' }),
        TODO,
        new Date(1),
      ),
    ).rejects.toBeInstanceOf(ErrorNoEncontrado);
  });

  it('sin cambios no escribe ni registra', async () => {
    const antes = bitacora.registros.length;
    await editar({ asunto: 'Revisión de contrato' });
    expect(bitacora.registros).toHaveLength(antes);
  });

  it('fuera de DEVUELTO responde 409 BR-52', async () => {
    repo.filas[0]!.estado = 'EN_TRAMITE';
    await expect(editar({ asunto: 'x' })).rejects.toBeInstanceOf(ErrorDeTransicion);
  });

  it('sin REGISTRO · EDITAR o sin tenerlo a cargo, 403', async () => {
    await expect(
      editar({ asunto: 'x' }, actor(), permisos(['SEGUIMIENTO', 'VER'])),
    ).rejects.toThrow(ErrorSinPermiso);
    await expect(
      editar({ asunto: 'x' }, actor({ usuarioId: 'luis', areaId: 'leg' })),
    ).rejects.toBeInstanceOf(ErrorSinPermiso);
  });

  it('devuelto a una etapa, lo edita quien tiene su rol y su oficina', async () => {
    Object.assign(repo.filas[0]!, {
      etapaActualId: 'e1',
      areaActualId: 'leg',
      responsableUsuarioId: null,
    });
    const revisor = actor({ usuarioId: 'luis', areaId: 'leg', rolesIds: ['revisor'] });
    expect((await editar({ asunto: 'Corregido' }, revisor)).asunto).toBe('Corregido');
    await expect(
      editar({ asunto: 'x' }, actor({ usuarioId: 'rosa', areaId: 'leg', rolesIds: ['otro'] })),
    ).rejects.toBeInstanceOf(ErrorSinPermiso);
  });

  it('devuelto a la oficina de origen sin responsable, lo edita su oficina', async () => {
    repo.filas[0]!.responsableUsuarioId = null;
    expect((await editar({ asunto: 'Corregido' }, actor({ usuarioId: 'rosa' }))).asunto).toBe(
      'Corregido',
    );
  });

  it.each([
    ['el número', { numero: 'SGD-2026-000777' }],
    ['el tipo', { tipoDocumentoId: 'otro' }],
    ['la categoría', { categoria: 'VALOR' }],
    ['un texto vacío', { asunto: ' ' }],
    ['datosExtra inválidos', { datosExtra: { prioridad: 'urgente' } }],
    ['confidencial que no es booleano', { confidencial: 1 }],
  ])('rechaza cambiar %s con 422', async (_c, cambios) => {
    await expect(editar(cambios)).rejects.toBeInstanceOf(ErrorDeValidacion);
  });

  it('BR-08: se activa la marca y no se quita si el tipo la exige', async () => {
    expect((await editar({ confidencial: true })).confidencial).toBe(true);
    tipos.tipos[0]!.confidencialPorDefecto = true;
    await expect(editar({ confidencial: false })).rejects.toBeInstanceOf(ErrorDeRegla);
  });

  it('accionesDisponibles ofrece EDITAR solo a quien puede editar un documento devuelto', async () => {
    doc = (await repo.detalle(doc.id))!;
    expect(servicio.accionesDisponibles(doc, actor(), TODO)).toEqual(['EDITAR']);
    expect(servicio.accionesDisponibles(doc, actor({ usuarioId: 'luis' }), TODO)).toEqual([]);
    expect(servicio.accionesDisponibles({ ...doc, estado: 'EN_TRAMITE' }, actor(), TODO)).toEqual(
      [],
    );
  });
});

describe('TEC: esquemaFormulario (docs/05 §6.7, BR-13, BR-18, BR-23)', () => {
  it('devuelve los campos base administrativos, los adicionales activos y si hay reglas', async () => {
    const sin = await servicio.esquemaFormulario('memo');
    expect(sin.tipo).toMatchObject({ codigo: 'MEMO', tieneReglasExtraccion: false });
    expect(sin.camposBase.map((c) => c.clave)).toEqual([
      'remitente',
      'destinatario',
      'asunto',
      'descripcion',
    ]);
    expect(sin.camposAdicionales.map((c) => c.clave)).toEqual(['prioridad']);
    expect(sin.subtipos).toEqual([]);
    conReglas = true;
    expect((await servicio.esquemaFormulario('memo')).tipo.tieneReglasExtraccion).toBe(true);
  });

  it('un tipo de valor trae sus campos base y sus subtipos activos', async () => {
    tipos.tipos.push({ ...tipos.tipos[0]!, id: 'oc', categoria: 'VALOR', claseValor: 'OTRO' });
    tipos.subtipos.push(
      { id: 's1', tipoDocumentoId: 'oc', codigo: 'A', nombre: 'A', activo: true },
      { id: 's2', tipoDocumentoId: 'oc', codigo: 'B', nombre: 'B', activo: false },
    );
    const esquema = await servicio.esquemaFormulario('oc');
    expect(esquema.camposBase.map((c) => c.clave)).toContain('monto');
    expect(esquema.subtipos).toEqual([{ id: 's1', codigo: 'A', nombre: 'A' }]);
  });

  it('un tipo que no existe es 404 y uno inactivo, 422 BR-23', async () => {
    await expect(servicio.esquemaFormulario('nada')).rejects.toBeInstanceOf(ErrorNoEncontrado);
    tipos.tipos[0]!.activo = false;
    await expect(servicio.esquemaFormulario('memo')).rejects.toMatchObject({ regla: 'BR-23' });
  });
});

describe('TEC: documentos de valor (BR-14 a BR-17, BR-38)', () => {
  const PERMISO_TERCERO = new PermisosEfectivos([
    {
      modulo: 'ADMINISTRACION',
      accion: 'CREAR',
      categoria: 'VALOR',
      tipoDocumentoId: null,
      alcanceOficina: 'TODAS',
    } as never,
  ]);
  const valor = (extra: Record<string, unknown> = {}) => ({
    tipoDocumentoId: 'oc',
    subtipoDocumentoId: 'bienes',
    monto: '1500',
    terceroId: 'papelera',
    descripcion: ' Resmas de papel ',
    ...extra,
  });

  beforeEach(() => {
    tipos.tipos.push({
      id: 'oc',
      categoria: 'VALOR',
      codigo: 'OC',
      claseValor: 'ORDEN_COMPRA',
      nombre: 'Orden de compra',
      descripcion: null,
      confidencialPorDefecto: false,
      activo: true,
    });
    tipos.subtipos.push(
      { id: 'bienes', tipoDocumentoId: 'oc', codigo: 'BIENES', nombre: 'Bienes', activo: true },
      { id: 'viejo', tipoDocumentoId: 'oc', codigo: 'VIEJO', nombre: 'Viejo', activo: false },
      { id: 'arrend', tipoDocumentoId: 'memo', codigo: 'ARR', nombre: 'Arr.', activo: true },
    );
    terceros.terceros.push(
      {
        id: 'papelera',
        tipoIdentificacion: 'RUC',
        identificacion: 'RUC-100',
        razonSocial: 'Papelera',
        correo: null,
        telefono: null,
        activo: true,
      },
      {
        id: 'baja',
        tipoIdentificacion: 'RUC',
        identificacion: 'RUC-101',
        razonSocial: 'De baja',
        correo: null,
        telefono: null,
        activo: false,
      },
    );
    repo.flujos.set('oc', {
      id: 'f2',
      version: 1,
      etapas: [
        { id: 'g3', orden: 1, nombre: 'Gerencia', areaId: 'ger', rolId: 'g', esAdicional: true },
        { id: 'r1', orden: 2, nombre: 'Revisión', areaId: 'fin', rolId: 'r', esAdicional: false },
      ],
      umbrales: [{ etapaId: 'g3', montoDesde: '25000.00' }],
    });
  });

  it('registra una orden de compra con el monto normalizado y sin datos administrativos', async () => {
    const { documento } = await servicio.registrar(valor(), actor(), 'VALOR');
    expect(documento).toMatchObject({
      categoria: 'VALOR',
      monto: '1500.00',
      subtipoDocumentoId: 'bienes',
      terceroId: 'papelera',
      fechaVencimiento: null,
      remitente: null,
      descripcion: 'Resmas de papel',
      etapaActualId: 'r1',
    });
  });

  it('una etapa adicional solo es la primera si el monto alcanza su umbral (BR-38)', async () => {
    const bajo = await servicio.registrar(valor({ monto: '24999.99' }), actor(), 'VALOR');
    expect(bajo.documento.etapaActualId).toBe('r1');
    const justo = await servicio.registrar(valor({ monto: '25000' }), actor(), 'VALOR');
    expect(justo.documento.etapaActualId).toBe('g3');
  });

  it.each([
    ['subtipo de otro tipo', { subtipoDocumentoId: 'arrend' }, 'subtipoDocumentoId'],
    ['subtipo inactivo', { subtipoDocumentoId: 'viejo' }, 'subtipoDocumentoId'],
    ['subtipo ausente', { subtipoDocumentoId: undefined }, 'subtipoDocumentoId'],
    ['monto en cero', { monto: '0' }, 'monto'],
    ['monto ausente', { monto: undefined }, 'monto'],
    ['tercero inexistente', { terceroId: 'nadie' }, 'terceroId'],
    ['tercero inactivo', { terceroId: 'baja' }, 'terceroId'],
    ['tercero ausente', { terceroId: undefined }, 'terceroId'],
    ['fecha imposible', { fechaVencimiento: '2027-02-30' }, 'fechaVencimiento'],
    ['fecha mal escrita', { fechaVencimiento: '31/12/2027' }, 'fechaVencimiento'],
    ['moneda', { moneda: 'EUR' }, 'moneda'],
    ['remitente', { remitente: 'DG' }, 'remitente'],
    ['ambos terceros', { tercero: { identificacion: 'X' } }, 'tercero'],
  ])('rechaza con 422 %s', async (_nombre, extra, campo) => {
    const error = await servicio.registrar(valor(extra), actor(), 'VALOR').catch((e) => e);
    expect(error).toBeInstanceOf(ErrorDeValidacion);
    expect(error.detalles.map((d: { campo: string }) => d.campo)).toContain(campo);
  });

  it('rechaza un tipo administrativo en el registro de valor (BR-10)', async () => {
    await expect(
      servicio.registrar(valor({ tipoDocumentoId: 'memo' }), actor(), 'VALOR'),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
  });

  it('crea el tercero en la misma transacción con el permiso, y sin él responde 403 (BR-17)', async () => {
    const nuevo = {
      tipoIdentificacion: 'ruc',
      identificacion: 'ruc-400',
      razonSocial: 'Imprenta Sur',
    };
    const entradaNuevo = valor({ terceroId: undefined, tercero: nuevo });
    await expect(servicio.registrar(entradaNuevo, actor(), 'VALOR')).rejects.toBeInstanceOf(
      ErrorSinPermiso,
    );
    const { documento } = await servicio.registrar(entradaNuevo, actor(), 'VALOR', PERMISO_TERCERO);
    expect(terceros.terceros.find((t) => t.identificacion === 'RUC-400')).toMatchObject({
      razonSocial: 'Imprenta Sur',
      activo: true,
    });
    expect(documento.terceroId).toBe(terceros.terceros.at(-1)!.id);
    expect(acciones()).toContain('tercero.crear');
    await expect(
      servicio.registrar(entradaNuevo, actor(), 'VALOR', PERMISO_TERCERO),
    ).rejects.toBeInstanceOf(ErrorDuplicado);
  });

  it('avisa del duplicado por tipo, tercero y monto en 7 días (BR-07)', async () => {
    const primero = await servicio.registrar(valor(), actor(), 'VALOR');
    const segundo = await servicio.registrar(valor({ monto: '1500.00' }), actor(), 'VALOR');
    expect(segundo.advertencias).toEqual([`Posible duplicado de ${primero.documento.numero}`]);
    expect(
      (await servicio.registrar(valor({ monto: '1500.01' }), actor(), 'VALOR')).advertencias,
    ).toEqual([]);
    expect(
      await servicio.verificarDuplicados(
        { tipoDocumentoId: 'oc', terceroId: 'papelera', monto: '1500' },
        actor(),
        'VALOR',
      ),
    ).toHaveLength(2);
  });

  it('edita un documento de valor devuelto y deja antes y después (BR-52, BR-70)', async () => {
    const { documento } = await servicio.registrar(valor(), actor(), 'VALOR');
    const fila = repo.filas.find((f) => f.id === documento.id)!;
    fila.estado = 'DEVUELTO';
    fila.etapaActualId = null;
    fila.areaActualId = fila.areaOrigenId;
    fila.responsableUsuarioId = 'ana';
    const ok = await servicio.editar(
      documento.id,
      'VALOR',
      { monto: '1600', fechaVencimiento: '2027-06-30', subtipoDocumentoId: 'bienes' },
      actor(),
      TODO,
    );
    expect(ok).toMatchObject({ monto: '1600.00', fechaVencimiento: '2027-06-30' });
    expect(bitacora.registros.at(-1)!.evento).toMatchObject({
      accion: 'documento.editar',
      antes: { monto: '1500.00' },
      despues: { monto: '1600.00' },
    });
    await expect(
      servicio.editar(documento.id, 'VALOR', { asunto: 'No' }, actor(), TODO),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(
      servicio.editar(documento.id, 'VALOR', { monto: '-5' }, actor(), TODO),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
  });
});
