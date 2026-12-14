import { beforeEach, describe, expect, it } from 'vitest';
import { BitacoraEnMemoria } from '../../../test/falsos/bitacora-en-memoria.js';
import { RelojFalso } from '../../../test/falsos/reloj-falso.js';
import { PermisosEfectivos } from '../../dominio/seguridad/permisos-efectivos.js';
import type { DocumentoDetalle } from '../documentos/puertos.js';
import type { ActorDocumento } from '../documentos/servicio-documentos.js';
import {
  ErrorDeTransicion,
  ErrorDeValidacion,
  ErrorDuplicado,
  ErrorNoEncontrado,
} from '../errores.js';
import type {
  EventoDeVinculo,
  ExpedienteFila,
  RepositorioExpedientes,
  VinculoFila,
} from './puertos.js';
import { crearServicioExpedientes } from './servicio-expedientes.js';

const actor = (areaId: string | null = 'mesa'): ActorDocumento => ({
  usuarioId: 'u1',
  contexto: { ip: null, userAgent: null, requestId: null },
  areaId,
  rolesIds: [],
});
const permiso = (accion: 'VER' | 'EDITAR' | 'EXPORTAR', alcanceOficina: 'TODAS' | 'PROPIA') =>
  ({
    modulo: 'EXPEDIENTES' as const,
    accion,
    categoria: null,
    tipoDocumentoId: null,
    alcanceOficina,
  }) as never;
const TODAS = new PermisosEfectivos([
  permiso('VER', 'TODAS'),
  permiso('EDITAR', 'TODAS'),
  permiso('EXPORTAR', 'TODAS'),
]);
const PROPIA = new PermisosEfectivos([permiso('VER', 'PROPIA'), permiso('EDITAR', 'PROPIA')]);
const UUID = (n: number) => `0193a000-0000-7000-8000-${String(n).padStart(12, '0')}`;

const doc = (id: string, extra: Partial<DocumentoDetalle> = {}): DocumentoDetalle =>
  ({
    id,
    numero: `SGD-2026-${id.slice(-6)}`,
    categoria: 'ADMINISTRATIVO',
    tipo: { id: 't', codigo: 'MEMO', nombre: 'Memo' },
    asunto: 'x',
    estado: 'EN_TRAMITE',
    areaOrigenId: 'mesa',
    areaActualId: 'leg',
    ...extra,
  }) as never;

let expedientes: ExpedienteFila[];
let vinculos: VinculoFila[];
let documentos: Map<string, DocumentoDetalle>;
let ocultos: Set<string>;
let pasan: Set<string>;
let bitacora: BitacoraEnMemoria;
let n: number;
let eventosV: EventoDeVinculo[];

const repo: RepositorioExpedientes = {
  siguienteCorrelativoTx: async () => 7,
  crearTx: async (_t, e) => void expedientes.push(e),
  porId: async (id) => expedientes.find((e) => e.id === id) ?? null,
  porIdTx: async (_t, id) => {
    const e = expedientes.find((x) => x.id === id);
    return e ? { ...e } : null;
  },
  actualizarTx: async (_t, id, c) => {
    Object.assign(
      expedientes.find((e) => e.id === id)!,
      c,
    );
  },
  listar: async () => expedientes,
  vinculosDe: async (id, inactivos) =>
    vinculos
      .filter((v) => v.expedienteId === id && (inactivos || v.activo))
      .map((v) => ({
        ...v,
        numero: documentos.get(v.documentoId)!.numero,
        categoria: 'ADMINISTRATIVO',
      })),
  vinculoTx: async (_t, e, d) => {
    const v = vinculos.find((x) => x.expedienteId === e && x.documentoId === d);
    return v ? { ...v } : null;
  },
  insertarVinculoTx: async (_t, v) => void vinculos.push(v),
  actualizarVinculoTx: async (_t, e, d, c) => {
    Object.assign(
      vinculos.find((v) => v.expedienteId === e && v.documentoId === d)!,
      c,
    );
  },
  deDocumento: async (id) =>
    vinculos
      .filter((v) => v.documentoId === id && v.activo)
      .map((v) => ({
        expediente: expedientes.find((e) => e.id === v.expedienteId)!,
        relacion: v.relacion,
      })),
  eventosDeVinculo: async () => eventosV,
};

const servicio = () =>
  crearServicioExpedientes({
    unidadDeTrabajo: bitacora,
    bitacora,
    expedientes: repo,
    documentos: {
      detalle: async (id) => documentos.get(id) ?? null,
      pasoPorOficina: async (id) => pasan.has(id),
    },
    movimientos: async () => [],
    detalleVisible: async (id) => {
      if (ocultos.has(id)) throw new ErrorNoEncontrado('x');
      return documentos.get(id)!;
    },
    reloj: new RelojFalso(new Date('2026-12-01T14:00:00Z')),
    nuevoId: () => UUID(++n),
  });
const exp = (id: string, extra: Partial<ExpedienteFila> = {}): ExpedienteFila => ({
  id,
  codigo: `EXP-${id.slice(-3)}`,
  titulo: 't',
  descripcion: null,
  activo: true,
  creadoEn: new Date('2026-12-01T00:00:00Z'),
  creadoPor: 'otro',
  actualizadoEn: new Date('2026-12-01T00:00:00Z'),
  ...extra,
});

beforeEach(() => {
  n = 100;
  eventosV = [];
  expedientes = [exp(UUID(1))];
  vinculos = [];
  documentos = new Map([
    [UUID(10), doc(UUID(10))],
    [UUID(11), doc(UUID(11), { areaOrigenId: 'fin', areaActualId: 'fin' })],
  ]);
  ocultos = new Set();
  pasan = new Set();
  bitacora = new BitacoraEnMemoria();
});

describe('TEC: servicio de expedientes (BR-50, BR-62, BR-65, BR-95)', () => {
  it('crea con el código de la secuencia, ignora el que mande el usuario y valida el título', async () => {
    const e = await servicio().crear(
      { titulo: ' Mi expediente ', codigo: 'EXP-1', descripcion: ' d ' },
      actor(),
    );
    expect(e).toMatchObject({
      codigo: 'EXP-2026-000007',
      titulo: 'Mi expediente',
      descripcion: 'd',
      activo: true,
    });
    expect(bitacora.registros[0]!.evento).toMatchObject({ accion: 'expediente.crear' });
    for (const entrada of [
      null,
      {},
      { titulo: 5 },
      { titulo: 'x'.repeat(201) },
      { titulo: 'a', descripcion: 5 },
    ]) {
      await expect(servicio().crear(entrada, actor())).rejects.toBeInstanceOf(ErrorDeValidacion);
    }
    expect(
      (await servicio().crear({ titulo: 'a', descripcion: null }, actor())).descripcion,
    ).toBeNull();
  });

  it('edita título, descripción y estado, y registra el evento que corresponde', async () => {
    const s = servicio();
    await s.editar(UUID(1), { titulo: 'Nuevo' }, actor(), TODAS);
    await s.editar(UUID(1), { activo: false }, actor(), TODAS);
    await s.editar(UUID(1), { activo: true, descripcion: null }, actor(), TODAS);
    expect(bitacora.registros.map((r) => r.evento.accion)).toEqual([
      'expediente.editar',
      'expediente.desactivar',
      'expediente.activar',
    ]);
    for (const entrada of [{}, { activo: 'si' }, { titulo: '' }]) {
      await expect(s.editar(UUID(1), entrada, actor(), TODAS)).rejects.toBeInstanceOf(
        ErrorDeValidacion,
      );
    }
    await expect(s.editar(UUID(2), { titulo: 'x' }, actor(), TODAS)).rejects.toBeInstanceOf(
      ErrorNoEncontrado,
    );
  });

  it('con alcance PROPIA solo ve los expedientes con un documento de su oficina o creados por él', async () => {
    const s = servicio();
    vinculos = [
      { expedienteId: UUID(1), documentoId: UUID(11), relacion: 'PRINCIPAL', activo: true },
    ];
    expect(await s.listar({}, actor('leg'), PROPIA)).toEqual([]);
    await expect(s.detalle(UUID(1), false, actor('leg'), PROPIA)).rejects.toBeInstanceOf(
      ErrorNoEncontrado,
    );
    pasan = new Set([UUID(11)]);
    expect(await s.listar({}, actor('leg'), PROPIA)).toHaveLength(1);
    expect(await s.listar({}, actor(null), PROPIA)).toEqual([]);
    {
      expedientes = [exp(UUID(1), { creadoPor: 'u1' })];
      expect(await s.listar({}, actor('leg'), PROPIA)).toHaveLength(1);
    }
  });

  it('el detalle oculta los documentos que el usuario no puede abrir y cuenta cuántos', async () => {
    vinculos = [
      { expedienteId: UUID(1), documentoId: UUID(10), relacion: 'PRINCIPAL', activo: true },
      { expedienteId: UUID(1), documentoId: UUID(11), relacion: 'ANEXO', activo: true },
    ];
    ocultos = new Set([UUID(11)]);
    const d = await servicio().detalle(UUID(1), false, actor(), TODAS);
    expect(d.documentos.map((x) => x.id)).toEqual([UUID(10)]);
    expect(d.documentosOcultos).toBe(1);
  });

  it('vincula, reactiva y rechaza un duplicado, un expediente inactivo o un documento que no ve', async () => {
    const s = servicio();
    await s.vincular(UUID(1), { documentoId: UUID(10), relacion: 'ANEXO' }, actor(), TODAS);
    await expect(
      s.vincular(UUID(1), { documentoId: UUID(10), relacion: 'ANEXO' }, actor(), TODAS),
    ).rejects.toBeInstanceOf(ErrorDuplicado);
    await s.cambiarVinculo(UUID(1), UUID(10), { activo: false }, actor(), TODAS);
    await s.vincular(UUID(1), { documentoId: UUID(10), relacion: 'RESPUESTA' }, actor(), TODAS);
    expect(vinculos).toEqual([
      { expedienteId: UUID(1), documentoId: UUID(10), relacion: 'RESPUESTA', activo: true },
    ]);
    ocultos = new Set([UUID(11)]);
    await expect(
      s.vincular(UUID(1), { documentoId: UUID(11), relacion: 'ANEXO' }, actor(), TODAS),
    ).rejects.toBeInstanceOf(ErrorNoEncontrado);
    await expect(
      s.vincular(UUID(1), { documentoId: 'no-es-uuid', relacion: 'ANEXO' }, actor(), TODAS),
    ).rejects.toBeInstanceOf(ErrorNoEncontrado);
    await expect(
      s.vincular(UUID(1), { documentoId: UUID(10), relacion: 'COPIA' }, actor(), TODAS),
    ).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(s.vincular(UUID(1), {}, actor(), TODAS)).rejects.toBeInstanceOf(ErrorDeValidacion);
    expedientes[0]!.activo = false;
    await expect(
      s.vincular(UUID(1), { documentoId: UUID(10), relacion: 'ANEXO' }, actor(), TODAS),
    ).rejects.toBeInstanceOf(ErrorDeTransicion);
  });

  it('cambia la relación, desvincula y reactiva el vínculo con el evento que corresponde', async () => {
    const s = servicio();
    vinculos = [{ expedienteId: UUID(1), documentoId: UUID(10), relacion: 'ANEXO', activo: true }];
    await s.cambiarVinculo(UUID(1), UUID(10), { relacion: 'PRINCIPAL' }, actor(), TODAS);
    await s.cambiarVinculo(UUID(1), UUID(10), { activo: false }, actor(), TODAS);
    await s.cambiarVinculo(UUID(1), UUID(10), { activo: true }, actor(), TODAS);
    expect(bitacora.registros.map((r) => r.evento.accion)).toEqual([
      'documento_expediente.editar',
      'documento_expediente.desactivar',
      'documento_expediente.activar',
    ]);
    await expect(
      s.cambiarVinculo(UUID(1), UUID(10), { activo: true }, actor(), TODAS),
    ).rejects.toBeInstanceOf(ErrorDeTransicion);
    for (const entrada of [{}, { relacion: 'COPIA' }, { activo: 1 }]) {
      await expect(
        s.cambiarVinculo(UUID(1), UUID(10), entrada, actor(), TODAS),
      ).rejects.toBeInstanceOf(ErrorDeValidacion);
    }
    await expect(
      s.cambiarVinculo(UUID(1), UUID(11), { activo: false }, actor(), TODAS),
    ).rejects.toBeInstanceOf(ErrorNoEncontrado);
  });

  it('los expedientes de un documento exigen EXPEDIENTES · VER y omiten lo que no se ve', async () => {
    vinculos = [
      { expedienteId: UUID(1), documentoId: UUID(10), relacion: 'PRINCIPAL', activo: true },
      { expedienteId: UUID(1), documentoId: UUID(11), relacion: 'ANEXO', activo: true },
    ];
    const s = servicio();
    expect(await s.deDocumento(UUID(10), actor(), new PermisosEfectivos([]))).toEqual([]);
    ocultos = new Set([UUID(11)]);
    const [e] = await s.deDocumento(UUID(10), actor(), TODAS);
    expect(e).toMatchObject({
      codigo: 'EXP-001',
      relacion: 'PRINCIPAL',
      documentos: [],
      documentosOcultos: 1,
    });
    expect(await s.deDocumento(UUID(10), actor('otra'), PROPIA)).toEqual([]);
  });

  it('la línea de tiempo y la exportación respetan el alcance y la exportación deja su evento', async () => {
    vinculos = [
      { expedienteId: UUID(1), documentoId: UUID(10), relacion: 'PRINCIPAL', activo: true },
    ];
    const s = servicio();
    expect(await s.lineaDeTiempo(UUID(1), actor(), TODAS)).toEqual([]);
    const csv = await s.exportar({ q: '=x' }, actor(), TODAS);
    expect(csv.startsWith('﻿"codigo"')).toBe(true);
    expect(bitacora.registros.at(-1)!.evento).toMatchObject({ accion: 'expediente.exportar' });
    expect(await s.exportar({}, actor('otra'), PROPIA)).toBe(
      '﻿"codigo","titulo","descripcion","activo","creadoEn"\r\n',
    );
  });

  it('los vínculos del documento en su línea de tiempo respetan el alcance sobre el expediente (BR-62)', async () => {
    const ev = (expedienteId: string): EventoDeVinculo => ({
      expedienteId,
      ocurridoEn: new Date('2026-12-01T00:00:00Z'),
      usuario: null,
      accion: 'documento_expediente.vincular',
      expedienteCodigo: 'EXP-001',
      relacion: 'ANEXO',
    });
    expedientes = [exp(UUID(1)), exp(UUID(2))];
    eventosV = [ev(UUID(1)), ev(UUID(1)), ev(UUID(2))];
    vinculos = [{ expedienteId: UUID(1), documentoId: UUID(10), relacion: 'ANEXO', activo: true }];
    const s = servicio();
    expect(await s.eventosDeVinculo(UUID(10), actor(), new PermisosEfectivos([]))).toEqual([]);
    expect(await s.eventosDeVinculo(UUID(10), actor(), TODAS)).toHaveLength(3);
    // Con PROPIA solo el expediente con un documento de la oficina del usuario.
    expect(await s.eventosDeVinculo(UUID(10), actor('mesa'), PROPIA)).toHaveLength(2);
  });

  it('buscar por número de documento no revela los expedientes cuyo documento no se puede ver', async () => {
    vinculos = [{ expedienteId: UUID(1), documentoId: UUID(11), relacion: 'ANEXO', activo: true }];
    const s = servicio();
    expect(
      await s.listar({ numeroDocumento: String(UUID(11)).slice(-6) }, actor(), TODAS),
    ).toHaveLength(1);
    ocultos = new Set([UUID(11)]);
    expect(await s.listar({ numeroDocumento: String(UUID(11)).slice(-6) }, actor(), TODAS)).toEqual(
      [],
    );
    expect(await s.listar({ numeroDocumento: '999999' }, actor(), TODAS)).toEqual([]);
  });
});
