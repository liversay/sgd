import { beforeEach, describe, expect, it } from 'vitest';
import { RelojFalso } from '../../../test/falsos/reloj-falso.js';
import { RepositorioTramitacionEnMemoria } from '../../../test/falsos/repositorio-tramitacion-en-memoria.js';
import type { PermisosEfectivos } from '../../dominio/seguridad/permisos-efectivos.js';
import type { DocumentoDetalle } from '../documentos/puertos.js';
import type { ActorDocumento } from '../documentos/servicio-documentos.js';
import { crearServicioSeguimiento } from './servicio-seguimiento.js';

const pa = (f: string) => new Date(`${f.replace(' ', 'T')}:00-05:00`);
const actor = { usuarioId: 'u' } as ActorDocumento;
const permisos = {} as PermisosEfectivos;
let repo: RepositorioTramitacionEnMemoria;
let doc: DocumentoDetalle;

function servicio() {
  return crearServicioSeguimiento({
    documentos: { detalle: async () => doc },
    tramitacion: repo,
    reloj: new RelojFalso(pa('2026-12-03 09:00')),
    feriadosActivos: async () => new Set(),
    plazoOficinaDias: async () => 30,
    porcentajeAviso: async () => 75,
  });
}
const mov = (accion: string, orden: number | null) => ({
  accion,
  etapa: orden === null ? null : { orden, nombre: `E${orden}` },
});

beforeEach(() => {
  repo = new RepositorioTramitacionEnMemoria();
  repo.flujo = {
    id: 'f1',
    etapas: [
      { id: 'e1', orden: 1, nombre: 'A', areaId: 'leg', rolId: 'r1', esAdicional: false },
      { id: 'e2', orden: 2, nombre: 'B', areaId: 'leg', rolId: 'r2', esAdicional: true },
      { id: 'e3', orden: 3, nombre: 'C', areaId: 'leg', rolId: 'r3', esAdicional: false },
    ],
    umbrales: [{ etapaId: 'e2', montoDesde: '1000.00' }],
  } as never;
  repo.responsables.set('leg:r1', [{ id: 'luis', nombreCompleto: 'Luis' }]);
  doc = {
    id: 'doc',
    categoria: 'VALOR',
    estado: 'EN_TRAMITE',
    flujoId: 'f1',
    etapaActualId: 'e1',
    etapaActual: { id: 'e1', orden: 1, nombre: 'A', areaId: 'leg', rolId: 'r1' },
    responsable: null,
    monto: '500.00',
    oficinaIngresoEn: pa('2026-12-01 09:00'),
    oficinaVenceEn: pa('2027-01-30 09:00'),
  } as unknown as DocumentoDetalle;
});

describe('TEC: seguimiento (BR-45, BR-47, BR-62)', () => {
  it('muestra responsables de la etapa, tiempo y recorrido con la etapa adicional saltada', async () => {
    repo.lista = [mov('REGISTRAR', null)] as never;
    const r = await servicio().seguimiento('doc', 'VALOR', actor, permisos);
    expect(r.responsables).toEqual([{ id: 'luis', nombreCompleto: 'Luis' }]);
    expect(r.tiempo).toMatchObject({ diasHabiles: 1, plazoDias: 30, semaforo: 'EN_TIEMPO' });
    expect(r.recorrido.map((e) => e.estado)).toEqual(['actual', 'saltada', 'pendiente']);
    expect(r.pasada).toBe(1);
    expect(r.conElRegistrador).toBe(false);
  });

  it('con usuario asignado responde él; marca completadas las etapas aprobadas en la pasada actual', async () => {
    doc = {
      ...doc,
      etapaActualId: 'e3',
      monto: '5000.00',
      responsable: { id: 'tomas', nombreCompleto: 'Tomas' },
    } as never;
    repo.lista = [
      mov('REGISTRAR', null),
      mov('APROBAR', 1),
      mov('DEVOLVER', 3),
      mov('REENVIAR', null),
      mov('APROBAR', 1),
      mov('APROBAR', 2),
    ] as never;
    const r = await servicio().seguimiento('doc', 'VALOR', actor, permisos);
    expect(r.responsables).toEqual([{ id: 'tomas', nombreCompleto: 'Tomas' }]);
    expect(r.recorrido.map((e) => e.estado)).toEqual(['completada', 'completada', 'actual']);
    expect(r.pasada).toBe(2);
  });

  it('devuelto a la oficina de origen no tiene etapa ni responsables de etapa; cerrado no tiene plazo', async () => {
    doc = { ...doc, estado: 'DEVUELTO', etapaActualId: null, etapaActual: null } as never;
    const dev = await servicio().seguimiento('doc', 'VALOR', actor, permisos);
    expect(dev.conElRegistrador).toBe(true);
    expect(dev.responsables).toEqual([]);
    doc = { ...doc, estado: 'FINALIZADO', flujoId: null } as never;
    const fin = await servicio().seguimiento('doc', 'VALOR', actor, permisos);
    expect(fin.tiempo).toBeNull();
    expect(fin.recorrido).toEqual([]);
  });
});
