import { exigirVersion, type ConVersiones } from '../concurrencia.js';
import { TIPOS_MOTIVO, type TipoMotivo } from '@sgd/shared';
import type { Bitacora, Transaccion, UnidadDeTrabajo } from '../bitacora/puertos.js';
import { definicionDe, validarParametro } from '../../dominio/configuracion/parametros.js';
import {
  ErrorDeValidacion,
  ErrorDuplicado,
  ErrorNoEncontrado,
  type DetalleError,
} from '../errores.js';
import { crearRegistroDeCambios } from '../registro-cambios.js';
import type { Actor } from '../seguridad/servicio-seguridad.js';
import type {
  FeriadoFila,
  FiltroFeriados,
  FiltroMotivos,
  MotivoFila,
  RepositorioConfiguracion,
} from './puertos.js';

export type DependenciasConfiguracion = {
  unidadDeTrabajo: UnidadDeTrabajo;
  bitacora: Bitacora;
  repositorio: RepositorioConfiguracion;
  nuevoId: () => string;
  /**
   * Se llama al confirmar un cambio que mueve los plazos (BR-46, BR-90): lanza el job de plazos,
   * que recalcula los documentos en curso. No espera su resultado.
   */
  alCambiarPlazos?: (motivo: 'feriado' | 'parametro') => void;
} & ConVersiones;

const CODIGO_MOTIVO = /^[A-Z][A-Z0-9_]{1,39}$/;
const invalido = (campo: string, codigo: string, mensaje: string): DetalleError => ({
  campo,
  codigo,
  mensaje,
});

/** `AAAA-MM-DD` que existe en el calendario. */
function fechaValida(valor: unknown): string {
  const fecha = typeof valor === 'string' ? new Date(`${valor}T00:00:00Z`) : null;
  const ok =
    typeof valor === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(valor) &&
    fecha !== null &&
    !Number.isNaN(fecha.getTime()) &&
    fecha.toISOString().startsWith(valor);
  if (!ok) {
    throw new ErrorDeValidacion([
      invalido('fecha', 'formato', 'La fecha es AAAA-MM-DD y debe existir en el calendario.'),
    ]);
  }
  return valor;
}

function descripcionValida(valor: unknown, max: number): string {
  const t = typeof valor === 'string' ? valor.trim() : '';
  if (!t || t.length > max) {
    throw new ErrorDeValidacion([
      invalido(
        'descripcion',
        'longitud',
        `La descripción es obligatoria (hasta ${max} caracteres).`,
      ),
    ]);
  }
  return t;
}

function activoValido(valor: unknown): boolean {
  if (typeof valor !== 'boolean') {
    throw new ErrorDeValidacion([invalido('activo', 'tipo', 'activo es verdadero o falso.')]);
  }
  return valor;
}

function rechazarInmutables(cambios: object, inmutables: Record<string, string>) {
  const detalles = Object.entries(inmutables)
    .filter(([campo]) => campo in cambios)
    .map(([campo, mensaje]) => invalido(campo, 'no_permitido', mensaje));
  if (detalles.length) throw new ErrorDeValidacion(detalles);
}

export function crearServicioConfiguracion({
  unidadDeTrabajo,
  bitacora,
  repositorio: repo,
  nuevoId,
  alCambiarPlazos,
  versiones,
}: DependenciasConfiguracion) {
  const { registrar, registrarCambio } = crearRegistroDeCambios(bitacora);

  return {
    listarFeriados: (filtro: FiltroFeriados) => repo.listarFeriados(filtro),
    async feriadoPorId(id: string) {
      const f = await repo.feriadoPorId(id);
      if (!f) throw new ErrorNoEncontrado('El feriado no existe.');
      return f;
    },

    async crearFeriado(
      entrada: { fecha: unknown; descripcion: unknown },
      actor: Actor,
    ): Promise<FeriadoFila> {
      const feriado: FeriadoFila = {
        id: nuevoId(),
        fecha: fechaValida(entrada.fecha),
        descripcion: descripcionValida(entrada.descripcion, 200),
        activo: true,
      };
      const creado = await unidadDeTrabajo.ejecutar(async (tx) => {
        if (await repo.existeFecha(tx, feriado.fecha))
          throw new ErrorDuplicado('Ya existe un feriado en esa fecha.');
        await repo.crearFeriado(tx, feriado, actor.usuarioId);
        await registrar(tx, actor, 'feriado.crear', 'feriado', feriado.id, null, feriado);
        return feriado;
      });
      alCambiarPlazos?.('feriado');
      return creado;
    },

    async editarFeriado(
      id: string,
      cambios: Record<string, unknown>,
      actor: Actor,
      version?: Date,
    ): Promise<FeriadoFila> {
      const editado = await unidadDeTrabajo.ejecutar(async (tx) => {
        await exigirVersion(versiones, tx, 'feriado', id, version);
        const actual = await repo.feriadoTx(tx, id);
        if (!actual) throw new ErrorNoEncontrado('El feriado no existe.');
        const nuevo: FeriadoFila = { ...actual };
        if (cambios.fecha !== undefined) nuevo.fecha = fechaValida(cambios.fecha);
        if (cambios.descripcion !== undefined)
          nuevo.descripcion = descripcionValida(cambios.descripcion, 200);
        if (cambios.activo !== undefined) nuevo.activo = activoValido(cambios.activo);
        if (JSON.stringify(nuevo) === JSON.stringify(actual)) return actual;
        if (nuevo.fecha !== actual.fecha && (await repo.existeFecha(tx, nuevo.fecha, id)))
          throw new ErrorDuplicado('Ya existe un feriado en esa fecha.');
        await repo.actualizarFeriado(
          tx,
          id,
          { fecha: nuevo.fecha, descripcion: nuevo.descripcion, activo: nuevo.activo },
          actor.usuarioId,
        );
        await registrarCambio(tx, actor, 'feriado', actual, nuevo);
        return nuevo;
      });
      alCambiarPlazos?.('feriado');
      return editado;
    },

    listarMotivos: (filtro: FiltroMotivos) => repo.listarMotivos(filtro),

    async crearMotivo(
      entrada: { tipo: unknown; codigo: unknown; descripcion: unknown },
      actor: Actor,
    ): Promise<MotivoFila> {
      if (!(TIPOS_MOTIVO as readonly unknown[]).includes(entrada.tipo)) {
        throw new ErrorDeValidacion([
          invalido('tipo', 'valor', `El tipo es ${TIPOS_MOTIVO.join(', ')}.`),
        ]);
      }
      const codigo = typeof entrada.codigo === 'string' ? entrada.codigo.trim().toUpperCase() : '';
      if (!CODIGO_MOTIVO.test(codigo)) {
        throw new ErrorDeValidacion([
          invalido(
            'codigo',
            'formato',
            'El código usa 2 a 40 letras mayúsculas, números o guion bajo, empezando por una letra.',
          ),
        ]);
      }
      const motivo: MotivoFila = {
        id: nuevoId(),
        tipo: entrada.tipo as TipoMotivo,
        codigo,
        descripcion: descripcionValida(entrada.descripcion, 200),
        activo: true,
      };
      return unidadDeTrabajo.ejecutar(async (tx) => {
        if (await repo.existeMotivo(tx, motivo.tipo, motivo.codigo))
          throw new ErrorDuplicado(`Ya existe el motivo ${motivo.codigo} de tipo ${motivo.tipo}.`);
        await repo.crearMotivo(tx, motivo, actor.usuarioId);
        await registrar(tx, actor, 'motivo.crear', 'motivo', motivo.id, null, motivo);
        return motivo;
      });
    },

    async editarMotivo(
      id: string,
      cambios: Record<string, unknown>,
      actor: Actor,
      version?: Date,
    ): Promise<MotivoFila> {
      rechazarInmutables(cambios, {
        tipo: 'El tipo de un motivo no cambia: altera la agrupación del SIG.',
        codigo: 'El código de un motivo no cambia: altera la agrupación del SIG.',
      });
      return unidadDeTrabajo.ejecutar(async (tx) => {
        await exigirVersion(versiones, tx, 'motivo', id, version);
        const actual = await repo.motivoTx(tx, id);
        if (!actual) throw new ErrorNoEncontrado('El motivo no existe.');
        const nuevo: MotivoFila = { ...actual };
        if (cambios.descripcion !== undefined)
          nuevo.descripcion = descripcionValida(cambios.descripcion, 200);
        if (cambios.activo !== undefined) nuevo.activo = activoValido(cambios.activo);
        if (JSON.stringify(nuevo) === JSON.stringify(actual)) return actual;
        await repo.actualizarMotivo(
          tx,
          id,
          { descripcion: nuevo.descripcion, activo: nuevo.activo },
          actor.usuarioId,
        );
        await registrarCambio(tx, actor, 'motivo', actual, nuevo);
        return nuevo;
      });
    },

    listarParametros: () => repo.listarParametros(),
    async parametroPorClave(clave: string) {
      const p = await repo.parametroPorClave(clave);
      if (!p) throw new ErrorNoEncontrado('El parámetro no existe.');
      return p;
    },

    /** BR-90: solo cambia el valor, dentro de su rango; las claves son fijas. */
    async editarParametro(clave: string, valor: unknown, actor: Actor, version?: Date) {
      const def = definicionDe(clave);
      if (!def) throw new ErrorNoEncontrado('El parámetro no existe.');
      const r = validarParametro(def, valor);
      if (!r.ok) throw new ErrorDeValidacion([invalido('valor', 'rango', r.mensaje)]);
      const editado = await unidadDeTrabajo.ejecutar(async (tx: Transaccion) => {
        await exigirVersion(versiones, tx, 'parametro', clave, version);
        const actual = await repo.parametroTx(tx, clave);
        if (!actual) throw new ErrorNoEncontrado('El parámetro no existe.');
        if (actual.valor === r.valor) return actual;
        await repo.actualizarParametro(tx, clave, r.valor, actor.usuarioId);
        await registrar(
          tx,
          actor,
          'parametro.editar',
          'parametro',
          clave,
          { valor: actual.valor },
          { valor: r.valor },
        );
        // Se relee para devolver la versión nueva (`ETag`, docs/05 §1).
        return (await repo.parametroTx(tx, clave)) ?? actual;
      });
      // BR-90 (API-12): el plazo y el porcentaje de aviso mueven los documentos en curso.
      if (clave === 'plazo_oficina_dias' || clave === 'semaforo_porcentaje_aviso')
        alCambiarPlazos?.('parametro');
      return editado;
    },
  };
}
export type ServicioConfiguracion = ReturnType<typeof crearServicioConfiguracion>;
