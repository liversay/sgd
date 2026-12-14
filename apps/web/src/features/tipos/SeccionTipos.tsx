import { EdicionDeRegistro } from '@/components/edicion';
import { CATEGORIAS, CLASES_VALOR, type CategoriaDocumento, type ClaseValor } from '@sgd/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useAccion, useFormulario, sinFormulario } from '@/components/acciones';
import { Seccion2 } from '@/components/marco';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Campo, Casilla } from '@/components/ui/campo';
import { EstadoVacio } from '@/components/ui/estados';
import { Input, Select } from '@/components/ui/input';
import { ResumenErrores } from '@/components/ui/resumen-errores';
import { Tabla, Td, Th } from '@/components/ui/tabla';
import { crearTipo, editarTipo, type TipoDocumento } from '@/lib/tipos-api';
import { maximo, requerido, valoresDe } from '@/lib/validacion';

const CATEGORIA: Record<CategoriaDocumento, string> = {
  ADMINISTRATIVO: 'Administrativos',
  VALOR: 'De valor',
};

/** Lista y alta de tipos de documento (BR-10, BR-11, BR-24). */
export function SeccionTipos({
  tipos,
  elegidoId,
  alElegir,
  puedeCrear,
  puedeEditar,
}: {
  tipos: TipoDocumento[];
  elegidoId: string;
  alElegir: (id: string) => void;
  puedeCrear: (categoria: CategoriaDocumento) => boolean;
  puedeEditar: boolean;
}) {
  const cliente = useQueryClient();
  const [editado, setEditado] = useState<TipoDocumento | null>(null);
  const [categoria, setCategoria] = useState<CategoriaDocumento>('ADMINISTRATIVO');
  const formulario = useFormulario();
  const refrescar = () => cliente.invalidateQueries({ queryKey: ['tipos'] });

  const crear = useAccion({
    fn: (t: Parameters<typeof crearTipo>[0] & { form: HTMLFormElement }) =>
      crearTipo(sinFormulario(t)),
    confirmacion: (t) => ({
      titulo: '¿Crear el tipo de documento?',
      mensaje: `${t.codigo} · ${t.nombre} (${CATEGORIA[t.categoria]}).`,
      confirmar: 'Crear tipo',
    }),
    exito: (_, t) => `Se creó el tipo ${t.codigo}.`,
    alExito: async (tipo, v) => {
      v.form.reset();
      await refrescar();
      alElegir(tipo.id);
    },
  });
  const cambiar = useAccion({
    fn: (v: { id: string; codigo: string; activo: boolean; actualizadoEn: string }) =>
      editarTipo(v.id, { activo: v.activo }, v.actualizadoEn),
    confirmacion: (v) => ({
      titulo: v.activo ? `¿Activar el tipo ${v.codigo}?` : `¿Desactivar el tipo ${v.codigo}?`,
      mensaje: v.activo
        ? 'Se podrá volver a registrar documentos de este tipo.'
        : 'No se podrán registrar documentos nuevos de este tipo. Los existentes no cambian.',
      confirmar: v.activo ? 'Activar tipo' : 'Desactivar tipo',
      peligro: !v.activo,
    }),
    exito: (_, v) => `Se ${v.activo ? 'activó' : 'desactivó'} el tipo ${v.codigo}.`,
    alExito: refrescar,
  });

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const form = evento.currentTarget;
    const v = valoresDe(form);
    const ok = formulario.revisar(
      { 'tipo-codigo': v.codigo!, 'tipo-nombre': v.nombre! },
      {
        'tipo-codigo': [
          requerido('Escriba el código del tipo'),
          maximo(20, 'El código no puede pasar de 20 caracteres'),
        ],
        'tipo-nombre': [
          requerido('Escriba el nombre del tipo'),
          maximo(120, 'El nombre no puede pasar de 120 caracteres'),
        ],
      },
    );
    if (!ok) return;
    void crear.pedir({
      categoria,
      codigo: v.codigo!.trim(),
      nombre: v.nombre!.trim(),
      confidencialPorDefecto: v.confidencial === 'on',
      ...(categoria === 'VALOR' && { claseValor: v.clase as ClaseValor }),
      form,
    });
  }

  const creables = CATEGORIAS.filter(puedeCrear);

  return (
    <Seccion2 id="titulo-tipos" titulo="Tipos de documento">
      {CATEGORIAS.map((c) => {
        const delGrupo = tipos.filter((t) => t.categoria === c);
        if (!delGrupo.length) return null;
        return (
          <div key={c} className="flex flex-col gap-2">
            <h3 className="text-xl">{CATEGORIA[c]}</h3>
            <Tabla titulo={`Tipos ${CATEGORIA[c].toLowerCase()}`}>
              <thead>
                <tr>
                  <Th>Código</Th>
                  <Th>Nombre</Th>
                  <Th>Marcas</Th>
                  <Th>
                    <span className="sr-only">Acciones</span>
                  </Th>
                </tr>
              </thead>
              <tbody>
                {delGrupo.map((t) => (
                  <tr key={t.id}>
                    <Td>
                      <strong>{t.codigo}</strong>
                    </Td>
                    <Td>{t.nombre}</Td>
                    <Td>
                      <div className="flex flex-wrap gap-1">
                        {t.claseValor && <Badge variant="secondary">{t.claseValor}</Badge>}
                        {t.confidencialPorDefecto && <Badge variant="warning">confidencial</Badge>}
                        <Badge variant={t.activo ? 'success' : 'secondary'}>
                          {t.activo ? 'activo' : 'inactivo'}
                        </Badge>
                      </div>
                    </Td>
                    <Td>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant={t.id === elegidoId ? 'primary' : 'secondary'}
                          tamano="compacto"
                          aria-pressed={t.id === elegidoId}
                          onClick={() => alElegir(t.id)}
                        >
                          Ver <span className="sr-only">{t.codigo}</span>
                        </Button>
                        {puedeEditar && (
                          <div className="flex flex-wrap gap-2">
                            <Button
                              variant="secondary"
                              tamano="compacto"
                              onClick={() => setEditado(t)}
                            >
                              Editar <span className="sr-only">el tipo {t.codigo}</span>
                            </Button>
                            <Button
                              variant={t.activo ? 'warning' : 'secondary'}
                              tamano="compacto"
                              disabled={cambiar.pendiente}
                              onClick={() =>
                                void cambiar.pedir({
                                  id: t.id,
                                  codigo: t.codigo,
                                  activo: !t.activo,
                                  actualizadoEn: t.actualizadoEn,
                                })
                              }
                            >
                              {t.activo ? 'Desactivar' : 'Activar'}{' '}
                              <span className="sr-only">el tipo {t.codigo}</span>
                            </Button>
                          </div>
                        )}
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Tabla>
          </div>
        );
      })}
      {tipos.length === 0 && <EstadoVacio texto="Todavía no hay tipos de documento." />}
      {editado && (
        <EdicionDeRegistro
          key={editado.id}
          nombre={`el tipo ${editado.codigo}`}
          campos={[{ clave: 'nombre', etiqueta: 'Nombre', obligatorio: true, maximo: 120 }]}
          inicial={{ nombre: editado.nombre }}
          guardar={(c) => editarTipo(editado.id, { nombre: c.nombre! }, editado.actualizadoEn)}
          alGuardar={refrescar}
          alCerrar={() => setEditado(null)}
        />
      )}
      {creables.length > 0 && (
        <div className="tarjeta flex max-w-xl flex-col gap-4 p-6">
          <h3 className="text-xl">Nuevo tipo</h3>
          <ResumenErrores errores={formulario.errores} version={formulario.intento} />
          <form
            onSubmit={enviar}
            noValidate
            className="flex flex-col gap-4"
            aria-label="Nuevo tipo"
          >
            <Campo id="tipo-categoria" etiqueta="Categoría">
              {(p) => (
                <Select
                  {...p}
                  value={categoria}
                  onChange={(e) => setCategoria(e.target.value as CategoriaDocumento)}
                >
                  {creables.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORIA[c]}
                    </option>
                  ))}
                </Select>
              )}
            </Campo>
            <Campo
              id="tipo-codigo"
              etiqueta="Código del tipo"
              ayuda="Corto y sin espacios, por ejemplo MEMO."
              error={formulario.errores['tipo-codigo']}
            >
              {(p) => <Input {...p} name="codigo" />}
            </Campo>
            <Campo
              id="tipo-nombre"
              etiqueta="Nombre del tipo"
              error={formulario.errores['tipo-nombre']}
            >
              {(p) => <Input {...p} name="nombre" />}
            </Campo>
            {categoria === 'VALOR' && (
              <Campo id="tipo-clase" etiqueta="Clase de valor">
                {(p) => (
                  <Select {...p} name="clase">
                    {CLASES_VALOR.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </Select>
                )}
              </Campo>
            )}
            <Casilla name="confidencial" etiqueta="Confidencial por defecto" />
            <Button type="submit" className="self-start" disabled={crear.pendiente}>
              Crear tipo
            </Button>
          </form>
        </div>
      )}
    </Seccion2>
  );
}
