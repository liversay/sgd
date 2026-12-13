import { TIPOS_DATO_CAMPO, type TipoDatoCampo } from '@sgd/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  crearCampo,
  editarCampo,
  listarCampos,
  reordenarCampos,
  type Opcion,
} from '@/lib/tipos-api';

const selector =
  'border-input h-9 rounded-md border bg-transparent px-2 text-sm focus-visible:ring-ring/50 focus-visible:ring-[3px] outline-none';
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
  puedeCrear,
  puedeEditar,
}: {
  tipoId: string;
  puedeCrear: boolean;
  puedeEditar: boolean;
}) {
  const cliente = useQueryClient();
  const clave = ['tipos', tipoId, 'campos'];
  const campos = useQuery({ queryKey: clave, queryFn: () => listarCampos(tipoId) });
  const [error, setError] = useState('');
  const [tipoDato, setTipoDato] = useState<TipoDatoCampo>('texto');
  const refrescar = () => cliente.invalidateQueries({ queryKey: clave });

  const crear = useMutation({
    mutationFn: (c: Parameters<typeof crearCampo>[1]) => crearCampo(tipoId, c),
    onSuccess: async () => {
      setError('');
      await refrescar();
    },
    onError: (e) => setError(e.message),
  });
  const cambiar = useMutation({
    mutationFn: ({ id, ...cambios }: { id: string; activo?: boolean; obligatorio?: boolean }) =>
      editarCampo(tipoId, id, cambios),
    onSuccess: async () => {
      setError('');
      await refrescar();
    },
    onError: (e) => setError(e.message),
  });
  const reordenar = useMutation({
    mutationFn: (orden: string[]) => reordenarCampos(tipoId, orden),
    onSuccess: async () => {
      setError('');
      await refrescar();
    },
    onError: (e) => setError(e.message),
  });

  function mover(indice: number, delta: -1 | 1) {
    const ids = (campos.data ?? []).map((c) => c.id);
    const otro = indice + delta;
    if (otro < 0 || otro >= ids.length) return;
    [ids[indice], ids[otro]] = [ids[otro]!, ids[indice]!];
    reordenar.mutate(ids);
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const d = new FormData(formulario);
    crear.mutate(
      {
        clave: String(d.get('clave')),
        etiqueta: String(d.get('etiqueta')),
        tipoDato,
        obligatorio: d.get('obligatorio') === 'on',
        ...(esLista(tipoDato) && { opciones: opcionesDe(String(d.get('opciones'))) }),
        ...(String(d.get('ayuda')) && { ayuda: String(d.get('ayuda')) }),
      },
      { onSuccess: () => formulario.reset() },
    );
  }

  return (
    <section aria-labelledby="titulo-campos" className="flex flex-col gap-3">
      <h4 id="titulo-campos" className="font-medium">
        Campos adicionales
      </h4>
      {campos.isPending && <p role="status">Cargando campos…</p>}
      {campos.isError && (
        <p role="alert" className="text-destructive">
          No se pudieron cargar los campos.
        </p>
      )}
      {campos.data && (
        <Card>
          <CardContent>
            {campos.data.length === 0 && (
              <p className="text-muted-foreground text-sm">
                Este tipo no tiene campos adicionales.
              </p>
            )}
            <ol className="flex flex-col gap-2">
              {campos.data.map((c, i) => (
                <li key={c.id} className="flex items-center justify-between gap-3">
                  <span>
                    <strong>{c.etiqueta}</strong> · <code>{c.clave}</code> · {c.tipoDato}{' '}
                    {c.obligatorio && <Badge variant="secondary">obligatorio</Badge>}{' '}
                    {!c.activo && <Badge variant="secondary">inactivo</Badge>}
                  </span>
                  {puedeEditar && (
                    <span className="flex gap-2">
                      <Button
                        variant="outline"
                        disabled={reordenar.isPending || i === 0}
                        onClick={() => mover(i, -1)}
                      >
                        Subir <span className="sr-only">el campo {c.clave}</span>
                      </Button>
                      <Button
                        variant="outline"
                        disabled={reordenar.isPending || i === campos.data.length - 1}
                        onClick={() => mover(i, 1)}
                      >
                        Bajar <span className="sr-only">el campo {c.clave}</span>
                      </Button>
                      <Button
                        variant="outline"
                        disabled={cambiar.isPending}
                        onClick={() => cambiar.mutate({ id: c.id, obligatorio: !c.obligatorio })}
                      >
                        {c.obligatorio ? 'Hacer opcional' : 'Hacer obligatorio'}{' '}
                        <span className="sr-only">el campo {c.clave}</span>
                      </Button>
                      <Button
                        variant="outline"
                        disabled={cambiar.isPending}
                        onClick={() => cambiar.mutate({ id: c.id, activo: !c.activo })}
                      >
                        {c.activo ? 'Desactivar' : 'Activar'}{' '}
                        <span className="sr-only">el campo {c.clave}</span>
                      </Button>
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      {puedeCrear && (
        <form onSubmit={enviar} className="flex flex-wrap items-end gap-3" aria-label="Nuevo campo">
          <div className="flex flex-col gap-1">
            <Label htmlFor="campo-clave">Clave del campo</Label>
            <Input id="campo-clave" name="clave" required maxLength={50} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="campo-etiqueta">Etiqueta del campo</Label>
            <Input id="campo-etiqueta" name="etiqueta" required maxLength={120} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="campo-tipo-dato">Tipo de dato</Label>
            <select
              id="campo-tipo-dato"
              className={selector}
              value={tipoDato}
              onChange={(e) => setTipoDato(e.target.value as TipoDatoCampo)}
            >
              {TIPOS_DATO_CAMPO.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          {esLista(tipoDato) && (
            <div className="flex flex-col gap-1">
              <Label htmlFor="campo-opciones">Opciones (una por línea: VALOR | Etiqueta)</Label>
              <textarea
                id="campo-opciones"
                name="opciones"
                required
                rows={3}
                className="border-input rounded-md border bg-transparent px-2 py-1 text-sm"
              />
            </div>
          )}
          <div className="flex flex-col gap-1">
            <Label htmlFor="campo-ayuda">Ayuda</Label>
            <Input id="campo-ayuda" name="ayuda" maxLength={255} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="obligatorio" /> Obligatorio
          </label>
          <Button type="submit" disabled={crear.isPending}>
            Crear campo
          </Button>
        </form>
      )}
    </section>
  );
}
