import { beforeEach, describe, expect, it } from 'vitest';
import { BitacoraEnMemoria } from '../../../test/falsos/bitacora-en-memoria.js';
import { RepositorioTramitacionEnMemoria } from '../../../test/falsos/repositorio-tramitacion-en-memoria.js';
import type { PermisosEfectivos } from '../../dominio/seguridad/permisos-efectivos.js';
import type { ActorDocumento } from '../documentos/servicio-documentos.js';
import { ErrorNoEncontrado } from '../errores.js';
import type { ElementoBandeja } from './puertos.js';
import { crearServicioConsulta } from './servicio-consulta.js';

const actor = {
  usuarioId: 'u1',
  areaId: 'mesa',
  contexto: { ip: null, userAgent: null, requestId: null },
} as unknown as ActorDocumento;
const todos = { permite: () => true } as unknown as PermisosEfectivos;
const ninguno = { permite: () => false } as unknown as PermisosEfectivos;

const fila = (id: string, extra: Partial<ElementoBandeja> = {}): ElementoBandeja =>
  ({
    id,
    numero: `SGD-${id}`,
    categoria: 'ADMINISTRATIVO',
    tipoDocumentoId: 't',
    tipo: { id: 't', codigo: 'M', nombre: 'Memo' },
    asunto: 'Asunto',
    tercero: null,
    monto: null,
    estado: 'EN_TRAMITE',
    confidencial: false,
    areaActual: { id: 'leg', codigo: 'LEG', nombre: 'Legal' },
    areaActualId: 'leg',
    areaOrigenId: 'mesa',
    semaforo: 'EN_TIEMPO',
    creadoEn: new Date('2026-12-01T14:00:00Z'),
    ...extra,
  }) as ElementoBandeja;

let repo: RepositorioTramitacionEnMemoria;
let bitacora: BitacoraEnMemoria;
let ocultos: string[];
const servicio = () =>
  crearServicioConsulta({
    unidadDeTrabajo: bitacora,
    bitacora,
    tramitacion: repo,
    vinculos: async () => [],
    detalleVisible: async (id) => {
      if (ocultos.includes(id)) throw new ErrorNoEncontrado('x');
      return {} as never;
    },
  });

beforeEach(() => {
  repo = new RepositorioTramitacionEnMemoria();
  bitacora = new BitacoraEnMemoria();
  ocultos = [];
});

describe('TEC: consulta de documentos (BR-62, BR-74)', () => {
  it('filtra por permiso y por confidencialidad; sin permiso no ve nada', async () => {
    repo.filas = [fila('a'), fila('b', { confidencial: true }), fila('c', { confidencial: true })];
    ocultos = ['c'];
    const r = await servicio().consultar({ categoria: 'ADMINISTRATIVO' }, actor, todos);
    expect(r.map((x) => x.id)).toEqual(['a', 'b']);
    expect(await servicio().consultar({ categoria: 'ADMINISTRATIVO' }, actor, ninguno)).toEqual([]);
  });

  it('propaga un error que no es de visibilidad', async () => {
    repo.filas = [fila('b', { confidencial: true })];
    const s = crearServicioConsulta({
      unidadDeTrabajo: bitacora,
      bitacora,
      tramitacion: repo,
      vinculos: async () => [],
      detalleVisible: async () => {
        throw new Error('falla');
      },
    });
    await expect(s.consultar({ categoria: 'ADMINISTRATIVO' }, actor, todos)).rejects.toThrow(
      'falla',
    );
  });

  it('movimientos y línea de tiempo exigen ver el documento y ordenan por fecha', async () => {
    repo.lista = [
      { id: 'm', accion: 'APROBAR', ocurridoEn: new Date('2026-12-02T00:00:00Z') },
    ] as never;
    repo.ediciones = [
      { ocurridoEn: new Date('2026-12-01T00:00:00Z'), accion: 'documento.editar' },
    ] as never;
    const s = servicio();
    expect(await s.movimientos('d', 'ADMINISTRATIVO', actor, todos)).toHaveLength(1);
    const linea = await s.lineaDeTiempo('d', 'ADMINISTRATIVO', actor, todos);
    expect(linea.map((x) => x.clase)).toEqual(['EDICION', 'MOVIMIENTO']);
    ocultos = ['d'];
    await expect(s.lineaDeTiempo('d', 'ADMINISTRATIVO', actor, todos)).rejects.toBeInstanceOf(
      ErrorNoEncontrado,
    );
  });

  it('exportar exige EXPORTAR en cada fila, no solo VER (BR-65, BR-74)', async () => {
    repo.filas = [fila('a')];
    const soloVer = {
      permite: (_m: string, accion: string) => accion === 'VER',
    } as unknown as PermisosEfectivos;
    const csv = await servicio().exportar({ categoria: 'ADMINISTRATIVO' }, actor, soloVer);
    expect(csv).not.toContain('SGD-a');
  });

  it('exportar entrega un CSV sin fórmulas ejecutables y registra el evento', async () => {
    repo.filas = [fila('a', { asunto: '=1+1, "x"' }), fila('b', { asunto: 'x;=cmd|calc' })];
    const csv = await servicio().exportar({ categoria: 'ADMINISTRATIVO' }, actor, todos);
    expect(csv.startsWith('﻿numero,tipo')).toBe(true);
    expect(csv).toContain(`"'=1+1, ""x"""`);
    // Con `;` como separador regional, el texto sigue siendo una sola celda entre comillas.
    expect(csv).toContain('"x;=cmd|calc"');
    expect(bitacora.registros.map((r) => r.evento.accion)).toEqual(['documento.exportar']);
  });
});
