import { Hono } from 'hono';
import { z } from 'zod';
import type { ServicioCatalogos } from '../../aplicacion/catalogos/servicio-catalogos.js';
import { alcanceFijo, type Rbac } from '../middleware/rbac.js';
import type { ServicioFlujos } from '../../aplicacion/flujos/servicio-flujos.js';
import { versionEsperada } from '../concurrencia.js';
import { actorDe, cuerpoDe, idDeRuta, validar } from './http.js';

const texto = z.string();
const opcional = z.string().nullish();
const crearArea = z.object({
  codigo: texto,
  nombre: texto,
  areaPadreId: z.uuid().nullish(),
  jefeUsuarioId: z.uuid().nullish(),
});
const editarArea = z.object({
  nombre: texto.optional(),
  areaPadreId: z.uuid().nullable().optional(),
  jefeUsuarioId: z.uuid().nullable().optional(),
  activo: z.boolean().optional(),
});
const crearTercero = z.object({
  tipoIdentificacion: texto,
  identificacion: texto,
  razonSocial: texto,
  correo: opcional,
  telefono: opcional,
});
const editarTercero = z.object({
  tipoIdentificacion: texto.optional(),
  identificacion: texto.optional(),
  razonSocial: texto.optional(),
  correo: opcional,
  telefono: opcional,
  activo: z.boolean().optional(),
});
const filtroTerceros = z.object({
  identificacion: texto.optional(),
  q: texto.optional(),
  activo: z.enum(['true', 'false']).optional(),
});

/** docs/05 §5.14 y §5.15: oficinas y terceros. */
export function crearRutasCatalogos(
  { requierePermiso, requiereAlguno, soloSesion }: Rbac,
  servicio: ServicioCatalogos,
  flujos?: Pick<ServicioFlujos, 'advertenciasDeOficina'>,
): Hono {
  const rutas = new Hono();

  // Las oficinas activas las necesita cualquier usuario con sesión (selectores).
  rutas.get('/areas', soloSesion(), async (c) => c.json({ datos: await servicio.listarAreas() }));
  rutas.post('/areas', requierePermiso('ADMINISTRACION', 'CREAR'), async (c) =>
    c.json({ datos: await servicio.crearArea(await cuerpoDe(c, crearArea), actorDe(c)) }, 201),
  );
  rutas.get('/areas/:id', requierePermiso('ADMINISTRACION', 'VER'), async (c) =>
    c.json({ datos: await servicio.detalleDeArea(idDeRuta(c)) }),
  );
  rutas.patch('/areas/:id', requierePermiso('ADMINISTRACION', 'EDITAR'), async (c) => {
    const id = idDeRuta(c);
    const version = versionEsperada(c);
    const cambios = await cuerpoDe(c, editarArea);
    const datos = await servicio.editarArea(id, cambios, actorDe(c), version);
    // BR-43: desactivar una oficina que usa un flujo vigente se guarda y avisa.
    const advertencias =
      cambios.activo === false && flujos ? await flujos.advertenciasDeOficina(id) : [];
    return c.json({ datos, advertencias });
  });

  const verTerceros = requiereAlguno(
    { modulo: 'ADMINISTRACION', accion: 'VER' },
    { modulo: 'REGISTRO', accion: 'CREAR', alcance: alcanceFijo('VALOR') },
  );
  rutas.get('/terceros', verTerceros, async (c) => {
    const f = validar(filtroTerceros, c.req.query());
    return c.json({
      datos: await servicio.listarTerceros({
        identificacion: f.identificacion,
        q: f.q,
        activo: f.activo === undefined ? undefined : f.activo === 'true',
      }),
    });
  });
  rutas.post(
    '/terceros',
    requierePermiso('ADMINISTRACION', 'CREAR', alcanceFijo('VALOR')),
    async (c) =>
      c.json(
        { datos: await servicio.crearTercero(await cuerpoDe(c, crearTercero), actorDe(c)) },
        201,
      ),
  );
  rutas.get('/terceros/:id', verTerceros, async (c) =>
    c.json({ datos: await servicio.terceroPorId(idDeRuta(c)) }),
  );
  rutas.patch('/terceros/:id', requierePermiso('ADMINISTRACION', 'EDITAR'), async (c) => {
    const id = idDeRuta(c);
    const version = versionEsperada(c);
    const cambios = await cuerpoDe(c, editarTercero);
    return c.json({ datos: await servicio.editarTercero(id, cambios, actorDe(c), version) });
  });

  return rutas;
}
