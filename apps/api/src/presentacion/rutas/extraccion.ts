import { CATEGORIAS, type CategoriaDocumento } from '@sgd/shared';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import type {
  CambiosRegla,
  EntradaRegla,
  ServicioExtraccion,
} from '../../aplicacion/extraccion/servicio-extraccion.js';
import type { RepositorioTipos } from '../../aplicacion/tipos/puertos.js';
import { responderError } from '../errores.js';
import type { AlcanceResolver, Rbac } from '../middleware/rbac.js';
import { conEtag, versionEsperada } from '../concurrencia.js';
import { crearLimitador, limitePorUsuario, type Limitador } from '../middleware/limite-usuario.js';
import { actorDe, cuerpoDe, idDeRuta, validar } from './http.js';
import '../contexto-usuario.js';

const cuerpo = z.record(z.string(), z.unknown());
const filtro = z.object({ activo: z.enum(['true', 'todos']).optional() });

/** 20 extracciones por minuto por usuario (docs/06 §8.4). */
export const LIMITE_EXTRACCION = { limite: 20, ventanaMs: 60_000 };

/** Tope duro de la petición: `pdf_max_mb` admite hasta 50 MB (docs/05 §5.5). */
const TOPE_PETICION = 51 * 1024 * 1024;

const ruta = (categoria: CategoriaDocumento) =>
  categoria === 'ADMINISTRATIVO' ? 'administrativos' : 'valor';

/**
 * docs/05 §5.5 y §5.10: reglas de extracción de un tipo y paso 1 del registro desde PDF.
 * `tipos` solo sirve para resolver el alcance de la ruta.
 */
export function crearRutasExtraccion(
  { requierePermiso }: Rbac,
  servicio: ServicioExtraccion,
  tipos: Pick<RepositorioTipos, 'tipoPorId'>,
  limitador: Limitador = crearLimitador(LIMITE_EXTRACCION),
): Hono {
  const rutas = new Hono();
  // Un solo límite para las dos categorías: cuenta las extracciones del usuario.
  const limite = limitePorUsuario(limitador);

  const alcanceDeTipo: AlcanceResolver = async (c) => {
    const tipo = await tipos.tipoPorId(idDeRuta(c));
    return tipo
      ? {
          clase: 'documento',
          categoria: tipo.categoria,
          tipoDocumentoId: tipo.id,
          esDeLaOficina: true,
        }
      : { clase: 'todos' };
  };
  const ver = requierePermiso('TIPOS_CAMPOS', 'VER', alcanceDeTipo);
  const crear = requierePermiso('TIPOS_CAMPOS', 'CREAR', alcanceDeTipo);
  const editar = requierePermiso('TIPOS_CAMPOS', 'EDITAR', alcanceDeTipo);

  rutas.get('/tipos-documento/:id/reglas-extraccion', ver, async (c) => {
    const f = validar(filtro, c.req.query());
    return c.json({ datos: await servicio.listarReglas(idDeRuta(c), f.activo === 'todos') });
  });
  rutas.post('/tipos-documento/:id/reglas-extraccion', crear, async (c) => {
    const id = idDeRuta(c);
    const entrada = (await cuerpoDe(c, cuerpo)) as unknown as EntradaRegla;
    return c.json({ datos: await servicio.crearRegla(id, entrada, actorDe(c)) }, 201);
  });
  rutas.get('/tipos-documento/:id/reglas-extraccion/:reglaId', ver, async (c) => {
    const datos = await servicio.reglaPorId(idDeRuta(c), idDeRuta(c, 'reglaId'));
    conEtag(c, datos.actualizadoEn);
    return c.json({ datos });
  });
  rutas.patch('/tipos-documento/:id/reglas-extraccion/:reglaId', editar, async (c) => {
    const id = idDeRuta(c);
    const reglaId = idDeRuta(c, 'reglaId');
    const version = versionEsperada(c);
    const cambios = (await cuerpoDe(c, cuerpo)) as CambiosRegla;
    return c.json({ datos: await servicio.editarRegla(id, reglaId, cambios, actorDe(c), version) });
  });

  for (const categoria of CATEGORIAS) {
    /** `REGISTRO · CREAR` sobre el tipo que llega en el formulario (su categoría es la de la ruta). */
    const alcanceDelFormulario: AlcanceResolver = async (c) => {
      const form = await c.req.parseBody().catch(() => ({}) as Record<string, unknown>);
      const id = z.uuid().safeParse(form.tipoDocumentoId);
      return {
        clase: 'documento',
        categoria,
        tipoDocumentoId: id.success ? id.data : undefined,
        esDeLaOficina: true,
      };
    };
    rutas.post(
      `/documentos/${ruta(categoria)}/extraer`,
      // Primero el tope: el cuerpo solo se lee cuando el permiso resuelve el alcance.
      bodyLimit({
        maxSize: TOPE_PETICION,
        onError: (c) =>
          responderError(c, 413, 'ARCHIVO_DEMASIADO_GRANDE', 'El PDF supera el tamaño máximo.'),
      }),
      // Antes del permiso, que lee el cuerpo: una petición de más no llega a procesarse.
      limite,
      requierePermiso('REGISTRO', 'CREAR', alcanceDelFormulario),
      async (c) => {
        const form = await c.req.parseBody().catch(() => null);
        const archivo = form?.archivo;
        const tipoId = z.uuid().safeParse(form?.tipoDocumentoId);
        if (!(archivo instanceof File) || !tipoId.success) {
          return responderError(
            c,
            400,
            'SOLICITUD_INVALIDA',
            'Se requieren las partes tipoDocumentoId y archivo.',
          );
        }
        const datos = await servicio.extraer(
          {
            categoria,
            tipoDocumentoId: tipoId.data,
            nombre: archivo.name,
            bytes: new Uint8Array(await archivo.arrayBuffer()),
          },
          actorDe(c),
        );
        // Las advertencias van junto a `datos`, como en todo recurso (docs/05 §1.1).
        const { advertencias, ...resto } = datos;
        return c.json({ datos: resto, advertencias });
      },
    );
  }
  return rutas;
}
