import { TIPOS_MOTIVO } from '@sgd/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import type { ServicioConfiguracion } from '../../aplicacion/configuracion/servicio-configuracion.js';
import { ErrorSinPermiso } from '../../aplicacion/errores.js';
import type { Rbac } from '../middleware/rbac.js';
import { conEtag, versionEsperada } from '../concurrencia.js';
import { actorDe, cuerpoDe, idDeRuta, validar } from './http.js';
import '../contexto-usuario.js';

const cuerpo = z.record(z.string(), z.unknown());
const filtroFeriados = z.object({
  anio: z.coerce.number().int().min(1900).max(2200).optional(),
  activo: z.enum(['true', 'false']).optional(),
});
const filtroMotivos = z.object({
  tipo: z.enum(TIPOS_MOTIVO).optional(),
  activo: z.enum(['true', 'false', 'todos']).optional(),
  q: z.string().optional(),
});
const cuerpoParametro = z.object({ valor: z.unknown() });

/** docs/05 §5.14 y §5.15: feriados, motivos y parámetros. */
export function crearRutasConfiguracion(
  { requierePermiso, soloSesion }: Rbac,
  servicio: ServicioConfiguracion,
): Hono {
  const rutas = new Hono();

  rutas.get('/feriados', requierePermiso('ADMINISTRACION', 'VER'), async (c) => {
    const f = validar(filtroFeriados, c.req.query());
    return c.json({
      datos: await servicio.listarFeriados({
        anio: f.anio,
        activo: f.activo === undefined ? undefined : f.activo === 'true',
      }),
    });
  });
  rutas.get('/feriados/:id', requierePermiso('ADMINISTRACION', 'VER'), async (c) => {
    const datos = await servicio.feriadoPorId(idDeRuta(c));
    conEtag(c, datos.actualizadoEn);
    return c.json({ datos });
  });
  rutas.post('/feriados', requierePermiso('ADMINISTRACION', 'CREAR'), async (c) =>
    c.json(
      {
        datos: await servicio.crearFeriado(
          (await cuerpoDe(c, cuerpo)) as { fecha: unknown; descripcion: unknown },
          actorDe(c),
        ),
        // BR-46: el job recalcula los plazos en curso.
        recalculoPendiente: true,
      },
      201,
    ),
  );
  rutas.patch('/feriados/:id', requierePermiso('ADMINISTRACION', 'EDITAR'), async (c) => {
    const id = idDeRuta(c);
    const version = versionEsperada(c);
    const cambios = await cuerpoDe(c, cuerpo);
    return c.json({
      datos: await servicio.editarFeriado(id, cambios, actorDe(c), version),
      recalculoPendiente: true,
    });
  });

  // Los motivos activos los necesita cualquier usuario con sesión (formularios de tramitación).
  rutas.get('/motivos', soloSesion(), async (c) => {
    const f = validar(filtroMotivos, c.req.query());
    const activo = f.activo ?? 'true';
    if (
      activo !== 'true' &&
      !c.get('permisos').permite('ADMINISTRACION', 'VER', { clase: 'todos' })
    ) {
      throw new ErrorSinPermiso('Solo la administración consulta los motivos inactivos.');
    }
    return c.json({
      datos: await servicio.listarMotivos({
        tipo: f.tipo,
        q: f.q,
        activo: activo === 'todos' ? undefined : activo === 'true',
      }),
    });
  });
  rutas.post('/motivos', requierePermiso('ADMINISTRACION', 'CREAR'), async (c) =>
    c.json(
      {
        datos: await servicio.crearMotivo(
          (await cuerpoDe(c, cuerpo)) as { tipo: unknown; codigo: unknown; descripcion: unknown },
          actorDe(c),
        ),
      },
      201,
    ),
  );
  rutas.patch('/motivos/:id', requierePermiso('ADMINISTRACION', 'EDITAR'), async (c) => {
    const id = idDeRuta(c);
    const version = versionEsperada(c);
    const cambios = await cuerpoDe(c, cuerpo);
    return c.json({ datos: await servicio.editarMotivo(id, cambios, actorDe(c), version) });
  });

  rutas.get('/parametros', requierePermiso('ADMINISTRACION', 'VER'), async (c) =>
    c.json({ datos: await servicio.listarParametros() }),
  );
  rutas.get('/parametros/:clave', requierePermiso('ADMINISTRACION', 'VER'), async (c) => {
    const datos = await servicio.parametroPorClave(c.req.param('clave'));
    conEtag(c, datos.actualizadoEn);
    return c.json({ datos });
  });
  rutas.patch('/parametros/:clave', requierePermiso('ADMINISTRACION', 'CONFIGURAR'), async (c) => {
    const version = versionEsperada(c);
    const { valor } = await cuerpoDe(c, cuerpoParametro);
    const datos = await servicio.editarParametro(c.req.param('clave'), valor, actorDe(c), version);
    conEtag(c, datos.actualizadoEn);
    return c.json({ datos });
  });

  return rutas;
}
