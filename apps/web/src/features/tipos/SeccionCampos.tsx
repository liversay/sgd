import { TIPOS_DATO_CAMPO, type TipoDatoCampo } from '@sgd/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useAccion, useFormulario, sinFormulario } from '@/components/acciones';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Campo, Casilla } from '@/components/ui/campo';
import { EstadosConsulta } from '@/components/ui/estados';
import { Input, Select, Textarea } from '@/components/ui/input';
import { ResumenErrores } from '@/components/ui/resumen-errores';
import {
  crearCampo,
  editarCampo,
  listarCampos,
  reordenarCampos,
  type Opcion,
} from '@/lib/tipos-api';
import { maximo, patron, requerido, valoresDe } from '@/lib/validacion';

const esLista = (t: TipoDatoCampo) => t === 'lista' || t === 'lista_multiple';

/** Una opción por línea: `VALOR | Etiqueta` (o solo el valor, que sirve de etiqueta). */
function opcionesDe(texto: string): Opcion[] {
  return texto
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [valor = '', ...resto] = l.split('|');
      return { valor: valor.trim(), etiqueta: (resto.join('|') || valor).trim() };
    });
}

/** Campos adicionales de un tipo: nunca se eliminan, solo se desactivan (BR-18 a BR-22). */
export function SeccionCampos({
  tipoId,
  versionTipo,
  puedeCrear,
  puedeEditar,
}: {
  tipoId: string;
  /** `actualizadoEn` del tipo: el orden de los campos es parte del tipo (docs/05 §1). */
  versionTipo: string;
  puedeCrear: boolean;
  puedeEditar: boolean;
}) {
  const cliente = useQueryClient();
  const clave = ['tipos', tipoId, 'campos'];
  const campos = useQuery({ queryKey: clave, queryFn: () => listarCampos(tipoId) });
  const [tipoDato, setTipoDato] = useState<TipoDatoCampo>('texto');
  const refrescar = () => cliente.invalidateQueries({ queryKey: clave });
  const formulario = useFormulario();

  const crear = useAccion({
    fn: (c: Parameters<typeof crearCampo>[1] & { form: HTMLFormElement }) =>
      crearCampo(tipoId, sinFormulario(c)),
    confirmacion: (c) => ({
      titulo: '¿Crear el campo?',
      mensaje: `«${c.etiqueta}» (${c.clave}), de tipo ${c.tipoDato}${c.obligatorio ? ', obligatorio' : ''}. Un campo no se puede eliminar, solo desactivar.`,
      confirmar: 'Crear campo',
    }),
    exito: (_, c) => `Se creó el campo ${c.clave}.`,
    alExito: async (_, c) => {
      c.form.reset();
      await refrescar();
    },
  });
  const cambiar = useAccion({
    fn: (v: {
      id: string;
      clave: string;
      actualizadoEn: string;
      activo?: boolean;
      obligatorio?: boolean;
    }) =>
      editarCampo(
        tipoId,
        v.id,
        {
          ...(v.activo !== undefined && { activo: v.activo }),
          ...(v.obligatorio !== undefined && { obligatorio: v.obligatorio }),
        },
        v.actualizadoEn,
      ),
    confirmacion: (v) => {
      const accion =
        v.activo === undefined
          ? v.obligatorio
            ? 'Hacer obligatorio'
            : 'Hacer opcional'
          : v.activo
            ? 'Activar'
            : 'Desactivar';
      return {
        titulo: `¿${accion} el campo ${v.clave}?`,
        mensaje: 'Afecta a los registros nuevos. Los documentos existentes conservan sus datos.',
        confirmar: `${accion} el campo`,
        peligro: v.activo === false,
      };
    },
    exito: (_, v) => `Se actualizó el campo ${v.clave}.`,
    alExito: refrescar,
  });
  const reordenar = useAccion({
    fn: (v: { orden: string[]; clave: string; sentido: string }) =>
      reordenarCampos(tipoId, v.orden, versionTipo),
    confirmacion: (v) => ({
      titulo: `¿${v.sentido} el campo ${v.clave}?`,
      mensaje: 'Cambia el orden en que aparece en el formulario de registro.',
      confirmar: `${v.sentido} el campo`,
    }),
    exito: (_, v) => `Se cambió el orden del campo ${v.clave}.`,
    // El orden sube la versión del tipo: se recargan el tipo y sus campos.
    alExito: () => cliente.invalidateQueries({ queryKey: ['tipos'] }),
  });

  function mover(indice: number, delta: -1 | 1) {
    const lista = campos.data ?? [];
    const ids = lista.map((c) => c.id);
    const otro = indice + delta;
    if (otro < 0 || otro >= ids.length) return;
    [ids[indice], ids[otro]] = [ids[otro]!, ids[indice]!];
    void reordenar.pedir({
      orden: ids,
      clave: lista[indice]!.clave,
      sentido: delta < 0 ? 'Subir' : 'Bajar',
    });
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const form = evento.currentTarget;
    const v = valoresDe(form);
    const ok = formulario.revisar(
      {
        'campo-clave': v.clave!,
        'campo-etiqueta': v.etiqueta!,
        ...(esLista(tipoDato) && { 'campo-opciones': v.opciones ?? '' }),
      },
      {
        'campo-clave': [
          requerido('Escriba la clave del campo'),
          maximo(50, 'La clave no puede pasar de 50 caracteres'),
          patron(
            /^[A-Za-z][A-Za-z0-9_]*$/,
            'La clave empieza con letra y solo lleva letras, números y guion bajo',
          ),
        ],
        'campo-etiqueta': [
          requerido('Escriba la etiqueta del campo'),
          maximo(120, 'La etiqueta no puede pasar de 120 caracteres'),
        ],
        ...(esLista(tipoDato) && { 'campo-opciones': [requerido('Escriba al menos una opción')] }),
      },
    );
    if (!ok) return;
    void crear.pedir({
      clave: v.clave!.trim(),
      etiqueta: v.etiqueta!.trim(),
      tipoDato,
      obligatorio: v.obligatorio === 'on',
      ...(esLista(tipoDato) && { opciones: opcionesDe(v.opciones!) }),
      ...(v.ayuda && { ayuda: v.ayuda }),
      form,
    });
  }

  return (
    <section aria-labelledby="titulo-campos" className="flex flex-col gap-3">
      <h4 id="titulo-campos" className="text-xl">
        Campos adicionales
      </h4>
      <EstadosConsulta
        consulta={campos}
        textoVacio="Este tipo no tiene campos adicionales."
        textoCarga="Cargando campos…"
        textoError="No se pudieron cargar los campos."
      >
        {(filas) => (
          <ol className="flex flex-col">
            {filas.map((c, i) => (
              <li
                key={c.id}
                className="border-border flex flex-wrap items-center justify-between gap-3 border-b py-3"
              >
                <span>
                  <strong>{c.etiqueta}</strong> · <code>{c.clave}</code> · {c.tipoDato}{' '}
                  {c.obligatorio && <Badge variant="default">obligatorio</Badge>}{' '}
                  {!c.activo && <Badge variant="secondary">inactivo</Badge>}
                </span>
                {puedeEditar && (
                  <span className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      tamano="compacto"
                      disabled={reordenar.pendiente || i === 0}
                      onClick={() => mover(i, -1)}
                    >
                      Subir <span className="sr-only">el campo {c.clave}</span>
                    </Button>
                    <Button
                      variant="secondary"
                      tamano="compacto"
                      disabled={reordenar.pendiente || i === filas.length - 1}
                      onClick={() => mover(i, 1)}
                    >
                      Bajar <span className="sr-only">el campo {c.clave}</span>
                    </Button>
                    <Button
                      variant="secondary"
                      tamano="compacto"
                      disabled={cambiar.pendiente}
                      onClick={() =>
                        void cambiar.pedir({
                          id: c.id,
                          clave: c.clave,
                          obligatorio: !c.obligatorio,
                          actualizadoEn: c.actualizadoEn,
                        })
                      }
                    >
                      {c.obligatorio ? 'Hacer opcional' : 'Hacer obligatorio'}{' '}
                      <span className="sr-only">el campo {c.clave}</span>
                    </Button>
                    <Button
                      variant={c.activo ? 'warning' : 'secondary'}
                      tamano="compacto"
                      disabled={cambiar.pendiente}
                      onClick={() =>
                        void cambiar.pedir({
                          id: c.id,
                          clave: c.clave,
                          activo: !c.activo,
                          actualizadoEn: c.actualizadoEn,
                        })
                      }
                    >
                      {c.activo ? 'Desactivar' : 'Activar'}{' '}
                      <span className="sr-only">el campo {c.clave}</span>
                    </Button>
                  </span>
                )}
              </li>
            ))}
          </ol>
        )}
      </EstadosConsulta>
      {puedeCrear && (
        <div className="tarjeta flex max-w-xl flex-col gap-4 p-6">
          <ResumenErrores errores={formulario.errores} version={formulario.intento} />
          <form
            onSubmit={enviar}
            noValidate
            className="flex flex-col gap-4"
            aria-label="Nuevo campo"
          >
            <Campo
              id="campo-clave"
              etiqueta="Clave del campo"
              ayuda="Identificador interno, por ejemplo numero_externo."
              error={formulario.errores['campo-clave']}
            >
              {(p) => <Input {...p} name="clave" />}
            </Campo>
            <Campo
              id="campo-etiqueta"
              etiqueta="Etiqueta del campo"
              ayuda="Lo que verá la persona al registrar."
              error={formulario.errores['campo-etiqueta']}
            >
              {(p) => <Input {...p} name="etiqueta" />}
            </Campo>
            <Campo id="campo-tipo-dato" etiqueta="Tipo de dato">
              {(p) => (
                <Select
                  {...p}
                  value={tipoDato}
                  onChange={(e) => setTipoDato(e.target.value as TipoDatoCampo)}
                >
                  {TIPOS_DATO_CAMPO.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </Select>
              )}
            </Campo>
            {esLista(tipoDato) && (
              <Campo
                id="campo-opciones"
                etiqueta="Opciones (una por línea: VALOR | Etiqueta)"
                error={formulario.errores['campo-opciones']}
              >
                {(p) => <Textarea {...p} name="opciones" rows={3} />}
              </Campo>
            )}
            <Campo id="campo-ayuda" etiqueta="Ayuda" opcional>
              {(p) => <Input {...p} name="ayuda" maxLength={255} />}
            </Campo>
            <Casilla name="obligatorio" etiqueta="Obligatorio" />
            <Button type="submit" className="self-start" disabled={crear.pendiente}>
              Crear campo
            </Button>
          </form>
        </div>
      )}
    </section>
  );
}
