import type { CategoriaDocumento } from '@sgd/shared';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import type { DocumentoDetalle } from '../../aplicacion/documentos/puertos.js';
import type {
  ActorDocumento,
  ServicioDocumentos,
} from '../../aplicacion/documentos/servicio-documentos.js';
import { sinAlcance, type AlcanceResolver, type Rbac } from '../middleware/rbac.js';
import type { RepositorioTipos } from '../../aplicacion/tipos/puertos.js';
import { actorDe, cuerpoDe, idDeRuta } from './http.js';
import '../contexto-usuario.js';

const cuerpo = z.record(z.string(), z.unknown());
const iso = (f: Date | null) => (f ? f.toISOString() : null);

/** `ETag` débil con la última modificación (docs/05 §1). */
const etag = (d: DocumentoDetalle) => `W/"${d.actualizadoEn.getTime()}"`;

/** El documento administrativo como lo devuelve la API (docs/05 §4.1). */
export function presentarAdministrativo(d: DocumentoDetalle, accionesDisponibles: string[]) {
  return {
    id: d.id,
    numero: d.numero,
    categoria: d.categoria,
    tipo: d.tipo,
    remitente: d.remitente,
    destinatario: d.destinatario,
    asunto: d.asunto,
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

/** docs/05 §5.2 y §5.4: registro, detalle y edición de documentos administrativos. */
export function crearRutasDocumentos(
  { requierePermiso, requiereAlguno }: Rbac,
  servicio: ServicioDocumentos,
  tipos: Pick<RepositorioTipos, 'tipoPorId'>,
): Hono {
  const rutas = new Hono();
  const categoria: CategoriaDocumento = 'ADMINISTRATIVO';
  const base = '/documentos/administrativos';

  const actorDocumento = (c: Context): ActorDocumento => ({
    ...actorDe(c),
    areaId: c.get('perfil').areaId,
    rolesIds: c.get('roles').map((r) => r.id),
  });

  /** `REGISTRO · CREAR` sobre el tipo que llega en el cuerpo. */
  const alcanceDelCuerpo: AlcanceResolver = async (c) => {
    const entrada = (await c.req.json().catch(() => null)) as { tipoDocumentoId?: unknown } | null;
    const id = z.uuid().safeParse(entrada?.tipoDocumentoId);
    return {
      clase: 'documento',
      categoria,
      tipoDocumentoId: id.success ? id.data : undefined,
      esDeLaOficina: true,
    };
  };
  const crear = requierePermiso('REGISTRO', 'CREAR', alcanceDelCuerpo);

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
    async (c) => c.json({ datos: await servicio.esquemaFormulario(idDeRuta(c)) }),
  );

  rutas.post(`${base}/verificar-duplicados`, crear, async (c) => {
    const entrada = await cuerpoDe(c, cuerpo);
    return c.json({
      datos: { advertencias: await servicio.verificarDuplicados(entrada, actorDocumento(c)) },
    });
  });

  rutas.post(base, crear, async (c) => {
    const entrada = await cuerpoDe(c, cuerpo);
    const actor = actorDocumento(c);
    const { documento, advertencias } = await servicio.registrar(entrada, actor);
    c.header('Location', `/api/v1${base}/${documento.id}`);
    c.header('ETag', etag(documento));
    return c.json({ datos: presentarAdministrativo(documento, []), advertencias }, 201);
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
      datos: presentarAdministrativo(
        documento,
        servicio.accionesDisponibles(documento, actorDocumento(c), c.get('permisos')),
      ),
    });
  });

  rutas.patch(`${base}/:id`, requierePermiso('REGISTRO', 'EDITAR', sinAlcance), async (c) => {
    const id = idDeRuta(c);
    const entrada = await cuerpoDe(c, cuerpo);
    const actor = actorDocumento(c);
    const documento = await servicio.editar(id, categoria, entrada, actor, c.get('permisos'));
    c.header('ETag', etag(documento));
    return c.json({
      datos: presentarAdministrativo(
        documento,
        servicio.accionesDisponibles(documento, actor, c.get('permisos')),
      ),
    });
  });

  return rutas;
}
