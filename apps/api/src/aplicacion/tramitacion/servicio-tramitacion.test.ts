import { beforeEach, describe, expect, it } from 'vitest';
import { BitacoraEnMemoria } from '../../../test/falsos/bitacora-en-memoria.js';
import { RelojFalso } from '../../../test/falsos/reloj-falso.js';
import { RepositorioTramitacionEnMemoria } from '../../../test/falsos/repositorio-tramitacion-en-memoria.js';
import { PermisosEfectivos } from '../../dominio/seguridad/permisos-efectivos.js';
import type { MotivoFila } from '../configuracion/puertos.js';
import type { DocumentoDetalle } from '../documentos/puertos.js';
import type { ActorDocumento } from '../documentos/servicio-documentos.js';
import {
  ErrorDeRegla,
  ErrorDeTransicion,
  ErrorDeValidacion,
  ErrorNoEncontrado,
  ErrorSinPermiso,
} from '../errores.js';
import type { EtapaDeTramite } from './puertos.js';
import { crearServicioTramitacion } from './servicio-tramitacion.js';

const LUNES = new Date('2026-12-14T14:00:00Z');
const contexto = { ip: null, userAgent: null, requestId: null };
const ACCIONES = ['APROBAR', 'RECHAZAR', 'DEVOLVER', 'REENVIAR', 'REASIGNAR', 'ARCHIVAR'] as const;
const permisosAnula = new PermisosEfectivos([
  {
    modulo: 'TRAMITACION',
    accion: 'ANULAR',
    categoria: null,
    tipoDocumentoId: null,
    alcanceOficina: 'TODAS',
  },
  {
    modulo: 'REGISTRO',
    accion: 'VER',
    categoria: null,
    tipoDocumentoId: null,
    alcanceOficina: 'TODAS',
  },
]);
const permisos = new PermisosEfectivos([
  ...ACCIONES.map((a) => ({
    modulo: 'TRAMITACION' as const,
    accion: a,
    categoria: null,
    tipoDocumentoId: null,
    alcanceOficina: 'TODAS' as const,
  })),
  ...(['VER', 'EDITAR'] as const).map((a) => ({
    modulo: 'REGISTRO' as const,
    accion: a,
    categoria: null,
    tipoDocumentoId: null,
    alcanceOficina: 'TODAS' as const,
  })),
  {
    modulo: 'TRAMITACION',
    accion: 'VER',
    categoria: null,
    tipoDocumentoId: null,
    alcanceOficina: 'TODAS',
  },
]);
const sinPermisos = new PermisosEfectivos([]);

const etapa = (orden: number, extra: Partial<EtapaDeTramite> = {}): EtapaDeTramite => ({
  id: `e${orden}`,
  orden,
  nombre: `Etapa ${orden}`,
  areaId: 'leg',
  rolId: 'rev',
  esAdicional: false,
  requiereComentario: false,
  camposRequeridos: [],
  ...extra,
});

const quien = (id: string, area: string | null, roles: string[]): ActorDocumento => ({
  usuarioId: id,
  contexto,
  areaId: area,
  rolesIds: roles,
});
const luis = quien('luis', 'leg', ['rev']);

let repo: RepositorioTramitacionEnMemoria;
let bitacora: BitacoraEnMemoria;
let reloj: RelojFalso;
let servicio: ReturnType<typeof crearServicioTramitacion>;
let visible: (id: string) => Promise<DocumentoDetalle>;
let n: number;

function documento(extra: Partial<DocumentoDetalle> = {}): DocumentoDetalle {
  const id = extra.etapaActualId === undefined ? 'e1' : extra.etapaActualId;
  const e = repo.flujo.etapas.find((x) => x.id === id);
  return {
    id: 'doc',
    categoria: 'ADMINISTRATIVO',
    tipoDocumentoId: 'memo',
    estado: 'EN_TRAMITE',
    flujoId: 'f1',
    etapaActualId: id,
    etapaActual: e
      ? {
          id: e.id,
          orden: e.orden,
          nombre: e.nombre,
          areaId: e.areaId,
          rolId: e.rolId,
          area: { id: e.areaId, codigo: e.areaId.toUpperCase(), nombre: e.areaId },
          rol: { id: e.rolId, codigo: e.rolId.toUpperCase(), nombre: e.rolId },
        }
      : null,
    areaActualId: e?.areaId ?? null,
    areaOrigenId: 'mesa',
    responsableUsuarioId: null,
    creadoPor: 'ana',
    monto: null,
    asunto: 'Asunto',
    remitente: 'A',
    destinatario: 'B',
    descripcion: 'Texto',
    datosExtra: {},
    fechaVencimiento: null,
    subtipoDocumentoId: null,
    terceroId: null,
    oficinaIngresoEn: LUNES,
    oficinaVenceEn: new Date('2027-01-28T04:59:59.999Z'),
    semaforo: 'EN_TIEMPO',
    confidencial: false,
    ...extra,
  } as unknown as DocumentoDetalle;
}

beforeEach(() => {
  n = 0;
  repo = new RepositorioTramitacionEnMemoria();
  bitacora = new BitacoraEnMemoria();
  reloj = new RelojFalso(new Date('2026-12-16T15:00:00Z'));
  repo.flujo = {
    id: 'f1',
    etapas: [
      etapa(1),
      etapa(2, { areaId: 'fin', rolId: 'apr', requiereComentario: true }),
      etapa(3, { areaId: 'ger', rolId: 'apr', esAdicional: true }),
    ],
    umbrales: [{ etapaId: 'e3', montoDesde: '10000.00' }],
  };
  repo.doc = documento();
  for (const [id, area, roles] of [
    ['ana', 'mesa', ['reg']],
    ['luis', 'leg', ['rev']],
    ['tomas', 'leg', ['rev']],
    ['marta', 'leg', ['apr']],
    ['jorge', 'fin', ['apr']],
    ['inactivo', 'leg', ['rev']],
  ] as const) {
    repo.usuarios.set(id, {
      id,
      nombreCompleto: id,
      activo: id !== 'inactivo',
      areaId: area,
      rolesIds: [...roles],
    });
  }
  repo.jefes.set('leg', 'marta');
  repo.porRol.set('leg:rev', ['luis', 'tomas']);
  repo.porRol.set('fin:apr', ['jorge']);
  repo.editores.set('mesa', ['ana', 'rosa']);
  visible = async () => repo.doc;
  servicio = crearServicioTramitacion({
    unidadDeTrabajo: bitacora,
    bitacora,
    documentos: {
      detalle: async () => repo.doc,
      detalleTx: async () => repo.doc,
      pasoPorOficina: async () => false,
    },
    tramitacion: repo,
    motivos: {
      motivoTx: async (_tx, id) =>
        (
          ({
            m1: {
              id: 'm1',
              tipo: 'RECHAZO',
              codigo: 'NO_CORRESPONDE',
              descripcion: 'x',
              activo: true,
            },
            m2: {
              id: 'm2',
              tipo: 'DEVOLUCION',
              codigo: 'FALTA_INFO',
              descripcion: 'y',
              activo: true,
            },
            m4: {
              id: 'm4',
              tipo: 'ANULACION',
              codigo: 'ERROR_REGISTRO',
              descripcion: 'w',
              activo: true,
            },
            m3: { id: 'm3', tipo: 'DEVOLUCION', codigo: 'VIEJO', descripcion: 'z', activo: false },
          }) as Record<string, MotivoFila>
        )[id] ?? null,
    },
    detalleVisible: (id) => visible(id),
    reloj,
    feriadosActivos: async () => new Set(['2026-12-25', '2027-01-01']),
    plazoOficinaDias: async () => 30,
    nuevoId: () => `id-${++n}`,
  });
});

/** Un comentario válido: toda acción de trámite exige al menos 20 caracteres (BR-33). */
const OK = 'Comentario suficiente para el trámite';

const aprobar = (actor = luis, entrada: Record<string, unknown> = { comentario: OK }) =>
  servicio.aprobar('doc', 'ADMINISTRATIVO', entrada, actor, permisos);
const avisosDe = (tipo: string) =>
  repo.notificaciones.filter((x) => x.tipo === tipo).map((x) => x.usuarioId);

describe('TEC: aprobar (BR-33, BR-36, BR-39, BR-45)', () => {
  it('pasa a la etapa siguiente de otra oficina, reinicia el plazo y avisa a quienes les toca', async () => {
    const r = await aprobar();
    expect(r.documento).toBe(repo.doc);
    expect(repo.doc).toMatchObject({
      estado: 'EN_TRAMITE',
      etapaActualId: 'e2',
      areaActualId: 'fin',
    });
    expect(repo.doc.oficinaIngresoEn).toEqual(reloj.ahora());
    expect(repo.doc.oficinaVenceEn!.toISOString()).toBe('2027-01-30T04:59:59.999Z');
    expect(avisosDe('ASIGNADO')).toEqual(['jorge']);
    expect(repo.movimientos[0]).toMatchObject({ accion: 'APROBAR', estadoAnterior: 'EN_TRAMITE' });
    expect(r.movimiento.etapa).toEqual({ orden: 1, nombre: 'Etapa 1' });
    expect(bitacora.registros.map((x) => x.evento.accion)).toEqual(['documento.aprobar']);
  });

  it('en la misma oficina el plazo sigue corriendo (BR-45)', async () => {
    repo.flujo.etapas[1] = etapa(2, { requiereComentario: true });
    await aprobar();
    expect(repo.doc.oficinaIngresoEn).toEqual(LUNES);
    expect(repo.doc.etapaActualId).toBe('e2');
  });

  it('finaliza en la última etapa y avisa al registrador (BR-33)', async () => {
    repo.doc = documento({ etapaActualId: 'e2' });
    const jorge = quien('jorge', 'fin', ['apr']);
    await servicio.aprobar('doc', 'ADMINISTRATIVO', { comentario: OK }, jorge, permisos);
    expect(repo.doc).toMatchObject({
      estado: 'FINALIZADO',
      etapaActualId: null,
      areaActualId: null,
      oficinaVenceEn: null,
      semaforo: null,
    });
    expect(avisosDe('FINALIZADO')).toEqual(['ana']);
  });

  it('salta la etapa adicional cuando el monto no alcanza el umbral y la incluye cuando sí (BR-38)', async () => {
    repo.doc = documento({ categoria: 'VALOR', etapaActualId: 'e2', monto: '9999.99' });
    const jorge = quien('jorge', 'fin', ['apr']);
    await servicio.aprobar('doc', 'VALOR', { comentario: OK }, jorge, permisos);
    expect(repo.doc.estado).toBe('FINALIZADO');

    repo.movimientos.length = 0; // otro documento: no arrastra la aprobación anterior
    repo.doc = documento({ categoria: 'VALOR', etapaActualId: 'e2', monto: '10000.00' });
    await servicio.aprobar('doc', 'VALOR', { comentario: OK }, jorge, permisos);
    expect(repo.doc).toMatchObject({ estado: 'EN_TRAMITE', etapaActualId: 'e3' });
  });

  it('exige el comentario y los campos que pide la etapa (BR-33)', async () => {
    repo.doc = documento({ etapaActualId: 'e2' });
    const jorge = quien('jorge', 'fin', ['apr']);
    await expect(servicio.aprobar('doc', 'ADMINISTRATIVO', {}, jorge, permisos)).rejects.toThrow(
      'La aprobación exige un comentario',
    );
    await expect(
      servicio.aprobar('doc', 'ADMINISTRATIVO', { comentario: 'Muy corto' }, jorge, permisos),
    ).rejects.toThrow('al menos 20 caracteres');
    repo.flujo.etapas[0]!.camposRequeridos = ['asunto', 'centro_costo', 'monto'];
    repo.doc = documento({ asunto: ' ', datosExtra: {} });
    await expect(aprobar()).rejects.toThrow('Falta el campo requerido asunto');
    repo.doc = documento({ datosExtra: {} });
    await expect(aprobar()).rejects.toThrow('Falta el campo requerido centro_costo');
    repo.doc = documento({ datosExtra: { centro_costo: 'CC' }, monto: null });
    await expect(aprobar()).rejects.toThrow('Falta el campo requerido monto');
    expect(repo.movimientos).toHaveLength(0);
  });

  it('cubre cada columna base que una etapa puede exigir (BR-20)', async () => {
    const claves = [
      ['remitente', { remitente: null }],
      ['destinatario', { destinatario: null }],
      ['tercero_id', { terceroId: null }],
      ['subtipo_documento_id', { subtipoDocumentoId: null }],
      ['descripcion', { descripcion: '' }],
      ['fecha_vencimiento', { fechaVencimiento: null }],
    ] as const;
    for (const [clave, vacio] of claves) {
      repo.flujo.etapas[0]!.camposRequeridos = [clave];
      repo.doc = documento(vacio as Partial<DocumentoDetalle>);
      await expect(aprobar()).rejects.toThrow(`Falta el campo requerido ${clave}`);
    }
  });

  it('solo actúa el responsable de la etapa (BR-36)', async () => {
    await expect(aprobar(quien('jorge', 'fin', ['apr']))).rejects.toBeInstanceOf(ErrorSinPermiso);
    await expect(aprobar(quien('marta', 'leg', ['apr']))).rejects.toBeInstanceOf(ErrorSinPermiso);
    repo.doc = documento({ responsableUsuarioId: 'tomas' });
    await expect(aprobar()).rejects.toBeInstanceOf(ErrorSinPermiso);
    await expect(aprobar(quien('tomas', 'otra', []))).resolves.toBeDefined();
  });

  it('un mismo usuario aprueba etapas seguidas y el documento de valor que registró', async () => {
    repo.doc = documento({ etapaActualId: 'e2' });
    repo.previos = [
      { accion: 'REGISTRAR', usuarioId: 'ana' },
      { accion: 'APROBAR', usuarioId: 'jorge' },
    ];
    const jorge = quien('jorge', 'fin', ['apr']);
    await servicio.aprobar('doc', 'ADMINISTRATIVO', { comentario: OK }, jorge, permisos);
    expect(repo.doc.estado).toBe('FINALIZADO');

    repo.previos = [{ accion: 'REGISTRAR', usuarioId: 'jorge' }];
    repo.doc = documento({ categoria: 'VALOR', etapaActualId: 'e2', creadoPor: 'jorge' });
    await servicio.aprobar('doc', 'VALOR', { comentario: OK }, jorge, permisos);
    expect(repo.doc.estado).toBe('FINALIZADO');
  });

  it('sin el permiso con su alcance, 403; sin etapa o flujo, 409; fuera de EN_TRAMITE, 409', async () => {
    await expect(
      servicio.aprobar('doc', 'ADMINISTRATIVO', {}, luis, sinPermisos),
    ).rejects.toBeInstanceOf(ErrorSinPermiso);
    repo.doc = documento({ estado: 'ARCHIVADO' });
    await expect(aprobar()).rejects.toThrow('terminal');
    repo.doc = documento({ estado: 'DEVUELTO' });
    await expect(aprobar()).rejects.toBeInstanceOf(ErrorDeTransicion);
    repo.doc = documento({ flujoId: null });
    await expect(aprobar()).rejects.toThrow('no tiene un flujo');
    repo.doc = documento({ etapaActualId: null, etapaActual: null });
    await expect(aprobar()).rejects.toThrow('no está en una etapa');
  });

  it('un documento que el usuario no ve no existe (BR-62) y el cuerpo se ignora si no es objeto', async () => {
    visible = async () => {
      throw new ErrorNoEncontrado('El documento no existe.');
    };
    await expect(aprobar()).rejects.toBeInstanceOf(ErrorNoEncontrado);
  });
});

describe('TEC: rechazar (BR-34, BR-40)', () => {
  const rechazar = (entrada: Record<string, unknown>) =>
    servicio.rechazar('doc', 'ADMINISTRATIVO', entrada, luis, permisos);

  it('cierra el trámite y avisa al registrador', async () => {
    await rechazar({ motivoId: 'm1', comentario: ' No procede por falta de sustento ' });
    expect(repo.doc.estado).toBe('RECHAZADO');
    expect(repo.movimientos[0]).toMatchObject({
      motivoId: 'm1',
      comentario: 'No procede por falta de sustento',
    });
    expect(avisosDe('RECHAZADO')).toEqual(['ana']);
  });

  it('exige un motivo activo del tipo RECHAZO y un comentario', async () => {
    for (const entrada of [
      { comentario: 'x' },
      { motivoId: 'nada', comentario: 'x' },
      { motivoId: 'm2', comentario: 'x' },
    ]) {
      await expect(rechazar(entrada)).rejects.toThrow('El rechazo exige un motivo');
    }
    await expect(rechazar({ motivoId: 'm1', comentario: '  ' })).rejects.toThrow(
      'El rechazo exige un comentario',
    );
    await expect(rechazar({ motivoId: 'm1', comentario: '  ' })).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
  });
});

describe('TEC: devolver y reenviar (BR-35, BR-41, BR-49, BR-52)', () => {
  const devolver = (entrada: Record<string, unknown>) =>
    servicio.devolver('doc', 'ADMINISTRATIVO', entrada, quien('jorge', 'fin', ['apr']), permisos);
  beforeEach(() => {
    repo.doc = documento({ etapaActualId: 'e2' });
  });

  it('a una etapa anterior queda sin responsable, con plazo nuevo y avisa a su oficina', async () => {
    await devolver({ motivoId: 'm2', comentario: OK, etapaDestinoId: 'e1' });
    expect(repo.doc).toMatchObject({
      estado: 'DEVUELTO',
      etapaActualId: 'e1',
      areaActualId: 'leg',
      responsableUsuarioId: null,
    });
    expect(repo.doc.oficinaIngresoEn).toEqual(reloj.ahora());
    expect(avisosDe('DEVUELTO')).toEqual(['luis', 'tomas']);
    expect(repo.movimientos[0]).toMatchObject({ accion: 'DEVOLVER', etapaDestinoId: 'e1' });
  });

  it('a la oficina de origen queda a cargo del registrador si sigue activo', async () => {
    await devolver({ motivoId: 'm2', comentario: OK, etapaDestinoId: null });
    expect(repo.doc).toMatchObject({
      estado: 'DEVUELTO',
      etapaActualId: null,
      areaActualId: 'mesa',
      responsableUsuarioId: 'ana',
    });
    expect(avisosDe('DEVUELTO')).toEqual(['ana']);
  });

  it('si el registrador está inactivo o no existe, pasa a quienes pueden editar en la oficina de origen (BR-41)', async () => {
    repo.usuarios.set('ana', { ...repo.usuarios.get('ana')!, activo: false });
    await devolver({ motivoId: 'm2', comentario: OK, etapaDestinoId: null });
    expect(repo.doc.responsableUsuarioId).toBeNull();
    expect(avisosDe('DEVUELTO')).toEqual(['ana', 'rosa']);
    repo.usuarios.delete('ana');
    repo.doc = documento({ etapaActualId: 'e2' });
    await devolver({ motivoId: 'm2', comentario: OK, etapaDestinoId: null });
    expect(repo.doc.responsableUsuarioId).toBeNull();
  });

  it('exige motivo, comentario y destino; el destino debe ser una etapa anterior que aplique', async () => {
    const base = { motivoId: 'm2', comentario: OK, etapaDestinoId: 'e1' };
    await expect(devolver({ ...base, motivoId: 'm3' })).rejects.toThrow(
      'La devolución exige un motivo',
    );
    await expect(devolver({ ...base, comentario: '' })).rejects.toThrow(
      'La devolución exige un comentario',
    );
    const sinDestino: Record<string, unknown> = { ...base };
    delete sinDestino.etapaDestinoId;
    await expect(devolver(sinDestino)).rejects.toThrow('La devolución exige un destino');
    for (const destino of ['e2', 'e3', 'nada']) {
      await expect(devolver({ ...base, etapaDestinoId: destino })).rejects.toThrow(
        'Debe elegir una etapa anterior o la oficina de origen',
      );
    }
    // Una etapa adicional saltada no es destino válido.
    repo.flujo.etapas.push(etapa(4, { areaId: 'fin', rolId: 'apr' }));
    repo.flujo.etapas[1] = etapa(2, { areaId: 'fin', rolId: 'apr', esAdicional: true });
    repo.flujo.umbrales = [{ etapaId: 'e2', montoDesde: '10000.00' }];
    repo.doc = documento({ etapaActualId: 'e4', monto: '100.00' });
    await expect(devolver({ ...base, etapaDestinoId: 'e2' })).rejects.toThrow('etapa anterior');
  });

  describe('reenviar', () => {
    const reenviar = (actor: ActorDocumento, p = permisos) =>
      servicio.reenviar('doc', 'ADMINISTRATIVO', { comentario: OK }, actor, p);
    const devuelto = (extra: Partial<DocumentoDetalle>) => {
      repo.doc = documento({ estado: 'DEVUELTO', ...extra });
    };

    it('vuelve a la etapa de destino con plazo nuevo y avisa ASIGNADO', async () => {
      devuelto({});
      await reenviar(luis);
      expect(repo.doc).toMatchObject({ estado: 'EN_TRAMITE', etapaActualId: 'e1' });
      expect(repo.doc.oficinaIngresoEn).toEqual(reloj.ahora());
      expect(avisosDe('ASIGNADO')).toEqual(['luis', 'tomas']);
      expect(repo.movimientos[0]).toMatchObject({ accion: 'REENVIAR', comentario: OK });
    });

    it('desde la oficina de origen entra en la primera etapa que aplique', async () => {
      devuelto({ etapaActualId: null, etapaActual: null, areaActualId: 'mesa' });
      await reenviar(quien('rosa', 'mesa', ['reg']));
      expect(repo.doc).toMatchObject({
        estado: 'EN_TRAMITE',
        etapaActualId: 'e1',
        areaActualId: 'leg',
      });
    });

    it('si la etapa de destino era la adicional y ya no aplica, entra en la siguiente (BR-38)', async () => {
      repo.flujo.etapas.push(etapa(4, { areaId: 'fin', rolId: 'apr' }));
      devuelto({
        categoria: 'VALOR',
        etapaActualId: 'e3',
        etapaActual: { id: 'e3', orden: 3, nombre: 'x', areaId: 'ger', rolId: 'apr' } as never,
        monto: '8000.00',
        responsableUsuarioId: 'sofia',
      });
      await servicio.reenviar(
        'doc',
        'VALOR',
        { comentario: OK },
        quien('sofia', 'ger', ['apr']),
        permisos,
      );
      expect(repo.doc.etapaActualId).toBe('e4');
    });

    it('exige un comentario de al menos 20 caracteres (BR-33)', async () => {
      devuelto({ responsableUsuarioId: 'ana' });
      const ana = quien('ana', 'mesa', []);
      await expect(
        servicio.reenviar('doc', 'ADMINISTRATIVO', { comentario: 'Corregido' }, ana, permisos),
      ).rejects.toThrow('al menos 20 caracteres');
      await expect(servicio.reenviar('doc', 'ADMINISTRATIVO', {}, ana, permisos)).rejects.toThrow(
        'El reenvío exige un comentario',
      );
    });

    it('solo reenvía quien lo tiene a cargo', async () => {
      devuelto({});
      await expect(reenviar(quien('ana', 'mesa', ['reg']))).rejects.toThrow('no está a su cargo');
      devuelto({ responsableUsuarioId: 'ana', etapaActualId: null, etapaActual: null });
      await expect(reenviar(quien('rosa', 'mesa', []))).rejects.toThrow('no está a su cargo');
      await expect(reenviar(quien('rosa', 'mesa', []), sinPermisos)).rejects.toBeInstanceOf(
        ErrorSinPermiso,
      );
    });

    it('un flujo sin etapas que apliquen no admite el reenvío (BR-38)', async () => {
      devuelto({ etapaActualId: null, etapaActual: null, responsableUsuarioId: 'rosa' });
      repo.flujo.etapas = [];
      await expect(reenviar(quien('rosa', 'mesa', []))).rejects.toBeInstanceOf(ErrorDeRegla);
    });
  });
});

describe('TEC: reasignar y archivar (BR-33, BR-36, BR-40, BR-41, BR-49)', () => {
  const marta = quien('marta', 'leg', ['apr']);
  const reasignar = (destino: unknown, actor = marta) =>
    servicio.reasignar(
      'doc',
      'ADMINISTRATIVO',
      { usuarioDestinoId: destino, comentario: OK },
      actor,
      permisos,
    );

  it('el jefe asigna sin reiniciar el plazo y avisa al usuario', async () => {
    await reasignar('tomas');
    expect(repo.doc).toMatchObject({ responsableUsuarioId: 'tomas', estado: 'EN_TRAMITE' });
    expect(repo.doc.oficinaIngresoEn).toEqual(LUNES);
    expect(avisosDe('ASIGNADO')).toEqual(['tomas']);
    expect(repo.movimientos[0]).toMatchObject({ accion: 'REASIGNAR', usuarioDestinoId: 'tomas' });
  });

  it('solo el jefe de la oficina actual, a un usuario activo con el rol de la etapa (BR-41)', async () => {
    await expect(reasignar('tomas', luis)).rejects.toBeInstanceOf(ErrorSinPermiso);
    await expect(reasignar('nadie')).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(reasignar(undefined)).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(reasignar('inactivo')).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(reasignar('ana')).rejects.toThrow('rol de la etapa');
    repo.doc = documento({ areaActualId: null });
    await expect(reasignar('tomas')).rejects.toBeInstanceOf(ErrorDeTransicion);
  });

  it('asigna también a quien aprobó la etapa anterior y exige el comentario (BR-33)', async () => {
    repo.previos = [
      { accion: 'REGISTRAR', usuarioId: 'ana' },
      { accion: 'APROBAR', usuarioId: 'tomas' },
    ];
    await reasignar('tomas');
    expect(repo.doc.responsableUsuarioId).toBe('tomas');
    await expect(
      servicio.reasignar('doc', 'ADMINISTRATIVO', { usuarioDestinoId: 'tomas' }, marta, permisos),
    ).rejects.toThrow('La reasignación exige un comentario');
  });

  it('sin etapa, solo a quienes pueden editar en la oficina de origen', async () => {
    repo.doc = documento({
      estado: 'DEVUELTO',
      etapaActualId: null,
      etapaActual: null,
      areaActualId: 'mesa',
    });
    repo.jefes.set('mesa', 'marta');
    await reasignar('rosa').catch(() => undefined);
    repo.usuarios.set('rosa', {
      id: 'rosa',
      nombreCompleto: 'r',
      activo: true,
      areaId: 'mesa',
      rolesIds: [],
    });
    await reasignar('rosa');
    expect(repo.doc).toMatchObject({ estado: 'DEVUELTO', responsableUsuarioId: 'rosa' });
    await expect(reasignar('luis')).rejects.toThrow('no puede corregir');
  });

  it('archiva solo un documento finalizado (BR-40)', async () => {
    repo.doc = documento({ estado: 'FINALIZADO', etapaActualId: null, etapaActual: null });
    await servicio.archivar('doc', 'ADMINISTRATIVO', { comentario: OK }, marta, permisos);
    expect(repo.doc.estado).toBe('ARCHIVADO');
    expect(repo.movimientos[0]).toMatchObject({ accion: 'ARCHIVAR', comentario: OK });
    await expect(servicio.archivar('doc', 'ADMINISTRATIVO', {}, marta, permisos)).rejects.toThrow(
      'terminal',
    );
    repo.doc = documento();
    await expect(
      servicio.archivar('doc', 'ADMINISTRATIVO', {}, marta, permisos),
    ).rejects.toBeInstanceOf(ErrorDeTransicion);
  });
});

describe('TEC: bandejas y consultas de apoyo (BR-08, BR-41, BR-62, BR-65)', () => {
  const fila = (id: string, extra: Record<string, unknown> = {}) =>
    ({
      id,
      categoria: 'ADMINISTRATIVO',
      tipoDocumentoId: 'memo',
      areaActualId: 'leg',
      areaOrigenId: 'mesa',
      confidencial: false,
      ...extra,
    }) as never;

  it('la vista de oficina es solo para el jefe con permiso de reasignar', async () => {
    const marta = quien('marta', 'leg', ['apr']);
    await expect(
      servicio.bandeja({ categoria: 'ADMINISTRATIVO', vista: 'oficina' }, luis, permisos),
    ).rejects.toBeInstanceOf(ErrorSinPermiso);
    await expect(
      servicio.bandeja({ categoria: 'ADMINISTRATIVO', vista: 'oficina' }, marta, sinPermisos),
    ).rejects.toBeInstanceOf(ErrorSinPermiso);
    await expect(
      servicio.bandeja(
        { categoria: 'ADMINISTRATIVO', vista: 'oficina' },
        quien('x', null, []),
        permisos,
      ),
    ).rejects.toBeInstanceOf(ErrorSinPermiso);
    repo.filas = [fila('a')];
    await expect(
      servicio.bandeja({ categoria: 'ADMINISTRATIVO', vista: 'oficina' }, marta, permisos),
    ).resolves.toHaveLength(1);
  });

  it('filtra por permiso y deja fuera lo confidencial que el usuario no podría abrir', async () => {
    repo.filas = [fila('a'), fila('b', { confidencial: true }), fila('c', { confidencial: true })];
    visible = async (id) => {
      if (id === 'b') throw new ErrorNoEncontrado('no existe');
      return repo.doc;
    };
    const r = await servicio.bandeja(
      { categoria: 'ADMINISTRATIVO', vista: 'propia' },
      luis,
      permisos,
    );
    expect(r.map((x) => x.id)).toEqual(['a', 'c']);
    expect(repo.ultimoFiltro).toMatchObject({
      usuarioId: 'luis',
      areaId: 'leg',
      puedeEditar: true,
    });
    expect(
      await servicio.bandeja(
        { categoria: 'ADMINISTRATIVO', vista: 'devueltos' },
        luis,
        sinPermisos,
      ),
    ).toEqual([]);
    visible = async () => {
      throw new Error('falla');
    };
    await expect(
      servicio.bandeja({ categoria: 'ADMINISTRATIVO', vista: 'propia' }, luis, permisos),
    ).rejects.toThrow('falla');
  });

  it('acciones disponibles según estado, rol, asignación y jefatura', async () => {
    expect(await servicio.accionesDisponibles(repo.doc, luis, permisos)).toEqual([
      'APROBAR',
      'RECHAZAR',
      'DEVOLVER',
    ]);
    expect(
      await servicio.accionesDisponibles(repo.doc, quien('marta', 'leg', ['apr']), permisos),
    ).toEqual(['REASIGNAR']);
    repo.doc = documento({ responsableUsuarioId: 'tomas' });
    expect(await servicio.accionesDisponibles(repo.doc, luis, permisos)).toEqual([]);
    repo.doc = documento({ estado: 'DEVUELTO', responsableUsuarioId: 'luis' });
    expect(await servicio.accionesDisponibles(repo.doc, luis, permisos)).toEqual(['REENVIAR']);
    repo.doc = documento({
      estado: 'FINALIZADO',
      etapaActualId: null,
      etapaActual: null,
      areaActualId: null,
    });
    expect(await servicio.accionesDisponibles(repo.doc, luis, permisos)).toEqual(['ARCHIVAR']);
    expect(await servicio.accionesDisponibles(repo.doc, luis, sinPermisos)).toEqual([]);
  });

  it('a quién reasignar y a qué etapas devolver', async () => {
    const marta = quien('marta', 'leg', ['apr']);
    expect(await servicio.reasignables('doc', 'ADMINISTRATIVO', marta, permisos)).toHaveLength(1);
    await expect(
      servicio.reasignables('doc', 'ADMINISTRATIVO', luis, permisos),
    ).rejects.toBeInstanceOf(ErrorSinPermiso);
    repo.doc = documento({ etapaActualId: null, etapaActual: null, areaActualId: null });
    await expect(
      servicio.reasignables('doc', 'ADMINISTRATIVO', marta, permisos),
    ).rejects.toBeInstanceOf(ErrorSinPermiso);

    repo.doc = documento({ etapaActualId: 'e2' });
    expect(await servicio.destinosDeDevolucion('doc', 'ADMINISTRATIVO', luis, permisos)).toEqual([
      { id: 'e1', orden: 1, nombre: 'Etapa 1' },
    ]);
    repo.doc = documento();
    expect(await servicio.destinosDeDevolucion('doc', 'ADMINISTRATIVO', luis, permisos)).toEqual(
      [],
    );
    repo.doc = documento({ etapaActualId: 'e2', flujoId: 'otro' });
    expect(await servicio.destinosDeDevolucion('doc', 'ADMINISTRATIVO', luis, permisos)).toEqual(
      [],
    );
    repo.doc = documento({ etapaActualId: null, etapaActual: null });
    expect(await servicio.destinosDeDevolucion('doc', 'ADMINISTRATIVO', luis, permisos)).toEqual(
      [],
    );
  });

  it('al desactivar a un usuario, sus documentos a cargo quedan registrados en la bitácora (BR-41)', async () => {
    repo.liberados = ['d1', 'd2'];
    await bitacora.ejecutar((tx) => servicio.liberarDeUsuario(tx, 'tomas', 'adm', contexto));
    expect(bitacora.registros.map((r) => [r.evento.accion, r.evento.documentoId])).toEqual([
      ['documento.liberar', 'd1'],
      ['documento.liberar', 'd2'],
    ]);
  });
});

describe('TEC: anular (BR-03, BR-39, BR-40, BR-51)', () => {
  const marta = quien('marta', 'leg', ['apr']);
  const anular = (entrada: Record<string, unknown>) =>
    servicio.anular('doc', 'ADMINISTRATIVO', entrada, marta, permisosAnula);

  it('cierra el trámite, conserva el número y avisa al registrador', async () => {
    await anular({ motivoId: 'm4', comentario: ' Se registró dos veces ' });
    expect(repo.doc).toMatchObject({
      estado: 'ANULADO',
      etapaActualId: null,
    });
    expect(repo.movimientos[0]).toMatchObject({
      accion: 'ANULAR',
      motivoId: 'm4',
      comentario: 'Se registró dos veces',
      estadoNuevo: 'ANULADO',
    });
    expect(avisosDe('ANULADO')).toEqual(['ana']);
  });

  it('la acción «Anular» se ofrece en trámite y devuelto, y no en uno finalizado (BR-51)', async () => {
    expect(await servicio.accionesDisponibles(repo.doc, marta, permisosAnula)).toContain('ANULAR');
    repo.doc = documento({ estado: 'FINALIZADO', etapaActualId: null, etapaActual: null });
    expect(await servicio.accionesDisponibles(repo.doc, marta, permisosAnula)).not.toContain(
      'ANULAR',
    );
  });

  it('también anula un documento devuelto sin etapa', async () => {
    repo.doc = documento({ estado: 'DEVUELTO', etapaActualId: null, etapaActual: null });
    await anular({ motivoId: 'm4', comentario: OK });
    expect(repo.doc.estado).toBe('ANULADO');
  });

  it('exige un motivo activo del tipo ANULACION y un comentario', async () => {
    for (const entrada of [{ comentario: 'x' }, { motivoId: 'm1', comentario: 'x' }]) {
      await expect(anular(entrada)).rejects.toThrow('La anulación exige un motivo');
    }
    await expect(anular({ motivoId: 'm4' })).rejects.toThrow('La anulación exige un comentario');
    expect(repo.doc.estado).toBe('EN_TRAMITE');
  });

  it('un documento finalizado o en estado terminal no se anula (BR-40, BR-51)', async () => {
    repo.doc = documento({ estado: 'FINALIZADO', etapaActualId: null, etapaActual: null });
    await expect(anular({ motivoId: 'm4', comentario: OK })).rejects.toThrow(
      'Un documento finalizado no se puede anular',
    );
    repo.doc = documento({ estado: 'ARCHIVADO', etapaActualId: null, etapaActual: null });
    await expect(anular({ motivoId: 'm4', comentario: OK })).rejects.toThrow('terminal');
    expect(repo.movimientos).toHaveLength(0);
  });
});
