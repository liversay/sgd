import { exigirVersion, type ConVersiones } from '../concurrencia.js';
import {
  RELACIONES_EXPEDIENTE,
  type CategoriaDocumento,
  type RelacionExpediente,
} from '@sgd/shared';
import { anioEnPanama } from '../../dominio/documentos/plazo.js';
import type { PermisosEfectivos } from '../../dominio/seguridad/permisos-efectivos.js';
import type { Reloj } from '../autenticacion/puertos.js';
import type { Bitacora, UnidadDeTrabajo } from '../bitacora/puertos.js';
import { BOM, celdaCsv } from '../csv.js';
import type { DocumentoDetalle } from '../documentos/puertos.js';
import type { ActorDocumento, ServicioDocumentos } from '../documentos/servicio-documentos.js';
import {
  ErrorDeTransicion,
  ErrorDeValidacion,
  ErrorDuplicado,
  ErrorNoEncontrado,
  type DetalleError,
} from '../errores.js';
import type {
  ExpedienteFila,
  FiltroExpedientes,
  RepositorioExpedientes,
  VinculoConDocumento,
} from './puertos.js';
import type { MovimientoDeLista } from '../tramitacion/puertos.js';

/** Tope de expedientes que se leen antes de filtrar por oficina y paginar (docs/05 §1.7). */
export const TOPE_EXPEDIENTES = 1000;

export type DependenciasExpedientes = {
  unidadDeTrabajo: UnidadDeTrabajo;
  bitacora: Bitacora;
  expedientes: RepositorioExpedientes;
  documentos: {
    detalle(id: string): Promise<DocumentoDetalle | null>;
    pasoPorOficina(documentoId: string, areaId: string): Promise<boolean>;
  };
  movimientos: (documentoId: string) => Promise<MovimientoDeLista[]>;
  detalleVisible: ServicioDocumentos['detalle'];
  reloj: Reloj;
  nuevoId: () => string;
} & ConVersiones;

const detalleError = (campo: string, codigo: string, mensaje: string): DetalleError => ({
  campo,
  codigo,
  mensaje,
  regla: 'BR-95',
});

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

/** Un documento del expediente tal como lo ve quien puede abrirlo. */
export type DocumentoDeExpediente = {
  id: string;
  numero: string;
  categoria: CategoriaDocumento;
  tipo: { id: string; codigo: string; nombre: string };
  asunto: string | null;
  estado: string;
  relacion: RelacionExpediente;
  activo: boolean;
};

/** docs/05 §5.14: expedientes que agrupan documentos relacionados (BR-95). */
export function crearServicioExpedientes(deps: DependenciasExpedientes) {
  const { unidadDeTrabajo, bitacora, expedientes, documentos, detalleVisible, reloj } = deps;

  const veTodas = (permisos: PermisosEfectivos, accion: 'VER' | 'EXPORTAR' | 'EDITAR') =>
    permisos.de('EXPEDIENTES', accion).some((p) => p.alcanceOficina === 'TODAS');

  /** El documento, o `null` si no existe o el usuario no puede verlo (BR-62, BR-65). */
  async function verDocumento(
    id: string,
    actor: ActorDocumento,
    permisos: PermisosEfectivos,
  ): Promise<DocumentoDetalle | null> {
    const doc = await documentos.detalle(id);
    if (!doc) return null;
    try {
      await detalleVisible(id, doc.categoria, actor, permisos);
      return doc;
    } catch (error) {
      if (error instanceof ErrorNoEncontrado) return null;
      throw error;
    }
  }

  async function deLaOficina(doc: DocumentoDetalle, actor: ActorDocumento): Promise<boolean> {
    const area = actor.areaId;
    if (area === null) return false;
    return (
      doc.areaOrigenId === area ||
      doc.areaActualId === area ||
      (await documentos.pasoPorOficina(doc.id, area))
    );
  }

  /** Los documentos del expediente que el usuario puede abrir, y cuántos se le ocultan. */
  async function documentosVisibles(
    vinculos: VinculoConDocumento[],
    actor: ActorDocumento,
    permisos: PermisosEfectivos,
  ) {
    const visibles: { vinculo: VinculoConDocumento; doc: DocumentoDetalle }[] = [];
    let ocultos = 0;
    for (const vinculo of vinculos) {
      const doc = await verDocumento(vinculo.documentoId, actor, permisos);
      if (doc) visibles.push({ vinculo, doc });
      else ocultos++;
    }
    return { visibles, ocultos };
  }

  /**
   * Con `EXPEDIENTES · VER` en `PROPIA` solo se ven los expedientes que tienen al menos un
   * documento activo de la oficina del usuario, o que él creó (API-11, BR-65).
   */
  async function puedeVer(
    e: ExpedienteFila,
    actor: ActorDocumento,
    permisos: PermisosEfectivos,
    accion: 'VER' | 'EXPORTAR' | 'EDITAR' = 'VER',
  ): Promise<boolean> {
    if (veTodas(permisos, accion)) return true;
    if (e.creadoPor === actor.usuarioId) return true;
    for (const v of await expedientes.vinculosDe(e.id, false)) {
      const doc = await documentos.detalle(v.documentoId);
      if (doc && (await deLaOficina(doc, actor))) return true;
    }
    return false;
  }

  async function expedienteVisible(
    id: string,
    actor: ActorDocumento,
    permisos: PermisosEfectivos,
    accion: 'VER' | 'EXPORTAR' | 'EDITAR' = 'VER',
  ): Promise<ExpedienteFila> {
    const e = await expedientes.porId(id);
    if (!e || !(await puedeVer(e, actor, permisos, accion))) {
      throw new ErrorNoEncontrado('El expediente no existe.');
    }
    return e;
  }

  const presentar = (e: ExpedienteFila) => ({
    id: e.id,
    codigo: e.codigo,
    titulo: e.titulo,
    descripcion: e.descripcion,
    activo: e.activo,
    creadoEn: e.creadoEn,
    // Versión para `If-Match` (docs/05 §1); cubre también los vínculos con documentos.
    actualizadoEn: e.actualizadoEn,
  });

  function validarTitulo(valor: unknown, errores: DetalleError[]): string | null {
    if (typeof valor !== 'string' || !valor.trim()) {
      errores.push(detalleError('titulo', 'requerido', 'El título es obligatorio.'));
      return null;
    }
    if (valor.trim().length > 200) {
      errores.push(detalleError('titulo', 'longitud', 'El título admite hasta 200 caracteres.'));
      return null;
    }
    return valor.trim();
  }

  function validarDescripcion(valor: unknown, errores: DetalleError[]): string | null | undefined {
    if (valor === undefined) return undefined;
    if (valor === null) return null;
    if (typeof valor !== 'string' || valor.length > 2000) {
      errores.push(
        detalleError('descripcion', 'longitud', 'La descripción admite hasta 2000 caracteres.'),
      );
      return undefined;
    }
    return valor.trim() || null;
  }

  function validarRelacion(valor: unknown, errores: DetalleError[]): RelacionExpediente | null {
    if (typeof valor === 'string' && (RELACIONES_EXPEDIENTE as readonly string[]).includes(valor)) {
      return valor as RelacionExpediente;
    }
    errores.push(
      detalleError(
        'relacion',
        'no_permitido',
        'La relación debe ser PRINCIPAL, ANEXO, RESPUESTA o REFERENCIA.',
      ),
    );
    return null;
  }

  function exigir(errores: DetalleError[]): void {
    if (errores.length > 0) throw new ErrorDeValidacion(errores);
  }

  const cuerpo = (entrada: unknown): Record<string, unknown> => (esObjeto(entrada) ? entrada : {});

  async function tieneDocumentoVisible(
    e: ExpedienteFila,
    numero: string,
    actor: ActorDocumento,
    permisos: PermisosEfectivos,
  ): Promise<boolean> {
    const buscado = numero.toLowerCase();
    for (const v of await expedientes.vinculosDe(e.id, false)) {
      if (
        v.numero.toLowerCase().includes(buscado) &&
        (await verDocumento(v.documentoId, actor, permisos))
      ) {
        return true;
      }
    }
    return false;
  }

  async function listarVisibles(
    filtro: FiltroExpedientes,
    actor: ActorDocumento,
    permisos: PermisosEfectivos,
    accion: 'VER' | 'EXPORTAR',
  ): Promise<ExpedienteFila[]> {
    const filas = await expedientes.listar(filtro, TOPE_EXPEDIENTES);
    const visibles: ExpedienteFila[] = [];
    for (const e of filas) {
      if (!veTodas(permisos, accion) && !(await puedeVer(e, actor, permisos, accion))) continue;
      // Buscar por número no confirma la existencia de un documento que el usuario no puede ver.
      if (
        filtro.numeroDocumento &&
        !(await tieneDocumentoVisible(e, filtro.numeroDocumento, actor, permisos))
      ) {
        continue;
      }
      visibles.push(e);
    }
    return visibles;
  }

  return {
    async crear(entrada: unknown, actor: ActorDocumento) {
      const datos = cuerpo(entrada);
      const errores: DetalleError[] = [];
      const titulo = validarTitulo(datos.titulo, errores);
      const descripcion = validarDescripcion(datos.descripcion, errores);
      exigir(errores);
      // El código lo asigna el sistema: un `codigo` en la entrada se ignora (BR-95).
      return unidadDeTrabajo.ejecutar(async (tx) => {
        const ahora = reloj.ahora();
        const anio = anioEnPanama(ahora);
        const correlativo = await expedientes.siguienteCorrelativoTx(tx, anio);
        const e: ExpedienteFila = {
          id: deps.nuevoId(),
          codigo: `EXP-${anio}-${String(correlativo).padStart(6, '0')}`,
          titulo: titulo!,
          descripcion: descripcion ?? null,
          activo: true,
          creadoEn: ahora,
          creadoPor: actor.usuarioId,
          actualizadoEn: ahora,
        };
        await expedientes.crearTx(tx, e);
        await bitacora.registrar(
          tx,
          {
            usuarioId: actor.usuarioId,
            accion: 'expediente.crear',
            entidad: 'expediente',
            entidadId: e.id,
            despues: {
              codigo: e.codigo,
              titulo: e.titulo,
              descripcion: e.descripcion,
              activo: true,
            },
          },
          actor.contexto,
        );
        return presentar(e);
      });
    },

    async listar(filtro: FiltroExpedientes, actor: ActorDocumento, permisos: PermisosEfectivos) {
      return (await listarVisibles(filtro, actor, permisos, 'VER')).map(presentar);
    },

    /** CSV con el mismo alcance; deja el evento `expediente.exportar` (BR-74). */
    async exportar(filtro: FiltroExpedientes, actor: ActorDocumento, permisos: PermisosEfectivos) {
      const filas = await listarVisibles(filtro, actor, permisos, 'EXPORTAR');
      const lineas = [
        ['codigo', 'titulo', 'descripcion', 'activo', 'creadoEn'].map(celdaCsv).join(','),
        ...filas.map((e) =>
          [e.codigo, e.titulo, e.descripcion, e.activo, e.creadoEn.toISOString()]
            .map(celdaCsv)
            .join(','),
        ),
      ];
      await unidadDeTrabajo.ejecutar(async (tx) => {
        await bitacora.registrar(
          tx,
          {
            usuarioId: actor.usuarioId,
            accion: 'expediente.exportar',
            entidad: 'expediente',
            entidadId: 'exportacion',
            despues: JSON.parse(JSON.stringify({ filtros: filtro, filas: filas.length })),
          },
          actor.contexto,
        );
      });
      return `${BOM}${lineas.join('\r\n')}\r\n`;
    },

    async detalle(
      id: string,
      incluirDesvinculados: boolean,
      actor: ActorDocumento,
      permisos: PermisosEfectivos,
    ) {
      const e = await expedienteVisible(id, actor, permisos);
      const { visibles, ocultos } = await documentosVisibles(
        await expedientes.vinculosDe(id, incluirDesvinculados),
        actor,
        permisos,
      );
      const documentosDelExpediente: DocumentoDeExpediente[] = visibles.map(({ vinculo, doc }) => ({
        id: doc.id,
        numero: doc.numero,
        categoria: doc.categoria,
        tipo: { id: doc.tipo.id, codigo: doc.tipo.codigo, nombre: doc.tipo.nombre },
        asunto: doc.asunto,
        estado: doc.estado,
        relacion: vinculo.relacion,
        activo: vinculo.activo,
      }));
      return { ...presentar(e), documentos: documentosDelExpediente, documentosOcultos: ocultos };
    },

    async editar(
      id: string,
      entrada: unknown,
      actor: ActorDocumento,
      permisos: PermisosEfectivos,
      version?: Date,
    ) {
      const datos = cuerpo(entrada);
      const errores: DetalleError[] = [];
      const cambios: { titulo?: string; descripcion?: string | null; activo?: boolean } = {};
      if ('titulo' in datos) {
        const t = validarTitulo(datos.titulo, errores);
        if (t !== null) cambios.titulo = t;
      }
      if ('descripcion' in datos) {
        const d = validarDescripcion(datos.descripcion, errores);
        if (d !== undefined) cambios.descripcion = d;
      }
      if ('activo' in datos) {
        if (typeof datos.activo === 'boolean') cambios.activo = datos.activo;
        else
          errores.push(
            detalleError('activo', 'tipo', 'El campo activo debe ser verdadero o falso.'),
          );
      }
      if (errores.length === 0 && Object.keys(cambios).length === 0) {
        errores.push(detalleError('titulo', 'requerido', 'No hay cambios que guardar.'));
      }
      exigir(errores);
      await expedienteVisible(id, actor, permisos, 'EDITAR');
      return unidadDeTrabajo.ejecutar(async (tx) => {
        await exigirVersion(deps.versiones, tx, 'expediente', id, version);
        const antes = await expedientes.porIdTx(tx, id);
        if (!antes) throw new ErrorNoEncontrado('El expediente no existe.');
        const ahora = reloj.ahora();
        await expedientes.actualizarTx(tx, id, cambios, actor.usuarioId, ahora);
        const despues = { ...antes, ...cambios };
        const accion =
          cambios.activo !== undefined && cambios.activo !== antes.activo
            ? cambios.activo
              ? 'expediente.activar'
              : 'expediente.desactivar'
            : 'expediente.editar';
        const valores = (x: ExpedienteFila) => ({
          codigo: x.codigo,
          titulo: x.titulo,
          descripcion: x.descripcion,
          activo: x.activo,
        });
        await bitacora.registrar(
          tx,
          {
            usuarioId: actor.usuarioId,
            accion,
            entidad: 'expediente',
            entidadId: id,
            antes: valores(antes),
            despues: valores(despues),
          },
          actor.contexto,
        );
        return presentar({ ...despues, actualizadoEn: ahora });
      });
    },

    /** Vincula un documento; si ya hubo un vínculo inactivo, lo reactiva (BR-95). */
    async vincular(
      expedienteId: string,
      entrada: unknown,
      actor: ActorDocumento,
      permisos: PermisosEfectivos,
    ) {
      const datos = cuerpo(entrada);
      const errores: DetalleError[] = [];
      if (typeof datos.documentoId !== 'string' || !datos.documentoId) {
        errores.push(detalleError('documentoId', 'requerido', 'El documento es obligatorio.'));
      }
      const relacion = validarRelacion(datos.relacion, errores);
      exigir(errores);
      const e = await expedienteVisible(expedienteId, actor, permisos, 'EDITAR');
      const documentoId = datos.documentoId as string;
      const doc = /^[0-9a-f-]{36}$/i.test(documentoId)
        ? await verDocumento(documentoId, actor, permisos)
        : null;
      if (!doc) throw new ErrorNoEncontrado('El documento no existe.');
      return unidadDeTrabajo.ejecutar(async (tx) => {
        const actual = await expedientes.porIdTx(tx, expedienteId);
        if (!actual) throw new ErrorNoEncontrado('El expediente no existe.');
        if (!actual.activo) {
          throw new ErrorDeTransicion(
            'BR-95',
            'El expediente está inactivo: no admite documentos.',
          );
        }
        const ahora = reloj.ahora();
        const previo = await expedientes.vinculoTx(tx, expedienteId, doc.id);
        if (previo?.activo) {
          throw new ErrorDuplicado('El documento ya está asociado al expediente.');
        }
        if (previo) {
          await expedientes.actualizarVinculoTx(
            tx,
            expedienteId,
            doc.id,
            { relacion: relacion!, activo: true },
            actor.usuarioId,
            ahora,
          );
        } else {
          await expedientes.insertarVinculoTx(
            tx,
            { expedienteId, documentoId: doc.id, relacion: relacion!, activo: true },
            actor.usuarioId,
            ahora,
          );
        }
        await bitacora.registrar(
          tx,
          {
            usuarioId: actor.usuarioId,
            accion: 'documento_expediente.vincular',
            entidad: 'documento_expediente',
            entidadId: expedienteId,
            documentoId: doc.id,
            antes: previo
              ? { activo: false, relacion: previo.relacion, expedienteCodigo: e.codigo }
              : null,
            despues: { activo: true, relacion: relacion!, expedienteCodigo: e.codigo },
          },
          actor.contexto,
        );
        return {
          expedienteId,
          documentoId: doc.id,
          numero: doc.numero,
          relacion: relacion!,
          activo: true,
        };
      });
    },

    /** Cambia la relación o desvincula sin borrar (`activo`, BR-50, BR-95). */
    async cambiarVinculo(
      expedienteId: string,
      documentoId: string,
      entrada: unknown,
      actor: ActorDocumento,
      permisos: PermisosEfectivos,
      version?: Date,
    ) {
      const datos = cuerpo(entrada);
      const errores: DetalleError[] = [];
      const cambios: { relacion?: RelacionExpediente; activo?: boolean } = {};
      if ('relacion' in datos) {
        const r = validarRelacion(datos.relacion, errores);
        if (r) cambios.relacion = r;
      }
      if ('activo' in datos) {
        if (typeof datos.activo === 'boolean') cambios.activo = datos.activo;
        else
          errores.push(
            detalleError('activo', 'tipo', 'El campo activo debe ser verdadero o falso.'),
          );
      }
      if (errores.length === 0 && Object.keys(cambios).length === 0) {
        errores.push(detalleError('relacion', 'requerido', 'No hay cambios que guardar.'));
      }
      exigir(errores);
      const e = await expedienteVisible(expedienteId, actor, permisos, 'EDITAR');
      const doc = /^[0-9a-f-]{36}$/i.test(documentoId)
        ? await verDocumento(documentoId, actor, permisos)
        : null;
      if (!doc) throw new ErrorNoEncontrado('El documento no existe.');
      return unidadDeTrabajo.ejecutar(async (tx) => {
        // Los vínculos cuelgan del expediente: se comparan con su versión y la suben.
        await exigirVersion(deps.versiones, tx, 'expediente', expedienteId, version);
        const previo = await expedientes.vinculoTx(tx, expedienteId, doc.id);
        if (!previo) throw new ErrorNoEncontrado('El documento no está asociado al expediente.');
        if (cambios.activo !== undefined && cambios.activo === previo.activo && !cambios.relacion) {
          throw new ErrorDeTransicion(
            'BR-95',
            previo.activo ? 'El vínculo ya está activo.' : 'El vínculo ya está desactivado.',
          );
        }
        const ahora = reloj.ahora();
        await expedientes.actualizarVinculoTx(
          tx,
          expedienteId,
          doc.id,
          cambios,
          actor.usuarioId,
          ahora,
        );
        await deps.versiones?.tocar(tx, 'expediente', expedienteId, actor.usuarioId);
        const nuevo = {
          relacion: cambios.relacion ?? previo.relacion,
          activo: cambios.activo ?? previo.activo,
        };
        const accion =
          nuevo.activo !== previo.activo
            ? nuevo.activo
              ? 'documento_expediente.activar'
              : 'documento_expediente.desactivar'
            : 'documento_expediente.editar';
        await bitacora.registrar(
          tx,
          {
            usuarioId: actor.usuarioId,
            accion,
            entidad: 'documento_expediente',
            entidadId: expedienteId,
            documentoId: doc.id,
            antes: { activo: previo.activo, relacion: previo.relacion, expedienteCodigo: e.codigo },
            despues: { ...nuevo, expedienteCodigo: e.codigo },
          },
          actor.contexto,
        );
        return { expedienteId, documentoId: doc.id, numero: doc.numero, ...nuevo };
      });
    },

    /** Movimientos y vínculos de los documentos visibles del expediente, en orden (BR-39, BR-62). */
    async lineaDeTiempo(id: string, actor: ActorDocumento, permisos: PermisosEfectivos) {
      const e = await expedienteVisible(id, actor, permisos);
      const { visibles } = await documentosVisibles(
        await expedientes.vinculosDe(id, true),
        actor,
        permisos,
      );
      const elementos: {
        ocurridoEn: Date;
        clase: 'MOVIMIENTO' | 'EXPEDIENTE';
        documento: { id: string; numero: string };
        accion: string;
        usuario: { id: string; nombreCompleto: string } | null;
        etapa: unknown;
        area: unknown;
        motivo: unknown;
        comentario: string | null;
        relacion: string | null;
      }[] = [];
      for (const { doc } of visibles) {
        const ref = { id: doc.id, numero: doc.numero };
        for (const m of await deps.movimientos(doc.id)) {
          elementos.push({
            ocurridoEn: m.ocurridoEn,
            clase: 'MOVIMIENTO',
            documento: ref,
            accion: m.accion,
            usuario: m.usuario,
            etapa: m.etapa,
            area: m.area,
            motivo: m.motivo,
            comentario: m.comentario,
            relacion: null,
          });
        }
        for (const v of await expedientes.eventosDeVinculo(doc.id)) {
          if (v.expedienteCodigo !== e.codigo) continue;
          elementos.push({
            ocurridoEn: v.ocurridoEn,
            clase: 'EXPEDIENTE',
            documento: ref,
            accion: v.accion,
            usuario: v.usuario,
            etapa: null,
            area: null,
            motivo: null,
            comentario: null,
            relacion: v.relacion,
          });
        }
      }
      return elementos.sort((a, b) => a.ocurridoEn.getTime() - b.ocurridoEn.getTime());
    },

    /**
     * Los expedientes de un documento y los demás documentos de cada uno que el usuario puede ver
     * (BR-62). Sin `EXPEDIENTES · VER` no se muestra nada.
     */
    /** Los vínculos del documento con expedientes que el usuario puede ver (BR-62, BR-65). */
    async eventosDeVinculo(
      documentoId: string,
      actor: ActorDocumento,
      permisos: PermisosEfectivos,
    ) {
      if (permisos.de('EXPEDIENTES', 'VER').length === 0) return [];
      const salida = [];
      const permitidos = new Map<string, boolean>();
      for (const ev of await expedientes.eventosDeVinculo(documentoId)) {
        let ok = permitidos.get(ev.expedienteId);
        if (ok === undefined) {
          const e = await expedientes.porId(ev.expedienteId);
          ok = e !== null && (await puedeVer(e, actor, permisos));
          permitidos.set(ev.expedienteId, ok);
        }
        if (ok) salida.push(ev);
      }
      return salida;
    },

    async deDocumento(documentoId: string, actor: ActorDocumento, permisos: PermisosEfectivos) {
      if (permisos.de('EXPEDIENTES', 'VER').length === 0) return [];
      const salida = [];
      for (const { expediente: e, relacion } of await expedientes.deDocumento(documentoId)) {
        if (!(await puedeVer(e, actor, permisos))) continue;
        const { visibles, ocultos } = await documentosVisibles(
          await expedientes.vinculosDe(e.id, false),
          actor,
          permisos,
        );
        salida.push({
          id: e.id,
          codigo: e.codigo,
          titulo: e.titulo,
          activo: e.activo,
          relacion,
          documentos: visibles
            .filter(({ doc }) => doc.id !== documentoId)
            .map(({ vinculo, doc }) => ({
              id: doc.id,
              numero: doc.numero,
              relacion: vinculo.relacion,
            })),
          documentosOcultos: ocultos,
        });
      }
      return salida;
    },
  };
}

export type ServicioExpedientes = ReturnType<typeof crearServicioExpedientes>;
