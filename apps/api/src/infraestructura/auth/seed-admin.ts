// Seed del primer administrador (docs/06-seguridad-rbac.md §2.3). El alta pública está cerrada, así
// que escribe `user`, `account` y `usuario` directamente, con el hash de contraseñas de Better Auth.
// Corre con la credencial del dueño de la base (§8.7). El alta queda en la bitácora (BR-63).
import { hashPassword } from 'better-auth/crypto';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { normalizarEmail } from '../../aplicacion/autenticacion/inicio-sesion.js';
import type { Bitacora, Transaccion, UnidadDeTrabajo } from '../../aplicacion/bitacora/puertos.js';
import { account, rol, user, usuario, usuarioRol } from '../db/esquema.js';
import { contarAdministradoresEn } from '../db/seguridad-pg.js';
import { ejecutorDe, type Ejecutor } from '../db/unidad-de-trabajo.js';
import { uuidV7 } from '../id/uuid-v7.js';

export type DatosAdministrador = { email: string; nombre: string; password: string };

// Cada mensaje nombra la variable y nunca su valor. El correo se valida como en el inicio de sesión
// y la contraseña, con la política de `crear-auth.ts`.
const esquema = z.object({
  email: z.string().transform(normalizarEmail).pipe(z.email('ADMIN_EMAIL no es un correo válido')),
  nombre: z.string().trim().min(1, 'ADMIN_NOMBRE está vacío'),
  password: z
    .string()
    .min(12, 'ADMIN_PASSWORD debe tener 12 caracteres o más')
    .max(128, 'ADMIN_PASSWORD debe tener 128 caracteres como máximo'),
});

/** Crea el administrador, activo y sin oficina; si ya hay un usuario con ese correo, no hace nada. */
export async function sembrarAdministrador(
  { unidadDeTrabajo, bitacora }: { unidadDeTrabajo: UnidadDeTrabajo; bitacora: Bitacora },
  datos: DatosAdministrador,
): Promise<'creado' | 'ya-existe' | 'rol-restablecido'> {
  const validado = esquema.safeParse(datos);
  if (!validado.success) {
    throw new Error(validado.error.issues.map((problema) => problema.message).join('; '));
  }
  const { email, nombre, password } = validado.data;
  const hash = await hashPassword(password);
  const id = uuidV7();

  // Una sola transacción: no puede quedar un `user` sin su credencial o sin su perfil, ni un alta
  // sin su evento.
  return unidadDeTrabajo.ejecutar(async (transaccion) => {
    const tx = ejecutorDe(transaccion);
    // El correo es único: también decide cuál de dos ejecuciones simultáneas lo crea.
    const creados = await tx
      .insert(user)
      .values({ id, name: nombre, email })
      .onConflictDoNothing({ target: user.email })
      .returning({ id: user.id });
    if (!creados.length) return restablecerRolAdmin(tx, bitacora, transaccion, email);

    await tx.insert(account).values({
      id: uuidV7(),
      userId: id,
      providerId: 'credential',
      accountId: id,
      password: hash,
    });
    const [perfil] = await tx.insert(usuario).values({ id, nombreCompleto: nombre }).returning({
      nombre_completo: usuario.nombreCompleto,
      cargo: usuario.cargo,
      area_id: usuario.areaId,
      activo: usuario.activo,
    });
    // Al final: el candado de la bitácora dura hasta el COMMIT. Actor sistema y sin petición.
    await bitacora.registrar(
      transaccion,
      {
        usuarioId: null,
        accion: 'usuario.crear',
        entidad: 'usuario',
        entidadId: id,
        despues: perfil!,
      },
      { ip: null, userAgent: null, requestId: null },
    );
    await asignarAdmin(tx, bitacora, transaccion, id, false);
    return 'creado';
  });
}

const SIN_CONTEXTO = { ip: null, userAgent: null, requestId: null };

/** Asigna `ADMIN` al usuario (docs/06 §2.3) y lo registra como acción del sistema. */
async function asignarAdmin(
  tx: Ejecutor,
  bitacora: Bitacora,
  transaccion: Transaccion,
  usuarioId: string,
  existia: boolean,
): Promise<void> {
  const [admin] = await tx.select({ id: rol.id }).from(rol).where(eq(rol.codigo, 'ADMIN'));
  if (!admin) throw new Error('No existe el rol ADMIN: falta aplicar las migraciones');
  if (existia) {
    await tx
      .update(usuarioRol)
      .set({ activo: true })
      .where(and(eq(usuarioRol.usuarioId, usuarioId), eq(usuarioRol.rolId, admin.id)));
  } else {
    await tx.insert(usuarioRol).values({ usuarioId, rolId: admin.id });
  }
  await bitacora.registrar(
    transaccion,
    {
      usuarioId: null,
      accion: 'usuario_rol.asignar',
      entidad: 'usuario_rol',
      entidadId: usuarioId,
      antes: existia ? { rolId: admin.id, codigo: 'ADMIN', activo: false } : null,
      despues: { rolId: admin.id, codigo: 'ADMIN', activo: true },
    },
    SIN_CONTEXTO,
  );
}

/**
 * Autorreparación en cada arranque: si ningún usuario activo puede configurar la seguridad, el
 * administrador del seed recupera `ADMIN`. Si queda otro, no se vuelve a dar a quien se lo quitó.
 */
async function restablecerRolAdmin(
  tx: Ejecutor,
  bitacora: Bitacora,
  transaccion: Transaccion,
  email: string,
): Promise<'ya-existe' | 'rol-restablecido'> {
  if ((await contarAdministradoresEn(tx)) > 0) return 'ya-existe';
  const [fila] = await tx
    .select({ id: usuario.id, activo: usuario.activo })
    .from(user)
    .innerJoin(usuario, eq(usuario.id, user.id))
    .where(eq(user.email, email));
  if (!fila?.activo) return 'ya-existe';
  const [previa] = await tx
    .select({ activo: usuarioRol.activo })
    .from(usuarioRol)
    .innerJoin(rol, eq(rol.id, usuarioRol.rolId))
    .where(and(eq(usuarioRol.usuarioId, fila.id), eq(rol.codigo, 'ADMIN')));
  // Con el rol ya activo el problema es el rol mismo: no hay nada que restablecer aquí.
  if (previa?.activo) return 'ya-existe';
  await asignarAdmin(tx, bitacora, transaccion, fila.id, Boolean(previa));
  return 'rol-restablecido';
}
