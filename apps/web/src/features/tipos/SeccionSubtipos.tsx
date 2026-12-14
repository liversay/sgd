import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { useAccion, useFormulario, sinFormulario } from '@/components/acciones';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Campo } from '@/components/ui/campo';
import { EstadosConsulta } from '@/components/ui/estados';
import { Input } from '@/components/ui/input';
import { ResumenErrores } from '@/components/ui/resumen-errores';
import { Tabla, Td, Th } from '@/components/ui/tabla';
import { crearSubtipo, editarSubtipo, listarSubtipos } from '@/lib/tipos-api';
import { maximo, requerido, valoresDe } from '@/lib/validacion';

/** Subtipos de un tipo de valor (BR-15, BR-23). */
export function SeccionSubtipos({
  tipoId,
  puedeCrear,
  puedeEditar,
}: {
  tipoId: string;
  puedeCrear: boolean;
  puedeEditar: boolean;
}) {
  const cliente = useQueryClient();
  const clave = ['tipos', tipoId, 'subtipos'];
  const subtipos = useQuery({ queryKey: clave, queryFn: () => listarSubtipos(tipoId) });
  const refrescar = () => cliente.invalidateQueries({ queryKey: clave });
  const formulario = useFormulario();

  const crear = useAccion({
    fn: (s: { codigo: string; nombre: string; form: HTMLFormElement }) =>
      crearSubtipo(tipoId, sinFormulario(s)),
    confirmacion: (s) => ({
      titulo: '¿Crear el subtipo?',
      mensaje: `${s.codigo} · ${s.nombre}`,
      confirmar: 'Crear subtipo',
    }),
    exito: (_, s) => `Se creó el subtipo ${s.codigo}.`,
    alExito: async (_, s) => {
      s.form.reset();
      await refrescar();
    },
  });
  const cambiar = useAccion({
    fn: (v: { id: string; codigo: string; activo: boolean; actualizadoEn: string }) =>
      editarSubtipo(tipoId, v.id, { activo: v.activo }, v.actualizadoEn),
    confirmacion: (v) => ({
      titulo: v.activo ? `¿Activar el subtipo ${v.codigo}?` : `¿Desactivar el subtipo ${v.codigo}?`,
      mensaje: v.activo
        ? 'Se podrá volver a elegir.'
        : 'No se podrá elegir en registros nuevos. No se borra nada.',
      confirmar: v.activo ? 'Activar subtipo' : 'Desactivar subtipo',
      peligro: !v.activo,
    }),
    exito: (_, v) => `Se ${v.activo ? 'activó' : 'desactivó'} el subtipo ${v.codigo}.`,
    alExito: refrescar,
  });

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const form = evento.currentTarget;
    const v = valoresDe(form);
    const ok = formulario.revisar(
      { 'subtipo-codigo': v.codigo!, 'subtipo-nombre': v.nombre! },
      {
        'subtipo-codigo': [
          requerido('Escriba el código del subtipo'),
          maximo(20, 'El código no puede pasar de 20 caracteres'),
        ],
        'subtipo-nombre': [
          requerido('Escriba el nombre del subtipo'),
          maximo(120, 'El nombre no puede pasar de 120 caracteres'),
        ],
      },
    );
    if (ok) void crear.pedir({ codigo: v.codigo!.trim(), nombre: v.nombre!.trim(), form });
  }

  return (
    <section aria-labelledby="titulo-subtipos" className="flex flex-col gap-3">
      <h4 id="titulo-subtipos" className="text-xl">
        Subtipos
      </h4>
      <EstadosConsulta
        consulta={subtipos}
        textoVacio="Este tipo todavía no tiene subtipos."
        textoCarga="Cargando subtipos…"
        textoError="No se pudieron cargar los subtipos."
      >
        {(filas) => (
          <Tabla titulo="Subtipos">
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
              {filas.map((s) => (
                <tr key={s.id}>
                  <Td>
                    <strong>{s.codigo}</strong>
                  </Td>
                  <Td>{s.nombre}</Td>
                  <Td>
                    <Badge variant={s.activo ? 'success' : 'secondary'}>
                      {s.activo ? 'activo' : 'inactivo'}
                    </Badge>
                  </Td>
                  <Td>
                    {puedeEditar && (
                      <Button
                        variant={s.activo ? 'warning' : 'secondary'}
                        tamano="compacto"
                        disabled={cambiar.pendiente}
                        onClick={() =>
                          void cambiar.pedir({
                            id: s.id,
                            codigo: s.codigo,
                            activo: !s.activo,
                            actualizadoEn: s.actualizadoEn,
                          })
                        }
                      >
                        {s.activo ? 'Desactivar' : 'Activar'}{' '}
                        <span className="sr-only">el subtipo {s.codigo}</span>
                      </Button>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Tabla>
        )}
      </EstadosConsulta>
      {puedeCrear && (
        <div className="tarjeta flex max-w-xl flex-col gap-4 p-6">
          <ResumenErrores errores={formulario.errores} version={formulario.intento} />
          <form
            onSubmit={enviar}
            noValidate
            className="flex flex-col gap-4"
            aria-label="Nuevo subtipo"
          >
            <Campo
              id="subtipo-codigo"
              etiqueta="Código del subtipo"
              error={formulario.errores['subtipo-codigo']}
            >
              {(p) => <Input {...p} name="codigo" />}
            </Campo>
            <Campo
              id="subtipo-nombre"
              etiqueta="Nombre del subtipo"
              error={formulario.errores['subtipo-nombre']}
            >
              {(p) => <Input {...p} name="nombre" />}
            </Campo>
            <Button type="submit" className="self-start" disabled={crear.pendiente}>
              Crear subtipo
            </Button>
          </form>
        </div>
      )}
    </section>
  );
}
