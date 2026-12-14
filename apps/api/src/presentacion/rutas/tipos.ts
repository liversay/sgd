import { CATEGORIAS, CLASES_VALOR } from '@sgd/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { ErrorNoEncontrado } from '../../aplicacion/errores.js';
import type {
  CambiosCampo,
  CambiosTipo,
  EntradaCampo,
  EntradaTipo,
  ServicioTipos,
} from '../../aplicacion/tipos/servicio-tipos.js';
import { sinAlcance, type AlcanceResolver, type Rbac } from '../middleware/rbac.js';
import { conEtag, versionEsperada } from '../concurrencia.js';
import { actorDe, cuerpoDe, idDeRuta, validar } from './http.js';
import '../contexto-usuario.js';

// El servicio valida cada campo y responde `422` con su detalle.
const cuerpo = z.record(z.string(), z.unknown());
const filtroTipos = z.object({
  categoria: z.enum(CATEGORIAS).optional(),
  claseValor: z.enum(CLASES_VALOR).optional(),
  activo: z.enum(['true', 'false']).optional(),
  q: z.string().optional(),
});
const filtroCampos = z.object({ activo: z.enum(['true', 'todos']).optional() });
const cuerpoOrden = z.object({ orden: z.array(z.uuid()) });

/** docs/05 §5.10: tipos, subtipos y campos adicionales. */
export function crearRutasTipos(
  { requierePermiso, requiereAlguno }: Rbac,
  servicio: ServicioTipos,
): Hono {
  const rutas = new Hono();

  /** El alcance de la operación es el del tipo de la ruta; si no existe, exige el alcance más amplio. */
  const alcanceDeTipo: AlcanceResolver = async (c) => {
    try {
      const tipo = await servicio.tipoPorId(idDeRuta(c));
      return {
        clase: 'documento',
        categoria: tipo.categoria,
        tipoDocumentoId: tipo.id,
        esDeLaOficina: true,
      };
    } catch (e) {
      if (e instanceof ErrorNoEncontrado) return { clase: 'todos' };
      throw e;
    }
  };
  /** Crear un tipo exige el alcance de su categoría (`TIPOS_CAMPOS · CREAR · <categoría>`). */
  const alcanceDeCategoriaDelCuerpo: AlcanceResolver = async (c) => {
    const bruto = await c.req.json().catch(() => undefined);
    const categoria = (bruto as { categoria?: unknown } | undefined)?.categoria;
    return (CATEGORIAS as readonly unknown[]).includes(categoria)
      ? {
          clase: 'documento',
          categoria: categoria as (typeof CATEGORIAS)[number],
          esDeLaOficina: true,
        }
      : { clase: 'todos' };
  };

  const ver = requierePermiso('TIPOS_CAMPOS', 'VER', alcanceDeTipo);
  const crear = requierePermiso('TIPOS_CAMPOS', 'CREAR', alcanceDeTipo);
  const editar = requierePermiso('TIPOS_CAMPOS', 'EDITAR', alcanceDeTipo);

  // Quien registra documentos también elige el tipo: ve los tipos activos de su permiso de registro.
  rutas.get(
    '/tipos-documento',
    requiereAlguno(
      { modulo: 'TIPOS_CAMPOS', accion: 'VER', alcance: sinAlcance },
      { modulo: 'REGISTRO', accion: 'CREAR', alcance: sinAlcance },
    ),
    async (c) => {
      const f = validar(filtroTipos, c.req.query());
      const permisos = c.get('permisos');
      const tipos = await servicio.listarTipos({
        categoria: f.categoria,
        claseValor: f.claseValor,
        q: f.q,
        activo: f.activo === undefined ? undefined : f.activo === 'true',
      });
      // Cada quien ve solo los tipos que su permiso alcanza (BR-62); quien solo registra, los activos.
      return c.json({
        datos: tipos.filter((t) => {
          const alcance = {
            clase: 'documento',
            categoria: t.categoria,
            tipoDocumentoId: t.id,
            esDeLaOficina: true,
          } as const;
          return (
            permisos.permite('TIPOS_CAMPOS', 'VER', alcance) ||
            (t.activo && permisos.permite('REGISTRO', 'CREAR', alcance))
          );
        }),
      });
    },
  );
  rutas.post(
    '/tipos-documento',
    requierePermiso('TIPOS_CAMPOS', 'CREAR', alcanceDeCategoriaDelCuerpo),
    async (c) =>
      c.json(
        {
          datos: await servicio.crearTipo(
            (await cuerpoDe(c, cuerpo)) as unknown as EntradaTipo,
            actorDe(c),
          ),
        },
        201,
      ),
  );
  rutas.get('/tipos-documento/:id', ver, async (c) => {
    const datos = await servicio.tipoPorId(idDeRuta(c));
    conEtag(c, datos.actualizadoEn);
    return c.json({ datos });
  });
  rutas.patch('/tipos-documento/:id', editar, async (c) => {
    const id = idDeRuta(c);
    const version = versionEsperada(c);
    const cambios = (await cuerpoDe(c, cuerpo)) as CambiosTipo;
    return c.json({ datos: await servicio.editarTipo(id, cambios, actorDe(c), version) });
  });

  rutas.get('/tipos-documento/:id/subtipos', ver, async (c) =>
    c.json({ datos: await servicio.listarSubtipos(idDeRuta(c)) }),
  );
  rutas.post('/tipos-documento/:id/subtipos', crear, async (c) => {
    const id = idDeRuta(c);
    const entrada = (await cuerpoDe(c, cuerpo)) as { codigo: string; nombre: string };
    return c.json({ datos: await servicio.crearSubtipo(id, entrada, actorDe(c)) }, 201);
  });
  rutas.patch('/tipos-documento/:id/subtipos/:subtipoId', editar, async (c) => {
    const id = idDeRuta(c);
    const subtipoId = idDeRuta(c, 'subtipoId');
    const version = versionEsperada(c);
    const cambios = await cuerpoDe(c, cuerpo);
    return c.json({
      datos: await servicio.editarSubtipo(id, subtipoId, cambios, actorDe(c), version),
    });
  });

  rutas.get('/tipos-documento/:id/campos', ver, async (c) => {
    const f = validar(filtroCampos, c.req.query());
    return c.json({ datos: await servicio.listarCampos(idDeRuta(c), f.activo === 'todos') });
  });
  rutas.post('/tipos-documento/:id/campos', crear, async (c) => {
    const id = idDeRuta(c);
    const entrada = (await cuerpoDe(c, cuerpo)) as unknown as EntradaCampo;
    return c.json({ datos: await servicio.crearCampo(id, entrada, actorDe(c)) }, 201);
  });
  // Antes de `/campos/:campoId` para que «orden» no se lea como un id.
  rutas.put('/tipos-documento/:id/campos/orden', editar, async (c) => {
    const id = idDeRuta(c);
    const version = versionEsperada(c);
    const { orden } = await cuerpoDe(c, cuerpoOrden);
    return c.json({ datos: await servicio.reordenarCampos(id, orden, actorDe(c), version) });
  });
  rutas.patch('/tipos-documento/:id/campos/:campoId', editar, async (c) => {
    const id = idDeRuta(c);
    const campoId = idDeRuta(c, 'campoId');
    const version = versionEsperada(c);
    const cambios = (await cuerpoDe(c, cuerpo)) as CambiosCampo;
    return c.json({
      datos: await servicio.editarCampo(id, campoId, cambios, actorDe(c), version),
    });
  });

  return rutas;
}
