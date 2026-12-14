import { exigirVersion, type ConVersiones } from '../concurrencia.js';
import type { CategoriaDocumento } from '@sgd/shared';
import {
  anioEnPanama,
  calcularVencimiento,
  formatearNumero,
} from '../../dominio/documentos/plazo.js';
import { validarDatosExtra } from '../../dominio/documentos/datos-extra.js';
import { montoAlcanza, validarMonto } from '../../dominio/documentos/monto.js';
import type { PermisosEfectivos } from '../../dominio/seguridad/permisos-efectivos.js';
import type { Reloj } from '../autenticacion/puertos.js';
import type {
  Bitacora,
  JsonEstructurado,
  Transaccion,
  UnidadDeTrabajo,
} from '../bitacora/puertos.js';
import type { RepositorioCatalogos } from '../catalogos/puertos.js';
import {
  ErrorDeRegla,
  ErrorDeTransicion,
  ErrorDeValidacion,
  ErrorDuplicado,
  ErrorNoEncontrado,
  ErrorSinPermiso,
  type DetalleError,
} from '../errores.js';
import type { FirmadorPdfOrigen, RepositorioReglas } from '../extraccion/puertos.js';
import type { Actor } from '../seguridad/servicio-seguridad.js';
import type { RepositorioTipos, TipoFila } from '../tipos/puertos.js';
import type {
  CambiosDocumento,
  DocumentoDetalle,
  DocumentoFila,
  Duplicado,
  EtapaFlujo,
  FlujoVigente,
  RepositorioDocumentos,
} from './puertos.js';
import {
  BASE_ADMINISTRATIVO,
  BASE_VALOR,
  CAMPOS_EDITABLES,
  CAMPOS_EDITABLES_VALOR,
  CAMPOS_REGISTRO,
  CAMPOS_REGISTRO_VALOR,
  TEXTOS_BASE,
} from './categorias.js';
import { detalle, esObjeto } from './comun.js';
import { crearDatosValor } from './datos-valor.js';
import { crearVisibilidad } from './visibilidad.js';

export type DependenciasDocumentos = {
  unidadDeTrabajo: UnidadDeTrabajo;
  bitacora: Bitacora;
  documentos: RepositorioDocumentos;
  tipos: RepositorioTipos;
  /** Terceros: el proveedor/acreedor de un documento de valor (BR-17). */
  terceros: Pick<RepositorioCatalogos, 'terceroPorId' | 'existeIdentificacion' | 'crearTercero'>;
  firmador: FirmadorPdfOrigen;
  /** Reglas de extracción del tipo: dicen si la SPA ofrece cargar un PDF (BR-25). */
  reglas: Pick<RepositorioReglas, 'listar'>;
  reloj: Reloj;
  /** Feriados activos, `AAAA-MM-DD` (BR-46). */
  feriadosActivos: () => Promise<Set<string>>;
  /** Parámetro `plazo_oficina_dias` (BR-90). */
  plazoOficinaDias: () => Promise<number>;
  nuevoId: () => string;
  /** Avisa a quienes les toca la primera etapa cuando el documento se registra (BR-48). */
  avisarEtapaTx?: (
    tx: Transaccion,
    datos: { documentoId: string; areaId: string; rolId: string; ahora: Date },
  ) => Promise<void>;
} & ConVersiones;

/** Quién registra o edita: su oficina y sus roles deciden a quién le toca un documento. */
export type ActorDocumento = Actor & { areaId: string | null; rolesIds: string[] };

export type ResultadoRegistro = { documento: DocumentoDetalle; advertencias: string[] };

const DIAS_DUPLICADO = 7;
const DIA_MS = 24 * 60 * 60 * 1000;

export function crearServicioDocumentos(deps: DependenciasDocumentos) {
  const { unidadDeTrabajo, documentos, tipos, firmador, reloj, nuevoId } = deps;
  const { aCargo, visibleOFalla } = crearVisibilidad(documentos);
  const datosValor = crearDatosValor(deps);

  /**
   * Primera etapa que aplica al documento (BR-32): una etapa adicional solo aplica si el monto
   * alcanza su umbral, y un documento administrativo, que no tiene monto, no las recorre (BR-38).
   */
  function primeraEtapa(flujo: FlujoVigente, monto: string | null): EtapaFlujo | undefined {
    return [...flujo.etapas]
      .sort((a, b) => a.orden - b.orden)
      .find(
        (e) =>
          !e.esAdicional ||
          (monto !== null &&
            flujo.umbrales.some((u) => u.etapaId === e.id && montoAlcanza(monto, u.montoDesde))),
      );
  }

  /** Valida los textos base y los devuelve ya recortados; acumula los errores en `errores`. */
  function textosBase(
    entrada: Record<string, unknown>,
    errores: DetalleError[],
    parcial: boolean,
    categoria: CategoriaDocumento = 'ADMINISTRATIVO',
  ): Record<string, string> {
    const salida: Record<string, string> = {};
    const textos =
      categoria === 'VALOR' ? TEXTOS_BASE.filter((t) => t.campo === 'descripcion') : TEXTOS_BASE;
    const regla = categoria === 'VALOR' ? 'BR-14' : 'BR-13';
    for (const { campo, etiqueta, max } of textos) {
      const valor = entrada[campo];
      if (valor === undefined && parcial) continue;
      if (typeof valor !== 'string' || !valor.trim()) {
        errores.push(detalle(campo, 'requerido', `${etiqueta} es obligatorio.`, regla));
      } else if (valor.trim().length > max) {
        errores.push(
          detalle(campo, 'longitud', `${etiqueta} admite hasta ${max} caracteres.`, regla),
        );
      } else {
        salida[campo] = valor.trim();
      }
    }
    return salida;
  }

  /** Verifica la firma del servidor sobre el PDF de origen (API-10, BR-06). */
  function verificarPdfOrigen(
    valor: unknown,
    actor: Actor,
    errores: DetalleError[],
  ): { nombre: string; sha256: string } | null {
    if (valor === undefined || valor === null) return null;
    const p = esObjeto(valor) ? valor : null;
    const nombre = p?.nombre;
    const sha256 = p?.sha256;
    const firma = p?.firma;
    if (
      typeof nombre !== 'string' ||
      typeof sha256 !== 'string' ||
      typeof firma !== 'string' ||
      !firmador.verificar({ nombre, sha256, usuarioId: actor.usuarioId }, firma, reloj.ahora())
    ) {
      errores.push(
        detalle('pdfOrigen', 'firma_invalida', 'El PDF de origen no es válido o venció.', 'BR-06'),
      );
      return null;
    }
    return { nombre, sha256 };
  }

  /**
   * Un documento confidencial solo cuenta como duplicado para quien lo registró (BR-62): para los
   * demás no hay aviso, ni siquiera genérico, porque confirmaría que existe.
   */
  function advertenciasDe(duplicados: Duplicado[], usuarioId: string): string[] {
    return duplicados
      .filter((d) => !d.confidencial || d.creadoPor === usuarioId)
      .map((d) =>
        d.motivo === 'PDF'
          ? `Posible duplicado: el PDF ya originó ${d.numero}`
          : `Posible duplicado de ${d.numero}`,
      );
  }

  async function duplicadosDe(
    usuarioId: string,
    criterio: {
      tipoDocumentoId: string;
      remitente?: string;
      asunto?: string;
      terceroId?: string;
      monto?: string;
      sha256?: string | null;
    },
  ) {
    const desde = new Date(reloj.ahora().getTime() - DIAS_DUPLICADO * DIA_MS);
    return advertenciasDe(await documentos.buscarDuplicados({ ...criterio, desde }), usuarioId);
  }

  async function tipoDeCategoria(
    id: unknown,
    categoria: CategoriaDocumento,
    errores: DetalleError[],
  ): Promise<TipoFila | null> {
    if (typeof id !== 'string' || !id) {
      errores.push(
        detalle('tipoDocumentoId', 'requerido', 'El tipo de documento es obligatorio.', 'BR-13'),
      );
      return null;
    }
    const tipo = await tipos.tipoPorId(id).catch(() => null);
    if (!tipo || tipo.categoria !== categoria) {
      errores.push(
        detalle(
          'tipoDocumentoId',
          'no_permitido',
          categoria === 'VALOR'
            ? 'El tipo no es de un documento de valor.'
            : 'El tipo no es de un documento administrativo.',
          'BR-10',
        ),
      );
      return null;
    }
    if (!tipo.activo) throw new ErrorDeRegla('BR-23', 'El tipo de documento está inactivo.');
    return tipo;
  }

  return {
    /**
     * Esquema del formulario dinámico de un tipo (docs/05 §6.7): campos base de su categoría, los
     * adicionales activos y si ofrece cargar un PDF. Un tipo inactivo no se ofrece para registrar
     * (BR-23). Con `edicion` es el de un documento existente: el tipo puede estar inactivo (sus
     * documentos terminan el trámite) y se suman, en solo lectura, los campos inactivos que tienen
     * valor en él (BR-21).
     */
    async esquemaFormulario(
      tipoId: string,
      edicion?: { documentoId: string; actor: ActorDocumento; permisos: PermisosEfectivos },
    ) {
      const tipo = await tipos.tipoPorId(tipoId).catch(() => null);
      if (!tipo) throw new ErrorNoEncontrado('El tipo de documento no existe.');
      let conValor: Record<string, unknown> = {};
      if (edicion) {
        const doc = await visibleOFalla(
          edicion.documentoId,
          tipo.categoria,
          edicion.actor,
          edicion.permisos,
        );
        if (doc.tipoDocumentoId !== tipo.id) {
          throw new ErrorDeValidacion([
            {
              campo: 'documentoId',
              codigo: 'no_corresponde',
              mensaje: 'El documento no es de este tipo.',
            },
          ]);
        }
        conValor = doc.datosExtra;
      } else if (!tipo.activo) {
        throw new ErrorDeRegla('BR-23', 'El tipo de documento está inactivo.');
      }
      const tieneValor = (clave: string) => {
        const v = conValor[clave];
        return v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0);
      };
      const adicionales = (await tipos.listarCampos(tipo.id, edicion !== undefined))
        .filter((c) => c.activo || tieneValor(c.clave))
        .sort((a, b) => a.orden - b.orden);
      const subtipos =
        tipo.categoria === 'VALOR'
          ? (await tipos.listarSubtipos(tipo.id))
              .filter((x) => x.activo)
              .map(({ id, codigo, nombre }) => ({ id, codigo, nombre }))
          : [];
      return {
        tipo: {
          id: tipo.id,
          codigo: tipo.codigo,
          nombre: tipo.nombre,
          categoria: tipo.categoria,
          claseValor: tipo.claseValor,
          confidencialPorDefecto: tipo.confidencialPorDefecto,
          tieneReglasExtraccion: (await deps.reglas.listar(tipo.id, false)).length > 0,
        },
        camposBase: tipo.categoria === 'VALOR' ? BASE_VALOR : BASE_ADMINISTRATIVO,
        subtipos,
        camposAdicionales: adicionales.map((c) => ({
          id: c.id,
          clave: c.clave,
          etiqueta: c.etiqueta,
          tipoDato: c.tipoDato,
          obligatorio: c.obligatorio,
          orden: c.orden,
          opciones: c.opciones,
          validacion: c.validacion,
          ayuda: c.ayuda,
          soloLectura: !c.activo,
        })),
        generadoEn: reloj.ahora().toISOString(),
      };
    },

    /** Aviso por el hash del PDF, sin límite de días (BR-07, CA-EXT-08). */
    async advertenciasDePdf(sha256: string, usuarioId: string): Promise<string[]> {
      return advertenciasDe(
        await documentos.buscarDuplicados({
          sha256,
          desde: new Date(reloj.ahora().getTime() + DIA_MS),
        }),
        usuarioId,
      );
    },

    /** Comprobación previa del aviso de duplicado (BR-07, docs/05 §5.2). No guarda nada. */
    async verificarDuplicados(
      entrada: Record<string, unknown>,
      actor: ActorDocumento,
      categoria: CategoriaDocumento = 'ADMINISTRATIVO',
    ): Promise<string[]> {
      const errores: DetalleError[] = [];
      const tipo = await tipoDeCategoria(entrada.tipoDocumentoId, categoria, errores);
      if (!tipo) throw new ErrorDeValidacion(errores);
      // Solo vale el hash que el servidor firmó: si no, serviría para sondear la base.
      const pdf =
        entrada.pdfOrigen === undefined
          ? null
          : verificarPdfOrigen(entrada.pdfOrigen, actor, errores);
      if (errores.length) throw new ErrorDeValidacion(errores);
      if (categoria === 'VALOR') {
        const m = validarMonto(entrada.monto);
        return duplicadosDe(actor.usuarioId, {
          tipoDocumentoId: tipo.id,
          terceroId: typeof entrada.terceroId === 'string' ? entrada.terceroId : undefined,
          monto: m.ok ? m.valor : undefined,
          sha256: pdf?.sha256 ?? null,
        });
      }
      return duplicadosDe(actor.usuarioId, {
        tipoDocumentoId: tipo.id,
        remitente: typeof entrada.remitente === 'string' ? entrada.remitente.trim() : undefined,
        asunto: typeof entrada.asunto === 'string' ? entrada.asunto.trim() : undefined,
        sha256: pdf?.sha256 ?? null,
      });
    },

    /** Registra un documento administrativo: nace `EN_TRAMITE` en su primera etapa (BR-32). */
    async registrar(
      entrada: Record<string, unknown>,
      actor: ActorDocumento,
      categoria: CategoriaDocumento = 'ADMINISTRATIVO',
      permisos?: PermisosEfectivos,
    ): Promise<ResultadoRegistro> {
      const errores: DetalleError[] = [];
      const permitidos = categoria === 'VALOR' ? CAMPOS_REGISTRO_VALOR : CAMPOS_REGISTRO;
      for (const clave of Object.keys(entrada)) {
        if (!permitidos.includes(clave)) {
          errores.push(
            detalle(clave, 'no_permitido', 'El campo no se acepta en este registro.', 'BR-10'),
          );
        }
      }
      const tipo = await tipoDeCategoria(entrada.tipoDocumentoId, categoria, errores);
      const base = textosBase(entrada, errores, false, categoria);
      const valor =
        tipo && categoria === 'VALOR'
          ? await datosValor(entrada, tipo.id, errores, permisos, false)
          : {};
      const campos = tipo ? await tipos.listarCampos(tipo.id, true) : [];
      const extra = validarDatosExtra(campos, entrada.datosExtra ?? {});
      if (tipo && !extra.ok) errores.push(...extra.detalles);
      const pdf = verificarPdfOrigen(entrada.pdfOrigen, actor, errores);

      let confidencial = false;
      if (tipo) {
        if (entrada.confidencial !== undefined && typeof entrada.confidencial !== 'boolean') {
          errores.push(detalle('confidencial', 'tipo', 'confidencial es verdadero o falso.'));
        } else if (tipo.confidencialPorDefecto && entrada.confidencial === false) {
          throw new ErrorDeRegla('BR-08', 'El tipo exige que el documento sea confidencial');
        } else {
          confidencial =
            (entrada.confidencial as boolean | undefined) ?? tipo.confidencialPorDefecto;
        }
      }
      if (errores.length || !tipo || !extra.ok) throw new ErrorDeValidacion(errores);
      if (!actor.areaId) throw new ErrorSinPermiso('Su usuario no tiene una oficina asignada.');
      const areaOrigenId = actor.areaId;

      const advertencias = await duplicadosDe(actor.usuarioId, {
        tipoDocumentoId: tipo.id,
        remitente: base.remitente,
        asunto: base.asunto,
        terceroId: valor.terceroId,
        monto: valor.monto,
        sha256: pdf?.sha256 ?? null,
      });
      const feriados = await deps.feriadosActivos();
      const plazo = await deps.plazoOficinaDias();

      const id = nuevoId();
      await unidadDeTrabajo.ejecutar(async (tx: Transaccion) => {
        const flujo = await documentos.flujoVigenteTx(tx, tipo.id);
        const etapa = flujo ? primeraEtapa(flujo, valor.monto ?? null) : undefined;
        if (!flujo || !etapa) {
          throw new ErrorDeTransicion('BR-30', 'El tipo no tiene un flujo vigente');
        }
        const ahora = reloj.ahora();
        let terceroId = valor.terceroId ?? null;
        if (valor.terceroNuevo) {
          const t = valor.terceroNuevo;
          if (await deps.terceros.existeIdentificacion(tx, t.identificacion)) {
            throw new ErrorDuplicado('Ya existe un tercero con esa identificación.');
          }
          await deps.terceros.crearTercero(tx, t, actor.usuarioId);
          await deps.bitacora.registrar(
            tx,
            {
              usuarioId: actor.usuarioId,
              accion: 'tercero.crear',
              entidad: 'tercero',
              entidadId: t.id,
              antes: null,
              despues: { ...t } as JsonEstructurado,
            },
            actor.contexto,
          );
          terceroId = t.id;
        }
        const anio = anioEnPanama(ahora);
        const correlativo = await documentos.siguienteCorrelativoTx(tx, anio);
        const numero = formatearNumero(anio, correlativo);
        const fila: DocumentoFila = {
          id,
          numero,
          anio,
          correlativo,
          categoria,
          tipoDocumentoId: tipo.id,
          subtipoDocumentoId: valor.subtipoDocumentoId ?? null,
          remitente: base.remitente ?? null,
          destinatario: base.destinatario ?? null,
          asunto: base.asunto ?? null,
          monto: valor.monto ?? null,
          terceroId,
          fechaVencimiento: valor.fechaVencimiento ?? null,
          descripcion: base.descripcion!,
          datosExtra: extra.datos,
          confidencial,
          pdfOrigenNombre: pdf?.nombre ?? null,
          pdfOrigenSha256: pdf?.sha256 ?? null,
          areaOrigenId,
          areaActualId: etapa.areaId,
          responsableUsuarioId: null,
          estado: 'EN_TRAMITE',
          flujoId: flujo.id,
          etapaActualId: etapa.id,
          oficinaIngresoEn: ahora,
          oficinaVenceEn: calcularVencimiento(ahora, plazo, feriados),
          semaforo: 'EN_TIEMPO',
          creadoEn: ahora,
          creadoPor: actor.usuarioId,
          actualizadoEn: ahora,
          actualizadoPor: actor.usuarioId,
        };
        await documentos.crearTx(tx, fila);
        await documentos.insertarMovimientoTx(tx, {
          id: nuevoId(),
          documentoId: id,
          etapaId: etapa.id,
          areaId: etapa.areaId,
          accion: 'REGISTRAR',
          estadoAnterior: null,
          estadoNuevo: 'EN_TRAMITE',
          usuarioId: actor.usuarioId,
          ocurridoEn: ahora,
        });
        await deps.avisarEtapaTx?.(tx, {
          documentoId: id,
          areaId: etapa.areaId,
          rolId: etapa.rolId,
          ahora,
        });
        await deps.bitacora.registrar(
          tx,
          {
            usuarioId: actor.usuarioId,
            accion: 'documento.registrar',
            entidad: 'documento',
            entidadId: id,
            documentoId: id,
            antes: null,
            despues: {
              numero,
              categoria: fila.categoria,
              tipoDocumentoId: tipo.id,
              estado: fila.estado,
              etapaId: etapa.id,
              confidencial,
              ...(valor.monto ? { monto: valor.monto, terceroId } : {}),
              origenPdf: pdf !== null,
              advertencias,
            },
          },
          actor.contexto,
        );
      });
      const documento = await documentos.detalle(id);
      return { documento: documento!, advertencias };
    },

    /** Acciones que este usuario puede hacer hoy sobre el documento (docs/05 §4.1). */
    accionesDisponibles(
      doc: DocumentoDetalle,
      actor: ActorDocumento,
      permisos: PermisosEfectivos,
    ): string[] {
      const alcance = {
        clase: 'documento',
        categoria: doc.categoria,
        tipoDocumentoId: doc.tipoDocumentoId,
        esDeLaOficina: actor.areaId !== null && actor.areaId === doc.areaOrigenId,
      } as const;
      return doc.estado === 'DEVUELTO' &&
        aCargo(doc, actor) &&
        permisos.permite('REGISTRO', 'EDITAR', alcance)
        ? ['EDITAR']
        : [];
    },

    /** Detalle de un documento: si no existe o no es visible para el usuario, `404` (BR-62). */
    async detalle(
      id: string,
      categoria: CategoriaDocumento,
      actor: ActorDocumento,
      permisos: PermisosEfectivos,
    ): Promise<DocumentoDetalle> {
      return visibleOFalla(id, categoria, actor, permisos);
    },

    /**
     * Edición parcial, solo en `DEVUELTO` y por quien lo tiene a su cargo (BR-52). Los datos de
     * antes y de después quedan en la bitácora (BR-70).
     */
    async editar(
      id: string,
      categoria: CategoriaDocumento,
      entrada: Record<string, unknown>,
      actor: ActorDocumento,
      permisos: PermisosEfectivos,
      version?: Date,
    ): Promise<DocumentoDetalle> {
      const inicial = await visibleOFalla(id, categoria, actor, permisos);
      const esDeLaOficina = actor.areaId !== null && inicial.areaOrigenId === actor.areaId;
      const alcance = {
        clase: 'documento',
        categoria,
        tipoDocumentoId: inicial.tipoDocumentoId,
        esDeLaOficina: esDeLaOficina || inicial.areaActualId === actor.areaId,
      } as const;
      if (!permisos.permite('REGISTRO', 'EDITAR', alcance)) {
        throw new ErrorSinPermiso('No tiene permiso para editar este documento.');
      }
      if (inicial.estado !== 'DEVUELTO') {
        throw new ErrorDeTransicion('BR-52', 'Solo se editan los datos de un documento devuelto.');
      }
      if (!aCargo(inicial, actor)) {
        throw new ErrorSinPermiso('El documento devuelto no está a su cargo.');
      }

      const errores: DetalleError[] = [];
      const editables = categoria === 'VALOR' ? CAMPOS_EDITABLES_VALOR : CAMPOS_EDITABLES;
      for (const clave of Object.keys(entrada)) {
        if (!editables.includes(clave)) {
          errores.push(detalle(clave, 'no_permitido', 'El campo no se puede editar.', 'BR-12'));
        }
      }
      const base = textosBase(entrada, errores, true, categoria);
      const cambios: CambiosDocumento = { ...base };
      if (categoria === 'VALOR') {
        const v = await datosValor(entrada, inicial.tipoDocumentoId, errores, permisos, true);
        if (v.subtipoDocumentoId) cambios.subtipoDocumentoId = v.subtipoDocumentoId;
        if (v.monto) cambios.monto = v.monto;
        if (v.terceroId) cambios.terceroId = v.terceroId;
        if (v.fechaVencimiento !== undefined) cambios.fechaVencimiento = v.fechaVencimiento;
      }
      const campos = await tipos.listarCampos(inicial.tipoDocumentoId, true);
      if (entrada.datosExtra !== undefined) {
        const r = validarDatosExtra(campos, entrada.datosExtra, inicial.datosExtra);
        if (r.ok) cambios.datosExtra = r.datos;
        else errores.push(...r.detalles);
      }
      if (entrada.confidencial !== undefined) {
        if (typeof entrada.confidencial !== 'boolean') {
          errores.push(detalle('confidencial', 'tipo', 'confidencial es verdadero o falso.'));
        } else {
          const tipo = await tipos.tipoPorId(inicial.tipoDocumentoId);
          if (!entrada.confidencial && tipo?.confidencialPorDefecto) {
            throw new ErrorDeRegla('BR-08', 'El tipo exige que el documento sea confidencial');
          }
          cambios.confidencial = entrada.confidencial;
        }
      }
      if (errores.length) throw new ErrorDeValidacion(errores);

      return unidadDeTrabajo.ejecutar(async (tx: Transaccion) => {
        // Después de la visibilidad y el permiso: quien no puede verlo recibe `404`, no `412`.
        await exigirVersion(deps.versiones, tx, 'documento', id, version);
        const actual = await documentos.detalleTx(tx, id);
        if (!actual) throw new ErrorNoEncontrado('El documento no existe.');
        // Otra petición pudo cambiarlo mientras se validaba.
        if (actual.estado !== 'DEVUELTO') {
          throw new ErrorDeTransicion(
            'BR-52',
            'Solo se editan los datos de un documento devuelto.',
          );
        }
        if (!aCargo(actual, actor)) {
          throw new ErrorSinPermiso('El documento devuelto no está a su cargo.');
        }
        const antes: Record<string, unknown> = {};
        const despues: Record<string, unknown> = {};
        for (const [clave, valor] of Object.entries(cambios)) {
          const previo = (actual as unknown as Record<string, unknown>)[clave];
          if (JSON.stringify(previo) === JSON.stringify(valor)) continue;
          antes[clave] = previo;
          despues[clave] = valor;
        }
        if (!Object.keys(despues).length) return actual;
        const ahora = reloj.ahora();
        await documentos.actualizarTx(
          tx,
          id,
          Object.fromEntries(Object.entries(despues)) as CambiosDocumento,
          actor.usuarioId,
          ahora,
        );
        await deps.bitacora.registrar(
          tx,
          {
            usuarioId: actor.usuarioId,
            accion: 'documento.editar',
            entidad: 'documento',
            entidadId: id,
            documentoId: id,
            antes: antes as JsonEstructurado,
            despues: despues as JsonEstructurado,
          },
          actor.contexto,
        );
        return (await documentos.detalleTx(tx, id))!;
      });
    },
  };
}

export type ServicioDocumentos = ReturnType<typeof crearServicioDocumentos>;
