import { SEMAFOROS, type CategoriaDocumento } from '@sgd/shared';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import type { ServicioSeguimiento } from '../../aplicacion/tramitacion/servicio-seguimiento.js';
import type { ElementoBandeja } from '../../aplicacion/tramitacion/puertos.js';
import type { ActorDocumento } from '../../aplicacion/documentos/servicio-documentos.js';
import type {
  MovimientoPresentado,
  ServicioTramitacion,
} from '../../aplicacion/tramitacion/servicio-tramitacion.js';
import { alcanceFijo, sinAlcance, type Rbac } from '../middleware/rbac.js';
import { actorDe, idDeRuta, validar } from './http.js';
import { presentarAdministrativo, presentarValor } from './documentos.js';
import '../contexto-usuario.js';

const cuerpo = z.record(z.string(), z.unknown());
const iso = (f: Date | null) => (f ? f.toISOString() : null);

const consulta = z.object({
  pagina: z.coerce.number().int().min(1).default(1),
  tamano: z.coerce.number().int().min(1).max(200).default(50),
  estado: z.enum(['EN_TRAMITE', 'DEVUELTO']).optional(),
  semaforo: z.enum(SEMAFOROS).optional(),
  tipoDocumentoId: z.uuid().optional(),
  asignados: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  vista: z.enum(['propia', 'oficina']).default('propia'),
  q: z.string().trim().min(1).max(200).optional(),
  subtipoDocumentoId: z.uuid().optional(),
  terceroId: z.uuid().optional(),
  montoMin: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/)
    .optional(),
  montoMax: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/)
    .optional(),
});

function presentarMovimiento(m: MovimientoPresentado) {
  return { ...m, ocurridoEn: m.ocurridoEn.toISOString() };
}

function presentarElemento(e: ElementoBandeja) {
  return {
    id: e.id,
    numero: e.numero,
    categoria: e.categoria,
    tipo: e.tipo,
    ...(e.categoria === 'ADMINISTRATIVO'
      ? { asunto: e.asunto }
      : { tercero: e.tercero, monto: e.monto }),
    estado: e.estado,
    etapaActual: e.etapaActual,
    areaActual: e.areaActual && {
      codigo: e.areaActual.codigo,
      nombre: e.areaActual.nombre,
    },
    responsable: e.responsable,
    oficinaIngresoEn: iso(e.oficinaIngresoEn),
    oficinaVenceEn: iso(e.oficinaVenceEn),
    semaforo: e.semaforo,
  };
}

const ACCIONES = [
  ['aprobar', 'APROBAR'],
  ['rechazar', 'RECHAZAR'],
  ['devolver', 'DEVOLVER'],
  ['reenviar', 'REENVIAR'],
  ['reasignar', 'REASIGNAR'],
  ['archivar', 'ARCHIVAR'],
  ['anular', 'ANULAR'],
] as const;

/** docs/05 §5.6 y §5.7: acciones de trámite y bandejas por categoría. */
export function crearRutasTramitacion(
  { requierePermiso, soloSesion }: Rbac,
  servicio: ServicioTramitacion,
  seguimiento: ServicioSeguimiento,
): Hono {
  const rutas = new Hono();

  const actorDocumento = (c: Context): ActorDocumento => ({
    ...actorDe(c),
    areaId: c.get('perfil').areaId,
    rolesIds: c.get('roles').map((r) => r.id),
  });

  const categorias = [
    {
      categoria: 'ADMINISTRATIVO' as CategoriaDocumento,
      base: '/documentos/administrativos',
      bandeja: '/bandejas/administrativos',
      presentar: presentarAdministrativo,
    },
    {
      categoria: 'VALOR' as CategoriaDocumento,
      base: '/documentos/valor',
      bandeja: '/bandejas/valor',
      presentar: presentarValor,
    },
  ];

  for (const { categoria, base, bandeja, presentar } of categorias) {
    for (const [ruta, permiso] of ACCIONES) {
      // El alcance del documento concreto lo resuelve el servicio: si no es visible, `404`.
      rutas.post(
        `${base}/:id/acciones/${ruta}`,
        requierePermiso('TRAMITACION', permiso, sinAlcance),
        async (c) => {
          const id = idDeRuta(c);
          const entrada = await c.req.json().catch(() => ({}));
          const actor = actorDocumento(c);
          const permisos = c.get('permisos');
          const { documento, movimiento } = await servicio[ruta](
            id,
            categoria,
            validar(cuerpo, entrada ?? {}),
            actor,
            permisos,
          );
          return c.json({
            datos: {
              documento: presentar(
                documento,
                await servicio.accionesDisponibles(documento, actor, permisos),
              ),
              movimiento: presentarMovimiento(movimiento),
            },
          });
        },
      );
    }

    // BR-62, BR-65: sin permiso de seguimiento sobre el documento, `404`.
    rutas.get(
      `${base}/:id/seguimiento`,
      requierePermiso('SEGUIMIENTO', 'VER', sinAlcance),
      async (c) => {
        const r = await seguimiento.seguimiento(
          idDeRuta(c),
          categoria,
          actorDocumento(c),
          c.get('permisos'),
        );
        const d = r.documento;
        return c.json({
          datos: {
            documento: { id: d.id, numero: d.numero, categoria: d.categoria },
            estado: d.estado,
            etapa: d.etapaActual && {
              id: d.etapaActual.id,
              orden: d.etapaActual.orden,
              nombre: d.etapaActual.nombre,
            },
            areaActual: d.areaActual,
            rol: d.etapaActual?.rol ?? null,
            conElRegistrador: r.conElRegistrador,
            responsable: d.responsable,
            responsables: r.responsables,
            oficinaIngresoEn: iso(d.oficinaIngresoEn),
            oficinaVenceEn: iso(d.oficinaVenceEn),
            semaforo: d.semaforo,
            tiempoEnOficina: r.tiempo,
            pasada: r.pasada,
            recorrido: r.recorrido,
          },
        });
      },
    );

    rutas.get(
      `${base}/:id/reasignables`,
      requierePermiso('TRAMITACION', 'REASIGNAR', sinAlcance),
      async (c) =>
        c.json({
          datos: await servicio.reasignables(
            idDeRuta(c),
            categoria,
            actorDocumento(c),
            c.get('permisos'),
          ),
        }),
    );

    rutas.get(
      `${base}/:id/destinos-devolucion`,
      requierePermiso('TRAMITACION', 'DEVOLVER', sinAlcance),
      async (c) =>
        c.json({
          datos: await servicio.destinosDeDevolucion(
            idDeRuta(c),
            categoria,
            actorDocumento(c),
            c.get('permisos'),
          ),
        }),
    );

    const listar = (vista: 'propia' | 'devueltos') => async (c: Context) => {
      const q = validar(consulta, c.req.query());
      const filas = await servicio.bandeja(
        {
          categoria,
          vista: vista === 'devueltos' ? 'devueltos' : q.vista,
          ...(q.estado && { estado: q.estado }),
          ...(q.semaforo && { semaforo: q.semaforo }),
          ...(q.tipoDocumentoId && { tipoDocumentoId: q.tipoDocumentoId }),
          ...(q.asignados !== undefined && { asignados: q.asignados }),
          ...(q.q && { q: q.q }),
          ...(q.subtipoDocumentoId && { subtipoDocumentoId: q.subtipoDocumentoId }),
          ...(q.terceroId && { terceroId: q.terceroId }),
          ...(q.montoMin && { montoMin: q.montoMin }),
          ...(q.montoMax && { montoMax: q.montoMax }),
        },
        actorDocumento(c),
        c.get('permisos'),
      );
      const total = filas.length;
      const desde = (q.pagina - 1) * q.tamano;
      return c.json({
        datos: filas.slice(desde, desde + q.tamano).map(presentarElemento),
        paginacion: {
          pagina: q.pagina,
          tamano: q.tamano,
          total,
          totalPaginas: Math.max(1, Math.ceil(total / q.tamano)),
        },
      });
    };

    rutas.get(
      bandeja,
      requierePermiso('TRAMITACION', 'VER', alcanceFijo(categoria)),
      listar('propia'),
    );
    rutas.get(
      `${bandeja}/devueltos`,
      requierePermiso('REGISTRO', 'VER', alcanceFijo(categoria)),
      listar('devueltos'),
    );
  }

  rutas.get('/bandejas/resumen', soloSesion(), async (c) => {
    const actor = actorDocumento(c);
    const permisos = c.get('permisos');
    const datos: Record<string, unknown> = {};
    for (const { categoria, bandeja } of categorias) {
      const clave = bandeja.endsWith('administrativos') ? 'administrativos' : 'valor';
      const base = { categoria };
      const verTramite = permisos.permite('TRAMITACION', 'VER', {
        clase: 'documento',
        categoria,
        esDeLaOficina: true,
      });
      const verDevueltos = permisos.permite('REGISTRO', 'VER', {
        clase: 'documento',
        categoria,
        esDeLaOficina: true,
      });
      const propios = verTramite
        ? await servicio.bandeja({ ...base, vista: 'propia' }, actor, permisos)
        : [];
      const devueltos = verDevueltos
        ? await servicio.bandeja({ ...base, vista: 'devueltos' }, actor, permisos)
        : [];
      datos[clave] = {
        total: propios.length,
        porSemaforo: Object.fromEntries(
          SEMAFOROS.map((s) => [s, propios.filter((p) => p.semaforo === s).length]),
        ),
        devueltos: devueltos.length,
      };
    }
    return c.json({ datos });
  });

  return rutas;
}
