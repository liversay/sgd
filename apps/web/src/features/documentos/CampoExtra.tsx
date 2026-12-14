import { Campo, Casilla, Grupo } from '@/components/ui/campo';
import { Input, Select, Textarea } from '@/components/ui/input';
import type { CampoAdicional } from '@/lib/documentos-api';

/** Un campo adicional del tipo, según su tipo de dato (BR-18, BR-19). */
export function CampoExtra({
  campo,
  valor,
  error,
  alCambiar,
}: {
  campo: CampoAdicional;
  valor: unknown;
  error?: string | undefined;
  alCambiar: (v: unknown) => void;
}) {
  const id = `extra-${campo.clave}`;
  const texto = valor === undefined || valor === null ? '' : String(valor);
  if (campo.tipoDato === 'booleano') {
    return (
      <Casilla
        id={id}
        checked={valor === true}
        onChange={(e) => alCambiar(e.target.checked)}
        etiqueta={campo.etiqueta}
      />
    );
  }
  if (campo.tipoDato === 'lista_multiple') {
    const elegidos = Array.isArray(valor) ? (valor as string[]) : [];
    return (
      <Grupo id={id} leyenda={campo.etiqueta} ayuda={campo.ayuda ?? undefined} error={error}>
        {campo.opciones?.map((o) => (
          <Casilla
            key={o.valor}
            checked={elegidos.includes(o.valor)}
            onChange={(e) =>
              alCambiar(
                e.target.checked ? [...elegidos, o.valor] : elegidos.filter((x) => x !== o.valor),
              )
            }
            etiqueta={o.etiqueta}
          />
        ))}
      </Grupo>
    );
  }
  return (
    <Campo
      id={id}
      etiqueta={campo.etiqueta}
      opcional={!campo.obligatorio}
      ayuda={campo.ayuda ?? undefined}
      error={error}
    >
      {(p) => {
        switch (campo.tipoDato) {
          case 'texto_largo':
            return <Textarea {...p} value={texto} onChange={(e) => alCambiar(e.target.value)} />;
          case 'numero':
          case 'decimal':
            return (
              <Input
                {...p}
                type="number"
                step={campo.tipoDato === 'numero' ? 1 : 'any'}
                value={texto}
                onChange={(e) =>
                  alCambiar(e.target.value === '' ? undefined : Number(e.target.value))
                }
              />
            );
          case 'fecha':
            return (
              <Input
                {...p}
                type="date"
                value={texto}
                onChange={(e) => alCambiar(e.target.value || undefined)}
              />
            );
          case 'lista':
            return (
              <Select {...p} value={texto} onChange={(e) => alCambiar(e.target.value || undefined)}>
                <option value="">Elija…</option>
                {campo.opciones?.map((o) => (
                  <option key={o.valor} value={o.valor}>
                    {o.etiqueta}
                  </option>
                ))}
              </Select>
            );
          default:
            return <Input {...p} value={texto} onChange={(e) => alCambiar(e.target.value)} />;
        }
      }}
    </Campo>
  );
}
