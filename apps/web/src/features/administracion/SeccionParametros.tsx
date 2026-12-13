import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { editarParametro, listarParametros, type Parametro } from '@/lib/administracion-api';

/** Parámetros configurables (BR-90): las claves son fijas y cada valor tiene su rango. */
export function SeccionParametros({ puedeConfigurar }: { puedeConfigurar: boolean }) {
  const cliente = useQueryClient();
  const parametros = useQuery({
    queryKey: ['administracion', 'parametros'],
    queryFn: listarParametros,
  });
  const [error, setError] = useState('');
  const guardar = useMutation({
    mutationFn: ({ clave, valor }: { clave: string; valor: string | number }) =>
      editarParametro(clave, valor),
    onSuccess: async () => {
      setError('');
      await Promise.all([
        cliente.invalidateQueries({ queryKey: ['administracion', 'parametros'] }),
        cliente.invalidateQueries({ queryKey: ['sesion'] }),
      ]);
    },
    onError: (e) => setError(e.message),
  });

  function enviar(evento: FormEvent<HTMLFormElement>, p: Parametro) {
    evento.preventDefault();
    const texto = String(new FormData(evento.currentTarget).get('valor')).trim();
    guardar.mutate({ clave: p.clave, valor: typeof p.valor === 'number' ? Number(texto) : texto });
  }

  return (
    <section aria-labelledby="titulo-parametros" className="flex flex-col gap-3">
      <h3 id="titulo-parametros" className="text-lg font-semibold">
        Parámetros
      </h3>
      {parametros.isPending && <p role="status">Cargando parámetros…</p>}
      {parametros.isError && (
        <p role="alert" className="text-destructive">
          No se pudieron cargar los parámetros.
        </p>
      )}
      {parametros.data && (
        <Card>
          <CardContent>
            <ul className="flex flex-col gap-3">
              {parametros.data.map((p) => (
                <li key={`${p.clave}-${p.valor}`}>
                  <form
                    onSubmit={(e) => enviar(e, p)}
                    className="flex flex-wrap items-center justify-between gap-3"
                    aria-label={`Parámetro ${p.clave}`}
                  >
                    <span>
                      <code>{p.clave}</code>
                      <span className="text-muted-foreground block text-sm">{p.descripcion}</span>
                    </span>
                    {puedeConfigurar && p.clave !== 'zona_horaria' ? (
                      <span className="flex items-center gap-2">
                        <Input
                          name="valor"
                          aria-label={`Valor de ${p.clave}`}
                          defaultValue={String(p.valor)}
                          inputMode="numeric"
                          className="w-28"
                        />
                        <Button type="submit" variant="outline" disabled={guardar.isPending}>
                          Guardar <span className="sr-only">{p.clave}</span>
                        </Button>
                      </span>
                    ) : (
                      <strong>{String(p.valor)}</strong>
                    )}
                  </form>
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
    </section>
  );
}
