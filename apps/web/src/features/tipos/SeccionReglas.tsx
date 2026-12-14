import { CAMPOS_BASE_EXTRAIBLES, type CategoriaDocumento } from '@sgd/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useAccion, useFormulario } from '@/components/acciones';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Campo } from '@/components/ui/campo';
import { EstadosConsulta } from '@/components/ui/estados';
import { Input, Select } from '@/components/ui/input';
import { ResumenErrores } from '@/components/ui/resumen-errores';
import {
  crearRegla,
  editarRegla,
  listarCampos,
  listarReglas,
  type NuevaRegla,
} from '@/lib/tipos-api';
import { maximo, requerido, valoresDe } from '@/lib/validacion';

/** Reglas para prellenar el formulario desde un PDF (BR-25): etiqueta o patrón por campo. */
export function SeccionReglas({
  tipoId,
  categoria,
  puedeCrear,
  puedeEditar,
}: {
  tipoId: string;
  categoria: CategoriaDocumento;
  puedeCrear: boolean;
  puedeEditar: boolean;
}) {
  const cliente = useQueryClient();
  const clave = ['tipos', tipoId, 'reglas'];
  const reglas = useQuery({ queryKey: clave, queryFn: () => listarReglas(tipoId) });
  const campos = useQuery({
    queryKey: ['tipos', tipoId, 'campos'],
    queryFn: () => listarCampos(tipoId),
  });
  const [metodo, setMetodo] = useState<NuevaRegla['metodo']>('ETIQUETA');
  const refrescar = () => cliente.invalidateQueries({ queryKey: clave });
  const formulario = useFormulario();

  const crear = useAccion({
    fn: (v: { regla: NuevaRegla; form: HTMLFormElement }) => crearRegla(tipoId, v.regla),
    confirmacion: ({ regla }) => ({
      titulo: '¿Crear la regla de extracción?',
      mensaje: `Para el campo «${regla.campo}».`,
      confirmar: 'Crear regla',
    }),
    exito: (_, { regla }) => `Se creó la regla de ${regla.campo}.`,
    alExito: async (_, v) => {
      v.form.reset();
      await refrescar();
    },
  });
  const cambiar = useAccion({
    fn: (v: { id: string; campo: string; activo: boolean; actualizadoEn: string }) =>
      editarRegla(tipoId, v.id, { activo: v.activo }, v.actualizadoEn),
    confirmacion: (v) => ({
      titulo: v.activo ? `¿Activar la regla de ${v.campo}?` : `¿Desactivar la regla de ${v.campo}?`,
      mensaje: v.activo
        ? 'Volverá a usarse al leer un PDF.'
        : 'Ese campo ya no se prellenará desde un PDF.',
      confirmar: v.activo ? 'Activar regla' : 'Desactivar regla',
      peligro: !v.activo,
    }),
    exito: (_, v) => `Se ${v.activo ? 'activó' : 'desactivó'} la regla de ${v.campo}.`,
    alExito: refrescar,
  });

  // Un campo con regla (activa o no) no admite otra: se edita la que existe.
  const conRegla = new Set(reglas.data?.map((r) => r.campo));
  const disponibles = [
    ...CAMPOS_BASE_EXTRAIBLES[categoria],
    ...(campos.data ?? []).filter((c) => c.activo).map((c) => c.clave),
  ].filter((c) => !conRegla.has(c));

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const form = evento.currentTarget;
    const v = valoresDe(form);
    const porEtiqueta = metodo === 'ETIQUETA';
    const id = porEtiqueta ? 'regla-etiqueta' : 'regla-patron';
    const valor = (porEtiqueta ? v.etiqueta : v.patron) ?? '';
    const ok = formulario.revisar(
      { [id]: valor },
      {
        [id]: porEtiqueta
          ? [
              requerido('Escriba la etiqueta que precede al valor'),
              maximo(120, 'La etiqueta no puede pasar de 120 caracteres'),
            ]
          : [
              requerido('Escriba el patrón'),
              maximo(500, 'El patrón no puede pasar de 500 caracteres'),
            ],
      },
    );
    if (!ok) return;
    const campo = v.campo!;
    void crear.pedir({
      regla: porEtiqueta
        ? { campo, metodo: 'ETIQUETA', etiqueta: valor }
        : { campo, metodo: 'PATRON', patron: valor },
      form,
    });
  }

  return (
    <section aria-labelledby="titulo-reglas" className="flex flex-col gap-3">
      <h4 id="titulo-reglas" className="text-xl">
        Reglas de extracción desde PDF
      </h4>
      <EstadosConsulta
        consulta={reglas}
        textoVacio="Sin reglas: al cargar un PDF de este tipo, todo el formulario queda vacío."
        textoCarga="Cargando reglas…"
        textoError="No se pudieron cargar las reglas."
      >
        {(filas) => (
          <ul className="flex flex-col">
            {filas.map((r) => (
              <li
                key={r.id}
                className="border-border flex flex-wrap items-center justify-between gap-3 border-b py-3"
              >
                <span>
                  <strong>{r.campo}</strong> ·{' '}
                  {r.metodo === 'ETIQUETA' ? (
                    <>
                      etiqueta <code>{r.etiqueta}</code>
                    </>
                  ) : (
                    <>
                      patrón <code className="break-all">{r.patron}</code>
                    </>
                  )}{' '}
                  {!r.activo && <Badge variant="secondary">inactiva</Badge>}
                </span>
                {puedeEditar && (
                  <Button
                    variant={r.activo ? 'warning' : 'secondary'}
                    tamano="compacto"
                    disabled={cambiar.pendiente}
                    onClick={() =>
                      void cambiar.pedir({
                        id: r.id,
                        campo: r.campo,
                        activo: !r.activo,
                        actualizadoEn: r.actualizadoEn,
                      })
                    }
                  >
                    {r.activo ? 'Desactivar' : 'Activar'}{' '}
                    <span className="sr-only">la regla de {r.campo}</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </EstadosConsulta>
      {puedeCrear && disponibles.length > 0 && (
        <div className="tarjeta flex max-w-xl flex-col gap-4 p-6">
          <ResumenErrores errores={formulario.errores} version={formulario.intento} />
          <form
            onSubmit={enviar}
            noValidate
            className="flex flex-col gap-4"
            aria-label="Nueva regla de extracción"
          >
            <Campo id="regla-campo" etiqueta="Campo de la regla">
              {(p) => (
                <Select {...p} name="campo">
                  {disponibles.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              )}
            </Campo>
            <Campo id="regla-metodo" etiqueta="Método de la regla">
              {(p) => (
                <Select
                  {...p}
                  value={metodo}
                  onChange={(e) => setMetodo(e.target.value as NuevaRegla['metodo'])}
                >
                  <option value="ETIQUETA">Etiqueta</option>
                  <option value="PATRON">Patrón</option>
                </Select>
              )}
            </Campo>
            {metodo === 'ETIQUETA' ? (
              <Campo
                id="regla-etiqueta"
                etiqueta="Etiqueta que precede al valor"
                ayuda="Por ejemplo «Asunto:»."
                error={formulario.errores['regla-etiqueta']}
              >
                {(p) => <Input {...p} name="etiqueta" />}
              </Campo>
            ) : (
              <Campo
                id="regla-patron"
                etiqueta="Patrón con un grupo de captura"
                ayuda="Expresión regular con un grupo entre paréntesis."
                error={formulario.errores['regla-patron']}
              >
                {(p) => <Input {...p} name="patron" />}
              </Campo>
            )}
            <Button type="submit" className="self-start" disabled={crear.pendiente}>
              Crear regla
            </Button>
          </form>
        </div>
      )}
    </section>
  );
}
