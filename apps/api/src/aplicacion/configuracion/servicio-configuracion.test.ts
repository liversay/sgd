import { beforeEach, describe, expect, it } from 'vitest';
import { BitacoraEnMemoria } from '../../../test/falsos/bitacora-en-memoria.js';
import { RepositorioConfiguracionEnMemoria } from '../../../test/falsos/repositorio-configuracion-en-memoria.js';
import { ErrorDeValidacion, ErrorDuplicado, ErrorNoEncontrado } from '../errores.js';
import type { Actor } from '../seguridad/servicio-seguridad.js';
import { crearServicioConfiguracion } from './servicio-configuracion.js';

const actor: Actor = {
  usuarioId: 'admin',
  contexto: { ip: null, userAgent: null, requestId: null },
};
let repo: RepositorioConfiguracionEnMemoria;
let bitacora: BitacoraEnMemoria;
let servicio: ReturnType<typeof crearServicioConfiguracion>;
let n: number;
const acciones = () => bitacora.registros.map((r) => r.evento.accion);

beforeEach(() => {
  repo = new RepositorioConfiguracionEnMemoria();
  bitacora = new BitacoraEnMemoria();
  n = 0;
  servicio = crearServicioConfiguracion({
    unidadDeTrabajo: bitacora,
    bitacora,
    repositorio: repo,
    nuevoId: () => `id-${++n}`,
  });
});

describe('feriados (BR-46, BR-50)', () => {
  it('CA-CFG-01: registra un feriado activo y deja el evento de creación', async () => {
    const f = await servicio.crearFeriado(
      { fecha: '2026-12-24', descripcion: ' Nochebuena ' },
      actor,
    );
    expect(f).toEqual({ id: 'id-1', fecha: '2026-12-24', descripcion: 'Nochebuena', activo: true });
    expect(acciones()).toEqual(['feriado.crear']);
    expect(await servicio.feriadoPorId('id-1')).toEqual(f);
    await expect(servicio.feriadoPorId('nada')).rejects.toBeInstanceOf(ErrorNoEncontrado);
  });

  it('CA-CFG-01: dos feriados no comparten fecha', async () => {
    await servicio.crearFeriado({ fecha: '2026-12-08', descripcion: 'Día de la Madre' }, actor);
    await expect(
      servicio.crearFeriado({ fecha: '2026-12-08', descripcion: 'Otro' }, actor),
    ).rejects.toBeInstanceOf(ErrorDuplicado);
  });

  it.each(['2026-13-01', '2026-02-30', '24/12/2026', '', 20261224, null])(
    'CA-CFG-01: la fecha %s no es válida',
    async (fecha) => {
      await expect(
        servicio.crearFeriado({ fecha, descripcion: 'x' }, actor),
      ).rejects.toBeInstanceOf(ErrorDeValidacion);
    },
  );

  it('CA-CFG-01: la descripción es obligatoria y de hasta 200 caracteres', async () => {
    for (const descripcion of ['', '  ', 'x'.repeat(201), 5]) {
      await expect(
        servicio.crearFeriado({ fecha: '2026-12-25', descripcion }, actor),
      ).rejects.toBeInstanceOf(ErrorDeValidacion);
    }
  });

  it('CA-CFG-01: editar la descripción deja antes y después en la bitácora', async () => {
    const f = await servicio.crearFeriado({ fecha: '2026-12-25', descripcion: 'Feriado' }, actor);
    await servicio.editarFeriado(f.id, { descripcion: 'Navidad' }, actor);
    const { antes, despues } = bitacora.registros[1]!.evento;
    expect(acciones()).toEqual(['feriado.crear', 'feriado.editar']);
    expect(antes).toMatchObject({ descripcion: 'Feriado' });
    expect(despues).toMatchObject({ descripcion: 'Navidad' });
    expect(await servicio.editarFeriado(f.id, { descripcion: 'Navidad' }, actor)).toMatchObject({
      descripcion: 'Navidad',
    });
    expect(acciones()).toHaveLength(2);
  });

  it('CA-CFG-01: desactivar, reactivar y mover de fecha; no se pisa otra fecha', async () => {
    const a = await servicio.crearFeriado({ fecha: '2026-12-08', descripcion: 'A' }, actor);
    const b = await servicio.crearFeriado({ fecha: '2026-12-25', descripcion: 'B' }, actor);
    expect((await servicio.editarFeriado(a.id, { activo: false }, actor)).activo).toBe(false);
    await servicio.editarFeriado(a.id, { activo: true }, actor);
    expect(acciones()).toContain('feriado.desactivar');
    expect(acciones()).toContain('feriado.activar');
    await expect(
      servicio.editarFeriado(b.id, { fecha: '2026-12-08' }, actor),
    ).rejects.toBeInstanceOf(ErrorDuplicado);
    expect((await servicio.editarFeriado(b.id, { fecha: '2026-12-26' }, actor)).fecha).toBe(
      '2026-12-26',
    );
    await expect(servicio.editarFeriado(b.id, { activo: 'no' }, actor)).rejects.toBeInstanceOf(
      ErrorDeValidacion,
    );
    await expect(servicio.editarFeriado('nada', { activo: false }, actor)).rejects.toBeInstanceOf(
      ErrorNoEncontrado,
    );
    expect(await servicio.listarFeriados({ anio: 2026, activo: true })).toHaveLength(2);
    expect(await servicio.listarFeriados({ anio: 2027 })).toEqual([]);
  });
});

describe('motivos (BR-34, BR-35, BR-50, BR-51)', () => {
  const nuevo = (extra = {}) => ({
    tipo: 'ANULACION',
    codigo: 'duplicado',
    descripcion: 'Documento duplicado',
    ...extra,
  });

  it('CA-CFG-03: crea un motivo de su tipo y se filtra por tipo', async () => {
    const m = await servicio.crearMotivo(nuevo(), actor);
    expect(m).toMatchObject({ tipo: 'ANULACION', codigo: 'DUPLICADO', activo: true });
    expect(acciones()).toEqual(['motivo.crear']);
    expect(await servicio.listarMotivos({ tipo: 'ANULACION' })).toHaveLength(1);
    expect(await servicio.listarMotivos({ tipo: 'RECHAZO' })).toEqual([]);
    expect(await servicio.listarMotivos({ q: 'duplicado' })).toHaveLength(1);
  });

  it('CA-CFG-03: el mismo tipo y código se rechaza; el código puede repetirse en otro tipo', async () => {
    await servicio.crearMotivo(nuevo(), actor);
    await expect(servicio.crearMotivo(nuevo(), actor)).rejects.toBeInstanceOf(ErrorDuplicado);
    await expect(servicio.crearMotivo(nuevo({ tipo: 'RECHAZO' }), actor)).resolves.toBeDefined();
  });

  it.each([{ tipo: 'OTRO' }, { codigo: '1x' }, { codigo: 5 }, { descripcion: '' }])(
    'CA-CFG-03: %j se rechaza',
    async (extra) => {
      await expect(servicio.crearMotivo(nuevo(extra), actor)).rejects.toBeInstanceOf(
        ErrorDeValidacion,
      );
    },
  );

  it('CA-CFG-03: desactivar un motivo lo conserva; tipo y código no cambian', async () => {
    const m = await servicio.crearMotivo(
      nuevo({ tipo: 'RECHAZO', codigo: 'NO_CORRESPONDE' }),
      actor,
    );
    for (const cambio of [{ tipo: 'ANULACION' }, { codigo: 'OTRO' }]) {
      await expect(servicio.editarMotivo(m.id, cambio, actor)).rejects.toMatchObject({
        detalles: [{ codigo: 'no_permitido' }],
      });
    }
    expect((await servicio.editarMotivo(m.id, { activo: false }, actor)).activo).toBe(false);
    expect(acciones()).toContain('motivo.desactivar');
    expect(repo.motivos).toHaveLength(1);
    const e = await servicio.editarMotivo(m.id, { descripcion: 'Otra' }, actor);
    expect(e.descripcion).toBe('Otra');
    expect(await servicio.editarMotivo(m.id, {}, actor)).toEqual(e);
    await expect(servicio.editarMotivo('nada', { activo: true }, actor)).rejects.toBeInstanceOf(
      ErrorNoEncontrado,
    );
  });
});

describe('parámetros (BR-90, BR-63)', () => {
  it('CA-CFG-04: lista los ocho parámetros por defecto', async () => {
    expect(await servicio.listarParametros()).toHaveLength(8);
    expect((await servicio.parametroPorClave('plazo_oficina_dias')).valor).toBe(30);
    await expect(servicio.parametroPorClave('otra')).rejects.toBeInstanceOf(ErrorNoEncontrado);
  });

  it('CA-CFG-05: el cambio queda en la bitácora con la clave y los valores antes y después', async () => {
    const p = await servicio.editarParametro('semaforo_porcentaje_aviso', 60, actor);
    expect(p.valor).toBe(60);
    expect((await servicio.parametroPorClave('semaforo_porcentaje_aviso')).valor).toBe(60);
    expect(bitacora.registros[0]!.evento).toMatchObject({
      accion: 'parametro.editar',
      entidad: 'parametro',
      entidadId: 'semaforo_porcentaje_aviso',
      antes: { valor: 75 },
      despues: { valor: 60 },
    });
    await servicio.editarParametro('semaforo_porcentaje_aviso', 60, actor);
    expect(acciones()).toHaveLength(1);
  });

  it('CA-CFG-05: un valor fuera de rango se rechaza y el parámetro conserva el suyo', async () => {
    for (const [clave, valor] of [
      ['zona_horaria', 'UTC'],
      ['plazo_oficina_dias', 366],
      ['plazo_oficina_dias', 2.5],
      ['sig_meta_a_tiempo', 101],
    ] as const) {
      await expect(servicio.editarParametro(clave, valor, actor)).rejects.toBeInstanceOf(
        ErrorDeValidacion,
      );
    }
    expect((await servicio.parametroPorClave('plazo_oficina_dias')).valor).toBe(30);
    expect(acciones()).toEqual([]);
  });

  it('CA-CFG-05: las claves son fijas', async () => {
    await expect(servicio.editarParametro('nueva_clave', 1, actor)).rejects.toBeInstanceOf(
      ErrorNoEncontrado,
    );
    repo.parametros = [];
    await expect(servicio.editarParametro('pdf_max_mb', 5, actor)).rejects.toBeInstanceOf(
      ErrorNoEncontrado,
    );
  });
});
