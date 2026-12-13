import type { AccionPermiso, CategoriaDocumento, Modulo } from '@sgd/shared';
import type { Context, MiddlewareHandler } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { RepositorioPermisos } from '../../aplicacion/seguridad/puertos.js';
import { PermisosEfectivos, type Alcance } from '../../dominio/seguridad/permisos-efectivos.js';
import '../contexto-usuario.js';
import { errorInterno, responderError } from '../errores.js';

/** Cómo declara una ruta su control de acceso (docs/06 §6.1). Una prueba exige uno por ruta. */
export const MARCA_RBAC = Symbol('rbac');
export type TipoMarca = 'requierePermiso' | 'soloSesion' | 'publica';

export type AlcanceResolver = (c: Context) => Promise<Alcance>;
export const sinAlcance: AlcanceResolver = async () => ({ clase: 'cualquiera' });
export const alcanceTodos: AlcanceResolver = async () => ({ clase: 'todos' });

function marcar(mw: MiddlewareHandler, tipo: TipoMarca): MiddlewareHandler {
  return Object.assign(mw, { [MARCA_RBAC]: tipo });
}

/** Ruta sin sesión (`salud`): no pasa por el middleware de sesión. */
export const publica = (): MiddlewareHandler => marcar(async (_c, next) => next(), 'publica');

/**
 * Middleware de autorización. Los permisos se leen en cada petición: un cambio vale en la
 * siguiente (docs/06 §6.3, sin caché).
 */
export function crearRbac(repositorio: RepositorioPermisos) {
  const cargar = (
    tipo: TipoMarca,
    exigir?: { modulo: Modulo; accion: AccionPermiso; alcance: AlcanceResolver }[],
  ) =>
    marcar(
      createMiddleware(async (c, next) => {
        const usuario = c.get('usuario');
        if (!usuario) {
          return responderError(c, 401, 'NO_AUTENTICADO', 'Debe iniciar sesión para continuar.');
        }
        let acceso;
        try {
          acceso = await repositorio.efectivosDe(usuario.usuarioId);
        } catch {
          return errorInterno(c, 'Error al consultar los permisos', 'consulta fallida');
        }
        const permisos = new PermisosEfectivos(acceso.permisos);
        if (exigir) {
          // Basta con cumplir una de las exigencias.
          let permitido = false;
          for (const e of exigir) {
            if (permisos.permite(e.modulo, e.accion, await e.alcance(c))) {
              permitido = true;
              break;
            }
          }
          if (!permitido) {
            return responderError(
              c,
              403,
              'SIN_PERMISO',
              'No tiene permiso para realizar esta operación.',
            );
          }
        }
        c.set('permisos', permisos);
        c.set('roles', acceso.roles);
        await next();
      }),
      tipo,
    );

  return {
    /** Exige `módulo · acción` con el alcance que resuelva `alcance` (por defecto, *todos*). */
    requierePermiso: (
      modulo: Modulo,
      accion: AccionPermiso,
      alcance: AlcanceResolver = alcanceTodos,
    ) => cargar('requierePermiso', [{ modulo, accion, alcance }]),
    /** Basta con una de las opciones (p. ej. `ADMINISTRACION · VER` o `REGISTRO · CREAR · VALOR`). */
    requiereAlguno: (
      ...opciones: { modulo: Modulo; accion: AccionPermiso; alcance?: AlcanceResolver }[]
    ) =>
      cargar(
        'requierePermiso',
        opciones.map((o) => ({ ...o, alcance: o.alcance ?? alcanceTodos })),
      ),
    /** Solo exige sesión (docs/05 §1.2): `/sesion`, `GET /areas`, `GET /motivos`... */
    soloSesion: () => cargar('soloSesion'),
  };
}
export type Rbac = ReturnType<typeof crearRbac>;

export const alcanceDeCategoria =
  (parametro: string): AlcanceResolver =>
  async (c) => ({
    clase: 'documento',
    categoria: c.req.param(parametro) as CategoriaDocumento,
    esDeLaOficina: true,
  });

export const alcanceFijo =
  (categoria: CategoriaDocumento): AlcanceResolver =>
  async () => ({ clase: 'documento', categoria, esDeLaOficina: true });
