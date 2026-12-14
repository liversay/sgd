import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { EdicionDeRegistro } from '@/components/edicion';
import { useAccion, useFormulario, sinFormulario } from '@/components/acciones';
import { Seccion2 } from '@/components/marco';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Campo } from '@/components/ui/campo';
import { EstadosConsulta } from '@/components/ui/estados';
import { Input } from '@/components/ui/input';
import { ResumenErrores } from '@/components/ui/resumen-errores';
import { Tabla, Td, Th, ThOrdenable, useOrden } from '@/components/ui/tabla';
import { crearTercero, editarTercero, listarTerceros } from '@/lib/administracion-api';
import { correo, maximo, requerido, valoresDe } from '@/lib/validacion';

type Tercero = Awaited<ReturnType<typeof listarTerceros>>[number];

/** Proveedores y acreedores (BR-17). */
export function SeccionTerceros({
  puedeCrear,
  puedeEditar,
}: {
  puedeCrear: boolean;
  puedeEditar: boolean;
}) {
  const cliente = useQueryClient();
  const terceros = useQuery({ queryKey: ['administracion', 'terceros'], queryFn: listarTerceros });
  const refrescar = () => cliente.invalidateQueries({ queryKey: ['administracion', 'terceros'] });
  const formulario = useFormulario();
  const [editado, setEditado] = useState<Tercero | null>(null);

  const crear = useAccion({
    fn: (t: Parameters<typeof crearTercero>[0] & { form: HTMLFormElement }) =>
      crearTercero(sinFormulario(t)),
    confirmacion: (t) => ({
      titulo: '¿Crear el tercero?',
      mensaje: `${t.razonSocial} · ${t.tipoIdentificacion} ${t.identificacion}`,
      confirmar: 'Crear tercero',
    }),
    exito: (_, t) => `Se creó el tercero ${t.razonSocial}.`,
    alExito: async (_, t) => {
      t.form.reset();
      await refrescar();
    },
  });
  const cambiar = useAccion({
    fn: (v: { id: string; razonSocial: string; activo: boolean; actualizadoEn: string }) =>
      editarTercero(v.id, { activo: v.activo }, v.actualizadoEn),
    confirmacion: (v) => ({
      titulo: v.activo ? `¿Activar a ${v.razonSocial}?` : `¿Desactivar a ${v.razonSocial}?`,
      mensaje: v.activo
        ? 'Se podrá volver a elegir al registrar.'
        : 'No se podrá elegir en registros nuevos. Los documentos existentes no cambian.',
      confirmar: v.activo ? 'Activar tercero' : 'Desactivar tercero',
      peligro: !v.activo,
    }),
    exito: (_, v) => `Se ${v.activo ? 'activó' : 'desactivó'} a ${v.razonSocial}.`,
    alExito: refrescar,
  });

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const form = evento.currentTarget;
    const v = valoresDe(form);
    const ok = formulario.revisar(
      {
        'tercero-tipo': v.tipo!,
        'tercero-identificacion': v.identificacion!,
        'tercero-razon': v.razon!,
        'tercero-correo': v.correo!,
      },
      {
        'tercero-tipo': [
          requerido('Escriba el tipo de identificación'),
          maximo(20, 'El tipo no puede pasar de 20 caracteres'),
        ],
        'tercero-identificacion': [
          requerido('Escriba la identificación'),
          maximo(40, 'La identificación no puede pasar de 40 caracteres'),
        ],
        'tercero-razon': [
          requerido('Escriba la razón social'),
          maximo(200, 'La razón social no puede pasar de 200 caracteres'),
        ],
        'tercero-correo': [correo('Escriba el correo con el formato nombre@dominio')],
      },
    );
    if (!ok) return;
    void crear.pedir({
      tipoIdentificacion: v.tipo!.trim(),
      identificacion: v.identificacion!.trim(),
      razonSocial: v.razon!.trim(),
      correo: v.correo!.trim() || undefined,
      telefono: v.telefono!.trim() || undefined,
      form,
    });
  }

  return (
    <Seccion2
      id="titulo-terceros"
      titulo="Terceros"
      descripcion="Proveedores y acreedores de los documentos de valor."
    >
      <EstadosConsulta
        consulta={terceros}
        textoVacio="Todavía no hay terceros."
        textoCarga="Cargando terceros…"
        textoError="No se pudieron cargar los terceros."
      >
        {(filas) => (
          <TablaTerceros
            alEditar={setEditado}
            filas={filas}
            puedeEditar={puedeEditar}
            pendiente={cambiar.pendiente}
            alCambiar={(t) =>
              void cambiar.pedir({
                id: t.id,
                razonSocial: t.razonSocial,
                activo: !t.activo,
                actualizadoEn: t.actualizadoEn,
              })
            }
          />
        )}
      </EstadosConsulta>
      {editado && (
        <EdicionDeRegistro
          key={editado.id}
          nombre={editado.razonSocial}
          campos={[
            { clave: 'razonSocial', etiqueta: 'Razón social', obligatorio: true, maximo: 200 },
            { clave: 'identificacion', etiqueta: 'Identificación', obligatorio: true, maximo: 40 },
            { clave: 'correo', etiqueta: 'Correo', tipo: 'correo' },
            { clave: 'telefono', etiqueta: 'Teléfono', maximo: 40 },
          ]}
          inicial={{
            razonSocial: editado.razonSocial,
            identificacion: editado.identificacion,
            correo: editado.correo ?? '',
            telefono: editado.telefono ?? '',
          }}
          guardar={(c) => editarTercero(editado.id, c, editado.actualizadoEn)}
          alGuardar={refrescar}
          alCerrar={() => setEditado(null)}
        />
      )}
      {puedeCrear && (
        <div className="tarjeta flex max-w-xl flex-col gap-4 p-6">
          <h3 className="text-xl">Nuevo tercero</h3>
          <ResumenErrores errores={formulario.errores} version={formulario.intento} />
          <form
            onSubmit={enviar}
            noValidate
            className="flex flex-col gap-4"
            aria-label="Nuevo tercero"
          >
            <Campo
              id="tercero-tipo"
              etiqueta="Tipo de identificación"
              error={formulario.errores['tercero-tipo']}
            >
              {(p) => <Input {...p} name="tipo" defaultValue="RUC" />}
            </Campo>
            <Campo
              id="tercero-identificacion"
              etiqueta="Identificación"
              error={formulario.errores['tercero-identificacion']}
            >
              {(p) => <Input {...p} name="identificacion" />}
            </Campo>
            <Campo
              id="tercero-razon"
              etiqueta="Razón social"
              error={formulario.errores['tercero-razon']}
            >
              {(p) => <Input {...p} name="razon" />}
            </Campo>
            <Campo
              id="tercero-correo"
              etiqueta="Correo del tercero"
              opcional
              error={formulario.errores['tercero-correo']}
            >
              {(p) => <Input {...p} name="correo" type="email" />}
            </Campo>
            <Campo id="tercero-telefono" etiqueta="Teléfono" opcional>
              {(p) => <Input {...p} name="telefono" maxLength={40} />}
            </Campo>
            <Button type="submit" className="self-start" disabled={crear.pendiente}>
              Crear tercero
            </Button>
          </form>
        </div>
      )}
    </Seccion2>
  );
}

function TablaTerceros({
  filas,
  puedeEditar,
  pendiente,
  alCambiar,
  alEditar,
}: {
  filas: Tercero[];
  puedeEditar: boolean;
  pendiente: boolean;
  alCambiar: (t: Tercero) => void;
  alEditar: (t: Tercero) => void;
}) {
  const {
    orden,
    alternar,
    filas: ordenadas,
  } = useOrden(filas, (t, k) => (k === 'identificacion' ? t.identificacion : t.razonSocial));
  return (
    <Tabla titulo="Terceros">
      <thead>
        <tr>
          <ThOrdenable clave="razon" orden={orden} alOrdenar={alternar}>
            Razón social
          </ThOrdenable>
          <ThOrdenable clave="identificacion" orden={orden} alOrdenar={alternar}>
            Identificación
          </ThOrdenable>
          <Th>Estado</Th>
          <Th>
            <span className="sr-only">Acciones</span>
          </Th>
        </tr>
      </thead>
      <tbody>
        {ordenadas.map((t) => (
          <tr key={t.id}>
            <Td>
              <strong>{t.razonSocial}</strong>
            </Td>
            <Td>
              {t.tipoIdentificacion} {t.identificacion}
            </Td>
            <Td>
              <Badge variant={t.activo ? 'success' : 'secondary'}>
                {t.activo ? 'activo' : 'inactivo'}
              </Badge>
            </Td>
            <Td>
              {puedeEditar && (
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" tamano="compacto" onClick={() => alEditar(t)}>
                    Editar <span className="sr-only">a {t.razonSocial}</span>
                  </Button>
                  <Button
                    variant={t.activo ? 'warning' : 'secondary'}
                    tamano="compacto"
                    disabled={pendiente}
                    onClick={() => alCambiar(t)}
                  >
                    {t.activo ? 'Desactivar' : 'Activar'}{' '}
                    <span className="sr-only">a {t.razonSocial}</span>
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
