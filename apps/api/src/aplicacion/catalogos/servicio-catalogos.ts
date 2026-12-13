import type {
  Bitacora,
  JsonEstructurado,
  Transaccion,
  UnidadDeTrabajo,
} from '../bitacora/puertos.js';
import {
  ErrorDeRegla,
  ErrorDeValidacion,
  ErrorDuplicado,
  ErrorNoEncontrado,
  type DetalleError,
} from '../errores.js';
import type { Actor } from '../seguridad/servicio-seguridad.js';
import type { AreaFila, FiltroTerceros, RepositorioCatalogos, TerceroFila } from './puertos.js';

export type DependenciasCatalogos = {
  unidadDeTrabajo: UnidadDeTrabajo;
  bitacora: Bitacora;
  repositorio: RepositorioCatalogos;
  nuevoId: () => string;
};

const CODIGO_AREA = /^[A-Z0-9][A-Z0-9_-]{1,29}$/;
const SIN_JEFE = 'Toda oficina activa tiene un jefe: debe indicar un usuario activo (BR-42).';

const json = (fila: object): JsonEstructurado => ({ ...fila }) as JsonEstructurado;
const invalido = (campo: string, codigo: string, mensaje: string): DetalleError => ({
  campo,
  codigo,
  mensaje,
});

export function crearServicioCatalogos({
  unidadDeTrabajo,
  bitacora,
  repositorio: repo,
  nuevoId,
}: DependenciasCatalogos) {
  const registrar = (
    tx: Transaccion,
    actor: Actor,
    accion: string,
    entidad: string,
    entidadId: string,
    antes: object | null,
    despues: object | null,
  ) =>
    bitacora.registrar(
      tx,
      {
        usuarioId: actor.usuarioId,
        accion,
        entidad,
        entidadId,
        antes: antes && json(antes),
        despues: despues && json(despues),
      },
      actor.contexto,
    );

  /** Registra un evento por cada aspecto que cambió: activar/desactivar y editar. */
  async function registrarCambio<T extends { id: string; activo: boolean }>(
    tx: Transaccion,
    actor: Actor,
    entidad: string,
    antes: T,
    despues: T,
  ) {
    const { activo: aa, ...restoAntes } = antes;
    const { activo: da, ...restoDespues } = despues;
    if (JSON.stringify(restoAntes) !== JSON.stringify(restoDespues)) {
      await registrar(tx, actor, `${entidad}.editar`, entidad, antes.id, antes, despues);
    }
    if (aa !== da) {
      await registrar(
        tx,
        actor,
        `${entidad}.${da ? 'activar' : 'desactivar'}`,
        entidad,
        antes.id,
        antes,
        despues,
      );
    }
  }

  async function exigirJefe(tx: Transaccion, jefeId: string | null | undefined) {
    if (!jefeId || !(await repo.usuarioActivoExiste(tx, jefeId)))
      throw new ErrorDeRegla('BR-42', SIN_JEFE);
  }

  /** Una oficina no puede ser su propio ancestro. */
  function exigirSinCiclo(areas: AreaFila[], id: string, padreId: string | null) {
    const porId = new Map(areas.map((a) => [a.id, a]));
    for (let actual = padreId; actual; actual = porId.get(actual)?.areaPadreId ?? null) {
      if (actual === id) {
        throw new ErrorDeValidacion([
          invalido(
            'areaPadreId',
            'ciclo',
            'La oficina padre no puede ser la propia oficina ni una descendiente.',
          ),
        ]);
      }
    }
  }

  return {
    listarAreas: () => repo.listarAreas(),
    async detalleDeArea(id: string) {
      const detalle = await repo.detalleDeArea(id);
      if (!detalle) throw new ErrorNoEncontrado('La oficina no existe.');
      return detalle;
    },

    async crearArea(
      entrada: {
        codigo: string;
        nombre: string;
        areaPadreId?: string | null;
        jefeUsuarioId?: string | null;
      },
      actor: Actor,
    ): Promise<AreaFila> {
      const codigo = entrada.codigo.trim().toUpperCase();
      const nombre = entrada.nombre.trim();
      const detalles: DetalleError[] = [];
      if (!CODIGO_AREA.test(codigo)) {
        detalles.push(
          invalido(
            'codigo',
            'formato',
            'El código usa 2 a 30 letras mayúsculas, números, guion o guion bajo.',
          ),
        );
      }
      if (!nombre || nombre.length > 120) {
        detalles.push(
          invalido('nombre', 'longitud', 'El nombre es obligatorio y tiene hasta 120 caracteres.'),
        );
      }
      if (detalles.length) throw new ErrorDeValidacion(detalles);

      return unidadDeTrabajo.ejecutar(async (tx) => {
        if (await repo.existeCodigoDeArea(tx, codigo))
          throw new ErrorDuplicado(`Ya existe la oficina ${codigo}.`);
        await exigirJefe(tx, entrada.jefeUsuarioId);
        const areas = await repo.listarAreasTx(tx);
        if (entrada.areaPadreId && !areas.some((a) => a.id === entrada.areaPadreId)) {
          throw new ErrorDeValidacion([
            invalido('areaPadreId', 'no_existe', 'La oficina padre no existe.'),
          ]);
        }
        const area: AreaFila = {
          id: nuevoId(),
          codigo,
          nombre,
          areaPadreId: entrada.areaPadreId ?? null,
          jefeUsuarioId: entrada.jefeUsuarioId!,
          activo: true,
        };
        await repo.crearArea(tx, area, actor.usuarioId);
        await registrar(tx, actor, 'area.crear', 'area', area.id, null, area);
        return area;
      });
    },

    async editarArea(
      id: string,
      cambios: {
        nombre?: string;
        areaPadreId?: string | null;
        jefeUsuarioId?: string | null;
        activo?: boolean;
      },
      actor: Actor,
    ): Promise<AreaFila> {
      const nombre = cambios.nombre?.trim();
      if (nombre !== undefined && (!nombre || nombre.length > 120)) {
        throw new ErrorDeValidacion([
          invalido('nombre', 'longitud', 'El nombre es obligatorio y tiene hasta 120 caracteres.'),
        ]);
      }
      return unidadDeTrabajo.ejecutar(async (tx) => {
        const areas = await repo.listarAreasTx(tx);
        const actual = areas.find((a) => a.id === id);
        if (!actual) throw new ErrorNoEncontrado('La oficina no existe.');
        const nueva: AreaFila = {
          ...actual,
          nombre: nombre ?? actual.nombre,
          areaPadreId: cambios.areaPadreId === undefined ? actual.areaPadreId : cambios.areaPadreId,
          jefeUsuarioId:
            cambios.jefeUsuarioId === undefined ? actual.jefeUsuarioId : cambios.jefeUsuarioId,
          activo: cambios.activo ?? actual.activo,
        };
        if (nueva.areaPadreId !== actual.areaPadreId) {
          if (nueva.areaPadreId && !areas.some((a) => a.id === nueva.areaPadreId)) {
            throw new ErrorDeValidacion([
              invalido('areaPadreId', 'no_existe', 'La oficina padre no existe.'),
            ]);
          }
          exigirSinCiclo(areas, id, nueva.areaPadreId);
        }
        // BR-42: la oficina activa tiene jefe y es un usuario activo.
        if (nueva.activo) {
          if (nueva.jefeUsuarioId !== actual.jefeUsuarioId || !actual.activo)
            await exigirJefe(tx, nueva.jefeUsuarioId);
          else if (!nueva.jefeUsuarioId) throw new ErrorDeRegla('BR-42', SIN_JEFE);
        }
        if (JSON.stringify(nueva) === JSON.stringify(actual)) return actual;

        await repo.actualizarArea(
          tx,
          id,
          {
            nombre: nueva.nombre,
            areaPadreId: nueva.areaPadreId,
            jefeUsuarioId: nueva.jefeUsuarioId,
            activo: nueva.activo,
          },
          actor.usuarioId,
        );
        await registrarCambio(tx, actor, 'area', actual, nueva);
        return nueva;
      });
    },

    listarTerceros: (filtro: FiltroTerceros) => repo.listarTerceros(filtro),
    async terceroPorId(id: string) {
      const t = await repo.terceroPorId(id);
      if (!t) throw new ErrorNoEncontrado('El tercero no existe.');
      return t;
    },

    async crearTercero(
      entrada: {
        tipoIdentificacion: string;
        identificacion: string;
        razonSocial: string;
        correo?: string | null;
        telefono?: string | null;
      },
      actor: Actor,
    ): Promise<TerceroFila> {
      const tercero: TerceroFila = {
        id: nuevoId(),
        tipoIdentificacion: entrada.tipoIdentificacion.trim().toUpperCase(),
        identificacion: entrada.identificacion.trim().toUpperCase(),
        razonSocial: entrada.razonSocial.trim(),
        correo: entrada.correo?.trim() || null,
        telefono: entrada.telefono?.trim() || null,
        activo: true,
      };
      validarTercero(tercero);
      return unidadDeTrabajo.ejecutar(async (tx) => {
        if (await repo.existeIdentificacion(tx, tercero.identificacion)) {
          throw new ErrorDuplicado('Ya existe un tercero con esa identificación.');
        }
        await repo.crearTercero(tx, tercero, actor.usuarioId);
        await registrar(tx, actor, 'tercero.crear', 'tercero', tercero.id, null, tercero);
        return tercero;
      });
    },

    async editarTercero(
      id: string,
      cambios: Partial<Omit<TerceroFila, 'id'>>,
      actor: Actor,
    ): Promise<TerceroFila> {
      return unidadDeTrabajo.ejecutar(async (tx) => {
        const actual = await repo.terceroTx(tx, id);
        if (!actual) throw new ErrorNoEncontrado('El tercero no existe.');
        const nuevo: TerceroFila = {
          ...actual,
          ...(cambios.tipoIdentificacion !== undefined && {
            tipoIdentificacion: cambios.tipoIdentificacion.trim().toUpperCase(),
          }),
          ...(cambios.identificacion !== undefined && {
            identificacion: cambios.identificacion.trim().toUpperCase(),
          }),
          ...(cambios.razonSocial !== undefined && { razonSocial: cambios.razonSocial.trim() }),
          ...(cambios.correo !== undefined && { correo: cambios.correo?.trim() || null }),
          ...(cambios.telefono !== undefined && { telefono: cambios.telefono?.trim() || null }),
          ...(cambios.activo !== undefined && { activo: cambios.activo }),
        };
        validarTercero(nuevo);
        if (JSON.stringify(nuevo) === JSON.stringify(actual)) return actual;
        if (
          nuevo.identificacion !== actual.identificacion &&
          (await repo.existeIdentificacion(tx, nuevo.identificacion, id))
        ) {
          throw new ErrorDuplicado('Ya existe un tercero con esa identificación.');
        }
        await repo.actualizarTercero(tx, id, nuevo, actor.usuarioId);
        await registrarCambio(tx, actor, 'tercero', actual, nuevo);
        return nuevo;
      });
    },
  };
}
export type ServicioCatalogos = ReturnType<typeof crearServicioCatalogos>;

function validarTercero(t: TerceroFila) {
  const detalles: DetalleError[] = [];
  if (!t.tipoIdentificacion || t.tipoIdentificacion.length > 20) {
    detalles.push(
      invalido(
        'tipoIdentificacion',
        'longitud',
        'El tipo de identificación es obligatorio (hasta 20 caracteres).',
      ),
    );
  }
  if (!t.identificacion || t.identificacion.length > 40) {
    detalles.push(
      invalido(
        'identificacion',
        'longitud',
        'La identificación es obligatoria (hasta 40 caracteres).',
      ),
    );
  }
  if (!t.razonSocial || t.razonSocial.length > 200) {
    detalles.push(
      invalido('razonSocial', 'longitud', 'La razón social es obligatoria (hasta 200 caracteres).'),
    );
  }
  if (t.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t.correo)) {
    detalles.push(invalido('correo', 'formato', 'El correo no es válido.'));
  }
  if (detalles.length) throw new ErrorDeValidacion(detalles);
}
