import { CATEGORIAS, CLASES_VALOR } from '@sgd/shared';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import type { ActorDocumento } from '../../aplicacion/documentos/servicio-documentos.js';
import {
  INDICADORES,
  type FiltroSig,
  type Indicador,
  type ServicioSig,
} from '../../aplicacion/sig/servicio-sig.js';
import { sinAlcance, type Rbac } from '../middleware/rbac.js';
import { actorDe, validar } from './http.js';
import '../contexto-usuario.js';

const consulta = z.object({
  desde: z.coerce.date().optional(),
  hasta: z.coerce.date().optional(),
  categoria: z.enum(CATEGORIAS).optional(),
  tipoDocumentoId: z.uuid().optional(),
  claseValor: z.enum(CLASES_VALOR).optional(),
  areaId: z.uuid().optional(),
  agrupacion: z.enum(['dia', 'semana', 'mes']).default('mes'),
});

/** docs/05 §5.16: indicadores del SIG, todos de solo lectura (BR-80). */
export function crearRutasSig({ requierePermiso }: Rbac, servicio: ServicioSig): Hono {
  const rutas = new Hono();
  const actorDocumento = (c: Context): ActorDocumento => ({
    ...actorDe(c),
    areaId: c.get('perfil').areaId,
    rolesIds: c.get('roles').map((r) => r.id),
  });
  const filtroDe = (c: Context): FiltroSig => {
    const q = validar(consulta, c.req.query());
    const filtro: Record<string, unknown> = { agrupacion: q.agrupacion };
    for (const [k, v] of Object.entries(q))
      if (v !== undefined && k !== 'agrupacion') filtro[k] = v;
    return filtro as FiltroSig;
  };

  // `/exportar` y `/oficinas` van antes que el indicador variable.
  rutas.get(
    '/sig/indicadores/exportar',
    requierePermiso('SIG', 'EXPORTAR', sinAlcance),
    async (c) => {
      const { indicador } = validar(z.object({ indicador: z.enum(INDICADORES) }), c.req.query());
      const csv = await servicio.exportar(
        indicador,
        filtroDe(c),
        actorDocumento(c),
        c.get('permisos'),
      );
      return new Response(csv, {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="sig-${indicador}.csv"`,
        },
      });
    },
  );

  rutas.get('/sig/oficinas', requierePermiso('SIG', 'VER', sinAlcance), async (c) =>
    c.json({
      datos: (await servicio.oficinasDisponibles(actorDocumento(c), c.get('permisos'))).map(
        ({ id, codigo, nombre }) => ({ id, codigo, nombre }),
      ),
    }),
  );

  for (const indicador of INDICADORES as readonly Indicador[]) {
    rutas.get(
      `/sig/indicadores/${indicador}`,
      requierePermiso('SIG', 'VER', sinAlcance),
      async (c) =>
        c.json({
          datos: await servicio.indicador(
            indicador,
            filtroDe(c),
            actorDocumento(c),
            c.get('permisos'),
          ),
        }),
    );
  }
  return rutas;
}
