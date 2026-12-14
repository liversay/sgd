import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useAccion } from '@/components/acciones';
import { Seccion2 } from '@/components/marco';
import { Button } from '@/components/ui/button';
import { EstadosConsulta } from '@/components/ui/estados';
import { Input } from '@/components/ui/input';
import { editarParametro, listarParametros, type Parametro } from '@/lib/administracion-api';

/** Parámetros configurables (BR-90): las claves son fijas y cada valor tiene su rango. */
export function SeccionParametros({ puedeConfigurar }: { puedeConfigurar: boolean }) {
  const cliente = useQueryClient();
  const parametros = useQuery({
    queryKey: ['administracion', 'parametros'],
    queryFn: listarParametros,
  });
  const guardar = useAccion({
    fn: (v: { clave: string; valor: string | number; actualizadoEn: string }) =>
      editarParametro(v.clave, v.valor, v.actualizadoEn),
    confirmacion: (v) => ({
      titulo: `¿Cambiar ${v.clave}?`,
      mensaje: `El nuevo valor será ${v.valor} y afecta a todo el sistema.`,
      confirmar: 'Guardar parámetro',
    }),
    exito: (_, v) => `Se guardó ${v.clave}.`,
    alExito: () =>
      Promise.all([
        cliente.invalidateQueries({ queryKey: ['administracion', 'parametros'] }),
        cliente.invalidateQueries({ queryKey: ['sesion'] }),
      ]),
  });

  return (
    <Seccion2
      id="titulo-parametros"
      titulo="Parámetros"
      descripcion="Valores del sistema. La zona horaria es fija."
    >
      <EstadosConsulta
        consulta={parametros}
        textoVacio="No hay parámetros."
        textoCarga="Cargando parámetros…"
        textoError="No se pudieron cargar los parámetros."
      >
        {(filas) => (
          <ul className="flex flex-col">
            {filas.map((p) => (
              <li key={`${p.clave}-${p.valor}`} className="border-border border-b py-4">
                <FilaParametro
                  parametro={p}
                  editable={puedeConfigurar && p.clave !== 'zona_horaria'}
                  pendiente={guardar.pendiente}
                  alGuardar={(valor) =>
                    void guardar.pedir({ clave: p.clave, valor, actualizadoEn: p.actualizadoEn })
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </EstadosConsulta>
    </Seccion2>
  );
}

function FilaParametro({
  parametro: p,
  editable,
  pendiente,
  alGuardar,
}: {
  parametro: Parametro;
  editable: boolean;
  pendiente: boolean;
  alGuardar: (valor: string | number) => void;
}) {
  const [error, setError] = useState('');
  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const texto = String(new FormData(evento.currentTarget).get('valor')).trim();
    const numerico = typeof p.valor === 'number';
    if (texto === '' || (numerico && !/^\d+$/.test(texto))) {
      setError(numerico ? 'Escriba un número entero' : 'Escriba un valor');
      return;
    }
    setError('');
    alGuardar(numerico ? Number(texto) : texto);
  }
  return (
    <form
      onSubmit={enviar}
      noValidate
      className="flex flex-wrap items-center justify-between gap-4"
      aria-label={`Parámetro ${p.clave}`}
    >
      <span className="max-w-lg">
        <code className="font-semibold">{p.clave}</code>
        <span className="text-muted-foreground block">{p.descripcion}</span>
      </span>
      {editable ? (
        <span className="flex flex-col items-end gap-1">
          {error && (
            <span role="alert" className="text-destructive font-semibold">
              {error}
            </span>
          )}
          <span className="flex items-center gap-3">
            <Input
              name="valor"
              aria-label={`Valor de ${p.clave}`}
              aria-invalid={error ? true : undefined}
              defaultValue={String(p.valor)}
              inputMode="numeric"
              className="w-32"
            />
            <Button type="submit" variant="secondary" disabled={pendiente}>
              Guardar <span className="sr-only">{p.clave}</span>
            </Button>
          </span>
        </span>
      ) : (
        <strong>{String(p.valor)}</strong>
      )}
    </form>
  );
}
