import type { CategoriaDocumento } from '@sgd/shared';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import type { DocumentoDetalle } from '../../aplicacion/documentos/puertos.js';
import type {
  ActorDocumento,
  ServicioDocumentos,
} from '../../aplicacion/documentos/servicio-documentos.js';
import type { PermisosEfectivos } from '../../dominio/seguridad/permisos-efectivos.js';
import { sinAlcance, type AlcanceResolver, type Rbac } from '../middleware/rbac.js';
import type { RepositorioTipos } from '../../aplicacion/tipos/puertos.js';
import type { ServicioExpedientes } from '../../aplicacion/expedientes/servicio-expedientes.js';
import type { ServicioTramitacion } from '../../aplicacion/tramitacion/servicio-tramitacion.js';
import { etagDe, versionEsperada } from '../concurrencia.js';
import { actorDe, cuerpoDe, idDeRuta, validar } from './http.js';
import '../contexto-usuario.js';

const cuerpo = z.record(z.string(), z.unknown());
const esquemaConsulta = z.object({ documentoId: z.uuid().optional() });
const iso = (f: Date | null) => (f ? f.toISOString() : null);

/** `ETag` débil con la última modificación (docs/05 §1). */
const etag = (d: DocumentoDetalle) => etagDe(d.actualizadoEn);

/** Los campos comunes del documento tal como los devuelve la API (docs/05 §4). */
function presentarComun(d: DocumentoDetalle, accionesDisponibles: string[]) {
  return {
    id: d.id,
    numero: d.numero,
    categoria: d.categoria,
    tipo: d.tipo,
    descripcion: d.descripcion,
    datosExtra: d.datosExtra,
    confidencial: d.confidencial,
    pdfOrigenNombre: d.pdfOrigenNombre,
    pdfOrigenSha256: d.pdfOrigenSha256,
    areaOrigen: d.areaOrigen,
    areaActual: d.areaActual,
    estado: d.estado,
    flujo: d.flujo,
    etapaActual: d.etapaActual && {
      id: d.etapaActual.id,
      orden: d.etapaActual.orden,
      nombre: d.etapaActual.nombre,
      area: d.etapaActual.area,
      rol: d.etapaActual.rol,
    },
    responsable: d.responsable,
    oficinaIngresoEn: iso(d.oficinaIngresoEn),
    oficinaVenceEn: iso(d.oficinaVenceEn),
    semaforo: d.semaforo,
    accionesDisponibles,
    creadoEn: iso(d.creadoEn),
    creadoPor: d.creadoPorUsuario,
    actualizadoEn: iso(d.actualizadoEn),
    actualizadoPor: d.actualizadoPorUsuario,
  };
}

/** El documento administrativo como lo devuelve la API (docs/05 §4.1). */
export function presentarAdministrativo(d: DocumentoDetalle, accionesDisponibles: string[]) {
  return {
    ...presentarComun(d, accionesDisponibles),
    remitente: d.remitente,
    destinatario: d.destinatario,
    asunto: d.asunto,
  };
}

/** El documento de valor como lo devuelve la API (docs/05 §4.2). */
export function presentarValor(d: DocumentoDetalle, accionesDisponibles: string[]) {
  return {
    ...presentarComun(d, accionesDisponibles),
    subtipo: d.subtipo,
    monto: d.monto,
    tercero: d.tercero,
    fechaVencimiento: d.fechaVencimiento,
  };
}

/** docs/05 §5.2 a §5.4: registro, detalle y edición de documentos administrativos y de valor. */
export function crearRutasDocumentos(
  { requierePermiso, requiereAlguno }: Rbac,
  servicio: ServicioDocumentos,
  tipos: Pick<RepositorioTipos, 'tipoPorId'>,
  tramitacion: Pick<ServicioTramitacion, 'accionesDisponibles'>,
  expedientes: Pick<ServicioExpedientes, 'deDocumento'>,
): Hono {
  const rutas = new Hono();

  /** Edición y trámite que el usuario puede hacer hoy sobre el documento (docs/05 §4.1). */
  const accionesDe = async (
    documento: DocumentoDetalle,
    actor: ActorDocumento,
    permisos: PermisosEfectivos,
  ) => [
    ...servicio.accionesDisponibles(documento, actor, permisos),
    ...(await tramitacion.accionesDisponibles(documento, actor, permisos)),
  ];

  const actorDocumento = (c: Context): ActorDocumento => ({
    ...actorDe(c),
    areaId: c.get('perfil').areaId,
    rolesIds: c.get('roles').map((r) => r.id),
  });

  /** El tipo de la ruta; si no existe, el alcance más amplio y el servicio responde `404`. */
  const alcanceDeTipo: AlcanceResolver = async (c) => {
    const id = z.uuid().safeParse(c.req.param('id'));
    const tipo = id.success ? await tipos.tipoPorId(id.data) : null;
    return tipo
      ? {
          clase: 'documento',
          categoria: tipo.categoria,
          tipoDocumentoId: tipo.id,
          esDeLaOficina: true,
        }
      : { clase: 'todos' };
  };
  rutas.get(
    '/tipos-documento/:id/esquema-formulario',
    requiereAlguno(
      { modulo: 'REGISTRO', accion: 'CREAR', alcance: alcanceDeTipo },
      { modulo: 'REGISTRO', accion: 'EDITAR', alcance: alcanceDeTipo },
    ),
    async (c) => {
      // Con `documentoId`, el formulario de corrección de un documento existente (docs/05 §6.7).
      const { documentoId } = validar(esquemaConsulta, c.req.query());
      const edicion = documentoId
        ? { documentoId, actor: actorDocumento(c), permisos: c.get('permisos') }
        : undefined;
      return c.json({ datos: await servicio.esquemaFormulario(idDeRuta(c), edicion) });
    },
  );

  const categorias: {
    categoria: CategoriaDocumento;
    base: string;
    presentar: (d: DocumentoDetalle, acciones: string[]) => object;
  }[] = [
    {
      categoria: 'ADMINISTRATIVO',
      base: '/documentos/administrativos',
      presentar: presentarAdministrativo,
    },
    { categoria: 'VALOR', base: '/documentos/valor', presentar: presentarValor },
  ];

  for (const { categoria, base, presentar } of categorias) {
    /** `REGISTRO · CREAR` sobre el tipo que llega en el cuerpo. */
    const alcanceDelCuerpo: AlcanceResolver = async (c) => {
      const entrada = (await c.req.json().catch(() => null)) as {
        tipoDocumentoId?: unknown;
      } | null;
      const id = z.uuid().safeParse(entrada?.tipoDocumentoId);
      return {
        clase: 'documento',
        categoria,
        tipoDocumentoId: id.success ? id.data : undefined,
        esDeLaOficina: true,
      };
    };
    const crear = requierePermiso('REGISTRO', 'CREAR', alcanceDelCuerpo);

    rutas.post(`${base}/verificar-duplicados`, crear, async (c) => {
      const entrada = await cuerpoDe(c, cuerpo);
      return c.json({
        datos: {
          advertencias: await servicio.verificarDuplicados(entrada, actorDocumento(c), categoria),
        },
      });
    });

    rutas.post(base, crear, async (c) => {
      const entrada = await cuerpoDe(c, cuerpo);
      const { documento, advertencias } = await servicio.registrar(
        entrada,
        actorDocumento(c),
        categoria,
        c.get('permisos'),
      );
      c.header('Location', `/api/v1${base}/${documento.id}`);
      c.header('ETag', etag(documento));
      return c.json({ datos: presentar(documento, []), advertencias }, 201);
    });

    // El alcance de un documento concreto lo resuelve el servicio: si no existe o no es visible
    // para el usuario responde `404` antes de comprobar el permiso (docs/06 §6.1).
    rutas.get(`${base}/:id`, requierePermiso('SEGUIMIENTO', 'VER', sinAlcance), async (c) => {
      const documento = await servicio.detalle(
        idDeRuta(c),
        categoria,
        actorDocumento(c),
        c.get('permisos'),
      );
      c.header('ETag', etag(documento));
      return c.json({
        datos: {
          ...presentar(
            documento,
            await accionesDe(documento, actorDocumento(c), c.get('permisos')),
          ),
          expedientes: await expedientes.deDocumento(
            documento.id,
            actorDocumento(c),
            c.get('permisos'),
          ),
        },
      });
    });

    rutas.patch(`${base}/:id`, requierePermiso('REGISTRO', 'EDITAR', sinAlcance), async (c) => {
      const id = idDeRuta(c);
      const version = versionEsperada(c);
      const entrada = await cuerpoDe(c, cuerpo);
      const actor = actorDocumento(c);
      const documento = await servicio.editar(
        id,
        categoria,
        entrada,
        actor,
        c.get('permisos'),
        version,
      );
      c.header('ETag', etag(documento));
      return c.json({
        datos: presentar(documento, await accionesDe(documento, actor, c.get('permisos'))),
      });
    });
  }

  return rutas;
}
