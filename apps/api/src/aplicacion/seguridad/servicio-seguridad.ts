import { exigirVersion, type ConVersiones } from '../concurrencia.js';
import { validarPermiso, type PermisoEntrada } from '@sgd/shared';
import {
  clavePermiso,
  diferenciasDePermisos,
  type PermisoGuardado,
} from '../../dominio/seguridad/diferencias-permisos.js';
import type {
  Bitacora,
  ContextoAuditoria,
  JsonEstructurado,
  Transaccion,
  UnidadDeTrabajo,
} from '../bitacora/puertos.js';
import {
  type DetalleError,
  ErrorDeRegla,
  ErrorDeValidacion,
  ErrorDuplicado,
  ErrorNoEncontrado,
} from '../errores.js';
import type { RepositorioSeguridad, RolFila } from './puertos.js';

export type Actor = { usuarioId: string; contexto: ContextoAuditoria };
export type DependenciasSeguridad = {
  unidadDeTrabajo: UnidadDeTrabajo;
  bitacora: Bitacora;
  repositorio: RepositorioSeguridad;
  /** UUID v7 de un registro nuevo. */
  nuevoId: () => string;
} & ConVersiones;

const CODIGO_ROL = /^[A-Z][A-Z0-9_]{1,29}$/;
const SIN_ADMINISTRADOR =
  'Debe quedar al menos un usuario activo que pueda configurar la seguridad (SEGURIDAD · CONFIGURAR).';

const permisoJson = (p: PermisoGuardado, rolId: string, activo = p.activo): JsonEstructurado => ({
  rolId,
  modulo: p.modulo,
  accion: p.accion,
  categoria: p.categoria,
  tipoDocumentoId: p.tipoDocumentoId,
  alcanceOficina: p.alcanceOficina,
  activo,
});

const rolJson = (r: Pick<RolFila, 'codigo' | 'nombre' | 'activo'>): JsonEstructurado => ({
  codigo: r.codigo,
  nombre: r.nombre,
  activo: r.activo,
});

export function crearServicioSeguridad({
  unidadDeTrabajo,
  bitacora,
  repositorio: repo,
  nuevoId,
  versiones,
}: DependenciasSeguridad) {
  /** Compara administradores antes y después del cambio; si se queda sin ninguno, lo deshace. */
  async function conSalvaguarda(tx: Transaccion, aplicar: () => Promise<void>) {
    const antes = await repo.contarAdministradores(tx);
    await aplicar();
    if (antes > 0 && (await repo.contarAdministradores(tx)) === 0) {
      throw new ErrorDeRegla('BR-63', SIN_ADMINISTRADOR);
    }
  }

  const registrar = (
    tx: Transaccion,
    actor: Actor,
    accion: string,
    entidad: string,
    entidadId: string,
    antes: JsonEstructurado | null,
    despues: JsonEstructurado | null,
  ) =>
    bitacora.registrar(
      tx,
      { usuarioId: actor.usuarioId, accion, entidad, entidadId, antes, despues },
      actor.contexto,
    );

  return {
    listarRoles: () => repo.listarRoles(),
    listarUsuarios: () => repo.listarUsuarios(),

    async permisosDeRol(rolId: string, incluirInactivos: boolean) {
      const permisos = await repo.permisosDeRol(rolId, incluirInactivos);
      if (!permisos) throw new ErrorNoEncontrado('El rol no existe.');
      return permisos;
    },

    async crearRol(entrada: { codigo: string; nombre: string }, actor: Actor): Promise<RolFila> {
      const codigo = entrada.codigo.trim();
      const nombre = entrada.nombre.trim();
      const detalles: DetalleError[] = [];
      if (!CODIGO_ROL.test(codigo)) {
        detalles.push({
          campo: 'codigo',
          codigo: 'formato',
          mensaje:
            'El código usa 2 a 30 letras mayúsculas, números o guion bajo y empieza por letra.',
        });
      }
      if (!nombre || nombre.length > 100) {
        detalles.push({
          campo: 'nombre',
          codigo: 'longitud',
          mensaje: 'El nombre es obligatorio y tiene hasta 100 caracteres.',
        });
      }
      if (detalles.length) throw new ErrorDeValidacion(detalles);

      return unidadDeTrabajo.ejecutar(async (tx) => {
        await repo.tomarCandado(tx);
        if (await repo.existeCodigoDeRol(tx, codigo)) {
          throw new ErrorDuplicado(`Ya existe un rol con el código ${codigo}.`);
        }
        const rol: RolFila = { id: nuevoId(), codigo, nombre, activo: true };
        await repo.crearRol(tx, rol, actor.usuarioId);
        await registrar(tx, actor, 'rol.crear', 'rol', rol.id, null, rolJson(rol));
        return rol;
      });
    },

    async editarRol(
      id: string,
      cambios: { nombre?: string; activo?: boolean },
      actor: Actor,
      version?: Date,
    ): Promise<RolFila> {
      const nombre = cambios.nombre?.trim();
      if (nombre !== undefined && (!nombre || nombre.length > 100)) {
        throw new ErrorDeValidacion([
          {
            campo: 'nombre',
            codigo: 'longitud',
            mensaje: 'El nombre es obligatorio y tiene hasta 100 caracteres.',
          },
        ]);
      }
      return unidadDeTrabajo.ejecutar(async (tx) => {
        await repo.tomarCandado(tx);
        await exigirVersion(versiones, tx, 'rol', id, version);
        const actual = await repo.rolPorId(tx, id);
        if (!actual) throw new ErrorNoEncontrado('El rol no existe.');
        const nuevo: RolFila = {
          ...actual,
          nombre: nombre ?? actual.nombre,
          activo: cambios.activo ?? actual.activo,
        };
        if (nuevo.nombre === actual.nombre && nuevo.activo === actual.activo) return actual;

        await conSalvaguarda(tx, () =>
          repo.actualizarRol(
            tx,
            id,
            { nombre: nuevo.nombre, activo: nuevo.activo },
            actor.usuarioId,
          ),
        );
        if (nuevo.activo !== actual.activo) {
          await registrar(
            tx,
            actor,
            nuevo.activo ? 'rol.activar' : 'rol.desactivar',
            'rol',
            id,
            rolJson(actual),
            rolJson(nuevo),
          );
        }
        if (nuevo.nombre !== actual.nombre) {
          await registrar(tx, actor, 'rol.editar', 'rol', id, rolJson(actual), rolJson(nuevo));
        }
        return nuevo;
      });
    },

    async reemplazarPermisosDeRol(
      rolId: string,
      permisos: PermisoEntrada[],
      actor: Actor,
      version?: Date,
    ): Promise<void> {
      const claves = new Set<string>();
      const detalles: DetalleError[] = [];
      permisos.forEach((p, i) => {
        const k = clavePermiso(p);
        if (claves.has(k))
          detalles.push({
            campo: `permisos.${i}`,
            codigo: 'duplicado',
            mensaje: 'El permiso está repetido.',
          });
        claves.add(k);
      });
      if (detalles.length) throw new ErrorDeValidacion(detalles);
      for (const p of permisos) {
        const v = validarPermiso(p);
        if (!v.ok) throw new ErrorDeRegla('BR-60', v.mensaje);
      }

      await unidadDeTrabajo.ejecutar(async (tx) => {
        await repo.tomarCandado(tx);
        await exigirVersion(versiones, tx, 'rol', rolId, version);
        if (!(await repo.rolPorId(tx, rolId))) throw new ErrorNoEncontrado('El rol no existe.');
        const guardados = await repo.permisosGuardados(tx, rolId);
        const c = diferenciasDePermisos(guardados, permisos);
        // BR-60: un permiso por tipo apunta a un tipo que existe; solo se exige a los que se otorgan.
        for (const p of [...c.insertar, ...c.reactivar.map((r) => r.actual)]) {
          if (p.tipoDocumentoId && !(await repo.tipoDocumentoExiste(tx, p.tipoDocumentoId))) {
            throw new ErrorDeRegla('BR-60', 'El tipo de documento del permiso no existe.');
          }
        }
        const pendientes: (() => Promise<void>)[] = [];

        await conSalvaguarda(tx, async () => {
          for (const p of c.insertar) {
            const id = nuevoId();
            await repo.insertarPermiso(
              tx,
              id,
              rolId,
              { ...p, categoria: p.categoria ?? null, tipoDocumentoId: p.tipoDocumentoId ?? null },
              actor.usuarioId,
            );
            pendientes.push(() =>
              registrar(tx, actor, 'permiso.otorgar', 'permiso', id, null, {
                rolId,
                modulo: p.modulo,
                accion: p.accion,
                categoria: p.categoria ?? null,
                tipoDocumentoId: p.tipoDocumentoId ?? null,
                alcanceOficina: p.alcanceOficina,
                activo: true,
              }),
            );
          }
          for (const { actual, alcanceOficina } of c.reactivar) {
            await repo.cambiarPermiso(
              tx,
              actual.id,
              { activo: true, alcanceOficina },
              actor.usuarioId,
            );
            pendientes.push(() =>
              registrar(
                tx,
                actor,
                'permiso.otorgar',
                'permiso',
                actual.id,
                permisoJson(actual, rolId),
                permisoJson({ ...actual, alcanceOficina }, rolId, true),
              ),
            );
          }
          for (const { actual, alcanceOficina } of c.editar) {
            await repo.cambiarPermiso(tx, actual.id, { alcanceOficina }, actor.usuarioId);
            pendientes.push(() =>
              registrar(
                tx,
                actor,
                'permiso.editar',
                'permiso',
                actual.id,
                permisoJson(actual, rolId),
                permisoJson({ ...actual, alcanceOficina }, rolId),
              ),
            );
          }
          for (const actual of c.revocar) {
            await repo.cambiarPermiso(tx, actual.id, { activo: false }, actor.usuarioId);
            pendientes.push(() =>
              registrar(
                tx,
                actor,
                'permiso.revocar',
                'permiso',
                actual.id,
                permisoJson(actual, rolId),
                permisoJson(actual, rolId, false),
              ),
            );
          }
        });
        // Los permisos cuelgan del rol: el cambio sube su versión (docs/05 §1).
        if (pendientes.length) await versiones?.tocar(tx, 'rol', rolId, actor.usuarioId);
        // Al final: el candado de la bitácora dura hasta el COMMIT.
        for (const escribir of pendientes) await escribir();
      });
    },

    async reemplazarRolesDeUsuario(
      usuarioId: string,
      rolIds: string[],
      actor: Actor,
      version?: Date,
    ): Promise<void> {
      if (new Set(rolIds).size !== rolIds.length) {
        throw new ErrorDeValidacion([
          { campo: 'rolIds', codigo: 'duplicado', mensaje: 'Hay roles repetidos.' },
        ]);
      }
      await unidadDeTrabajo.ejecutar(async (tx) => {
        await repo.tomarCandado(tx);
        await exigirVersion(versiones, tx, 'usuario', usuarioId, version);
        if (!(await repo.usuarioExiste(tx, usuarioId)))
          throw new ErrorNoEncontrado('El usuario no existe.');
        const pedidos = await repo.rolesPorIds(tx, rolIds);
        const invalidos = rolIds.filter((id) => !pedidos.find((r) => r.id === id && r.activo));
        if (invalidos.length) {
          throw new ErrorDeValidacion([
            {
              campo: 'rolIds',
              codigo: 'rol_invalido',
              mensaje: 'Algún rol no existe o está inactivo.',
            },
          ]);
        }

        const actuales = await repo.asignaciones(tx, usuarioId);
        const quitar = actuales.filter((a) => a.activo && !rolIds.includes(a.rolId));
        const anadir = pedidos.filter((r) => !actuales.find((a) => a.rolId === r.id && a.activo));
        const eventos: (() => Promise<void>)[] = [];

        await conSalvaguarda(tx, async () => {
          for (const a of quitar) {
            await repo.cambiarAsignacion(tx, usuarioId, a.rolId, false, actor.usuarioId);
            eventos.push(() =>
              registrar(
                tx,
                actor,
                'usuario_rol.quitar',
                'usuario_rol',
                usuarioId,
                { rolId: a.rolId, codigo: a.codigo, activo: true },
                { rolId: a.rolId, codigo: a.codigo, activo: false },
              ),
            );
          }
          for (const r of anadir) {
            const previa = actuales.find((a) => a.rolId === r.id);
            if (previa) await repo.cambiarAsignacion(tx, usuarioId, r.id, true, actor.usuarioId);
            else await repo.insertarAsignacion(tx, usuarioId, r.id, actor.usuarioId);
            eventos.push(() =>
              registrar(
                tx,
                actor,
                'usuario_rol.asignar',
                'usuario_rol',
                usuarioId,
                previa ? { rolId: r.id, codigo: r.codigo, activo: false } : null,
                { rolId: r.id, codigo: r.codigo, activo: true },
              ),
            );
          }
        });
        // Los roles cuelgan del usuario: el cambio sube su versión (docs/05 §1).
        if (eventos.length) await versiones?.tocar(tx, 'usuario', usuarioId, actor.usuarioId);
        for (const escribir of eventos) await escribir();
      });
    },
  };
}
export type ServicioSeguridad = ReturnType<typeof crearServicioSeguridad>;
