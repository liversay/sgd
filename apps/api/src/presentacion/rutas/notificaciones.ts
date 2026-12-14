import { TIPOS_NOTIFICACION } from '@sgd/shared';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import type { NotificacionFila } from '../../aplicacion/notificaciones/puertos.js';
import type { ServicioNotificaciones } from '../../aplicacion/notificaciones/servicio-notificaciones.js';
import type { ActorDocumento } from '../../aplicacion/documentos/servicio-documentos.js';
import type { Rbac } from '../middleware/rbac.js';
import { actorDe, idDeRuta, validar } from './http.js';
import '../contexto-usuario.js';

const consulta = z.object({
  pagina: z.coerce.number().int().min(1).default(1),
  tamano: z.coerce.number().int().min(1).max(200).default(50),
  leida: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  tipo: z.enum(TIPOS_NOTIFICACION).optional(),
});

const presentar = (n: NotificacionFila) => ({
  id: n.id,
  tipo: n.tipo,
  leida: n.leida,
  creadaEn: n.creadaEn.toISOString(),
  documento: n.documento,
  ...(n.selloId !== null && { selloId: n.selloId }),
  // Solo `CONFIG_FLUJO`: la etapa y el tipo de documento afectados (BR-43).
  ...(n.etapa && { configuracion: { tipoDocumento: n.etapa.tipoDocumentoCodigo, etapa: n.etapa } }),
});

/** docs/05 §5.15: cada usuario ve solo sus avisos (BR-48). */
export function crearRutasNotificaciones(
  { soloSesion }: Rbac,
  servicio: ServicioNotificaciones,
): Hono {
  const rutas = new Hono();
  const actorDocumento = (c: Context): ActorDocumento => ({
    ...actorDe(c),
    areaId: c.get('perfil').areaId,
    rolesIds: c.get('roles').map((r) => r.id),
  });

  rutas.get('/notificaciones', soloSesion(), async (c) => {
    const q = validar(consulta, c.req.query());
    const filas = await servicio.listar(actorDocumento(c), c.get('permisos'), {
      ...(q.leida !== undefined && { leida: q.leida }),
      ...(q.tipo && { tipo: q.tipo }),
    });
    const desde = (q.pagina - 1) * q.tamano;
    return c.json({
      datos: filas.slice(desde, desde + q.tamano).map(presentar),
      paginacion: {
        pagina: q.pagina,
        tamano: q.tamano,
        total: filas.length,
        totalPaginas: Math.max(1, Math.ceil(filas.length / q.tamano)),
      },
    });
  });

  rutas.get('/notificaciones/no-leidas/conteo', soloSesion(), async (c) =>
    c.json({
      datos: { total: await servicio.conteoNoLeidas(actorDocumento(c), c.get('permisos')) },
    }),
  );

  rutas.post('/notificaciones/leer-todas', soloSesion(), async (c) => {
    await servicio.leerTodas(c.get('perfil').id);
    return c.body(null, 204);
  });

  rutas.post('/notificaciones/:id/leer', soloSesion(), async (c) => {
    await servicio.leer(idDeRuta(c), c.get('perfil').id);
    return c.body(null, 204);
  });

  return rutas;
}
