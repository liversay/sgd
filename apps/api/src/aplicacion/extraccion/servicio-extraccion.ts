import { exigirVersion, type ConVersiones } from '../concurrencia.js';
import type { CategoriaDocumento } from '@sgd/shared';
import {
  CAMPOS_BASE_EXTRAIBLES,
  NOMBRE_JSON_BASE,
  TIPO_DATO_BASE,
  aplicarRegla,
  normalizarValor,
  validarPatron,
} from '../../dominio/extraccion/reglas.js';
import type { CatalogosRepositorioTerceros } from './terceros.js';
import type { Bitacora, Transaccion, UnidadDeTrabajo } from '../bitacora/puertos.js';
import {
  ErrorDeArchivo,
  ErrorDeRegla,
  ErrorDeValidacion,
  ErrorDuplicado,
  ErrorNoEncontrado,
  type DetalleError,
} from '../errores.js';
import { crearRegistroDeCambios } from '../registro-cambios.js';
import type { Reloj } from '../autenticacion/puertos.js';
import type { Actor } from '../seguridad/servicio-seguridad.js';
import type { RepositorioTipos } from '../tipos/puertos.js';
import type {
  ExtractorPdf,
  FirmadorPdfOrigen,
  MetodoExtraccion,
  ReglaFila,
  RepositorioReglas,
} from './puertos.js';

export type DependenciasExtraccion = {
  unidadDeTrabajo: UnidadDeTrabajo;
  bitacora: Bitacora;
  reglas: RepositorioReglas;
  tipos: RepositorioTipos;
  terceros: CatalogosRepositorioTerceros;
  extractor: ExtractorPdf;
  firmador: FirmadorPdfOrigen;
  reloj: Reloj;
  /** Parámetro `pdf_max_mb` (BR-90). */
  pdfMaxMb: () => Promise<number>;
  /** Avisos de posible duplicado por el hash del PDF (BR-07); los da el registro de documentos. */
  advertenciasDePdf?: (sha256: string, usuarioId: string) => Promise<string[]>;
  nuevoId: () => string;
} & ConVersiones;

export type EntradaRegla = {
  campo: string;
  metodo: MetodoExtraccion;
  etiqueta?: string | null;
  patron?: string | null;
};
export type CambiosRegla = Partial<{
  metodo: MetodoExtraccion;
  etiqueta: string | null;
  patron: string | null;
  activo: boolean;
}> &
  Record<string, unknown>;

export type ResultadoExtraccion = {
  valores: Record<string, unknown> & { datosExtra?: Record<string, unknown> };
  camposNoEncontrados: string[];
  observaciones: { campo: string; valorOriginal: string; mensaje: string }[];
  pdfOrigen: { nombre: string; sha256: string; firma: string };
  advertencias: string[];
};

const SIN_TEXTO = 'El PDF no tiene texto seleccionable; registre el documento a mano.';
const NO_ES_PDF = 'El archivo debe ser un PDF.';
const detalle = (campo: string, codigo: string, mensaje: string): DetalleError => ({
  campo,
  codigo,
  mensaje,
});

export function crearServicioExtraccion(deps: DependenciasExtraccion) {
  const { unidadDeTrabajo, reglas, tipos, terceros, extractor, firmador, reloj, nuevoId } = deps;
  const { registrar, registrarCambio } = crearRegistroDeCambios(deps.bitacora);

  /** Valida método, etiqueta y patrón entre sí (docs/05 §6.9). */
  function datosDeMetodo(metodo: unknown, etiqueta: unknown, patron: unknown) {
    if (metodo !== 'ETIQUETA' && metodo !== 'PATRON') {
      throw new ErrorDeValidacion([detalle('metodo', 'valor', 'El método es ETIQUETA o PATRON.')]);
    }
    if (metodo === 'ETIQUETA') {
      const t = typeof etiqueta === 'string' ? etiqueta.trim() : '';
      if (!t || t.length > 120) {
        throw new ErrorDeValidacion([
          detalle(
            'etiqueta',
            'obligatorio',
            'La regla por etiqueta exige una etiqueta de hasta 120 caracteres.',
          ),
        ]);
      }
      if (patron !== undefined && patron !== null) {
        throw new ErrorDeValidacion([
          detalle('patron', 'no_permitido', 'La regla por etiqueta no lleva patrón.'),
        ]);
      }
      return { metodo, etiqueta: t, patron: null } as const;
    }
    if (typeof patron !== 'string') {
      throw new ErrorDeValidacion([
        detalle('patron', 'obligatorio', 'La regla por patrón exige un patrón.'),
      ]);
    }
    const error = validarPatron(patron);
    if (error) throw new ErrorDeValidacion([detalle('patron', 'formato', error)]);
    if (etiqueta !== undefined && etiqueta !== null) {
      throw new ErrorDeValidacion([
        detalle('etiqueta', 'no_permitido', 'La regla por patrón no lleva etiqueta.'),
      ]);
    }
    return { metodo, etiqueta: null, patron } as const;
  }

  async function tipoOFalla(id: string) {
    const tipo = await tipos.tipoPorId(id);
    if (!tipo) throw new ErrorNoEncontrado('El tipo de documento no existe.');
    return tipo;
  }

  return {
    async listarReglas(tipoId: string, incluirInactivas: boolean): Promise<ReglaFila[]> {
      await tipoOFalla(tipoId);
      return reglas.listar(tipoId, incluirInactivas);
    },

    async reglaPorId(tipoId: string, reglaId: string) {
      const regla = await reglas.porId(tipoId, reglaId);
      if (!regla) throw new ErrorNoEncontrado('La regla de extracción no existe.');
      return regla;
    },

    async crearRegla(tipoId: string, entrada: EntradaRegla, actor: Actor): Promise<ReglaFila> {
      const tipo = await tipoOFalla(tipoId);
      const datos = datosDeMetodo(entrada.metodo, entrada.etiqueta, entrada.patron);
      return unidadDeTrabajo.ejecutar(async (tx) => {
        const campo = typeof entrada.campo === 'string' ? entrada.campo.trim() : '';
        const base = CAMPOS_BASE_EXTRAIBLES[tipo.categoria].includes(campo);
        const extra = (await tipos.camposTx(tx, tipoId)).some((c) => c.clave === campo);
        if (!campo || (!base && !extra)) {
          throw new ErrorDeValidacion([
            detalle('campo', 'no_permitido', 'El campo no pertenece al tipo.'),
          ]);
        }
        if (await reglas.existeCampoTx(tx, tipoId, campo)) {
          throw new ErrorDuplicado('El campo ya tiene una regla de extracción.');
        }
        const regla: ReglaFila = {
          id: nuevoId(),
          tipoDocumentoId: tipoId,
          campo,
          ...datos,
          activo: true,
        };
        await reglas.crear(tx, regla, actor.usuarioId);
        await registrar(
          tx,
          actor,
          'regla_extraccion.crear',
          'regla_extraccion',
          regla.id,
          null,
          regla,
        );
        return regla;
      });
    },

    async editarRegla(
      tipoId: string,
      reglaId: string,
      cambios: CambiosRegla,
      actor: Actor,
      version?: Date,
    ): Promise<ReglaFila> {
      if ('campo' in cambios) {
        throw new ErrorDeValidacion([
          detalle('campo', 'no_permitido', 'El campo de una regla no cambia.'),
        ]);
      }
      return unidadDeTrabajo.ejecutar(async (tx: Transaccion) => {
        await exigirVersion(deps.versiones, tx, 'regla_extraccion', reglaId, version);
        const actual = await reglas.porIdTx(tx, tipoId, reglaId);
        if (!actual) throw new ErrorNoEncontrado('La regla de extracción no existe.');
        const metodo = cambios.metodo ?? actual.metodo;
        const cambiaDeMetodo = metodo !== actual.metodo;
        // Al cambiar de método, el dato del método anterior se descarta si no se reenvía.
        const etiqueta =
          cambios.etiqueta !== undefined
            ? cambios.etiqueta
            : cambiaDeMetodo
              ? null
              : actual.etiqueta;
        const patron =
          cambios.patron !== undefined ? cambios.patron : cambiaDeMetodo ? null : actual.patron;
        const nuevo: ReglaFila = { ...actual, ...datosDeMetodo(metodo, etiqueta, patron) };
        if (cambios.activo !== undefined) {
          if (typeof cambios.activo !== 'boolean') {
            throw new ErrorDeValidacion([
              detalle('activo', 'tipo', 'activo es verdadero o falso.'),
            ]);
          }
          nuevo.activo = cambios.activo;
        }
        if (JSON.stringify(nuevo) === JSON.stringify(actual)) return actual;
        await reglas.actualizar(
          tx,
          reglaId,
          {
            metodo: nuevo.metodo,
            etiqueta: nuevo.etiqueta,
            patron: nuevo.patron,
            activo: nuevo.activo,
          },
          actor.usuarioId,
        );
        await registrarCambio(tx, actor, 'regla_extraccion', actual, nuevo);
        return nuevo;
      });
    },

    /** Paso 1 del registro desde PDF (docs/05 §5.5). No escribe nada: ni base ni bitácora. */
    async extraer(
      entrada: {
        categoria: CategoriaDocumento;
        tipoDocumentoId: string;
        nombre: string;
        bytes: Uint8Array;
      },
      actor: Actor,
    ): Promise<ResultadoExtraccion> {
      const tipo = await tipos.tipoPorId(entrada.tipoDocumentoId);
      if (!tipo || tipo.categoria !== entrada.categoria) {
        throw new ErrorNoEncontrado('El tipo de documento no existe.');
      }
      if (!tipo.activo) throw new ErrorDeRegla('BR-23', 'El tipo de documento está inactivo.');

      const maxBytes = (await deps.pdfMaxMb()) * 1024 * 1024;
      if (entrada.bytes.length > maxBytes) {
        throw new ErrorDeArchivo('DEMASIADO_GRANDE', 'El PDF supera el tamaño máximo.');
      }
      const firma = new TextDecoder('latin1').decode(entrada.bytes.subarray(0, 5));
      if (firma !== '%PDF-') throw new ErrorDeArchivo('NO_SOPORTADO', NO_ES_PDF);
      let texto: string;
      try {
        texto = await extractor.leerTexto(entrada.bytes);
      } catch {
        throw new ErrorDeArchivo('NO_SOPORTADO', NO_ES_PDF);
      }
      if (!texto.trim()) throw new ErrorDeRegla('BR-06', SIN_TEXTO);

      const campos = (await tipos.listarCampos(tipo.id, false)).filter((c) => c.activo);
      const valores: ResultadoExtraccion['valores'] = {};
      const datosExtra: Record<string, unknown> = {};
      const camposNoEncontrados: string[] = [];
      const observaciones: ResultadoExtraccion['observaciones'] = [];

      for (const regla of await reglas.listar(tipo.id, false)) {
        const esBase = CAMPOS_BASE_EXTRAIBLES[tipo.categoria].includes(regla.campo);
        const extra = esBase ? undefined : campos.find((c) => c.clave === regla.campo);
        if (!esBase && !extra) continue; // campo desactivado o ajeno al tipo
        const nombre = esBase
          ? (NOMBRE_JSON_BASE[regla.campo] ?? regla.campo)
          : `datosExtra.${regla.campo}`;
        const crudo = aplicarRegla(texto, regla);
        if (crudo === null) {
          camposNoEncontrados.push(nombre);
          continue;
        }
        let propuesto: unknown;
        if (esBase && regla.campo === 'tercero_id') {
          propuesto = (await terceros.terceroActivoPorIdentificacion(crudo.toUpperCase()))?.id;
          if (propuesto === undefined) {
            camposNoEncontrados.push(nombre);
            continue;
          }
        } else {
          const r = normalizarValor(
            crudo,
            esBase ? TIPO_DATO_BASE[regla.campo]! : extra!.tipoDato,
            extra?.opciones ?? null,
            extra?.validacion ?? null,
            regla.campo === 'monto',
          );
          if (!r.ok) {
            observaciones.push({
              campo: nombre,
              valorOriginal: crudo,
              mensaje: 'El valor encontrado no cumple la validación del campo.',
            });
            continue;
          }
          propuesto = r.valor;
        }
        if (esBase) valores[NOMBRE_JSON_BASE[regla.campo] ?? regla.campo] = propuesto;
        else datosExtra[regla.campo] = propuesto;
      }
      if (Object.keys(datosExtra).length) valores.datosExtra = datosExtra;

      const sha256 = extractor.sha256(entrada.bytes);
      const nombre = entrada.nombre.replace(/^.*[\\/]/, '').slice(0, 255) || 'documento.pdf';
      return {
        valores,
        camposNoEncontrados,
        observaciones,
        pdfOrigen: {
          nombre,
          sha256,
          firma: firmador.firmar({ nombre, sha256, usuarioId: actor.usuarioId }, reloj.ahora()),
        },
        advertencias: (await deps.advertenciasDePdf?.(sha256, actor.usuarioId)) ?? [],
      };
    },
  };
}

export type ServicioExtraccion = ReturnType<typeof crearServicioExtraccion>;
