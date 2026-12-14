import { exigirVersion, type ConVersiones } from '../concurrencia.js';
import {
  CATEGORIAS,
  CLASES_VALOR,
  CLAVES_CAMPOS_BASE,
  TIPOS_DATO_CAMPO,
  type CategoriaDocumento,
  type ClaseValor,
  type TipoDatoCampo,
} from '@sgd/shared';
import type { Bitacora, Transaccion, UnidadDeTrabajo } from '../bitacora/puertos.js';
import {
  ErrorDeRegla,
  ErrorDeValidacion,
  ErrorDuplicado,
  ErrorNoEncontrado,
  type DetalleError,
} from '../errores.js';
import { crearRegistroDeCambios } from '../registro-cambios.js';
import type { Actor } from '../seguridad/servicio-seguridad.js';
import type {
  CampoFila,
  FiltroTipos,
  Opcion,
  RepositorioTipos,
  SubtipoFila,
  TipoFila,
  ValidacionCampo,
} from './puertos.js';

export type DependenciasTipos = {
  unidadDeTrabajo: UnidadDeTrabajo;
  bitacora: Bitacora;
  repositorio: RepositorioTipos;
  nuevoId: () => string;
} & ConVersiones;

const CODIGO = /^[A-Z][A-Z0-9_]{1,19}$/;
const CLAVE = /^[a-z][a-z0-9_]{0,49}$/;
const ORDEN_MAXIMO = 32767;
const MAX_REGEX = 200;
const MAX_OPCIONES = 100;
const SOLO_VALOR = 'Los subtipos solo existen en tipos de valor.';

const invalido = (campo: string, codigo: string, mensaje: string): DetalleError => ({
  campo,
  codigo,
  mensaje,
});
const noPermitido = (campo: string, mensaje: string) => invalido(campo, 'no_permitido', mensaje);
const esTexto = (v: unknown): v is string => typeof v === 'string';
const esNumero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Falla con `422` si el cuerpo trae un campo que no se puede cambiar (BR-12, BR-20). */
function rechazarInmutables(cambios: object, inmutables: Record<string, string>) {
  const detalles = Object.entries(inmutables)
    .filter(([campo]) => campo in cambios)
    .map(([campo, mensaje]) => noPermitido(campo, mensaje));
  if (detalles.length) throw new ErrorDeValidacion(detalles);
}

function textoObligatorio(valor: unknown, campo: string, max: number, etiqueta: string) {
  const t = esTexto(valor) ? valor.trim() : '';
  if (!t || t.length > max) {
    throw new ErrorDeValidacion([
      invalido(campo, 'longitud', `${etiqueta} es obligatorio y tiene hasta ${max} caracteres.`),
    ]);
  }
  return t;
}

function textoOpcional(valor: unknown, campo: string, max: number, etiqueta: string) {
  if (valor === undefined || valor === null) return null;
  const t = esTexto(valor) ? valor.trim() : null;
  if (t === null || t.length > max) {
    throw new ErrorDeValidacion([
      invalido(campo, 'longitud', `${etiqueta} tiene hasta ${max} caracteres.`),
    ]);
  }
  return t || null;
}

function codigoValido(valor: unknown, etiqueta: string) {
  const codigo = esTexto(valor) ? valor.trim().toUpperCase() : '';
  if (!CODIGO.test(codigo)) {
    throw new ErrorDeValidacion([
      invalido(
        'codigo',
        'formato',
        `${etiqueta}: use 2 a 20 letras mayúsculas, números o guion bajo, empezando por una letra.`,
      ),
    ]);
  }
  return codigo;
}

function claseDeValorValida(valor: unknown): ClaseValor {
  if (!esTexto(valor) || !(CLASES_VALOR as readonly string[]).includes(valor)) {
    throw new ErrorDeValidacion([
      invalido(
        'claseValor',
        'obligatorio',
        `La clase de valor es obligatoria en los tipos de valor: ${CLASES_VALOR.join(', ')} (BR-24).`,
      ),
    ]);
  }
  return valor as ClaseValor;
}

/** `validacion` coherente con el tipo de dato (docs/05 §6.6). */
function validacionValida(tipoDato: TipoDatoCampo, bruta: unknown): ValidacionCampo | null {
  if (bruta === undefined || bruta === null) return null;
  const errores = (mensaje: string) =>
    new ErrorDeValidacion([invalido('validacion', 'formato', mensaje)]);
  if (typeof bruta !== 'object' || Array.isArray(bruta))
    throw errores('La validación es un objeto.');
  const permitidas: string[] =
    tipoDato === 'numero' || tipoDato === 'decimal'
      ? ['min', 'max']
      : tipoDato === 'texto' || tipoDato === 'texto_largo'
        ? ['longitudMax', 'regex']
        : [];
  const v = bruta as Record<string, unknown>;
  const fuera = Object.keys(v).filter((k) => v[k] !== undefined && !permitidas.includes(k));
  if (fuera.length) {
    throw errores(
      `La validación ${fuera.join(', ')} no aplica al tipo de dato ${tipoDato}${
        permitidas.length ? `; admite ${permitidas.join(', ')}` : ''
      }.`,
    );
  }
  const r: ValidacionCampo = {};
  for (const k of ['min', 'max'] as const) {
    if (v[k] === undefined || v[k] === null) continue;
    if (!esNumero(v[k])) throw errores(`${k} debe ser un número.`);
    r[k] = v[k];
  }
  if (r.min !== undefined && r.max !== undefined && r.min > r.max)
    throw errores('min no puede ser mayor que max.');
  if (v.longitudMax !== undefined && v.longitudMax !== null) {
    if (!esNumero(v.longitudMax) || !Number.isInteger(v.longitudMax) || v.longitudMax < 1)
      throw errores('longitudMax es un entero positivo.');
    r.longitudMax = v.longitudMax;
  }
  if (v.regex !== undefined && v.regex !== null) {
    if (!esTexto(v.regex) || !v.regex || v.regex.length > MAX_REGEX)
      throw errores(`regex es un texto de hasta ${MAX_REGEX} caracteres.`);
    try {
      new RegExp(v.regex);
    } catch {
      throw errores('regex no es una expresión regular válida.');
    }
    r.regex = v.regex;
  }
  return Object.keys(r).length ? r : null;
}

/** Opciones de una lista: obligatorias y no vacías para `lista` y `lista_multiple`, y solo para ellas. */
function opcionesValidas(tipoDato: TipoDatoCampo, brutas: unknown): Opcion[] | null {
  const esLista = tipoDato === 'lista' || tipoDato === 'lista_multiple';
  const error = (mensaje: string) =>
    new ErrorDeValidacion([invalido('opciones', 'formato', mensaje)]);
  if (!esLista) {
    if (brutas === undefined || brutas === null || (Array.isArray(brutas) && !brutas.length))
      return null;
    throw error('Solo las listas llevan opciones.');
  }
  if (!Array.isArray(brutas) || !brutas.length || brutas.length > MAX_OPCIONES) {
    throw error(`Una lista necesita de 1 a ${MAX_OPCIONES} opciones.`);
  }
  const vistos = new Set<string>();
  return brutas.map((o: unknown) => {
    const x = o as Record<string, unknown> | null;
    const valor = esTexto(x?.valor) ? x.valor.trim() : '';
    const etiqueta = esTexto(x?.etiqueta) ? x.etiqueta.trim() : '';
    if (!valor || valor.length > 100 || !etiqueta || etiqueta.length > 200)
      throw error('Cada opción lleva valor (hasta 100) y etiqueta (hasta 200 caracteres).');
    if (vistos.has(valor)) throw error(`El valor «${valor}» está repetido en las opciones.`);
    vistos.add(valor);
    return { valor, etiqueta };
  });
}

function ordenValido(valor: unknown): number {
  if (!esNumero(valor) || !Number.isInteger(valor) || valor < 1 || valor > ORDEN_MAXIMO) {
    throw new ErrorDeValidacion([
      invalido('orden', 'rango', `El orden es un entero de 1 a ${ORDEN_MAXIMO}.`),
    ]);
  }
  return valor;
}

function booleano(valor: unknown, campo: string): boolean {
  if (typeof valor !== 'boolean') {
    throw new ErrorDeValidacion([invalido(campo, 'tipo', `${campo} es verdadero o falso.`)]);
  }
  return valor;
}

export type EntradaTipo = {
  categoria: CategoriaDocumento;
  codigo: string;
  nombre: string;
  descripcion?: string | null;
  confidencialPorDefecto: boolean;
  claseValor?: ClaseValor | null;
};
export type CambiosTipo = Partial<{
  nombre: string;
  descripcion: string | null;
  confidencialPorDefecto: boolean;
  claseValor: ClaseValor | null;
  activo: boolean;
}> &
  Record<string, unknown>;
export type EntradaCampo = {
  clave: string;
  etiqueta: string;
  tipoDato: TipoDatoCampo;
  obligatorio?: boolean;
  orden?: number;
  opciones?: Opcion[] | null;
  validacion?: ValidacionCampo | null;
  ayuda?: string | null;
};
export type CambiosCampo = Partial<{
  etiqueta: string;
  obligatorio: boolean;
  orden: number;
  opciones: Opcion[] | null;
  validacion: ValidacionCampo | null;
  ayuda: string | null;
  activo: boolean;
}> &
  Record<string, unknown>;

export function crearServicioTipos({
  unidadDeTrabajo,
  bitacora,
  repositorio: repo,
  nuevoId,
  versiones,
}: DependenciasTipos) {
  const { registrar, registrarCambio } = crearRegistroDeCambios(bitacora);

  async function tipoOFalla(tx: Transaccion, id: string): Promise<TipoFila> {
    const tipo = await repo.tipoTx(tx, id);
    if (!tipo) throw new ErrorNoEncontrado('El tipo de documento no existe.');
    return tipo;
  }

  return {
    listarTipos: (filtro: FiltroTipos) => repo.listarTipos(filtro),
    async tipoPorId(id: string) {
      const tipo = await repo.tipoPorId(id);
      if (!tipo) throw new ErrorNoEncontrado('El tipo de documento no existe.');
      return tipo;
    },

    async crearTipo(entrada: EntradaTipo, actor: Actor): Promise<TipoFila> {
      if (!(CATEGORIAS as readonly string[]).includes(entrada.categoria)) {
        throw new ErrorDeValidacion([
          invalido('categoria', 'valor', `La categoría es ${CATEGORIAS.join(' o ')} (BR-10).`),
        ]);
      }
      const esValor = entrada.categoria === 'VALOR';
      const tipo: TipoFila = {
        id: nuevoId(),
        categoria: entrada.categoria,
        codigo: codigoValido(entrada.codigo, 'El código del tipo'),
        claseValor: null,
        nombre: textoObligatorio(entrada.nombre, 'nombre', 120, 'El nombre'),
        descripcion: textoOpcional(entrada.descripcion, 'descripcion', 2000, 'La descripción'),
        confidencialPorDefecto: booleano(entrada.confidencialPorDefecto, 'confidencialPorDefecto'),
        activo: true,
      };
      if (esValor) tipo.claseValor = claseDeValorValida(entrada.claseValor);
      else if (entrada.claseValor !== undefined && entrada.claseValor !== null) {
        throw new ErrorDeValidacion([
          noPermitido('claseValor', 'Solo los tipos de valor tienen clase de valor (BR-24).'),
        ]);
      }
      return unidadDeTrabajo.ejecutar(async (tx) => {
        if (await repo.existeCodigoDeTipo(tx, tipo.codigo))
          throw new ErrorDuplicado(`Ya existe el tipo ${tipo.codigo}.`);
        await repo.crearTipo(tx, tipo, actor.usuarioId);
        await registrar(tx, actor, 'tipo.crear', 'tipo', tipo.id, null, tipo);
        return tipo;
      });
    },

    async editarTipo(
      id: string,
      cambios: CambiosTipo,
      actor: Actor,
      version?: Date,
    ): Promise<TipoFila> {
      rechazarInmutables(cambios, {
        categoria: 'La categoría de un tipo no cambia (BR-12).',
        codigo: 'El código de un tipo no cambia.',
      });
      return unidadDeTrabajo.ejecutar(async (tx) => {
        await exigirVersion(versiones, tx, 'tipo_documento', id, version);
        const actual = await tipoOFalla(tx, id);
        const nuevo: TipoFila = { ...actual };
        if (cambios.nombre !== undefined)
          nuevo.nombre = textoObligatorio(cambios.nombre, 'nombre', 120, 'El nombre');
        if (cambios.descripcion !== undefined)
          nuevo.descripcion = textoOpcional(
            cambios.descripcion,
            'descripcion',
            2000,
            'La descripción',
          );
        if (cambios.confidencialPorDefecto !== undefined)
          nuevo.confidencialPorDefecto = booleano(
            cambios.confidencialPorDefecto,
            'confidencialPorDefecto',
          );
        if (cambios.activo !== undefined) nuevo.activo = booleano(cambios.activo, 'activo');
        if (cambios.claseValor !== undefined) {
          if (actual.categoria !== 'VALOR') {
            throw new ErrorDeValidacion([
              noPermitido('claseValor', 'Solo los tipos de valor tienen clase de valor (BR-24).'),
            ]);
          }
          nuevo.claseValor = claseDeValorValida(cambios.claseValor);
        }
        if (JSON.stringify(nuevo) === JSON.stringify(actual)) return actual;
        await repo.actualizarTipo(
          tx,
          id,
          {
            nombre: nuevo.nombre,
            descripcion: nuevo.descripcion,
            confidencialPorDefecto: nuevo.confidencialPorDefecto,
            claseValor: nuevo.claseValor,
            activo: nuevo.activo,
          },
          actor.usuarioId,
        );
        await registrarCambio(tx, actor, 'tipo', actual, nuevo);
        return nuevo;
      });
    },

    async listarSubtipos(tipoId: string) {
      if (!(await repo.tipoPorId(tipoId)))
        throw new ErrorNoEncontrado('El tipo de documento no existe.');
      return repo.listarSubtipos(tipoId);
    },

    async crearSubtipo(
      tipoId: string,
      entrada: { codigo: string; nombre: string },
      actor: Actor,
    ): Promise<SubtipoFila> {
      const codigo = codigoValido(entrada.codigo, 'El código del subtipo');
      const nombre = textoObligatorio(entrada.nombre, 'nombre', 120, 'El nombre');
      return unidadDeTrabajo.ejecutar(async (tx) => {
        const tipo = await tipoOFalla(tx, tipoId);
        if (tipo.categoria !== 'VALOR') throw new ErrorDeRegla('BR-15', SOLO_VALOR);
        if (await repo.existeCodigoDeSubtipo(tx, tipoId, codigo))
          throw new ErrorDuplicado(`Ya existe el subtipo ${codigo} en este tipo.`);
        const subtipo: SubtipoFila = {
          id: nuevoId(),
          tipoDocumentoId: tipoId,
          codigo,
          nombre,
          activo: true,
        };
        await repo.crearSubtipo(tx, subtipo, actor.usuarioId);
        await registrar(tx, actor, 'subtipo.crear', 'subtipo', subtipo.id, null, subtipo);
        return subtipo;
      });
    },

    async editarSubtipo(
      tipoId: string,
      subtipoId: string,
      cambios: Partial<{ nombre: string; activo: boolean }> & Record<string, unknown>,
      actor: Actor,
      version?: Date,
    ): Promise<SubtipoFila> {
      rechazarInmutables(cambios, { codigo: 'El código de un subtipo no cambia.' });
      return unidadDeTrabajo.ejecutar(async (tx) => {
        await exigirVersion(versiones, tx, 'subtipo_documento', subtipoId, version);
        const actual = await repo.subtipoTx(tx, tipoId, subtipoId);
        if (!actual) throw new ErrorNoEncontrado('El subtipo no existe.');
        const nuevo: SubtipoFila = { ...actual };
        if (cambios.nombre !== undefined)
          nuevo.nombre = textoObligatorio(cambios.nombre, 'nombre', 120, 'El nombre');
        if (cambios.activo !== undefined) nuevo.activo = booleano(cambios.activo, 'activo');
        if (JSON.stringify(nuevo) === JSON.stringify(actual)) return actual;
        await repo.actualizarSubtipo(
          tx,
          subtipoId,
          { nombre: nuevo.nombre, activo: nuevo.activo },
          actor.usuarioId,
        );
        await registrarCambio(tx, actor, 'subtipo', actual, nuevo);
        return nuevo;
      });
    },

    async listarCampos(tipoId: string, incluirInactivos: boolean) {
      if (!(await repo.tipoPorId(tipoId)))
        throw new ErrorNoEncontrado('El tipo de documento no existe.');
      return repo.listarCampos(tipoId, incluirInactivos);
    },

    async crearCampo(tipoId: string, entrada: EntradaCampo, actor: Actor): Promise<CampoFila> {
      const clave = esTexto(entrada.clave) ? entrada.clave.trim() : '';
      if (!CLAVE.test(clave)) {
        throw new ErrorDeValidacion([
          invalido(
            'clave',
            'formato',
            'La clave usa snake_case: minúsculas, números y guion bajo, hasta 50 caracteres (BR-20).',
          ),
        ]);
      }
      if ((CLAVES_CAMPOS_BASE as readonly string[]).includes(clave)) {
        throw new ErrorDeRegla('BR-20', 'La clave coincide con un campo base.');
      }
      if (!(TIPOS_DATO_CAMPO as readonly string[]).includes(entrada.tipoDato)) {
        throw new ErrorDeValidacion([
          invalido(
            'tipoDato',
            'valor',
            `El tipo de dato es uno de: ${TIPOS_DATO_CAMPO.join(', ')} (BR-19).`,
          ),
        ]);
      }
      const base = {
        clave,
        etiqueta: textoObligatorio(entrada.etiqueta, 'etiqueta', 120, 'La etiqueta'),
        tipoDato: entrada.tipoDato,
        obligatorio:
          entrada.obligatorio === undefined ? false : booleano(entrada.obligatorio, 'obligatorio'),
        opciones: opcionesValidas(entrada.tipoDato, entrada.opciones),
        validacion: validacionValida(entrada.tipoDato, entrada.validacion),
        ayuda: textoOpcional(entrada.ayuda, 'ayuda', 255, 'La ayuda'),
      };
      const orden = entrada.orden === undefined ? undefined : ordenValido(entrada.orden);
      return unidadDeTrabajo.ejecutar(async (tx) => {
        await tipoOFalla(tx, tipoId);
        const campos = await repo.camposTx(tx, tipoId);
        if (campos.some((c) => c.clave === clave)) {
          throw new ErrorDuplicado(`Ya existe un campo con la clave «${clave}» en este tipo.`);
        }
        const campo: CampoFila = {
          id: nuevoId(),
          tipoDocumentoId: tipoId,
          ...base,
          orden: orden ?? Math.min(ORDEN_MAXIMO, Math.max(0, ...campos.map((c) => c.orden)) + 1),
          activo: true,
        };
        await repo.crearCampo(tx, campo, actor.usuarioId);
        await registrar(tx, actor, 'campo.crear', 'campo', campo.id, null, campo);
        return campo;
      });
    },

    async editarCampo(
      tipoId: string,
      campoId: string,
      cambios: CambiosCampo,
      actor: Actor,
      version?: Date,
    ): Promise<CampoFila> {
      rechazarInmutables(cambios, {
        clave: 'La clave de un campo no cambia (BR-20).',
        tipoDato: 'El tipo de dato de un campo no cambia.',
        tipoDocumentoId: 'El tipo de un campo no cambia.',
      });
      return unidadDeTrabajo.ejecutar(async (tx) => {
        await exigirVersion(versiones, tx, 'campo_definicion', campoId, version);
        await tipoOFalla(tx, tipoId);
        const actual = (await repo.camposTx(tx, tipoId)).find((c) => c.id === campoId);
        if (!actual) throw new ErrorNoEncontrado('El campo no existe.');
        const nuevo: CampoFila = { ...actual };
        if (cambios.etiqueta !== undefined)
          nuevo.etiqueta = textoObligatorio(cambios.etiqueta, 'etiqueta', 120, 'La etiqueta');
        if (cambios.obligatorio !== undefined)
          nuevo.obligatorio = booleano(cambios.obligatorio, 'obligatorio');
        if (cambios.orden !== undefined) nuevo.orden = ordenValido(cambios.orden);
        if (cambios.opciones !== undefined)
          nuevo.opciones = opcionesValidas(actual.tipoDato, cambios.opciones);
        if (cambios.validacion !== undefined)
          nuevo.validacion = validacionValida(actual.tipoDato, cambios.validacion);
        if (cambios.ayuda !== undefined)
          nuevo.ayuda = textoOpcional(cambios.ayuda, 'ayuda', 255, 'La ayuda');
        if (cambios.activo !== undefined) nuevo.activo = booleano(cambios.activo, 'activo');
        if (JSON.stringify(nuevo) === JSON.stringify(actual)) return actual;
        await repo.actualizarCampo(
          tx,
          campoId,
          {
            etiqueta: nuevo.etiqueta,
            obligatorio: nuevo.obligatorio,
            orden: nuevo.orden,
            opciones: nuevo.opciones,
            validacion: nuevo.validacion,
            ayuda: nuevo.ayuda,
            activo: nuevo.activo,
          },
          actor.usuarioId,
        );
        await registrarCambio(tx, actor, 'campo', actual, nuevo);
        return nuevo;
      });
    },

    /** BR-18: reordena todos los campos del tipo (los inactivos también conservan su posición). */
    async reordenarCampos(
      tipoId: string,
      orden: string[],
      actor: Actor,
      version?: Date,
    ): Promise<CampoFila[]> {
      return unidadDeTrabajo.ejecutar(async (tx) => {
        // El orden es del tipo: su versión cubre la lista completa de campos.
        await exigirVersion(versiones, tx, 'tipo_documento', tipoId, version);
        await tipoOFalla(tx, tipoId);
        const campos = await repo.camposTx(tx, tipoId);
        const conocidos = new Set(campos.map((c) => c.id));
        if (
          orden.length !== conocidos.size ||
          new Set(orden).size !== orden.length ||
          orden.some((id) => !conocidos.has(id))
        ) {
          throw new ErrorDeValidacion([
            invalido('orden', 'incompleto', 'Indique cada campo del tipo, una sola vez.'),
          ]);
        }
        const antes = campos.map((c) => c.id);
        const nuevos = orden.map((id, i) => ({
          ...campos.find((c) => c.id === id)!,
          orden: i + 1,
        }));
        if (
          JSON.stringify(antes) === JSON.stringify(orden) &&
          campos.every((c, i) => c.orden === i + 1)
        )
          return nuevos;
        for (const c of nuevos) {
          if (campos.find((x) => x.id === c.id)!.orden !== c.orden)
            await repo.actualizarCampo(tx, c.id, { orden: c.orden }, actor.usuarioId);
        }
        await versiones?.tocar(tx, 'tipo_documento', tipoId, actor.usuarioId);
        await registrar(tx, actor, 'campo.reordenar', 'tipo', tipoId, { orden: antes }, { orden });
        return nuevos;
      });
    },
  };
}
export type ServicioTipos = ReturnType<typeof crearServicioTipos>;
