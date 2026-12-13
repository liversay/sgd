import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { listarAreas } from '@/lib/administracion-api';
import { flujoVigente, publicarFlujo, type AdvertenciaFlujo, type Flujo } from '@/lib/flujos-api';
import { listarRoles } from '@/lib/seguridad-api';
import type { CategoriaDocumento } from '@sgd/shared';

const selector =
  'border-input h-9 rounded-md border bg-transparent px-2 text-sm focus-visible:ring-ring/50 focus-visible:ring-[3px] outline-none';

type Fila = {
  nombre: string;
  areaId: string;
  rolId: string;
  requiereComentario: boolean;
  camposRequeridos: string;
  esAdicional: boolean;
  montoDesde: string;
};

const filaVacia = (): Fila => ({
  nombre: '',
  areaId: '',
  rolId: '',
  requiereComentario: false,
  camposRequeridos: '',
  esAdicional: false,
  montoDesde: '',
});

const filasDe = (f: Flujo): Fila[] =>
  f.etapas.map((e) => ({
    nombre: e.nombre,
    areaId: e.areaId,
    rolId: e.rolId,
    requiereComentario: e.requiereComentario,
    camposRequeridos: e.camposRequeridos.join(', '),
    esAdicional: e.esAdicional,
    montoDesde: f.umbrales.find((u) => u.etapaId === e.id)?.montoDesde ?? '',
  }));

/** Flujo vigente de un tipo y publicación de una versión nueva (BR-30, BR-31, BR-38, BR-43). */
export function SeccionFlujo({
  tipoId,
  categoria,
  puedeConfigurar,
}: {
  tipoId: string;
  categoria: CategoriaDocumento;
  puedeConfigurar: boolean;
}) {
  const cliente = useQueryClient();
  const clave = ['tipos', tipoId, 'flujo'];
  const vigente = useQuery({ queryKey: clave, queryFn: () => flujoVigente(tipoId) });
  const oficinas = useQuery({ queryKey: ['areas'], queryFn: listarAreas });
  const roles = useQuery({ queryKey: ['roles'], queryFn: listarRoles, enabled: puedeConfigurar });
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [error, setError] = useState('');
  const [avisos, setAvisos] = useState<AdvertenciaFlujo[] | null>(null);

  const publicar = useMutation({
    mutationFn: (f: Fila[]) =>
      publicarFlujo(tipoId, {
        etapas: f.map((e, i) => ({
          orden: i + 1,
          nombre: e.nombre,
          areaId: e.areaId,
          rolId: e.rolId,
          requiereComentario: e.requiereComentario,
          camposRequeridos: e.camposRequeridos
            .split(',')
            .map((c) => c.trim())
            .filter(Boolean),
          esAdicional: e.esAdicional,
        })),
        umbrales: f
          .map((e, i) => ({ e, orden: i + 1 }))
          .filter(({ e }) => e.esAdicional)
          .map(({ e, orden }) => ({ montoDesde: e.montoDesde, etapaOrden: orden })),
      }),
    onSuccess: async (r) => {
      setError('');
      setAvisos(r.advertencias);
      setFilas(null);
      await cliente.invalidateQueries({ queryKey: clave });
    },
    onError: (e) => setError(e.message),
  });

  const nombreDe = (lista: { id: string; codigo: string }[] | undefined, id: string) =>
    lista?.find((x) => x.id === id)?.codigo ?? '—';

  function cambiar(i: number, cambios: Partial<Fila>) {
    setFilas((actuales) => actuales?.map((f, j) => (j === i ? { ...f, ...cambios } : f)) ?? null);
  }
  function mover(i: number, delta: number) {
    setFilas((actuales) => {
      if (!actuales || i + delta < 0 || i + delta >= actuales.length) return actuales;
      const copia = [...actuales];
      [copia[i], copia[i + delta]] = [copia[i + delta]!, copia[i]!];
      return copia;
    });
  }
  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (filas) publicar.mutate(filas);
  }

  return (
    <section aria-labelledby="titulo-flujo" className="flex flex-col gap-3">
      <h4 id="titulo-flujo" className="font-medium">
        Flujo
      </h4>
      {vigente.isPending && <p role="status">Cargando flujo…</p>}
      {vigente.isError && (
        <p role="alert" className="text-destructive">
          No se pudo cargar el flujo.
        </p>
      )}
      {vigente.isSuccess && !vigente.data && (
        <p className="text-muted-foreground text-sm">
          Este tipo no tiene un flujo vigente: no se pueden registrar documentos.
        </p>
      )}
      {vigente.data && (
        <Card>
          <CardContent className="flex flex-col gap-2">
            <p className="text-sm">
              Versión vigente: <strong>{vigente.data.flujo.version}</strong>
            </p>
            <ol className="flex flex-col gap-1 text-sm">
              {vigente.data.flujo.etapas.map((e) => (
                <li key={e.id}>
                  {e.orden}. {e.nombre} · {nombreDe(oficinas.data, e.areaId)} ·{' '}
                  {roles.data ? nombreDe(roles.data, e.rolId) : 'rol'}
                  {e.requiereComentario && ' · exige comentario'}
                  {e.esAdicional &&
                    ` · adicional desde B/. ${
                      vigente.data!.flujo.umbrales.find((u) => u.etapaId === e.id)?.montoDesde ?? ''
                    }`}
                </li>
              ))}
            </ol>
            {vigente.data.advertencias.map((a) => (
              <p key={`${a.codigo}-${a.etapaOrden}`} role="status" className="text-sm">
                Advertencia: {a.mensaje}
              </p>
            ))}
          </CardContent>
        </Card>
      )}
      {avisos?.map((a) => (
        <p key={`${a.codigo}-${a.etapaOrden}`} role="status" className="text-sm font-medium">
          {a.mensaje}
        </p>
      ))}
      {puedeConfigurar && !filas && (
        <Button
          variant="outline"
          className="self-start"
          onClick={() => setFilas(vigente.data ? filasDe(vigente.data.flujo) : [filaVacia()])}
        >
          {vigente.data ? 'Publicar una versión nueva' : 'Configurar el flujo'}
        </Button>
      )}
      {filas && (
        <form onSubmit={enviar} className="flex flex-col gap-3" aria-label="Editor de flujo">
          {filas.map((f, i) => (
            <Card key={i}>
              <CardContent className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium">Etapa {i + 1}</span>
                  <Input
                    aria-label={`Nombre de la etapa ${i + 1}`}
                    required
                    className="w-56"
                    value={f.nombre}
                    onChange={(e) => cambiar(i, { nombre: e.target.value })}
                  />
                  <select
                    aria-label={`Oficina de la etapa ${i + 1}`}
                    className={selector}
                    required
                    value={f.areaId}
                    onChange={(e) => cambiar(i, { areaId: e.target.value })}
                  >
                    <option value="">Oficina…</option>
                    {oficinas.data?.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.codigo} · {o.nombre}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={`Rol de la etapa ${i + 1}`}
                    className={selector}
                    required
                    value={f.rolId}
                    onChange={(e) => cambiar(i, { rolId: e.target.value })}
                  >
                    <option value="">Rol…</option>
                    {roles.data?.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.codigo}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <label className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={f.requiereComentario}
                      onChange={(e) => cambiar(i, { requiereComentario: e.target.checked })}
                    />
                    Exige comentario
                  </label>
                  {categoria === 'VALOR' && (
                    <label className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={f.esAdicional}
                        onChange={(e) => cambiar(i, { esAdicional: e.target.checked })}
                      />
                      Adicional por monto
                    </label>
                  )}
                  {f.esAdicional && (
                    <Input
                      aria-label={`Monto desde de la etapa ${i + 1}`}
                      required
                      inputMode="decimal"
                      className="w-36"
                      placeholder="Monto desde (B/.)"
                      value={f.montoDesde}
                      onChange={(e) => cambiar(i, { montoDesde: e.target.value })}
                    />
                  )}
                  <Input
                    aria-label={`Campos requeridos de la etapa ${i + 1}`}
                    className="w-64"
                    placeholder="Campos requeridos (separados por coma)"
                    value={f.camposRequeridos}
                    onChange={(e) => cambiar(i, { camposRequeridos: e.target.value })}
                  />
                  <Button type="button" variant="outline" onClick={() => mover(i, -1)}>
                    Subir
                  </Button>
                  <Button type="button" variant="outline" onClick={() => mover(i, 1)}>
                    Bajar
                  </Button>
                  <Button
                    type="button"
                    variant="outline"

                    disabled={filas.length === 1}
                    onClick={() => setFilas(filas.filter((_, j) => j !== i))}
                  >
                    Quitar
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setFilas([...filas, filaVacia()])}
            >
              Agregar etapa
            </Button>
            <Button type="submit" disabled={publicar.isPending}>
              Publicar versión
            </Button>
            <Button type="button" variant="outline" onClick={() => setFilas(null)}>
              Cancelar
            </Button>
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </section>
  );
}
