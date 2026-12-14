import { beforeEach, describe, expect, it } from 'vitest';
import { BitacoraEnMemoria } from '../../../test/falsos/bitacora-en-memoria.js';
import { RelojFalso } from '../../../test/falsos/reloj-falso.js';
import type { DocSig, MovSig } from '../../dominio/sig/indicadores.js';
import { PermisosEfectivos } from '../../dominio/seguridad/permisos-efectivos.js';
import { ErrorNoEncontrado } from '../errores.js';
import type { ActorDocumento } from '../documentos/servicio-documentos.js';
import type { RepositorioSig } from './puertos.js';
import { crearServicioSig, INDICADORES } from './servicio-sig.js';

const actor = (areaId: string | null): ActorDocumento => ({
  usuarioId: 'u',
  contexto: { ip: null, userAgent: null, requestId: null },
  areaId,
  rolesIds: [],
});
const permiso = (
  accion: 'VER' | 'EXPORTAR',
  alcanceOficina: 'TODAS' | 'PROPIA',
  categoria = null,
) =>
  ({
    modulo: 'SIG' as const,
    accion,
    categoria,
    tipoDocumentoId: null,
    alcanceOficina,
  }) as never;
const doc = (id: string, extra: Partial<DocSig> = {}): DocSig => ({
  id,
  numero: id,
  categoria: 'ADMINISTRATIVO',
  tipoDocumentoId: 't',
  tipoCodigo: 'MEMO',
  claseValor: null,
  subtipoId: null,
  subtipoNombre: null,
  terceroId: null,
  terceroNombre: null,
  monto: null,
  estado: 'EN_TRAMITE',
  confidencial: false,
  asunto: id,
  areaOrigenId: 'mesa',
  areaActualId: 'leg',
  responsableId: null,
  responsableNombre: null,
  etapaActualId: 'e',
  etapaNombre: 'E',
  semaforo: 'EN_TIEMPO',
  oficinaIngresoEn: null,
  fechaVencimiento: null,
  creadoEn: new Date('2026-11-05T14:00:00Z'),
  areasPorLasQuePaso: ['mesa', 'leg'],
  ...extra,
});

let docs: DocSig[];
let movs: MovSig[];
let lecturas: unknown[];
let bitacora: BitacoraEnMemoria;
let visiblesDetalle: Set<string>;

const servicio = () => {
  const repo: RepositorioSig = {
    leer: async (f) => {
      lecturas.push(f);
      return { docs, movs };
    },
    areas: async () => [
      { id: 'mesa', codigo: 'MESA', nombre: 'Mesa', activo: true },
      { id: 'leg', codigo: 'LEG', nombre: 'Legal', activo: true },
      { id: 'vieja', codigo: 'VIEJA', nombre: 'Vieja', activo: false },
    ],
  };
  return crearServicioSig({
    unidadDeTrabajo: bitacora,
    bitacora,
    sig: repo,
    detalleVisible: async (id) => {
      if (!visiblesDetalle.has(id)) throw new ErrorNoEncontrado('no existe');
      return {} as never;
    },
    reloj: new RelojFalso(new Date('2026-12-14T14:00:00Z')),
    feriadosActivos: async () => new Set(),
    metaATiempo: async () => 90,
  });
};
const filtro = { agrupacion: 'mes' as const };

beforeEach(() => {
  docs = [doc('a'), doc('b', { areasPorLasQuePaso: ['mesa'], areaActualId: 'mesa' })];
  movs = [];
  lecturas = [];
  bitacora = new BitacoraEnMemoria();
  visiblesDetalle = new Set();
});

describe('TEC: servicio del SIG (BR-62, BR-65, BR-74, BR-80)', () => {
  it('con alcance PROPIA solo cuenta lo que pasó por la oficina del usuario', async () => {
    const permisos = new PermisosEfectivos([permiso('VER', 'PROPIA')]);
    const r = (await servicio().indicador('resumen', filtro, actor('leg'), permisos)) as {
      documentosRegistrados: number;
    };
    expect(r.documentosRegistrados).toBe(1);
    const sinOficina = (await servicio().indicador('resumen', filtro, actor(null), permisos)) as {
      documentosRegistrados: number;
    };
    expect(sinOficina.documentosRegistrados).toBe(0);
  });

  it('con alcance TODAS ve todo y el filtro de oficina solo recorta', async () => {
    const permisos = new PermisosEfectivos([permiso('VER', 'TODAS')]);
    const s = servicio();
    const total = (await s.indicador('resumen', filtro, actor('mesa'), permisos)) as {
      documentosRegistrados: number;
    };
    expect(total.documentosRegistrados).toBe(2);
    for (const areaId of ['leg', 'mesa']) {
      const r = (await s.indicador('resumen', { ...filtro, areaId }, actor('mesa'), permisos)) as {
        documentosRegistrados: number;
      };
      expect(r.documentosRegistrados).toBe(areaId === 'leg' ? 1 : 2);
    }
    const ajena = (await s.indicador(
      'resumen',
      { ...filtro, areaId: 'otra' },
      actor('mesa'),
      permisos,
    )) as { documentosRegistrados: number };
    expect(ajena.documentosRegistrados).toBe(0);
  });

  it('los indicadores de valor leen solo documentos de valor', async () => {
    const permisos = new PermisosEfectivos([permiso('VER', 'TODAS')]);
    await servicio().indicador('montos-en-tramite', filtro, actor(null), permisos);
    await servicio().indicador('volumen', filtro, actor(null), permisos);
    expect(lecturas[0]).toMatchObject({ categoria: 'VALOR' });
    expect(lecturas[1]).not.toHaveProperty('categoria');
  });

  it('calcula cada indicador y oculta el detalle del confidencial que el usuario no puede abrir', async () => {
    docs = [doc('x', { confidencial: true }), doc('y', { confidencial: true })];
    visiblesDetalle = new Set(['y']);
    const permisos = new PermisosEfectivos([permiso('VER', 'TODAS')]);
    for (const nombre of INDICADORES) {
      expect(await servicio().indicador(nombre, filtro, actor('mesa'), permisos)).toBeDefined();
    }
    const carga = (await servicio().indicador(
      'carga-trabajo',
      filtro,
      actor('mesa'),
      permisos,
    )) as {
      porOficina: { documentos: unknown[] }[];
    };
    expect(JSON.stringify(carga)).not.toContain('"x"');
    expect(carga.porOficina[0]!.documentos).toContainEqual(
      expect.objectContaining({ numero: 'y' }),
    );
  });

  it('un error distinto de «no existe» al abrir un confidencial se propaga', async () => {
    docs = [doc('x', { confidencial: true })];
    const s = crearServicioSig({
      unidadDeTrabajo: bitacora,
      bitacora,
      sig: { leer: async () => ({ docs, movs }), areas: async () => [] },
      detalleVisible: async () => {
        throw new Error('base caída');
      },
      reloj: new RelojFalso(new Date('2026-12-14T14:00:00Z')),
      feriadosActivos: async () => new Set(),
      metaATiempo: async () => 90,
    });
    await expect(
      s.indicador(
        'carga-trabajo',
        filtro,
        actor('mesa'),
        new PermisosEfectivos([permiso('VER', 'TODAS')]),
      ),
    ).rejects.toThrow('base caída');
  });

  it('las oficinas disponibles: la propia con PROPIA y todas las activas con TODAS', async () => {
    const s = servicio();
    const propia = await s.oficinasDisponibles(
      actor('leg'),
      new PermisosEfectivos([permiso('VER', 'PROPIA')]),
    );
    expect(propia.map((a) => a.codigo)).toEqual(['LEG']);
    const todas = await s.oficinasDisponibles(
      actor('leg'),
      new PermisosEfectivos([permiso('VER', 'TODAS')]),
    );
    expect(todas.map((a) => a.codigo)).toEqual(['MESA', 'LEG']);
  });

  it('exportar exige el alcance de EXPORTAR, deja el evento y cita todo el texto', async () => {
    docs = [doc('a', { asunto: '=cmd' })];
    // Con solo VER, el CSV sale vacío: ningún documento está dentro del alcance de EXPORTAR.
    const verSolo = new PermisosEfectivos([permiso('VER', 'TODAS')]);
    const sinAlcance = await servicio().exportar('carga-trabajo', filtro, actor('mesa'), verSolo);
    expect(sinAlcance).toBe('\uFEFF\r\n');
    const permisos = new PermisosEfectivos([permiso('EXPORTAR', 'TODAS')]);
    const csv = await servicio().exportar('resumen', filtro, actor('mesa'), permisos);
    expect(csv.startsWith('\uFEFF"documentosRegistrados"')).toBe(true);
    expect(bitacora.registros.at(-1)!.evento).toMatchObject({
      accion: 'sig.exportar',
      entidad: 'sig',
      entidadId: 'resumen',
    });
    const carga = await servicio().exportar('carga-trabajo', filtro, actor('mesa'), permisos);
    expect(carga).toContain('"Legal"');
    const sinAnulados = await servicio().exportar('anulados', filtro, actor('mesa'), permisos);
    expect(sinAnulados).toBe('\uFEFF\r\n');
  });
});
