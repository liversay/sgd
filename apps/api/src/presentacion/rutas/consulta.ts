import { CLASES_VALOR, ESTADOS_DOCUMENTO, SEMAFOROS, type CategoriaDocumento } from '@sgd/shared';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import type { ActorDocumento } from '../../aplicacion/documentos/servicio-documentos.js';
import type { CampoOrdenConsulta, FiltroConsulta } from '../../aplicacion/tramitacion/puertos.js';
import type { ServicioConsulta } from '../../aplicacion/tramitacion/servicio-consulta.js';
import { alcanceFijo, sinAlcance, type Rbac } from '../middleware/rbac.js';
import { leerOrden } from '../orden.js';
import { actorDe, idDeRuta, validar } from './http.js';
import '../contexto-usuario.js';

const texto = z.string().trim().min(1).max(200);
const consulta = z.object({
  pagina: z.coerce.number().int().min(1).default(1),
  tamano: z.coerce.number().int().min(1).max(200).default(50),
  numero: texto.optional(),
  tipoDocumentoId: z.uuid().optional(),
  estado: z.enum(ESTADOS_DOCUMENTO).optional(),
  semaforo: z.enum(SEMAFOROS).optional(),
  areaActualId: z.uuid().optional(),
  areaOrigenId: z.uuid().optional(),
  responsableUsuarioId: z.uuid().optional(),
  remitente: texto.optional(),
  destinatario: texto.optional(),
  asunto: texto.optional(),
  creadoDesde: z.coerce.date().optional(),
  creadoHasta: z.coerce.date().optional(),
  confidencial: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  q: texto.optional(),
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
  claseValor: z.enum(CLASES_VALOR).optional(),
  fechaVencimientoDesde: z.iso.date().optional(),
  fechaVencimientoHasta: z.iso.date().optional(),
  orden: z.string().optional(),
});

/** Los campos de `orden` que declara cada consulta (docs/05 §5.2 y §5.3). */
const ORDEN_POR_CATEGORIA: Record<CategoriaDocumento, readonly CampoOrdenConsulta[]> = {
  ADMINISTRATIVO: ['numero', 'creadoEn', 'actualizadoEn', 'oficinaVenceEn'],
  VALOR: ['numero', 'creadoEn', 'monto', 'oficinaVenceEn', 'fechaVencimiento'],
};

const iso = (f: Date | null) => (f ? f.toISOString() : null);

/** docs/05 §5.2, §5.3 y §5.8: consulta, exportación, movimientos y línea de tiempo. */
export function crearRutasConsulta({ requierePermiso }: Rbac, servicio: ServicioConsulta): Hono {
  const rutas = new Hono();
  const actorDocumento = (c: Context): ActorDocumento => ({
    ...actorDe(c),
    areaId: c.get('perfil').areaId,
    rolesIds: c.get('roles').map((r) => r.id),
  });
  const filtroDe = (c: Context, categoria: CategoriaDocumento) => {
    const { pagina, tamano, orden, ...q } = validar(consulta, c.req.query());
    const filtro = { categoria } as Record<string, unknown>;
    for (const [k, v] of Object.entries(q)) if (v !== undefined) filtro[k] = v;
    filtro.orden = leerOrden(orden, ORDEN_POR_CATEGORIA[categoria]);
    return { filtro: filtro as FiltroConsulta, pagina, tamano };
  };

  const categorias = [
    { categoria: 'ADMINISTRATIVO' as const, base: '/documentos/administrativos' },
    { categoria: 'VALOR' as const, base: '/documentos/valor' },
  ];
  for (const { categoria, base } of categorias) {
    rutas.get(base, requierePermiso('SEGUIMIENTO', 'VER', alcanceFijo(categoria)), async (c) => {
      const { filtro, pagina, tamano } = filtroDe(c, categoria);
      const filas = await servicio.consultar(filtro, actorDocumento(c), c.get('permisos'));
      const desde = (pagina - 1) * tamano;
      return c.json({
        datos: filas.slice(desde, desde + tamano).map((e) => ({
          id: e.id,
          numero: e.numero,
          categoria: e.categoria,
          tipo: e.tipo,
          ...(categoria === 'ADMINISTRATIVO'
            ? { asunto: e.asunto, remitente: e.remitente }
            : { tercero: e.tercero, monto: e.monto }),
          estado: e.estado,
          confidencial: e.confidencial,
          etapaActual: e.etapaActual,
          areaActual: e.areaActual && { codigo: e.areaActual.codigo, nombre: e.areaActual.nombre },
          responsable: e.responsable,
          oficinaVenceEn: iso(e.oficinaVenceEn),
          semaforo: e.semaforo,
          creadoEn: e.creadoEn.toISOString(),
        })),
        paginacion: {
          pagina,
          tamano,
          total: filas.length,
          totalPaginas: Math.max(1, Math.ceil(filas.length / tamano)),
        },
      });
    });

    rutas.get(
      `${base}/exportar`,
      requierePermiso('SEGUIMIENTO', 'EXPORTAR', alcanceFijo(categoria)),
      async (c) => {
        const { filtro } = filtroDe(c, categoria);
        const csv = await servicio.exportar(filtro, actorDocumento(c), c.get('permisos'));
        return new Response(csv, {
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="documentos-${categoria.toLowerCase()}.csv"`,
          },
        });
      },
    );

    rutas.get(
      `${base}/:id/movimientos`,
      requierePermiso('SEGUIMIENTO', 'VER', sinAlcance),
      async (c) => {
        const filas = await servicio.movimientos(
          idDeRuta(c),
          categoria,
          actorDocumento(c),
          c.get('permisos'),
        );
        return c.json({
          datos: filas.map((m) => ({ ...m, ocurridoEn: m.ocurridoEn.toISOString() })),
        });
      },
    );

    rutas.get(
      `${base}/:id/linea-tiempo`,
      requierePermiso('SEGUIMIENTO', 'VER', sinAlcance),
      async (c) => {
        const elementos = await servicio.lineaDeTiempo(
          idDeRuta(c),
          categoria,
          actorDocumento(c),
          c.get('permisos'),
        );
        return c.json({
          datos: elementos.map((x) =>
            x.clase === 'MOVIMIENTO'
              ? {
                  ocurridoEn: x.ocurridoEn.toISOString(),
                  clase: x.clase,
                  accion: x.m.accion,
                  usuario: x.m.usuario,
                  etapa: x.m.etapa,
                  area: x.m.area,
                  motivo: x.m.motivo,
                  comentario: x.m.comentario,
                  cambios: null,
                }
              : x.clase === 'EDICION'
                ? {
                    ocurridoEn: x.ocurridoEn.toISOString(),
                    clase: x.clase,
                    accion: x.e.accion,
                    usuario: x.e.usuario,
                    etapa: null,
                    area: null,
                    motivo: null,
                    comentario: null,
                    cambios: { antes: x.e.antes, despues: x.e.despues },
                  }
                : {
                    ocurridoEn: x.ocurridoEn.toISOString(),
                    clase: x.clase,
                    accion: x.v.accion,
                    usuario: x.v.usuario,
                    etapa: null,
                    area: null,
                    motivo: null,
                    comentario: null,
                    cambios: null,
                    expediente: { codigo: x.v.expedienteCodigo, relacion: x.v.relacion },
                  },
          ),
        });
      },
    );
  }
  return rutas;
}
