import { Hono } from 'hono';
import type { FlujoConfig } from '../../aplicacion/flujos/puertos.js';
import type { ServicioFlujos } from '../../aplicacion/flujos/servicio-flujos.js';
import type { RepositorioTipos } from '../../aplicacion/tipos/puertos.js';
import { cuerpoDe, idDeRuta, actorDe } from './http.js';
import type { AlcanceResolver, Rbac } from '../middleware/rbac.js';
import { z } from 'zod';
import '../contexto-usuario.js';

const cuerpo = z.record(z.string(), z.unknown());

const presentar = (f: FlujoConfig) => ({
  id: f.id,
  tipoDocumentoId: f.tipoDocumentoId,
  version: f.version,
  vigente: f.vigente,
  creadoEn: f.creadoEn.toISOString(),
  creadoPor: f.creadoPor,
  etapas: f.etapas,
  umbrales: f.umbrales.map((u) => ({
    id: u.id,
    montoDesde: u.montoDesde,
    etapaId: u.etapaId,
    etapaOrden: f.etapas.find((e) => e.id === u.etapaId)?.orden ?? null,
  })),
});

/** docs/05 §5.11: versiones de flujo, etapas y umbrales. */
export function crearRutasFlujos(
  { requierePermiso }: Rbac,
  servicio: ServicioFlujos,
  tipos: Pick<RepositorioTipos, 'tipoPorId'>,
): Hono {
  const rutas = new Hono();

  const alcanceDe = async (tipoId: string | undefined) => {
    const id = z.uuid().safeParse(tipoId);
    const tipo = id.success ? await tipos.tipoPorId(id.data).catch(() => null) : null;
    return tipo
      ? ({
          clase: 'documento',
          categoria: tipo.categoria,
          tipoDocumentoId: tipo.id,
          esDeLaOficina: true,
        } as const)
      : ({ clase: 'todos' } as const);
  };
  const alcanceDeTipo: AlcanceResolver = (c) => alcanceDe(c.req.param('id'));
  /** El tipo de la versión de la ruta; si no existe, el alcance más amplio y responde `404`. */
  const alcanceDeFlujo: AlcanceResolver = async (c) => {
    const id = z.uuid().safeParse(c.req.param('flujoId'));
    const flujo = id.success ? await servicio.flujoPorId(id.data).catch(() => null) : null;
    return alcanceDe(flujo?.tipoDocumentoId);
  };

  const ver = requierePermiso('ADMINISTRACION', 'VER', alcanceDeTipo);
  const verFlujo = requierePermiso('ADMINISTRACION', 'VER', alcanceDeFlujo);

  rutas.get('/tipos-documento/:id/flujos', ver, async (c) =>
    c.json({
      datos: (await servicio.listarVersiones(idDeRuta(c))).map((v) => ({
        ...v,
        creadoEn: v.creadoEn.toISOString(),
      })),
    }),
  );
  rutas.get('/tipos-documento/:id/flujos/vigente', ver, async (c) => {
    const { flujo, advertencias } = await servicio.vigente(idDeRuta(c));
    return c.json({ datos: presentar(flujo), advertencias });
  });
  rutas.post(
    '/tipos-documento/:id/flujos',
    requierePermiso('ADMINISTRACION', 'CONFIGURAR', alcanceDeTipo),
    async (c) => {
      const id = idDeRuta(c);
      const entrada = await cuerpoDe(c, cuerpo);
      const { flujo, advertencias } = await servicio.publicar(id, entrada, actorDe(c));
      c.header('Location', `/api/v1/flujos/${flujo.id}`);
      return c.json({ datos: presentar(flujo), advertencias }, 201);
    },
  );
  rutas.get('/flujos/:flujoId', verFlujo, async (c) =>
    c.json({ datos: presentar(await servicio.flujoPorId(idDeRuta(c, 'flujoId'))) }),
  );
  rutas.get('/flujos/:flujoId/etapas', verFlujo, async (c) =>
    c.json({ datos: presentar(await servicio.flujoPorId(idDeRuta(c, 'flujoId'))).etapas }),
  );
  rutas.get('/flujos/:flujoId/umbrales', verFlujo, async (c) =>
    c.json({ datos: presentar(await servicio.flujoPorId(idDeRuta(c, 'flujoId'))).umbrales }),
  );
  return rutas;
}
