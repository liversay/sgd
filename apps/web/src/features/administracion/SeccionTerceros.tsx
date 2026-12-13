import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { crearTercero, editarTercero, listarTerceros } from '@/lib/administracion-api';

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
  const [error, setError] = useState('');
  const refrescar = () => cliente.invalidateQueries({ queryKey: ['administracion', 'terceros'] });

  const crear = useMutation({
    mutationFn: crearTercero,
    onSuccess: async () => {
      setError('');
      await refrescar();
    },
    onError: (e) => setError(e.message),
  });
  const cambiar = useMutation({
    mutationFn: ({ id, activo }: { id: string; activo: boolean }) => editarTercero(id, { activo }),
    onSuccess: refrescar,
    onError: (e) => setError(e.message),
  });

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const d = new FormData(formulario);
    crear.mutate(
      {
        tipoIdentificacion: String(d.get('tipo')),
        identificacion: String(d.get('identificacion')),
        razonSocial: String(d.get('razon')),
        correo: String(d.get('correo')) || undefined,
        telefono: String(d.get('telefono')) || undefined,
      },
      { onSuccess: () => formulario.reset() },
    );
  }

  return (
    <section aria-labelledby="titulo-terceros" className="flex flex-col gap-3">
      <h3 id="titulo-terceros" className="text-lg font-semibold">
        Terceros
      </h3>
      {terceros.isPending && <p role="status">Cargando terceros…</p>}
      {terceros.isError && (
        <p role="alert" className="text-destructive">
          No se pudieron cargar los terceros.
        </p>
      )}
      {terceros.data && (
        <Card>
          <CardContent>
            {terceros.data.length === 0 && (
              <p className="text-muted-foreground text-sm">Todavía no hay terceros.</p>
            )}
            <ul className="flex flex-col gap-2">
              {terceros.data.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3">
                  <span>
                    <strong>{t.razonSocial}</strong> · {t.tipoIdentificacion} {t.identificacion}{' '}
                    {!t.activo && <Badge variant="secondary">inactivo</Badge>}
                  </span>
                  {puedeEditar && (
                    <Button
                      variant="outline"
                      disabled={cambiar.isPending}
                      onClick={() => cambiar.mutate({ id: t.id, activo: !t.activo })}
                    >
                      {t.activo ? 'Desactivar' : 'Activar'}{' '}
                      <span className="sr-only"> a {t.razonSocial}</span>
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
      {puedeCrear && (
        <form
          onSubmit={enviar}
          className="flex flex-wrap items-end gap-3"
          aria-label="Nuevo tercero"
        >
          <div className="flex flex-col gap-1">
            <Label htmlFor="tercero-tipo">Tipo de identificación</Label>
            <Input id="tercero-tipo" name="tipo" required defaultValue="RUC" maxLength={20} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="tercero-identificacion">Identificación</Label>
            <Input id="tercero-identificacion" name="identificacion" required maxLength={40} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="tercero-razon">Razón social</Label>
            <Input id="tercero-razon" name="razon" required maxLength={200} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="tercero-correo">Correo del tercero</Label>
            <Input id="tercero-correo" name="correo" type="email" />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="tercero-telefono">Teléfono</Label>
            <Input id="tercero-telefono" name="telefono" maxLength={40} />
          </div>
          <Button type="submit" disabled={crear.isPending}>
            Crear tercero
          </Button>
        </form>
      )}
    </section>
  );
}
