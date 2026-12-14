import { EdicionDeRegistro } from '@/components/edicion';
import { TIPOS_MOTIVO } from '@sgd/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useAccion, useFormulario, sinFormulario } from '@/components/acciones';
import { Seccion2 } from '@/components/marco';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Campo } from '@/components/ui/campo';
import { EstadosConsulta } from '@/components/ui/estados';
import { Input, Select } from '@/components/ui/input';
import { ResumenErrores } from '@/components/ui/resumen-errores';
import { Tabla, Td, Th } from '@/components/ui/tabla';
import { crearMotivo, editarMotivo, listarMotivos, type Motivo } from '@/lib/administracion-api';
import { maximo, requerido, valoresDe } from '@/lib/validacion';

const ETIQUETA: Record<Motivo['tipo'], string> = {
  RECHAZO: 'Rechazo',
  DEVOLUCION: 'Devolución',
  ANULACION: 'Anulación',
};

/** Motivos de rechazo, devolución y anulación (BR-34, BR-35, BR-51). */
export function SeccionMotivos({
  puedeCrear,
  puedeEditar,
}: {
  puedeCrear: boolean;
  puedeEditar: boolean;
}) {
  const cliente = useQueryClient();
  const [editado, setEditado] = useState<Motivo | null>(null);
  const motivos = useQuery({ queryKey: ['administracion', 'motivos'], queryFn: listarMotivos });
  const refrescar = () => cliente.invalidateQueries({ queryKey: ['administracion', 'motivos'] });
  const formulario = useFormulario();

  const crear = useAccion({
    fn: (m: { tipo: Motivo['tipo']; codigo: string; descripcion: string; form: HTMLFormElement }) =>
      crearMotivo(sinFormulario(m)),
    confirmacion: (v) => ({
      titulo: '¿Crear el motivo?',
      mensaje: `${ETIQUETA[v.tipo]} · ${v.codigo}: ${v.descripcion}`,
      confirmar: 'Crear motivo',
    }),
    exito: (_, v) => `Se creó el motivo ${v.codigo}.`,
    alExito: async (_, v) => {
      v.form.reset();
      await refrescar();
    },
  });
  const cambiar = useAccion({
    fn: (v: { id: string; codigo: string; activo: boolean; actualizadoEn: string }) =>
      editarMotivo(v.id, { activo: v.activo }, v.actualizadoEn),
    confirmacion: (v) => ({
      titulo: v.activo ? `¿Activar el motivo ${v.codigo}?` : `¿Desactivar el motivo ${v.codigo}?`,
      mensaje: v.activo
        ? 'Se podrá volver a elegir al rechazar, devolver o anular.'
        : 'Dejará de ofrecerse. Los documentos que ya lo usan no cambian.',
      confirmar: v.activo ? 'Activar motivo' : 'Desactivar motivo',
      peligro: !v.activo,
    }),
    exito: (_, v) => `Se ${v.activo ? 'activó' : 'desactivó'} el motivo ${v.codigo}.`,
    alExito: refrescar,
  });

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const form = evento.currentTarget;
    const v = valoresDe(form);
    const ok = formulario.revisar(
      { 'motivo-codigo': v.codigo!, 'motivo-descripcion': v.descripcion! },
      {
        'motivo-codigo': [
          requerido('Escriba el código del motivo'),
          maximo(40, 'El código no puede pasar de 40 caracteres'),
        ],
        'motivo-descripcion': [
          requerido('Escriba la descripción del motivo'),
          maximo(200, 'La descripción no puede pasar de 200 caracteres'),
        ],
      },
    );
    if (ok) {
      void crear.pedir({
        tipo: v.tipo as Motivo['tipo'],
        codigo: v.codigo!.trim(),
        descripcion: v.descripcion!.trim(),
        form,
      });
    }
  }

  return (
    <Seccion2
      id="titulo-motivos"
      titulo="Motivos"
      descripcion="Los que se eligen al rechazar, devolver o anular un documento."
    >
      <EstadosConsulta
        consulta={motivos}
        textoVacio="Todavía no hay motivos."
        textoCarga="Cargando motivos…"
        textoError="No se pudieron cargar los motivos."
      >
        {(filas) => (
          <Tabla titulo="Motivos">
            <thead>
              <tr>
                <Th>Tipo</Th>
                <Th>Código</Th>
                <Th>Descripción</Th>
                <Th>Estado</Th>
                <Th>
                  <span className="sr-only">Acciones</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {filas.map((m) => (
                <tr key={m.id}>
                  <Td>{ETIQUETA[m.tipo]}</Td>
                  <Td>
                    <strong>{m.codigo}</strong>
                  </Td>
                  <Td>{m.descripcion}</Td>
                  <Td>
                    <Badge variant={m.activo ? 'success' : 'secondary'}>
                      {m.activo ? 'activo' : 'inactivo'}
                    </Badge>
                  </Td>
                  <Td>
                    {puedeEditar && (
                      <div className="flex flex-wrap gap-2">
                        <Button variant="secondary" tamano="compacto" onClick={() => setEditado(m)}>
                          Editar <span className="sr-only">el motivo {m.codigo}</span>
                        </Button>
                        <Button
                          variant={m.activo ? 'warning' : 'secondary'}
                          tamano="compacto"
                          disabled={cambiar.pendiente}
                          onClick={() =>
                            void cambiar.pedir({
                              id: m.id,
                              codigo: m.codigo,
                              activo: !m.activo,
                              actualizadoEn: m.actualizadoEn,
                            })
                          }
                        >
                          {m.activo ? 'Desactivar' : 'Activar'}{' '}
                          <span className="sr-only">el motivo {m.codigo}</span>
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
          nombre={`el motivo ${editado.codigo}`}
          campos={[
            { clave: 'descripcion', etiqueta: 'Descripción', obligatorio: true, maximo: 200 },
          ]}
          inicial={{ descripcion: editado.descripcion }}
          guardar={(c) =>
            editarMotivo(editado.id, { descripcion: c.descripcion! }, editado.actualizadoEn)
          }
          alGuardar={refrescar}
          alCerrar={() => setEditado(null)}
        />
      )}
      {puedeCrear && (
        <div className="tarjeta flex max-w-xl flex-col gap-4 p-6">
          <h3 className="text-xl">Nuevo motivo</h3>
          <ResumenErrores errores={formulario.errores} version={formulario.intento} />
          <form
            onSubmit={enviar}
            noValidate
            className="flex flex-col gap-4"
            aria-label="Nuevo motivo"
          >
            <Campo id="motivo-tipo" etiqueta="Tipo de motivo">
              {(p) => (
                <Select {...p} name="tipo">
                  {TIPOS_MOTIVO.map((t) => (
                    <option key={t} value={t}>
                      {ETIQUETA[t]}
                    </option>
                  ))}
                </Select>
              )}
            </Campo>
            <Campo
              id="motivo-codigo"
              etiqueta="Código del motivo"
              ayuda="Corto y sin espacios, por ejemplo DUPLICADO."
              error={formulario.errores['motivo-codigo']}
            >
              {(p) => <Input {...p} name="codigo" />}
            </Campo>
            <Campo
              id="motivo-descripcion"
              etiqueta="Descripción del motivo"
              error={formulario.errores['motivo-descripcion']}
            >
              {(p) => <Input {...p} name="descripcion" />}
            </Campo>
            <Button type="submit" className="self-start" disabled={crear.pendiente}>
              Crear motivo
            </Button>
          </form>
        </div>
      )}
    </Seccion2>
  );
}
