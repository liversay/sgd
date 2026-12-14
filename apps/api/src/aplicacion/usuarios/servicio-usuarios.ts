import { exigirVersion, type ConVersiones } from '../concurrencia.js';
import { motivoDeRechazo } from '../../dominio/seguridad/politica-contrasena.js';
import type { Reloj } from '../autenticacion/puertos.js';
import {
  normalizarEmail,
  reiniciarIntentos,
  reservarIntento,
  type Dependencias as DependenciasAcceso,
} from '../autenticacion/inicio-sesion.js';
import type { Parametros, RepositorioUsuarios } from '../autenticacion/puertos.js';
import type {
  Bitacora,
  JsonEstructurado,
  Transaccion,
  UnidadDeTrabajo,
} from '../bitacora/puertos.js';
import {
  ErrorDeRegla,
  ErrorDeValidacion,
  ErrorDuplicado,
  ErrorNoEncontrado,
  ErrorSinPermiso,
  type DetalleError,
} from '../errores.js';
import { PermisosEfectivos } from '../../dominio/seguridad/permisos-efectivos.js';
import type { RepositorioPermisos, RepositorioSeguridad } from '../seguridad/puertos.js';
import type { Actor } from '../seguridad/servicio-seguridad.js';
import type {
  Credenciales,
  FiltroUsuarios,
  RepositorioAdministracionUsuarios,
  UsuarioFila,
} from './puertos.js';

export type DependenciasUsuarios = {
  unidadDeTrabajo: UnidadDeTrabajo;
  bitacora: Bitacora;
  usuarios: RepositorioAdministracionUsuarios;
  seguridad: RepositorioSeguridad;
  credenciales: Credenciales;
  /** Permisos efectivos de otro usuario: nadie actúa sobre quien tiene más poder que él. */
  permisos: RepositorioPermisos;
  /** El contador de intentos fallidos del inicio de sesión también cubre la contraseña actual. */
  acceso: { usuarios: RepositorioUsuarios; parametros: Parametros };
  reloj: Reloj;
  nuevoId: () => string;
  /** Un usuario se desactiva: sus documentos a cargo vuelven a la oficina (BR-41). */
  alDesactivar?: (tx: Transaccion, usuarioId: string, actor: Actor) => Promise<void>;
} & ConVersiones;

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SIN_ADMIN =
  'Debe quedar al menos un usuario activo que pueda configurar la seguridad (SEGURIDAD · CONFIGURAR).';
const invalido = (campo: string, codigo: string, mensaje: string): DetalleError => ({
  campo,
  codigo,
  mensaje,
});

/** El perfil sin datos de la credencial, tal como va a la bitácora. */
const perfilJson = (u: UsuarioFila): JsonEstructurado => ({
  correo: u.correo,
  nombre_completo: u.nombreCompleto,
  cargo: u.cargo,
  area_id: u.areaId,
  activo: u.activo,
});

export function crearServicioUsuarios(deps: DependenciasUsuarios) {
  const {
    unidadDeTrabajo,
    bitacora,
    usuarios: repo,
    seguridad,
    credenciales,
    reloj,
    nuevoId,
  } = deps;
  const acceso: DependenciasAcceso = { ...deps.acceso, reloj, unidadDeTrabajo, bitacora };

  /**
   * Permisos vigentes de alguien. Se leen con el candado de seguridad ya tomado: los cambios de
   * roles y permisos esperan a que termine esta operación, así la decisión no queda desfasada.
   */
  const permisosVigentes = async (usuarioId: string) =>
    new PermisosEfectivos((await deps.permisos.efectivosDe(usuarioId)).permisos);
  const puedeConfigurar = async (usuarioId: string) =>
    (await permisosVigentes(usuarioId)).permite('SEGURIDAD', 'CONFIGURAR', { clase: 'todos' });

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

  async function cargar(tx: Transaccion, id: string) {
    const u = await repo.porIdTx(tx, id);
    if (!u) throw new ErrorNoEncontrado('El usuario no existe.');
    return u;
  }

  return {
    contexto: (usuarioId: string) => repo.contextoDe(usuarioId),
    listar: (filtro: FiltroUsuarios) => repo.listar(filtro, reloj.ahora()),
    async detalle(id: string) {
      const u = await repo.porId(id);
      if (!u) throw new ErrorNoEncontrado('El usuario no existe.');
      return u;
    },

    /** Alta por el administrador: contraseña temporal que se muestra una sola vez (BR-64). */
    async crear(
      entrada: {
        correo: string;
        nombreCompleto: string;
        cargo?: string | null;
        areaId?: string | null;
        rolIds: string[];
      },
      actor: Actor,
    ): Promise<{ usuario: UsuarioFila; contrasenaTemporal: string }> {
      const correo = normalizarEmail(entrada.correo);
      const nombreCompleto = entrada.nombreCompleto.trim();
      const detalles: DetalleError[] = [];
      if (!CORREO.test(correo))
        detalles.push(invalido('correo', 'formato', 'El correo no es válido.'));
      if (!nombreCompleto || nombreCompleto.length > 150) {
        detalles.push(
          invalido(
            'nombreCompleto',
            'longitud',
            'El nombre es obligatorio y tiene hasta 150 caracteres.',
          ),
        );
      }
      if (new Set(entrada.rolIds).size !== entrada.rolIds.length) {
        detalles.push(invalido('rolIds', 'duplicado', 'Hay roles repetidos.'));
      }
      if (detalles.length) throw new ErrorDeValidacion(detalles);
      const { contrasena, hash } = await credenciales.temporal();

      return unidadDeTrabajo.ejecutar(async (tx) => {
        await seguridad.tomarCandado(tx);
        // Dar roles es configurar la seguridad: crear usuarios no basta (como en `PUT /usuarios/:id/roles`).
        if (entrada.rolIds.length > 0 && !(await puedeConfigurar(actor.usuarioId))) {
          throw new ErrorSinPermiso('Asignar roles exige el permiso de configurar la seguridad.');
        }
        if (await repo.correoExiste(tx, correo))
          throw new ErrorDuplicado('Ya existe un usuario con ese correo.');
        if (entrada.areaId && !(await repo.areaActivaExiste(tx, entrada.areaId))) {
          throw new ErrorDeValidacion([
            invalido('areaId', 'no_existe', 'La oficina no existe o está inactiva.'),
          ]);
        }
        const roles = await seguridad.rolesPorIds(tx, entrada.rolIds);
        if (roles.length !== entrada.rolIds.length || roles.some((r) => !r.activo)) {
          throw new ErrorDeValidacion([
            invalido('rolIds', 'rol_invalido', 'Algún rol no existe o está inactivo.'),
          ]);
        }
        const id = nuevoId();
        await repo.crearCuenta(
          tx,
          {
            id,
            cuentaId: nuevoId(),
            correo,
            nombreCompleto,
            cargo: entrada.cargo?.trim() || null,
            areaId: entrada.areaId ?? null,
            hashContrasena: hash,
          },
          actor.usuarioId,
        );
        for (const r of roles) await seguridad.insertarAsignacion(tx, id, r.id, actor.usuarioId);
        const usuario = await cargar(tx, id);
        await registrar(tx, actor, 'usuario.crear', 'usuario', id, null, perfilJson(usuario));
        for (const r of roles) {
          await registrar(tx, actor, 'usuario_rol.asignar', 'usuario_rol', id, null, {
            rolId: r.id,
            codigo: r.codigo,
            activo: true,
          });
        }
        return { usuario, contrasenaTemporal: contrasena };
      });
    },

    async editar(
      id: string,
      cambios: {
        nombreCompleto?: string;
        cargo?: string | null;
        areaId?: string | null;
        activo?: boolean;
      },
      actor: Actor,
      version?: Date,
    ): Promise<UsuarioFila> {
      const nombre = cambios.nombreCompleto?.trim();
      if (nombre !== undefined && (!nombre || nombre.length > 150)) {
        throw new ErrorDeValidacion([
          invalido(
            'nombreCompleto',
            'longitud',
            'El nombre es obligatorio y tiene hasta 150 caracteres.',
          ),
        ]);
      }
      return unidadDeTrabajo.ejecutar(async (tx) => {
        await seguridad.tomarCandado(tx);
        await exigirVersion(deps.versiones, tx, 'usuario', id, version);
        const actual = await cargar(tx, id);
        // La oficina define el alcance de los permisos «propia»: nadie se la cambia a sí mismo.
        if (
          cambios.areaId !== undefined &&
          cambios.areaId !== actual.areaId &&
          id === actor.usuarioId &&
          !(await puedeConfigurar(actor.usuarioId))
        ) {
          throw new ErrorSinPermiso('No puede cambiar su propia oficina.');
        }
        // Desactivar o mover de oficina a otro es actuar sobre su cuenta: no sobre quien tiene más
        // permisos que quien lo hace (salvo que configure la seguridad).
        const tocaActivoOArea =
          (cambios.activo !== undefined && cambios.activo !== actual.activo) ||
          (cambios.areaId !== undefined && cambios.areaId !== actual.areaId);
        if (
          tocaActivoOArea &&
          id !== actor.usuarioId &&
          !(await puedeConfigurar(actor.usuarioId))
        ) {
          const delObjetivo = (await deps.permisos.efectivosDe(id)).permisos;
          if (!(await permisosVigentes(actor.usuarioId)).cubre(delObjetivo)) {
            throw new ErrorSinPermiso(
              'No puede modificar a un usuario con más permisos que usted.',
            );
          }
        }
        const nuevo: UsuarioFila = {
          ...actual,
          nombreCompleto: nombre ?? actual.nombreCompleto,
          cargo: cambios.cargo === undefined ? actual.cargo : cambios.cargo?.trim() || null,
          areaId: cambios.areaId === undefined ? actual.areaId : cambios.areaId,
          activo: cambios.activo ?? actual.activo,
        };
        if (
          nuevo.areaId &&
          nuevo.areaId !== actual.areaId &&
          !(await repo.areaActivaExiste(tx, nuevo.areaId))
        ) {
          throw new ErrorDeValidacion([
            invalido('areaId', 'no_existe', 'La oficina no existe o está inactiva.'),
          ]);
        }
        const desactiva = actual.activo && !nuevo.activo;
        // BR-42: no se desactiva al jefe de una oficina activa sin nombrar antes a otro.
        if (desactiva && (await repo.esJefeDeAreaActiva(tx, id))) {
          throw new ErrorDeRegla(
            'BR-42',
            'Es el jefe de una oficina activa: nombre antes a otro jefe.',
          );
        }
        const edita =
          nuevo.nombreCompleto !== actual.nombreCompleto ||
          nuevo.cargo !== actual.cargo ||
          nuevo.areaId !== actual.areaId;
        if (!edita && actual.activo === nuevo.activo) return actual;

        const antes = await seguridad.contarAdministradores(tx);
        await repo.actualizarPerfil(
          tx,
          id,
          {
            nombreCompleto: nuevo.nombreCompleto,
            cargo: nuevo.cargo,
            areaId: nuevo.areaId,
            activo: nuevo.activo,
          },
          actor.usuarioId,
        );
        if (antes > 0 && (await seguridad.contarAdministradores(tx)) === 0)
          throw new ErrorDeRegla('BR-63', SIN_ADMIN);
        // Un usuario inactivo no conserva sesiones abiertas (docs/06 §2.3).
        if (desactiva) {
          await repo.revocarSesiones(tx, id);
          await deps.alDesactivar?.(tx, id, actor);
        }

        if (edita)
          await registrar(
            tx,
            actor,
            'usuario.editar',
            'usuario',
            id,
            perfilJson(actual),
            perfilJson(nuevo),
          );
        if (actual.activo !== nuevo.activo) {
          await registrar(
            tx,
            actor,
            nuevo.activo ? 'usuario.activar' : 'usuario.desactivar',
            'usuario',
            id,
            perfilJson(actual),
            perfilJson(nuevo),
          );
        }
        return { ...nuevo };
      });
    },

    async desbloquear(id: string, actor: Actor): Promise<void> {
      await unidadDeTrabajo.ejecutar(async (tx) => {
        const actual = await cargar(tx, id);
        await repo.desbloquear(tx, id, actor.usuarioId);
        await registrar(
          tx,
          actor,
          'usuario.desbloquear',
          'usuario',
          id,
          {
            intentos_fallidos: actual.intentosFallidos,
            bloqueado_hasta: actual.bloqueadoHasta?.toISOString() ?? null,
          },
          { intentos_fallidos: 0, bloqueado_hasta: null },
        );
      });
    },

    /** Genera una contraseña temporal, revoca las sesiones y obliga a cambiarla. */
    async restablecerContrasena(id: string, actor: Actor): Promise<{ contrasenaTemporal: string }> {
      const { contrasena, hash } = await credenciales.temporal();
      await unidadDeTrabajo.ejecutar(async (tx) => {
        await seguridad.tomarCandado(tx);
        await cargar(tx, id);
        // Restablecer da acceso a la cuenta. Quien configura la seguridad ya puede darse cualquier
        // rol; el resto no puede tomar la cuenta de alguien con más permisos que él.
        if (!(await puedeConfigurar(actor.usuarioId))) {
          const delObjetivo = (await deps.permisos.efectivosDe(id)).permisos;
          if (!(await permisosVigentes(actor.usuarioId)).cubre(delObjetivo)) {
            throw new ErrorSinPermiso(
              'No puede restablecer la contraseña de un usuario con más permisos que usted.',
            );
          }
        }
        await repo.fijarContrasena(tx, id, hash, true, actor.usuarioId);
        await repo.revocarSesiones(tx, id);
        // Nunca la contraseña, ni su hash, en la bitácora.
        await registrar(tx, actor, 'usuario.restablecer_contrasena', 'usuario', id, null, null);
      });
      return { contrasenaTemporal: contrasena };
    },

    /**
     * El propio usuario cambia su contraseña: exige la actual y cierra sus demás sesiones. Un error
     * de la actual cuenta como un intento fallido del inicio de sesión (BR-64): quien tenga una
     * sesión robada no puede adivinar la contraseña sin que se bloquee la cuenta.
     */
    async cambiarContrasena(
      entrada: { actual: string; nueva: string; sesionId?: string },
      actor: Actor,
    ): Promise<void> {
      const yo = await repo.porId(actor.usuarioId);
      if (!yo) throw new ErrorNoEncontrado('El usuario no existe.');
      // Lo que no depende de la contraseña actual se comprueba antes y no gasta intentos.
      const motivo = motivoDeRechazo(entrada.nueva, {
        email: yo.correo,
        nombreCompleto: yo.nombreCompleto,
      });
      if (motivo) throw new ErrorDeValidacion([invalido('nueva', 'politica', motivo)]);
      if (entrada.nueva === entrada.actual) {
        throw new ErrorDeValidacion([
          invalido('nueva', 'igual', 'La nueva contraseña debe ser distinta de la actual.'),
        ]);
      }
      const incorrecta = () =>
        new ErrorDeValidacion([
          invalido('actual', 'incorrecta', 'La contraseña actual no es correcta.'),
        ]);

      // El intento se cuenta antes de verificar; con la cuenta bloqueada ni se verifica.
      const permitido = await reservarIntento(acceso, yo.correo, actor.contexto, (usuarioId) =>
        unidadDeTrabajo.ejecutar((tx) => repo.revocarSesiones(tx, usuarioId)),
      );
      if (!permitido) throw incorrecta();

      await unidadDeTrabajo.ejecutar(async (tx) => {
        const hash = await repo.hashDeContrasena(tx, yo.id);
        if (!hash || !(await credenciales.verificar(hash, entrada.actual))) throw incorrecta();
        await reiniciarIntentos(acceso, tx, yo.id, actor.contexto);
        await repo.fijarContrasena(
          tx,
          yo.id,
          await credenciales.hashear(entrada.nueva),
          false,
          actor.usuarioId,
        );
        await repo.revocarSesiones(tx, yo.id, entrada.sesionId);
        // Al final: el candado de la bitácora dura hasta el COMMIT.
        await registrar(tx, actor, 'usuario.cambiar_contrasena', 'usuario', yo.id, null, null);
      });
    },
  };
}
export type ServicioUsuarios = ReturnType<typeof crearServicioUsuarios>;
