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
import { validarTercero } from '../catalogos/servicio-catalogos.js';
import type { RepositorioCatalogos, TerceroFila } from '../catalogos/puertos.js';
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

const CAMPOS_REGISTRO_VALOR = [
  'tipoDocumentoId',
  'subtipoDocumentoId',
  'monto',
  'terceroId',
  'tercero',
  'fechaVencimiento',
  'descripcion',
  'datosExtra',
  'confidencial',
  'pdfOrigen',
  'numero', // se ignora: lo asigna el sistema (BR-02)
];
const CAMPOS_EDITABLES_VALOR = [
  'subtipoDocumentoId',
  'monto',
  'terceroId',
  'fechaVencimiento',
  'descripcion',
  'datosExtra',
  'confidencial',
];
const CAMPOS_REGISTRO = [
  'tipoDocumentoId',
  'remitente',
  'destinatario',
  'asunto',
  'descripcion',
  'datosExtra',
  'confidencial',
  'pdfOrigen',
  'numero', // se ignora: lo asigna el sistema (BR-02)
];
const CAMPOS_EDITABLES = [
  'remitente',
  'destinatario',
  'asunto',
  'descripcion',
  'datosExtra',
  'confidencial',
];
/** Columnas base de texto del documento administrativo, con su tope (docs/04 §3.2). */
const TEXTOS_BASE = [
  { campo: 'remitente', etiqueta: 'El remitente (de)', max: 200 },
  { campo: 'destinatario', etiqueta: 'El destinatario (para)', max: 200 },
  { campo: 'asunto', etiqueta: 'El asunto', max: 300 },
  { campo: 'descripcion', etiqueta: 'La descripción', max: 20_000 },
] as const;

const detalle = (campo: string, codigo: string, mensaje: string, regla?: string): DetalleError => ({
  campo,
  codigo,
  mensaje,
  ...(regla ? { regla } : {}),
});

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export function crearServicioDocumentos(deps: DependenciasDocumentos) {
  const { unidadDeTrabajo, documentos, tipos, firmador, reloj, nuevoId } = deps;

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

  /** ¿Le toca el documento devuelto al usuario? (BR-35, BR-41, docs/06 §4.3). */
  function aCargo(doc: DocumentoDetalle, actor: ActorDocumento): boolean {
    if (doc.responsableUsuarioId) return doc.responsableUsuarioId === actor.usuarioId;
    if (!doc.etapaActual) return actor.areaId !== null && actor.areaId === doc.areaOrigenId;
    return (
      actor.areaId !== null &&
      actor.areaId === doc.etapaActual.areaId &&
      actor.rolesIds.includes(doc.etapaActual.rolId)
    );
  }

  /** BR-62 y BR-65: el documento que el usuario no puede ver «no existe». */
  async function visible(
    doc: DocumentoDetalle,
    actor: ActorDocumento,
    permisos: PermisosEfectivos,
  ): Promise<boolean> {
    const area = actor.areaId;
    const esDeLaOficina =
      doc.responsableUsuarioId === actor.usuarioId ||
      (area !== null &&
        (doc.areaOrigenId === area ||
          doc.areaActualId === area ||
          (await documentos.pasoPorOficina(doc.id, area))));
    const alcance = {
      clase: 'documento',
      categoria: doc.categoria,
      tipoDocumentoId: doc.tipoDocumentoId,
      esDeLaOficina,
    } as const;
    if (!permisos.permite('SEGUIMIENTO', 'VER', alcance)) return false;
    if (!doc.confidencial) return true;
    return (
      doc.creadoPor === actor.usuarioId ||
      doc.responsableUsuarioId === actor.usuarioId ||
      (doc.etapaActual !== null &&
        area === doc.etapaActual.areaId &&
        actor.rolesIds.includes(doc.etapaActual.rolId)) ||
      permisos.permite('EXPEDIENTES', 'VER_CONFIDENCIAL', alcance) ||
      (await documentos.actuoSobre(doc.id, actor.usuarioId))
    );
  }

  async function visibleOFalla(
    id: string,
    categoria: CategoriaDocumento,
    actor: ActorDocumento,
    permisos: PermisosEfectivos,
  ): Promise<DocumentoDetalle> {
    const doc = await documentos.detalle(id);
    if (!doc || doc.categoria !== categoria || !(await visible(doc, actor, permisos))) {
      throw new ErrorNoEncontrado('El documento no existe.');
    }
    return doc;
  }

  type DatosValor = {
    subtipoDocumentoId?: string;
    monto?: string;
    terceroId?: string;
    terceroNuevo?: TerceroFila;
    fechaVencimiento?: string | null;
  };

  /**
   * Valida los datos propios del documento de valor (BR-14 a BR-17). En una edición (`parcial`)
   * solo se miran los campos que llegan.
   */
  async function datosValor(
    entrada: Record<string, unknown>,
    tipoId: string,
    errores: DetalleError[],
    permisos: PermisosEfectivos | undefined,
    parcial: boolean,
  ): Promise<DatosValor> {
    const salida: DatosValor = {};
    if (!parcial || entrada.subtipoDocumentoId !== undefined) {
      const id = entrada.subtipoDocumentoId;
      if (typeof id !== 'string' || !id) {
        errores.push(
          detalle('subtipoDocumentoId', 'requerido', 'El subtipo es obligatorio.', 'BR-14'),
        );
      } else {
        const subtipo = (await tipos.listarSubtipos(tipoId)).find((x) => x.id === id);
        if (!subtipo) {
          errores.push(
            detalle(
              'subtipoDocumentoId',
              'no_pertenece',
              'El subtipo no pertenece al tipo',
              'BR-15',
            ),
          );
        } else if (!subtipo.activo) {
          errores.push(
            detalle('subtipoDocumentoId', 'inactivo', 'El subtipo no está activo', 'BR-23'),
          );
        } else {
          salida.subtipoDocumentoId = id;
        }
      }
    }
    if (!parcial || entrada.monto !== undefined) {
      if (entrada.monto === undefined || entrada.monto === null || entrada.monto === '') {
        errores.push(detalle('monto', 'requerido', 'El monto es obligatorio.', 'BR-14'));
      } else {
        const m = validarMonto(entrada.monto);
        if (m.ok) salida.monto = m.valor;
        else errores.push(detalle('monto', 'invalido', m.mensaje, 'BR-16'));
      }
    }
    const nuevo = entrada.tercero;
    if (entrada.terceroId !== undefined && nuevo !== undefined) {
      errores.push(detalle('tercero', 'ambos', 'Envíe terceroId o tercero, no ambos.', 'BR-17'));
    } else if (nuevo !== undefined) {
      const alcance = { clase: 'documento', categoria: 'VALOR', esDeLaOficina: true } as const;
      if (!permisos?.permite('ADMINISTRACION', 'CREAR', alcance)) {
        throw new ErrorSinPermiso('No tiene permiso para crear terceros de documentos de valor.');
      }
      const t = esObjeto(nuevo) ? nuevo : {};
      const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
      const fila: TerceroFila = {
        id: nuevoId(),
        tipoIdentificacion: texto(t.tipoIdentificacion).toUpperCase(),
        identificacion: texto(t.identificacion).toUpperCase(),
        razonSocial: texto(t.razonSocial),
        correo: texto(t.correo) || null,
        telefono: texto(t.telefono) || null,
        activo: true,
      };
      validarTercero(fila);
      salida.terceroNuevo = fila;
    } else if (entrada.terceroId !== undefined || !parcial) {
      const id = entrada.terceroId;
      if (typeof id !== 'string' || !id) {
        errores.push(
          detalle('terceroId', 'requerido', 'El proveedor/acreedor es obligatorio.', 'BR-14'),
        );
      } else {
        const t = await deps.terceros.terceroPorId(id).catch(() => null);
        if (!t) errores.push(detalle('terceroId', 'no_existe', 'El tercero no existe.', 'BR-17'));
        else if (!t.activo) {
          errores.push(detalle('terceroId', 'inactivo', 'El tercero no está activo.', 'BR-17'));
        } else salida.terceroId = id;
      }
    }
    if (entrada.fechaVencimiento !== undefined) {
      const f = entrada.fechaVencimiento;
      if (f === null) salida.fechaVencimiento = null;
      else if (
        typeof f === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(f) &&
        new Date(`${f}T00:00:00Z`).toISOString().startsWith(f)
      ) {
        salida.fechaVencimiento = f;
      } else {
        errores.push(
          detalle('fechaVencimiento', 'formato', 'La fecha de vencimiento es AAAA-MM-DD.', 'BR-14'),
        );
      }
    }
    return salida;
  }

  const BASE_ADMINISTRATIVO = [
    { clave: 'remitente', etiqueta: 'De', tipoDato: 'texto', obligatorio: true, regla: 'BR-13' },
    {
      clave: 'destinatario',
      etiqueta: 'Para',
      tipoDato: 'texto',
      obligatorio: true,
      regla: 'BR-13',
    },
    { clave: 'asunto', etiqueta: 'Asunto', tipoDato: 'texto', obligatorio: true, regla: 'BR-13' },
    {
      clave: 'descripcion',
      etiqueta: 'Descripción',
      tipoDato: 'texto_largo',
      obligatorio: true,
      regla: 'BR-13',
    },
  ];
  const BASE_VALOR = [
    {
      clave: 'subtipoDocumentoId',
      etiqueta: 'Subtipo',
      tipoDato: 'lista',
      obligatorio: true,
      regla: 'BR-14',
    },
    {
      clave: 'monto',
      etiqueta: 'Monto (B/.)',
      tipoDato: 'decimal',
      obligatorio: true,
      validacion: { min: 0.01, decimales: 2 },
      regla: 'BR-16',
    },
    {
      clave: 'terceroId',
      etiqueta: 'Proveedor / acreedor',
      tipoDato: 'lista',
      obligatorio: true,
      regla: 'BR-17',
    },
    {
      clave: 'fechaVencimiento',
      etiqueta: 'Fecha de vencimiento',
      tipoDato: 'fecha',
      obligatorio: false,
      regla: 'BR-14',
    },
    {
      clave: 'descripcion',
      etiqueta: 'Descripción',
      tipoDato: 'texto_largo',
      obligatorio: true,
      regla: 'BR-14',
    },
  ];

  return {
    /**
     * Esquema del formulario dinámico de un tipo (docs/05 §6.7): campos base de su categoría, los
     * adicionales activos y si ofrece cargar un PDF. Un tipo inactivo no se ofrece (BR-23).
     */
    async esquemaFormulario(tipoId: string) {
      const tipo = await tipos.tipoPorId(tipoId).catch(() => null);
      if (!tipo) throw new ErrorNoEncontrado('El tipo de documento no existe.');
      if (!tipo.activo) throw new ErrorDeRegla('BR-23', 'El tipo de documento está inactivo.');
      const adicionales = (await tipos.listarCampos(tipo.id, false)).filter((c) => c.activo);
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
          soloLectura: false,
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
