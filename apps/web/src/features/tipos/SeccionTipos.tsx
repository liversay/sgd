import { CATEGORIAS, CLASES_VALOR, type CategoriaDocumento, type ClaseValor } from '@sgd/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { crearTipo, editarTipo, type TipoDocumento } from '@/lib/tipos-api';

const CATEGORIA: Record<CategoriaDocumento, string> = {
  ADMINISTRATIVO: 'Administrativos',
  VALOR: 'De valor',
};
const selector =
  'border-input h-9 rounded-md border bg-transparent px-2 text-sm focus-visible:ring-ring/50 focus-visible:ring-[3px] outline-none';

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
  const [error, setError] = useState('');
  const [categoria, setCategoria] = useState<CategoriaDocumento>('ADMINISTRATIVO');
  const refrescar = () => cliente.invalidateQueries({ queryKey: ['tipos'] });

  const crear = useMutation({
    mutationFn: crearTipo,
    onSuccess: async (tipo) => {
      setError('');
      await refrescar();
      alElegir(tipo.id);
    },
    onError: (e) => setError(e.message),
  });
  const cambiar = useMutation({
    mutationFn: ({ id, ...cambios }: { id: string; activo?: boolean }) => editarTipo(id, cambios),
    onSuccess: async () => {
      setError('');
      await refrescar();
    },
    onError: (e) => setError(e.message),
  });

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const d = new FormData(formulario);
    crear.mutate(
      {
        categoria,
        codigo: String(d.get('codigo')),
        nombre: String(d.get('nombre')),
        confidencialPorDefecto: d.get('confidencial') === 'on',
        ...(categoria === 'VALOR' && { claseValor: String(d.get('clase')) as ClaseValor }),
      },
      { onSuccess: () => formulario.reset() },
    );
  }

  const creables = CATEGORIAS.filter(puedeCrear);

  return (
    <section aria-labelledby="titulo-tipos" className="flex flex-col gap-3">
      <h3 id="titulo-tipos" className="text-lg font-semibold">
        Tipos de documento
      </h3>
      {CATEGORIAS.map((c) => {
        const delGrupo = tipos.filter((t) => t.categoria === c);
        if (!delGrupo.length) return null;
        return (
          <Card key={c}>
            <CardContent>
              <h4 className="mb-2 font-medium">{CATEGORIA[c]}</h4>
              <ul className="flex flex-col gap-2">
                {delGrupo.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3">
                    <span>
                      <strong>{t.codigo}</strong> · {t.nombre}{' '}
                      {t.claseValor && <Badge variant="secondary">{t.claseValor}</Badge>}{' '}
                      {t.confidencialPorDefecto && <Badge variant="secondary">confidencial</Badge>}{' '}
                      {!t.activo && <Badge variant="secondary">inactivo</Badge>}
                    </span>
                    <span className="flex gap-2">
                      <Button
                        variant={t.id === elegidoId ? 'default' : 'outline'}
                        aria-pressed={t.id === elegidoId}
                        onClick={() => alElegir(t.id)}
                      >
                        Ver <span className="sr-only">{t.codigo}</span>
                      </Button>
                      {puedeEditar && (
                        <Button
                          variant="outline"
                          disabled={cambiar.isPending}
                          onClick={() => cambiar.mutate({ id: t.id, activo: !t.activo })}
                        >
                          {t.activo ? 'Desactivar' : 'Activar'}{' '}
                          <span className="sr-only">el tipo {t.codigo}</span>
                        </Button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        );
      })}
      {tipos.length === 0 && (
        <p className="text-muted-foreground text-sm">Todavía no hay tipos de documento.</p>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      {creables.length > 0 && (
        <form onSubmit={enviar} className="flex flex-wrap items-end gap-3" aria-label="Nuevo tipo">
          <div className="flex flex-col gap-1">
            <Label htmlFor="tipo-categoria">Categoría</Label>
            <select
              id="tipo-categoria"
              className={selector}
              value={categoria}
              onChange={(e) => setCategoria(e.target.value as CategoriaDocumento)}
            >
              {creables.map((c) => (
                <option key={c} value={c}>
                  {CATEGORIA[c]}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="tipo-codigo">Código del tipo</Label>
            <Input id="tipo-codigo" name="codigo" required maxLength={20} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="tipo-nombre">Nombre del tipo</Label>
            <Input id="tipo-nombre" name="nombre" required maxLength={120} />
          </div>
          {categoria === 'VALOR' && (
            <div className="flex flex-col gap-1">
              <Label htmlFor="tipo-clase">Clase de valor</Label>
              <select id="tipo-clase" name="clase" className={selector} required>
                {CLASES_VALOR.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="confidencial" /> Confidencial por defecto
          </label>
          <Button type="submit" disabled={crear.isPending}>
            Crear tipo
          </Button>
        </form>
      )}
    </section>
  );
}
