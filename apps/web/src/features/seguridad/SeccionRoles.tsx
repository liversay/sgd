import { EdicionDeRegistro } from '@/components/edicion';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useAccion, useFormulario } from '@/components/acciones';
import { Seccion2 } from '@/components/marco';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Campo } from '@/components/ui/campo';
import { Input } from '@/components/ui/input';
import { ResumenErrores } from '@/components/ui/resumen-errores';
import { Tabla, Td, Th } from '@/components/ui/tabla';
import { crearRol, editarRol, type Rol } from '@/lib/seguridad-api';
import { maximo, requerido } from '@/lib/validacion';

/** Lista de roles; con `SEGURIDAD · EDITAR`, los edita y los activa o desactiva. */
export function SeccionRoles({ roles, puedeEditar }: { roles: Rol[]; puedeEditar: boolean }) {
  const cliente = useQueryClient();
  const [editado, setEditado] = useState<Rol | null>(null);
  const refrescar = () => cliente.invalidateQueries({ queryKey: ['seguridad', 'roles'] });

  const cambiar = useAccion({
    fn: (v: { id: string; codigo: string; activo: boolean; actualizadoEn: string }) =>
      editarRol(v.id, { activo: v.activo }, v.actualizadoEn),
    confirmacion: (v) => ({
      titulo: v.activo ? `¿Activar el rol ${v.codigo}?` : `¿Desactivar el rol ${v.codigo}?`,
      mensaje: v.activo
        ? 'Sus permisos volverán a aplicarse.'
        : 'Quienes lo tienen dejan de recibir sus permisos. No se borra nada.',
      confirmar: v.activo ? 'Activar rol' : 'Desactivar rol',
      peligro: !v.activo,
    }),
    exito: (_, v) => `Se ${v.activo ? 'activó' : 'desactivó'} el rol ${v.codigo}.`,
    alExito: refrescar,
  });

  return (
    <Seccion2 id="titulo-roles" titulo="Roles">
      <Tabla titulo="Roles">
        <thead>
          <tr>
            <Th>Código</Th>
            <Th>Nombre</Th>
            <Th>Estado</Th>
            <Th>
              <span className="sr-only">Acciones</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {roles.map((rol) => (
            <tr key={rol.id}>
              <Td>
                <strong>{rol.codigo}</strong>
              </Td>
              <Td>{rol.nombre}</Td>
              <Td>
                <Badge variant={rol.activo ? 'success' : 'secondary'}>
                  {rol.activo ? 'activo' : 'inactivo'}
                </Badge>
              </Td>
              <Td>
                {puedeEditar && (
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" tamano="compacto" onClick={() => setEditado(rol)}>
                      Editar <span className="sr-only">el rol {rol.codigo}</span>
                    </Button>
                    <Button
                      variant={rol.activo ? 'warning' : 'secondary'}
                      tamano="compacto"
                      disabled={cambiar.pendiente}
                      onClick={() =>
                        void cambiar.pedir({
                          id: rol.id,
                          codigo: rol.codigo,
                          activo: !rol.activo,
                          actualizadoEn: rol.actualizadoEn,
                        })
                      }
                    >
                      {rol.activo ? 'Desactivar' : 'Activar'}{' '}
                      <span className="sr-only">{rol.codigo}</span>
                    </Button>
                  </div>
                )}
              </Td>
            </tr>
          ))}
        </tbody>
      </Tabla>
      {editado && (
        <EdicionDeRegistro
          key={editado.id}
          nombre={`el rol ${editado.codigo}`}
          campos={[{ clave: 'nombre', etiqueta: 'Nombre', obligatorio: true, maximo: 120 }]}
          inicial={{ nombre: editado.nombre }}
          guardar={(c) => editarRol(editado.id, { nombre: c.nombre! }, editado.actualizadoEn)}
          alGuardar={refrescar}
          alCerrar={() => setEditado(null)}
        />
      )}
    </Seccion2>
  );
}

/** Formulario de un rol nuevo (`SEGURIDAD · CREAR`). Nace sin permisos. */
export function NuevoRol() {
  const cliente = useQueryClient();
  const [codigo, setCodigo] = useState('');
  const [nombre, setNombre] = useState('');
  const formulario = useFormulario();
  const refrescar = () => cliente.invalidateQueries({ queryKey: ['seguridad', 'roles'] });

  const crear = useAccion({
    fn: crearRol,
    confirmacion: (r) => ({
      titulo: '¿Crear el rol?',
      mensaje: `${r.codigo} · ${r.nombre}. Nace sin permisos.`,
      confirmar: 'Crear rol',
    }),
    exito: (_, r) => `Se creó el rol ${r.codigo}.`,
    alExito: async () => {
      setCodigo('');
      setNombre('');
      await refrescar();
    },
  });
  const enviar = (evento: FormEvent) => {
    evento.preventDefault();
    const ok = formulario.revisar(
      { 'rol-codigo': codigo, 'rol-nombre': nombre },
      {
        'rol-codigo': [
          requerido('Escriba el código del rol'),
          maximo(50, 'El código no puede pasar de 50 caracteres'),
        ],
        'rol-nombre': [
          requerido('Escriba el nombre del rol'),
          maximo(120, 'El nombre no puede pasar de 120 caracteres'),
        ],
      },
    );
    if (ok) void crear.pedir({ codigo: codigo.trim(), nombre: nombre.trim() });
  };

  return (
    <div className="tarjeta flex max-w-xl flex-col gap-4 p-6">
      <h3 className="text-xl">Nuevo rol</h3>
      <ResumenErrores errores={formulario.errores} version={formulario.intento} />
      <form onSubmit={enviar} noValidate className="flex flex-col gap-4" aria-label="Nuevo rol">
        <Campo
          id="rol-codigo"
          etiqueta="Código del rol"
          ayuda="Corto y sin espacios, por ejemplo REVISOR."
          error={formulario.errores['rol-codigo']}
        >
          {(p) => <Input {...p} value={codigo} onChange={(e) => setCodigo(e.target.value)} />}
        </Campo>
        <Campo id="rol-nombre" etiqueta="Nombre del rol" error={formulario.errores['rol-nombre']}>
          {(p) => <Input {...p} value={nombre} onChange={(e) => setNombre(e.target.value)} />}
        </Campo>
        <Button type="submit" className="self-start" disabled={crear.pendiente}>
          Crear rol
        </Button>
      </form>
    </div>
  );
}
