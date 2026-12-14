import { Hono, type Context } from 'hono';
import { z } from 'zod';
import type { ActorDocumento } from '../../aplicacion/documentos/servicio-documentos.js';
import type { FiltroExpedientes } from '../../aplicacion/expedientes/puertos.js';
import type { ServicioExpedientes } from '../../aplicacion/expedientes/servicio-expedientes.js';
import type { Rbac } from '../middleware/rbac.js';
import { conEtag, versionEsperada } from '../concurrencia.js';
import { actorDe, cuerpoDe, idDeRuta, validar } from './http.js';
import '../contexto-usuario.js';

const cuerpo = z.record(z.string(), z.unknown());
const texto = z.string().trim().min(1).max(200);
const filtros = z.object({
  pagina: z.coerce.number().int().min(1).default(1),
  tamano: z.coerce.number().int().min(1).max(200).default(50),
  codigo: texto.optional(),
  q: texto.optional(),
  numeroDocumento: texto.optional(),
  creadoDesde: z.coerce.date().optional(),
  creadoHasta: z.coerce.date().optional(),
  activo: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

/** docs/05 §5.14: expedientes y sus documentos (BR-95). No hay rutas `DELETE` (BR-50). */
export function crearRutasExpedientes(
  { requierePermiso }: Rbac,
  servicio: ServicioExpedientes,
): Hono {
  const rutas = new Hono();
  const actorDocumento = (c: Context): ActorDocumento => ({
    ...actorDe(c),
    areaId: c.get('perfil').areaId,
    rolesIds: c.get('roles').map((r) => r.id),
  });
  const filtroDe = (c: Context) => {
    const { pagina, tamano, ...q } = validar(filtros, c.req.query());
    const filtro: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(q)) if (v !== undefined) filtro[k] = v;
    return { filtro: filtro as FiltroExpedientes, pagina, tamano };
  };
  const iso = (f: Date) => f.toISOString();

  // `/exportar` va antes que `/:id`.
  rutas.get('/expedientes/exportar', requierePermiso('EXPEDIENTES', 'EXPORTAR'), async (c) => {
    const { filtro } = filtroDe(c);
    const csv = await servicio.exportar(filtro, actorDocumento(c), c.get('permisos'));
    return new Response(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="expedientes.csv"',
      },
    });
  });

  rutas.get('/expedientes', requierePermiso('EXPEDIENTES', 'VER'), async (c) => {
    const { filtro, pagina, tamano } = filtroDe(c);
    const filas = await servicio.listar(filtro, actorDocumento(c), c.get('permisos'));
    const desde = (pagina - 1) * tamano;
    return c.json({
      datos: filas.slice(desde, desde + tamano).map((e) => ({ ...e, creadoEn: iso(e.creadoEn) })),
      paginacion: {
        pagina,
        tamano,
        total: filas.length,
        totalPaginas: Math.max(1, Math.ceil(filas.length / tamano)),
      },
    });
  });

  rutas.post('/expedientes', requierePermiso('EXPEDIENTES', 'CREAR'), async (c) => {
    const e = await servicio.crear(await cuerpoDe(c, cuerpo), actorDocumento(c));
    c.status(201);
    return c.json({ datos: { ...e, creadoEn: iso(e.creadoEn) } });
  });

  rutas.get('/expedientes/:id', requierePermiso('EXPEDIENTES', 'VER'), async (c) => {
    const incluir = c.req.query('incluirDesvinculados') === 'true';
    const e = await servicio.detalle(idDeRuta(c), incluir, actorDocumento(c), c.get('permisos'));
    conEtag(c, e.actualizadoEn);
    return c.json({ datos: { ...e, creadoEn: iso(e.creadoEn) } });
  });

  rutas.patch('/expedientes/:id', requierePermiso('EXPEDIENTES', 'EDITAR'), async (c) => {
    const id = idDeRuta(c);
    const version = versionEsperada(c);
    const e = await servicio.editar(
      id,
      await cuerpoDe(c, cuerpo),
      actorDocumento(c),
      c.get('permisos'),
      version,
    );
    return c.json({ datos: { ...e, creadoEn: iso(e.creadoEn) } });
  });

  rutas.post('/expedientes/:id/documentos', requierePermiso('EXPEDIENTES', 'EDITAR'), async (c) => {
    const v = await servicio.vincular(
      idDeRuta(c),
      await cuerpoDe(c, cuerpo),
      actorDocumento(c),
      c.get('permisos'),
    );
    c.status(201);
    return c.json({ datos: v });
  });

  rutas.patch(
    '/expedientes/:id/documentos/:documentoId',
    requierePermiso('EXPEDIENTES', 'EDITAR'),
    async (c) => {
      const expedienteId = idDeRuta(c);
      const documentoId = idDeRuta(c, 'documentoId');
      const version = versionEsperada(c);
      const v = await servicio.cambiarVinculo(
        expedienteId,
        documentoId,
        await cuerpoDe(c, cuerpo),
        actorDocumento(c),
        c.get('permisos'),
        version,
      );
      return c.json({ datos: v });
    },
  );

  rutas.get('/expedientes/:id/linea-tiempo', requierePermiso('EXPEDIENTES', 'VER'), async (c) => {
    const elementos = await servicio.lineaDeTiempo(
      idDeRuta(c),
      actorDocumento(c),
      c.get('permisos'),
    );
    return c.json({ datos: elementos.map((x) => ({ ...x, ocurridoEn: iso(x.ocurridoEn) })) });
  });

  return rutas;
}
