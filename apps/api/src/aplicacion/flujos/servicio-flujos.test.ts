import { beforeEach, describe, expect, it } from 'vitest';
import { BitacoraEnMemoria } from '../../../test/falsos/bitacora-en-memoria.js';
import { RelojFalso } from '../../../test/falsos/reloj-falso.js';
import { RepositorioFlujosEnMemoria } from '../../../test/falsos/repositorio-flujos-en-memoria.js';
import { RepositorioTiposEnMemoria } from '../../../test/falsos/repositorio-tipos-en-memoria.js';
import { ErrorDeValidacion, ErrorNoEncontrado } from '../errores.js';
import { crearServicioFlujos } from './servicio-flujos.js';

const actor = { usuarioId: 'adm', contexto: { ip: null, userAgent: null, requestId: null } };
let repo: RepositorioFlujosEnMemoria;
let bitacora: BitacoraEnMemoria;
let servicio: ReturnType<typeof crearServicioFlujos>;
let n: number;

const tipo = (id: string, categoria: 'ADMINISTRATIVO' | 'VALOR') => ({
  id,
  categoria,
  codigo: id.toUpperCase(),
  claseValor: categoria === 'VALOR' ? ('ORDEN_COMPRA' as const) : null,
  nombre: id,
  descripcion: null,
  confidencialPorDefecto: false,
  activo: true,
});
const etapa = (orden: number, extra: Record<string, unknown> = {}) => ({
  orden,
  nombre: `Etapa ${orden}`,
  areaId: 'leg',
  rolId: 'rev',
  ...extra,
});

beforeEach(() => {
  repo = new RepositorioFlujosEnMemoria();
  bitacora = new BitacoraEnMemoria();
  n = 0;
  const tipos = new RepositorioTiposEnMemoria();
  tipos.tipos.push(tipo('memo', 'ADMINISTRATIVO'), tipo('oc', 'VALOR'));
  tipos.campos.push({
    id: 'c1',
    tipoDocumentoId: 'memo',
    clave: 'prioridad',
    etiqueta: 'Prioridad',
    tipoDato: 'texto',
    obligatorio: false,
    orden: 1,
    opciones: null,
    validacion: null,
    ayuda: null,
    activo: true,
  });
  repo.oficinas.push(
    { id: 'leg', codigo: 'LEG', nombre: 'Legal', activo: true },
    { id: 'ger', codigo: 'GER', nombre: 'Gerencia', activo: true },
    { id: 'baja', codigo: 'BAJA', nombre: 'De baja', activo: false },
  );
  repo.roles.push({ id: 'rev', codigo: 'REVISOR', nombre: 'Revisor' });
  repo.usuarios.set('leg:rev', 2);
  servicio = crearServicioFlujos({
    unidadDeTrabajo: bitacora,
    bitacora,
    repositorio: repo,
    tipos,
    reloj: new RelojFalso(new Date('2026-12-14T14:00:00Z')),
    nuevoId: () => `id-${++n}`,
  });
});

describe('TEC: publicar un flujo (BR-30, BR-31, BR-38, BR-43, BR-45)', () => {
  it('numera las versiones, deja solo la última vigente y registra el evento', async () => {
    const v1 = await servicio.publicar('memo', { etapas: [etapa(1)] }, actor);
    expect(v1.flujo).toMatchObject({ version: 1, vigente: true });
    const v2 = await servicio.publicar(
      'memo',
      { etapas: [etapa(1), etapa(2, { camposRequeridos: ['asunto', 'prioridad'] })] },
      actor,
    );
    expect(v2.flujo.version).toBe(2);
    expect(repo.flujos.map((f) => [f.version, f.vigente])).toEqual([
      [1, false],
      [2, true],
    ]);
    expect(bitacora.registros.map((r) => r.evento.accion)).toEqual([
      'flujo.configurar',
      'flujo.configurar',
    ]);
    expect(bitacora.registros[1]!.evento.antes).toEqual({ version: 1 });
    expect((await servicio.listarVersiones('memo')).map((v) => v.version)).toEqual([2, 1]);
    expect((await servicio.vigente('memo')).flujo.version).toBe(2);
    expect((await servicio.flujoPorId(v1.flujo.id)).version).toBe(1);
  });

  it('acepta etapas adicionales con umbral en un tipo de valor, con el monto normalizado', async () => {
    const r = await servicio.publicar(
      'oc',
      {
        etapas: [etapa(1), etapa(2, { esAdicional: true })],
        umbrales: [{ montoDesde: 10000, etapaOrden: 2 }],
      },
      actor,
    );
    expect(r.flujo.umbrales).toEqual([
      { id: expect.any(String), etapaId: r.flujo.etapas[1]!.id, montoDesde: '10000.00' },
    ]);
  });

  it.each([
    ['campo desconocido', 'memo', { etapas: [etapa(1)], extra: 1 }, 'extra'],
    [
      'plazo propio',
      'memo',
      { etapas: [etapa(1, { plazoDiasHabiles: 5 })] },
      'etapas.0.plazoDiasHabiles',
    ],
    ['campo de etapa desconocido', 'memo', { etapas: [etapa(1, { x: 1 })] }, 'etapas.0.x'],
    ['sin etapas', 'memo', {}, 'etapas'],
    ['etapa que no es objeto', 'memo', { etapas: [3] }, 'etapas.0'],
    ['sin nombre', 'memo', { etapas: [etapa(1, { nombre: ' ' })] }, 'etapas.0.nombre'],
    ['sin oficina', 'memo', { etapas: [{ ...etapa(1), areaId: undefined }] }, 'etapas.0.areaId'],
    ['sin rol', 'memo', { etapas: [{ ...etapa(1), rolId: '' }] }, 'etapas.0.rolId'],
    ['orden no entero', 'memo', { etapas: [etapa(1.5)] }, 'etapas.0.orden'],
    [
      'booleano mal tipado',
      'memo',
      { etapas: [etapa(1, { esAdicional: 'si' })] },
      'etapas.0.esAdicional',
    ],
    [
      'campos requeridos mal tipados',
      'memo',
      { etapas: [etapa(1, { camposRequeridos: 'x' })] },
      'etapas.0.camposRequeridos',
    ],
    [
      'campo requerido inexistente',
      'memo',
      { etapas: [etapa(1, { camposRequeridos: ['nada'] })] },
      'etapas.0.camposRequeridos',
    ],
    ['orden con huecos', 'memo', { etapas: [etapa(1), etapa(3)] }, 'etapas'],
    [
      'adicional en administrativo',
      'memo',
      { etapas: [etapa(1), etapa(2, { esAdicional: true })] },
      'etapas',
    ],
    [
      'todas adicionales',
      'oc',
      { etapas: [etapa(1, { esAdicional: true })], umbrales: [{ montoDesde: '5', etapaOrden: 1 }] },
      'etapas',
    ],
    [
      'umbrales en administrativo',
      'memo',
      { etapas: [etapa(1)], umbrales: [{ montoDesde: '5', etapaOrden: 1 }] },
      'umbrales',
    ],
    ['umbrales mal tipados', 'oc', { etapas: [etapa(1)], umbrales: 'x' }, 'umbrales'],
    [
      'umbral que no es objeto',
      'oc',
      { etapas: [etapa(1)], umbrales: [1] },
      'umbrales.0.montoDesde',
    ],
    [
      'umbral en una etapa base',
      'oc',
      { etapas: [etapa(1)], umbrales: [{ montoDesde: '5', etapaOrden: 1 }] },
      'umbrales.0.etapaOrden',
    ],
    [
      'adicional sin umbral',
      'oc',
      { etapas: [etapa(1), etapa(2, { esAdicional: true })] },
      'umbrales',
    ],
    ['oficina inexistente', 'memo', { etapas: [etapa(1, { areaId: 'zzz' })] }, 'etapas.0.areaId'],
    ['rol inexistente', 'memo', { etapas: [etapa(1, { rolId: 'zzz' })] }, 'etapas.0.rolId'],
  ])('rechaza con 422: %s', async (_nombre, tipoId, cuerpo, campo) => {
    const error = await servicio.publicar(tipoId, cuerpo, actor).catch((e) => e);
    expect(error).toBeInstanceOf(ErrorDeValidacion);
    expect(error.detalles.map((d: { campo: string }) => d.campo)).toContain(campo);
    expect(repo.flujos).toHaveLength(0);
    expect(bitacora.registros).toHaveLength(0);
  });

  it('un cuerpo que no es objeto responde 422 y un tipo inexistente, 404', async () => {
    await expect(servicio.publicar('memo', 'x', actor)).rejects.toBeInstanceOf(ErrorDeValidacion);
    await expect(servicio.publicar('nada', {}, actor)).rejects.toBeInstanceOf(ErrorNoEncontrado);
    await expect(servicio.listarVersiones('nada')).rejects.toBeInstanceOf(ErrorNoEncontrado);
    await expect(servicio.vigente('memo')).rejects.toBeInstanceOf(ErrorNoEncontrado);
    await expect(servicio.flujoPorId('nada')).rejects.toBeInstanceOf(ErrorNoEncontrado);
  });
});

describe('TEC: advertencias de BR-43', () => {
  it('avisa de la etapa sin usuarios con el rol y de la oficina desactivada, sin bloquear', async () => {
    const r = await servicio.publicar(
      'memo',
      { etapas: [etapa(1), etapa(2, { areaId: 'ger' }), etapa(3, { areaId: 'baja' })] },
      actor,
    );
    expect(r.flujo.version).toBe(1);
    expect(r.advertencias).toEqual([
      {
        codigo: 'ETAPA_SIN_USUARIOS',
        regla: 'BR-43',
        etapaOrden: 2,
        mensaje: 'La etapa 2 no tiene usuarios activos con el rol REVISOR en GER',
      },
      expect.objectContaining({ codigo: 'OFICINA_INACTIVA', etapaOrden: 3 }),
    ]);
    expect((await servicio.vigente('memo')).advertencias).toHaveLength(2);
  });

  it('avisa al desactivar una oficina que usa un flujo vigente', async () => {
    await servicio.publicar('memo', { etapas: [etapa(1)] }, actor);
    expect(await servicio.advertenciasDeOficina('leg')).toEqual([
      expect.objectContaining({
        regla: 'BR-43',
        mensaje: 'La oficina LEG la usa el flujo vigente de MEMO',
      }),
    ]);
    expect(await servicio.advertenciasDeOficina('ger')).toEqual([]);
  });
});
