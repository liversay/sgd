import { EdicionDeRegistro } from '@/components/edicion';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useAccion, useFormulario } from '@/components/acciones';
import { Seccion2 } from '@/components/marco';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Campo } from '@/components/ui/campo';
import { EstadosConsulta } from '@/components/ui/estados';
import { Input } from '@/components/ui/input';
import { ResumenErrores } from '@/components/ui/resumen-errores';
import { Tabla, Td, Th } from '@/components/ui/tabla';
import {
  crearFeriado,
  editarFeriado,
  listarFeriados,
  type Feriado,
} from '@/lib/administracion-api';
import { fechaIso, maximo, requerido, valoresDe } from '@/lib/validacion';

/** Días feriados (BR-46): se desactivan, nunca se borran (BR-50). */
export function SeccionFeriados({
  puedeCrear,
  puedeEditar,
}: {
  puedeCrear: boolean;
  puedeEditar: boolean;
}) {
  const cliente = useQueryClient();
  const [editado, setEditado] = useState<Feriado | null>(null);
  const feriados = useQuery({ queryKey: ['administracion', 'feriados'], queryFn: listarFeriados });
  const refrescar = () => cliente.invalidateQueries({ queryKey: ['administracion', 'feriados'] });
  const formulario = useFormulario();

  const crear = useAccion({
    fn: (v: { fecha: string; descripcion: string; form: HTMLFormElement }) =>
      crearFeriado({ fecha: v.fecha, descripcion: v.descripcion }),
    confirmacion: (v) => ({
      titulo: '¿Crear el feriado?',
      mensaje: `${v.fecha} · ${v.descripcion}. Los plazos en curso se vuelven a calcular.`,
      confirmar: 'Crear feriado',
    }),
    exito: (_, v) => `Se creó el feriado del ${v.fecha}.`,
    alExito: async (_, v) => {
      v.form.reset();
      await refrescar();
    },
  });
  const cambiar = useAccion({
    fn: (v: { id: string; fecha: string; activo: boolean; actualizadoEn: string }) =>
      editarFeriado(v.id, { activo: v.activo }, v.actualizadoEn),
    confirmacion: (v) => ({
      titulo: v.activo ? `¿Activar el feriado ${v.fecha}?` : `¿Desactivar el feriado ${v.fecha}?`,
      mensaje: 'Los plazos en curso se vuelven a calcular. No se borra nada.',
      confirmar: v.activo ? 'Activar feriado' : 'Desactivar feriado',
      peligro: !v.activo,
    }),
    exito: (_, v) => `Se ${v.activo ? 'activó' : 'desactivó'} el feriado del ${v.fecha}.`,
    alExito: refrescar,
  });

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const form = evento.currentTarget;
    const v = valoresDe(form);
    const ok = formulario.revisar(
      { 'feriado-fecha': v.fecha!, 'feriado-descripcion': v.descripcion! },
      {
        'feriado-fecha': [
          requerido('Elija la fecha del feriado'),
          fechaIso('Escriba una fecha válida'),
        ],
        'feriado-descripcion': [
          requerido('Escriba la descripción del feriado'),
          maximo(200, 'La descripción no puede pasar de 200 caracteres'),
        ],
      },
    );
    if (ok) void crear.pedir({ fecha: v.fecha!, descripcion: v.descripcion!.trim(), form });
  }

  return (
    <Seccion2
      id="titulo-feriados"
      titulo="Feriados"
      descripcion="No cuentan como días hábiles al calcular los plazos."
    >
      <EstadosConsulta
        consulta={feriados}
        textoVacio="Todavía no hay feriados."
        textoCarga="Cargando feriados…"
        textoError="No se pudieron cargar los feriados."
      >
        {(filas) => (
          <Tabla titulo="Feriados">
            <thead>
              <tr>
                <Th>Fecha</Th>
                <Th>Descripción</Th>
                <Th>Estado</Th>
                <Th>
                  <span className="sr-only">Acciones</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.id}>
                  <Td>
                    <strong>{f.fecha}</strong>
                  </Td>
                  <Td>{f.descripcion}</Td>
                  <Td>
                    <Badge variant={f.activo ? 'success' : 'secondary'}>
                      {f.activo ? 'activo' : 'inactivo'}
                    </Badge>
                  </Td>
                  <Td>
                    {puedeEditar && (
                      <div className="flex flex-wrap gap-2">
                        <Button variant="secondary" tamano="compacto" onClick={() => setEditado(f)}>
                          Editar <span className="sr-only">el feriado {f.fecha}</span>
                        </Button>
                        <Button
                          variant={f.activo ? 'warning' : 'secondary'}
                          tamano="compacto"
                          disabled={cambiar.pendiente}
                          onClick={() =>
                            void cambiar.pedir({
                              id: f.id,
                              fecha: f.fecha,
                              activo: !f.activo,
                              actualizadoEn: f.actualizadoEn,
                            })
                          }
                        >
                          {f.activo ? 'Desactivar' : 'Activar'}{' '}
                          <span className="sr-only">el feriado {f.fecha}</span>
                        </Button>
                      </div>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Tabla>
        )}
      </EstadosConsulta>
      {editado && (
        <EdicionDeRegistro
          key={editado.id}
          nombre={`el feriado ${editado.fecha}`}
          campos={[
            { clave: 'descripcion', etiqueta: 'Descripción', obligatorio: true, maximo: 200 },
          ]}
          inicial={{ descripcion: editado.descripcion }}
          guardar={(c) =>
            editarFeriado(editado.id, { descripcion: c.descripcion! }, editado.actualizadoEn)
          }
          alGuardar={refrescar}
          alCerrar={() => setEditado(null)}
        />
      )}
      {puedeCrear && (
        <div className="tarjeta flex max-w-xl flex-col gap-4 p-6">
          <h3 className="text-xl">Nuevo feriado</h3>
          <ResumenErrores errores={formulario.errores} version={formulario.intento} />
          <form
            onSubmit={enviar}
            noValidate
            className="flex flex-col gap-4"
            aria-label="Nuevo feriado"
          >
            <Campo
              id="feriado-fecha"
              etiqueta="Fecha del feriado"
              error={formulario.errores['feriado-fecha']}
            >
              {(p) => <Input {...p} name="fecha" type="date" />}
            </Campo>
            <Campo
              id="feriado-descripcion"
              etiqueta="Descripción del feriado"
              error={formulario.errores['feriado-descripcion']}
            >
              {(p) => <Input {...p} name="descripcion" />}
            </Campo>
            <Button type="submit" className="self-start" disabled={crear.pendiente}>
              Crear feriado
            </Button>
          </form>
        </div>
      )}
    </Seccion2>
  );
}
