import { beforeEach, describe, expect, it } from 'vitest';
import { BitacoraEnMemoria } from '../../../test/falsos/bitacora-en-memoria.js';
import { RelojFalso } from '../../../test/falsos/reloj-falso.js';
import { RepositorioTramitacionEnMemoria } from '../../../test/falsos/repositorio-tramitacion-en-memoria.js';
import type { DocumentoEnCurso } from './puertos.js';
import { crearServicioPlazos } from './servicio-plazos.js';

const pa = (f: string) => new Date(`${f.replace(' ', 'T')}:00-05:00`);
let repo: RepositorioTramitacionEnMemoria;
let bitacora: BitacoraEnMemoria;
let reloj: RelojFalso;
let n = 0;

function doc(extra: Partial<DocumentoEnCurso> = {}): DocumentoEnCurso {
  return {
    id: 'd1',
    categoria: 'ADMINISTRATIVO',
    estado: 'EN_TRAMITE',
    areaActualId: 'leg',
    areaOrigenId: 'mesa',
    etapaId: 'e1',
    rolId: 'revisor',
    responsableUsuarioId: null,
    oficinaIngresoEn: pa('2026-11-16 09:00'),
    oficinaVenceEn: new Date('2026-12-31T04:59:59.999Z'),
    semaforo: 'EN_TIEMPO',
    ...extra,
  };
}
const servicio = () =>
  crearServicioPlazos({
    unidadDeTrabajo: bitacora,
    bitacora,
    tramitacion: repo,
    reloj,
    nuevoId: () => `n${++n}`,
    feriadosActivos: async () => new Set(['2026-12-08', '2026-12-25', '2027-01-01']),
    plazoOficinaDias: async () => 30,
    porcentajeAviso: async () => 75,
  });
const para = (tipo: string) =>
  repo.notificaciones.filter((x) => x.tipo === tipo).map((x) => x.usuarioId);

beforeEach(() => {
  repo = new RepositorioTramitacionEnMemoria();
  bitacora = new BitacoraEnMemoria();
  reloj = new RelojFalso(pa('2026-12-18 00:01'));
  repo.porRol.set('leg:revisor', ['luis', 'tomas']);
  repo.editores.set('mesa', ['ana']);
  repo.jefes.set('leg', 'marta');
  repo.jefes.set('mesa', 'olga');
});

describe('TEC: job de plazos (BR-46, BR-47, BR-48)', () => {
  it('no hace nada si otra ejecución tiene el candado', async () => {
    repo.candado = false;
    repo.enCurso = [doc()];
    const r = await servicio().ejecutar();
    expect(r.ejecutado).toBe(false);
    expect(repo.plazos.size).toBe(0);
  });

  it('pasa a por vencer y avisa a los responsables de la etapa; repetir no cambia nada', async () => {
    repo.enCurso = [doc()];
    const r = await servicio().ejecutar();
    expect(r).toMatchObject({
      ejecutado: true,
      semaforosCambiados: 1,
      vencimientosRecalculados: 0,
    });
    expect(repo.plazos.get('d1')!.semaforo).toBe('POR_VENCER');
    expect(para('POR_VENCER').sort()).toEqual(['luis', 'tomas']);
    repo.enCurso = [doc({ semaforo: 'POR_VENCER' })];
    repo.notificaciones.length = 0;
    expect((await servicio().ejecutar()).semaforosCambiados).toBe(0);
    expect(repo.notificaciones).toHaveLength(0);
  });

  it('con un usuario asignado, solo él recibe el aviso; vencido avisa también al jefe', async () => {
    reloj.fijar(pa('2026-12-31 00:01'));
    repo.enCurso = [doc({ responsableUsuarioId: 'tomas', semaforo: 'POR_VENCER' })];
    await servicio().ejecutar();
    expect(para('VENCIDO').sort()).toEqual(['marta', 'tomas']);
  });

  it('un documento devuelto a la oficina de origen avisa a quienes pueden corregirlo y a su jefe', async () => {
    reloj.fijar(pa('2027-01-28 00:01'));
    repo.enCurso = [
      doc({
        estado: 'DEVUELTO',
        etapaId: null,
        rolId: null,
        areaActualId: null,
        oficinaIngresoEn: pa('2026-12-14 09:00'),
        oficinaVenceEn: new Date('2027-01-28T04:59:59.999Z'),
        semaforo: 'POR_VENCER',
      }),
    ];
    await servicio().ejecutar();
    expect(para('VENCIDO').sort()).toEqual(['ana', 'olga']);
  });

  it('recalcula el vencimiento y no avisa al volver a en tiempo; deja resumen según el motivo', async () => {
    reloj.fijar(pa('2026-11-20 09:00'));
    repo.enCurso = [doc({ oficinaVenceEn: new Date('2026-12-01T04:59:59.999Z') })];
    const r = await servicio().ejecutar('feriado');
    expect(r.vencimientosRecalculados).toBe(1);
    expect(repo.plazos.get('d1')!.oficinaVenceEn.toISOString()).toBe('2026-12-31T04:59:59.999Z');
    expect(repo.notificaciones).toHaveLength(0);
    const acciones = bitacora.registros.map((x) => x.evento.accion);
    expect(acciones).toContain('documento.recalcular_vencimiento');
    expect(acciones).toContain('feriado.recalcular_vencimientos');
    await servicio().ejecutar('parametro');
    expect(bitacora.registros.map((x) => x.evento.accion)).toContain(
      'parametro.recalcular_vencimientos',
    );
  });

  it('avisa a los administradores de cada etapa sin quien la atienda', async () => {
    repo.globales.set('ADMINISTRACION:CONFIGURAR', ['carlos']);
    repo.problemas = [
      {
        etapaId: 'e9',
        orden: 1,
        nombre: 'Revisión',
        tipoCodigo: 'CIRC',
        areaCodigo: 'COM',
        rolCodigo: 'REVISOR',
        problema: 'ETAPA_SIN_USUARIOS',
      },
    ];
    await servicio().ejecutar();
    expect(repo.notificaciones).toEqual([
      expect.objectContaining({ usuarioId: 'carlos', tipo: 'CONFIG_FLUJO', etapaId: 'e9' }),
    ]);
  });
});
