import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { EdicionDeRegistro } from '@/components/edicion';
import { useAccion, useFormulario, sinFormulario } from '@/components/acciones';
import { Seccion2 } from '@/components/marco';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Campo } from '@/components/ui/campo';
import { EstadosConsulta } from '@/components/ui/estados';
import { Input, Select } from '@/components/ui/input';
import { ResumenErrores } from '@/components/ui/resumen-errores';
import { Tabla, Td, Th, ThOrdenable, useOrden } from '@/components/ui/tabla';
import {
  crearArea,
  editarArea,
  listarAreas,
  type Area,
  type Usuario,
} from '@/lib/administracion-api';
import { maximo, requerido, valoresDe } from '@/lib/validacion';

/** Oficinas: toda oficina activa tiene un jefe (BR-42). */
export function SeccionOficinas({
  usuarios,
  puedeCrear,
  puedeEditar,
}: {
  usuarios: Usuario[];
  puedeCrear: boolean;
  puedeEditar: boolean;
}) {
  const cliente = useQueryClient();
  const areas = useQuery({ queryKey: ['administracion', 'areas'], queryFn: listarAreas });
  const refrescar = () => cliente.invalidateQueries({ queryKey: ['administracion', 'areas'] });
  const formulario = useFormulario();
  const [editada, setEditada] = useState<Area | null>(null);
  const nombreDe = (id: string | null) => usuarios.find((u) => u.id === id)?.nombreCompleto;

  const crear = useAccion({
    fn: (a: { codigo: string; nombre: string; jefeUsuarioId: string; form: HTMLFormElement }) =>
      crearArea(sinFormulario(a)),
    confirmacion: (v) => ({
      titulo: '¿Crear la oficina?',
      mensaje: `${v.codigo} · ${v.nombre}, con ${nombreDe(v.jefeUsuarioId) ?? 'el usuario elegido'} como jefe.`,
      confirmar: 'Crear oficina',
    }),
    exito: (_, v) => `Se creó la oficina ${v.codigo}.`,
    alExito: async (_, v) => {
      v.form.reset();
      await refrescar();
    },
  });
  const cambiar = useAccion({
    fn: (v: { id: string; codigo: string; activo: boolean; actualizadoEn: string }) =>
      editarArea(v.id, { activo: v.activo }, v.actualizadoEn),
    confirmacion: (v) => ({
      titulo: v.activo ? `¿Activar la oficina ${v.codigo}?` : `¿Desactivar la oficina ${v.codigo}?`,
      mensaje: v.activo
        ? 'Podrá volver a usarse en usuarios, flujos y documentos.'
        : 'No se podrá elegir en flujos ni usuarios nuevos. No se borra nada.',
      confirmar: v.activo ? 'Activar oficina' : 'Desactivar oficina',
      peligro: !v.activo,
    }),
    exito: (_, v) => `Se ${v.activo ? 'activó' : 'desactivó'} la oficina ${v.codigo}.`,
    alExito: refrescar,
  });

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const form = evento.currentTarget;
    const v = valoresDe(form);
    const ok = formulario.revisar(
      { 'oficina-codigo': v.codigo!, 'oficina-nombre': v.nombre!, 'oficina-jefe': v.jefe ?? '' },
      {
        'oficina-codigo': [
          requerido('Escriba el código de la oficina'),
          maximo(30, 'El código no puede pasar de 30 caracteres'),
        ],
        'oficina-nombre': [
          requerido('Escriba el nombre de la oficina'),
          maximo(120, 'El nombre no puede pasar de 120 caracteres'),
        ],
        'oficina-jefe': [requerido('Elija el jefe de la oficina')],
      },
    );
    if (ok)
      void crear.pedir({
        codigo: v.codigo!.trim(),
        nombre: v.nombre!.trim(),
        jefeUsuarioId: v.jefe!,
        form,
      });
  }

  const activos = usuarios.filter((u) => u.activo);
  return (
    <Seccion2
      id="titulo-oficinas"
      titulo="Oficinas"
      descripcion="Toda oficina activa tiene un jefe."
    >
      <EstadosConsulta
        consulta={areas}
        textoVacio="Todavía no hay oficinas."
        textoCarga="Cargando oficinas…"
        textoError="No se pudieron cargar las oficinas."
      >
        {(filas) => (
          <TablaOficinas
            filas={filas}
            nombreDe={nombreDe}
            puedeEditar={puedeEditar}
            pendiente={cambiar.pendiente}
            alCambiar={(a) =>
              void cambiar.pedir({
                id: a.id,
                codigo: a.codigo,
                activo: !a.activo,
                actualizadoEn: a.actualizadoEn,
              })
            }
            alEditar={setEditada}
          />
        )}
      </EstadosConsulta>
      {editada && (
        <EdicionDeRegistro
          key={editada.id}
          nombre={`la oficina ${editada.codigo}`}
          campos={[
            { clave: 'nombre', etiqueta: 'Nombre', obligatorio: true, maximo: 120 },
            {
              clave: 'jefeUsuarioId',
              etiqueta: 'Jefe',
              tipo: 'lista',
              obligatorio: true,
              opciones: activos.map((u) => ({ valor: u.id, etiqueta: u.nombreCompleto })),
            },
          ]}
          inicial={{ nombre: editada.nombre, jefeUsuarioId: editada.jefeUsuarioId ?? '' }}
          guardar={(c) => editarArea(editada.id, c, editada.actualizadoEn)}
          alGuardar={refrescar}
          alCerrar={() => setEditada(null)}
        />
      )}
      {puedeCrear && (
        <div className="tarjeta flex max-w-xl flex-col gap-4 p-6">
          <h3 className="text-xl">Nueva oficina</h3>
          <ResumenErrores errores={formulario.errores} version={formulario.intento} />
          <form
            onSubmit={enviar}
            noValidate
            className="flex flex-col gap-4"
            aria-label="Nueva oficina"
          >
            <Campo
              id="oficina-codigo"
              etiqueta="Código de la oficina"
              error={formulario.errores['oficina-codigo']}
            >
              {(p) => <Input {...p} name="codigo" />}
            </Campo>
            <Campo
              id="oficina-nombre"
              etiqueta="Nombre de la oficina"
              error={formulario.errores['oficina-nombre']}
            >
              {(p) => <Input {...p} name="nombre" />}
            </Campo>
            <Campo
              id="oficina-jefe"
              etiqueta="Jefe de la oficina"
              error={formulario.errores['oficina-jefe']}
            >
              {(p) => (
                <Select {...p} name="jefe" defaultValue="">
                  <option value="" disabled>
                    Elija un usuario
                  </option>
                  {activos.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.nombreCompleto}
                    </option>
                  ))}
                </Select>
              )}
            </Campo>
            <Button type="submit" className="self-start" disabled={crear.pendiente}>
              Crear oficina
            </Button>
          </form>
        </div>
      )}
    </Seccion2>
  );
}

function TablaOficinas({
  filas,
  nombreDe,
  puedeEditar,
  pendiente,
  alCambiar,
  alEditar,
}: {
  filas: Area[];
  nombreDe: (id: string | null) => string | undefined;
  puedeEditar: boolean;
  pendiente: boolean;
  alCambiar: (a: Area) => void;
  alEditar: (a: Area) => void;
}) {
  const {
    orden,
    alternar,
    filas: ordenadas,
  } = useOrden(filas, (a, k) => (k === 'nombre' ? a.nombre : a.codigo));
  return (
    <Tabla titulo="Oficinas">
      <thead>
        <tr>
          <ThOrdenable clave="codigo" orden={orden} alOrdenar={alternar}>
            Código
          </ThOrdenable>
          <ThOrdenable clave="nombre" orden={orden} alOrdenar={alternar}>
            Nombre
          </ThOrdenable>
          <Th>Jefe</Th>
          <Th>Estado</Th>
          <Th>
            <span className="sr-only">Acciones</span>
          </Th>
        </tr>
      </thead>
      <tbody>
        {ordenadas.map((a) => (
          <tr key={a.id}>
            <Td>
              <strong>{a.codigo}</strong>
            </Td>
            <Td>{a.nombre}</Td>
            <Td>{nombreDe(a.jefeUsuarioId) ?? '—'}</Td>
            <Td>
              <Badge variant={a.activo ? 'success' : 'secondary'}>
                {a.activo ? 'activa' : 'inactiva'}
              </Badge>
            </Td>
            <Td>
              {puedeEditar && (
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" tamano="compacto" onClick={() => alEditar(a)}>
                    Editar <span className="sr-only">la oficina {a.codigo}</span>
                  </Button>
                  <Button
                    variant={a.activo ? 'warning' : 'secondary'}
                    tamano="compacto"
                    disabled={pendiente}
                    onClick={() => alCambiar(a)}
                  >
                    {a.activo ? 'Desactivar' : 'Activar'}{' '}
                    <span className="sr-only">la oficina {a.codigo}</span>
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
