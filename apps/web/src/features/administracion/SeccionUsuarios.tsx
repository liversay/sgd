import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { EdicionDeRegistro } from '@/components/edicion';
import { useAccion, useFormulario, sinFormulario } from '@/components/acciones';
import { Seccion2 } from '@/components/marco';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Campo, Casilla, Grupo } from '@/components/ui/campo';
import { EstadoVacio } from '@/components/ui/estados';
import { Input, Select } from '@/components/ui/input';
import { ResumenErrores } from '@/components/ui/resumen-errores';
import { Tabla, Td, Th, ThOrdenable, useOrden } from '@/components/ui/tabla';
import {
  crearUsuario,
  desbloquearUsuario,
  editarUsuario,
  listarAreas,
  restablecerContrasena,
  type Usuario,
} from '@/lib/administracion-api';
import type { Rol } from '@/lib/seguridad-api';
import { correo, maximo, requerido, valoresDe } from '@/lib/validacion';

type Temporal = { para: string; contrasena: string };
type Alta = Parameters<typeof crearUsuario>[0];

const bloqueado = (u: Usuario) =>
  u.bloqueadoHasta !== null && new Date(u.bloqueadoHasta) > new Date();

/** Alta y mantenimiento de usuarios: la contraseña temporal se muestra una sola vez (BR-64). */
export function SeccionUsuarios({
  usuarios,
  roles,
  puedeCrear,
  puedeEditar,
}: {
  usuarios: Usuario[];
  roles: Rol[];
  puedeCrear: boolean;
  puedeEditar: boolean;
}) {
  const cliente = useQueryClient();
  const areas = useQuery({ queryKey: ['administracion', 'areas'], queryFn: listarAreas });
  const [temporal, setTemporal] = useState<Temporal | null>(null);
  const formulario = useFormulario();
  const [editado, setEditado] = useState<Usuario | null>(null);
  const refrescar = async () => {
    await cliente.invalidateQueries({ queryKey: ['administracion', 'usuarios'] });
    await cliente.invalidateQueries({ queryKey: ['seguridad', 'usuarios'] });
  };

  const crear = useAccion({
    fn: (u: Alta & { form: HTMLFormElement }) => crearUsuario(sinFormulario(u)),
    sensible: true,
    confirmacion: (v) => ({
      titulo: '¿Crear el usuario?',
      mensaje: `${v.nombreCompleto} (${v.correo}). Recibirá una contraseña temporal que verá una sola vez.`,
      confirmar: 'Crear usuario',
    }),
    exito: (_, v) => `Se creó el usuario ${v.nombreCompleto}.`,
    alExito: async ({ usuario, contrasenaTemporal }, v) => {
      v.form.reset();
      setTemporal({ para: usuario.nombreCompleto, contrasena: contrasenaTemporal });
      await refrescar();
    },
  });
  const cambiar = useAccion({
    fn: (v: { id: string; nombre: string; activo: boolean; actualizadoEn: string }) =>
      editarUsuario(v.id, { activo: v.activo }, v.actualizadoEn),
    confirmacion: (v) => ({
      titulo: v.activo ? `¿Activar a ${v.nombre}?` : `¿Desactivar a ${v.nombre}?`,
      mensaje: v.activo
        ? 'Podrá volver a iniciar sesión.'
        : 'No podrá iniciar sesión y se cerrarán sus sesiones. No se borra nada.',
      confirmar: v.activo ? 'Activar usuario' : 'Desactivar usuario',
      peligro: !v.activo,
    }),
    exito: (_, v) => `Se ${v.activo ? 'activó' : 'desactivó'} a ${v.nombre}.`,
    alExito: refrescar,
  });
  const desbloquear = useAccion({
    fn: (v: { id: string; nombre: string }) => desbloquearUsuario(v.id),
    confirmacion: (v) => ({
      titulo: `¿Desbloquear a ${v.nombre}?`,
      mensaje: 'Podrá volver a intentar iniciar sesión.',
      confirmar: 'Desbloquear usuario',
    }),
    exito: (_, v) => `Se desbloqueó a ${v.nombre}.`,
    alExito: refrescar,
  });
  const restablecer = useAccion({
    fn: (v: { id: string; nombre: string }) => restablecerContrasena(v.id),
    sensible: true,
    confirmacion: (v) => ({
      titulo: `¿Restablecer la contraseña de ${v.nombre}?`,
      mensaje: 'La contraseña actual dejará de servir y se cerrarán sus sesiones.',
      confirmar: 'Restablecer contraseña',
      peligro: true,
    }),
    exito: (_, v) => `Se restableció la contraseña de ${v.nombre}.`,
    alExito: ({ contrasenaTemporal }, v) =>
      setTemporal({ para: v.nombre, contrasena: contrasenaTemporal }),
  });

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const form = evento.currentTarget;
    const v = valoresDe(form);
    const rolIds = new FormData(form).getAll('roles').map(String);
    const ok = formulario.revisar(
      { 'usuario-correo': v.correo!, 'usuario-nombre': v.nombre! },
      {
        'usuario-correo': [
          requerido('Escriba el correo del usuario'),
          correo('Escriba el correo con el formato nombre@dominio'),
        ],
        'usuario-nombre': [
          requerido('Escriba el nombre completo'),
          maximo(150, 'El nombre no puede pasar de 150 caracteres'),
        ],
      },
    );
    if (!ok) return;
    void crear.pedir({
      correo: v.correo!.trim(),
      nombreCompleto: v.nombre!.trim(),
      cargo: v.cargo!.trim() || undefined,
      areaId: v.area || undefined,
      rolIds,
      form,
    });
  }

  return (
    <Seccion2 id="titulo-usuarios" titulo="Usuarios">
      {temporal && (
        <div role="status" className="tarjeta bg-primary-suave flex flex-col gap-2 p-5">
          <p>
            Contraseña temporal de {temporal.para}:{' '}
            <code className="text-base font-semibold">{temporal.contrasena}</code>
          </p>
          <p className="text-muted-foreground">
            Se muestra una sola vez. Entréguela a la persona: deberá cambiarla al iniciar sesión.
          </p>
          <Button variant="secondary" className="self-start" onClick={() => setTemporal(null)}>
            Ocultar la contraseña
          </Button>
        </div>
      )}
      {usuarios.length === 0 ? (
        <EstadoVacio texto="Todavía no hay usuarios." />
      ) : (
        <TablaUsuarios
          alEditar={setEditado}
          filas={usuarios}
          puedeEditar={puedeEditar}
          pendiente={cambiar.pendiente || desbloquear.pendiente || restablecer.pendiente}
          alDesbloquear={(u) => void desbloquear.pedir({ id: u.id, nombre: u.nombreCompleto })}
          alRestablecer={(u) => void restablecer.pedir({ id: u.id, nombre: u.nombreCompleto })}
          alCambiar={(u) =>
            void cambiar.pedir({
              id: u.id,
              nombre: u.nombreCompleto,
              activo: !u.activo,
              actualizadoEn: u.actualizadoEn,
            })
          }
        />
      )}
      {editado && (
        <EdicionDeRegistro
          key={editado.id}
          nombre={editado.nombreCompleto}
          campos={[
            {
              clave: 'nombreCompleto',
              etiqueta: 'Nombre completo',
              obligatorio: true,
              maximo: 150,
            },
            { clave: 'cargo', etiqueta: 'Cargo', maximo: 100 },
            {
              clave: 'areaId',
              etiqueta: 'Oficina',
              tipo: 'lista',
              ayuda: 'Define qué ve con los permisos limitados a su oficina.',
              opciones: (areas.data ?? [])
                .filter((a) => a.activo || a.id === editado.areaId)
                .map((a) => ({ valor: a.id, etiqueta: `${a.codigo} · ${a.nombre}` })),
            },
          ]}
          inicial={{
            nombreCompleto: editado.nombreCompleto,
            cargo: editado.cargo ?? '',
            areaId: editado.areaId ?? '',
          }}
          guardar={(c) => editarUsuario(editado.id, c, editado.actualizadoEn)}
          alGuardar={refrescar}
          alCerrar={() => setEditado(null)}
        />
      )}
      {puedeCrear && (
        <div className="tarjeta flex max-w-xl flex-col gap-4 p-6">
          <h3 className="text-xl">Nuevo usuario</h3>
          <ResumenErrores errores={formulario.errores} version={formulario.intento} />
          <form
            onSubmit={enviar}
            noValidate
            className="flex flex-col gap-4"
            aria-label="Nuevo usuario"
          >
            <Campo
              id="usuario-correo"
              etiqueta="Correo del usuario"
              error={formulario.errores['usuario-correo']}
            >
              {(p) => <Input {...p} name="correo" type="email" autoComplete="off" />}
            </Campo>
            <Campo
              id="usuario-nombre"
              etiqueta="Nombre completo"
              error={formulario.errores['usuario-nombre']}
            >
              {(p) => <Input {...p} name="nombre" autoComplete="off" />}
            </Campo>
            <Campo id="usuario-cargo" etiqueta="Cargo" opcional>
              {(p) => <Input {...p} name="cargo" maxLength={100} />}
            </Campo>
            <Campo id="usuario-area" etiqueta="Oficina del usuario" opcional>
              {(p) => (
                <Select {...p} name="area" defaultValue="">
                  <option value="">Sin oficina</option>
                  {(areas.data ?? [])
                    .filter((a) => a.activo)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.codigo} · {a.nombre}
                      </option>
                    ))}
                </Select>
              )}
            </Campo>
            <Grupo
              id="usuario-roles"
              leyenda="Roles iniciales"
              ayuda="Determinan lo que la persona puede ver y hacer."
            >
              {roles
                .filter((r) => r.activo)
                .map((r) => (
                  <Casilla key={r.id} name="roles" value={r.id} etiqueta={r.codigo} />
                ))}
            </Grupo>
            <Button type="submit" className="self-start" disabled={crear.pendiente}>
              Crear usuario
            </Button>
          </form>
        </div>
      )}
    </Seccion2>
  );
}

function TablaUsuarios({
  filas,
  puedeEditar,
  pendiente,
  alDesbloquear,
  alRestablecer,
  alCambiar,
  alEditar,
}: {
  filas: Usuario[];
  puedeEditar: boolean;
  pendiente: boolean;
  alDesbloquear: (u: Usuario) => void;
  alRestablecer: (u: Usuario) => void;
  alCambiar: (u: Usuario) => void;
  alEditar: (u: Usuario) => void;
}) {
  const {
    orden,
    alternar,
    filas: ordenadas,
  } = useOrden(filas, (u, k) => (k === 'correo' ? u.correo : u.nombreCompleto));
  return (
    <Tabla titulo="Usuarios">
      <thead>
        <tr>
          <ThOrdenable clave="nombre" orden={orden} alOrdenar={alternar}>
            Nombre
          </ThOrdenable>
          <ThOrdenable clave="correo" orden={orden} alOrdenar={alternar}>
            Correo
          </ThOrdenable>
          <Th>Estado</Th>
          <Th>
            <span className="sr-only">Acciones</span>
          </Th>
        </tr>
      </thead>
      <tbody>
        {ordenadas.map((u) => (
          <tr key={u.id}>
            <Td>
              <strong>{u.nombreCompleto}</strong>
            </Td>
            <Td className="break-all">{u.correo}</Td>
            <Td>
              <div className="flex flex-wrap gap-1">
                <Badge variant={u.activo ? 'success' : 'secondary'}>
                  {u.activo ? 'activo' : 'inactivo'}
                </Badge>
                {bloqueado(u) && <Badge variant="destructive">bloqueado</Badge>}
              </div>
            </Td>
            <Td>
              {puedeEditar && (
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" tamano="compacto" onClick={() => alEditar(u)}>
                    Editar <span className="sr-only">a {u.nombreCompleto}</span>
                  </Button>
                  {bloqueado(u) && (
                    <Button
                      variant="secondary"
                      tamano="compacto"
                      disabled={pendiente}
                      onClick={() => alDesbloquear(u)}
                    >
                      Desbloquear <span className="sr-only">a {u.nombreCompleto}</span>
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    tamano="compacto"
                    disabled={pendiente}
                    onClick={() => alRestablecer(u)}
                  >
                    Restablecer contraseña <span className="sr-only">de {u.nombreCompleto}</span>
                  </Button>
                  <Button
                    variant={u.activo ? 'warning' : 'secondary'}
                    tamano="compacto"
                    disabled={pendiente}
                    onClick={() => alCambiar(u)}
                  >
                    {u.activo ? 'Desactivar' : 'Activar'}{' '}
                    <span className="sr-only">a {u.nombreCompleto}</span>
                  </Button>
                </div>
              )}
            </Td>
          </tr>
        ))}
      </tbody>
    </Tabla>
  );
}
