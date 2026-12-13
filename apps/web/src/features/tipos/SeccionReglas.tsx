import { CAMPOS_BASE_EXTRAIBLES, type CategoriaDocumento } from '@sgd/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  crearRegla,
  editarRegla,
  listarCampos,
  listarReglas,
  type NuevaRegla,
} from '@/lib/tipos-api';

const selector =
  'border-input h-9 rounded-md border bg-transparent px-2 text-sm focus-visible:ring-ring/50 focus-visible:ring-[3px] outline-none';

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
  const [error, setError] = useState('');
  const refrescar = () => cliente.invalidateQueries({ queryKey: clave });

  const crear = useMutation({
    mutationFn: (r: NuevaRegla) => crearRegla(tipoId, r),
    onSuccess: async () => {
      setError('');
      await refrescar();
    },
    onError: (e) => setError(e.message),
  });
  const cambiar = useMutation({
    mutationFn: ({ id, activo }: { id: string; activo: boolean }) =>
      editarRegla(tipoId, id, { activo }),
    onSuccess: async () => {
      setError('');
      await refrescar();
    },
    onError: (e) => setError(e.message),
  });

  // Un campo con regla (activa o no) no admite otra: se edita la que existe.
  const conRegla = new Set(reglas.data?.map((r) => r.campo));
  const disponibles = [
    ...CAMPOS_BASE_EXTRAIBLES[categoria],
    ...(campos.data ?? []).filter((c) => c.activo).map((c) => c.clave),
  ].filter((c) => !conRegla.has(c));

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const d = new FormData(formulario);
    const campo = String(d.get('campo'));
    crear.mutate(
      metodo === 'ETIQUETA'
        ? { campo, metodo, etiqueta: String(d.get('etiqueta')) }
        : { campo, metodo, patron: String(d.get('patron')) },
      { onSuccess: () => formulario.reset() },
    );
  }

  return (
    <section aria-labelledby="titulo-reglas" className="flex flex-col gap-3">
      <h4 id="titulo-reglas" className="font-medium">
        Reglas de extracción desde PDF
      </h4>
      {reglas.isPending && <p role="status">Cargando reglas…</p>}
      {reglas.isError && (
        <p role="alert" className="text-destructive">
          No se pudieron cargar las reglas.
        </p>
      )}
      {reglas.data && (
        <Card>
          <CardContent>
            {reglas.data.length === 0 && (
              <p className="text-muted-foreground text-sm">
                Sin reglas: al cargar un PDF de este tipo, todo el formulario queda vacío.
              </p>
            )}
            <ul className="flex flex-col gap-2">
              {reglas.data.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3">
                  <span>
                    <strong>{r.campo}</strong> ·{' '}
                    {r.metodo === 'ETIQUETA' ? (
                      <>
                        etiqueta <code>{r.etiqueta}</code>
                      </>
                    ) : (
                      <>
                        patrón <code>{r.patron}</code>
                      </>
                    )}{' '}
                    {!r.activo && <Badge variant="secondary">inactiva</Badge>}
                  </span>
                  {puedeEditar && (
                    <Button
                      variant="outline"
                      disabled={cambiar.isPending}
                      onClick={() => cambiar.mutate({ id: r.id, activo: !r.activo })}
                    >
                      {r.activo ? 'Desactivar' : 'Activar'}{' '}
                      <span className="sr-only">la regla de {r.campo}</span>
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      {puedeCrear && disponibles.length > 0 && (
        <form
          onSubmit={enviar}
          className="flex flex-wrap items-end gap-3"
          aria-label="Nueva regla de extracción"
        >
          <div className="flex flex-col gap-1">
            <Label htmlFor="regla-campo">Campo de la regla</Label>
            <select id="regla-campo" name="campo" className={selector}>
              {disponibles.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="regla-metodo">Método de la regla</Label>
            <select
              id="regla-metodo"
              value={metodo}
              onChange={(e) => setMetodo(e.target.value as NuevaRegla['metodo'])}
              className={selector}
            >
              <option value="ETIQUETA">Etiqueta</option>
              <option value="PATRON">Patrón</option>
            </select>
          </div>
          {metodo === 'ETIQUETA' ? (
            <div className="flex flex-col gap-1">
              <Label htmlFor="regla-etiqueta">Etiqueta que precede al valor</Label>
              <Input id="regla-etiqueta" name="etiqueta" required maxLength={120} />
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              <Label htmlFor="regla-patron">Patrón con un grupo de captura</Label>
              <Input id="regla-patron" name="patron" required maxLength={500} />
            </div>
          )}
          <Button type="submit" disabled={crear.isPending}>
            Crear regla
          </Button>
        </form>
      )}
    </section>
  );
}
