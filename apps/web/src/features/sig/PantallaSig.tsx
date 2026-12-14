import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { CATEGORIAS } from '@sgd/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { usePermiso } from '@/features/autorizacion/usePermiso';
import {
  INDICADORES_SIG,
  consultarIndicador,
  oficinasSig,
  rutaExportacionSig,
  type FiltroSig,
  type IndicadorSig,
} from '@/lib/sig-api';

const selector =
  'border-input h-9 rounded-md border bg-transparent px-2 text-sm focus-visible:ring-ring/50 focus-visible:ring-[3px] outline-none';

const separar = (clave: string) => {
  const t = clave.replace(
    /([a-z])([A-Z])/g,
    (_, a: string, b: string) => `${a} ${b.toLowerCase()}`,
  );
  return (t.charAt(0).toUpperCase() + t.slice(1)).replace(/\bPAB\b/, 'B/.');
};
const texto = (v: unknown): string =>
  v === null || v === undefined ? '—' : typeof v === 'boolean' ? (v ? 'Sí' : 'No') : String(v);

/** Muestra el valor de un indicador: escalares como tarjetas, listas como tablas. */
function Datos({ valor }: { valor: unknown }) {
  if (Array.isArray(valor)) {
    if (valor.length === 0) return <p className="text-muted-foreground text-sm">Sin datos.</p>;
    if (typeof valor[0] !== 'object' || valor[0] === null) {
      return <p className="text-sm">{valor.map(texto).join(', ')}</p>;
    }
    const columnas = [...new Set(valor.flatMap((f) => Object.keys(f as object)))].filter(
      (c) =>
        typeof (valor[0] as Record<string, unknown>)[c] !== 'object' || c in (valor[0] as object),
    );
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr>
              {columnas.map((c) => (
                <th key={c} className="px-2 py-1 font-medium">
                  {separar(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {valor.map((f, i) => (
              <tr key={i} className="border-t">
                {columnas.map((c) => {
                  const celda = (f as Record<string, unknown>)[c];
                  return (
                    <td key={c} className="px-2 py-1">
                      {typeof celda === 'object' && celda !== null ? (
                        <Datos valor={celda} />
                      ) : (
                        texto(celda)
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (typeof valor === 'object' && valor !== null) {
    const entradas = Object.entries(valor);
    const simples = entradas.filter(([, v]) => typeof v !== 'object' || v === null);
    const compuestas = entradas.filter(([, v]) => typeof v === 'object' && v !== null);
    return (
      <div className="flex flex-col gap-3">
        {simples.length > 0 && (
          <dl className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-2">
            {simples.map(([k, v]) => (
              <div key={k} className="rounded-md border p-2">
                <dt className="text-muted-foreground text-xs">{separar(k)}</dt>
                <dd className="text-lg font-semibold">{texto(v)}</dd>
              </div>
            ))}
          </dl>
        )}
        {compuestas.map(([k, v]) => (
          <div key={k} className="flex flex-col gap-1">
            <h4 className="text-sm font-medium">{separar(k)}</h4>
            <Datos valor={v} />
          </div>
        ))}
      </div>
    );
  }
  return <p className="text-sm">{texto(valor)}</p>;
}

/** Tablero de indicadores del SIG, de solo lectura (docs/05 §5.16, docs/08; BR-80, BR-65). */
export function PantallaSig() {
  const puede = usePermiso();
  const [indicador, setIndicador] = useState<IndicadorSig>('resumen');
  const [borrador, setBorrador] = useState<FiltroSig>({ agrupacion: 'mes' });
  const [filtro, setFiltro] = useState<FiltroSig>({ agrupacion: 'mes' });

  const datos = useQuery({
    queryKey: ['sig', indicador, filtro],
    queryFn: () => consultarIndicador(indicador, filtro),
    retry: false,
  });
  const oficinas = useQuery({ queryKey: ['sig-oficinas'], queryFn: oficinasSig, retry: false });
  const campo = (k: keyof FiltroSig, valor: string) => setBorrador({ ...borrador, [k]: valor });

  return (
    <section aria-labelledby="titulo-sig" className="flex flex-col gap-4">
      <h2 id="titulo-sig" className="text-xl font-semibold">
        Indicadores
      </h2>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Indicador">
        {INDICADORES_SIG.map(([id, nombre]) => (
          <Button
            key={id}
            variant={indicador === id ? 'default' : 'outline'}
            onClick={() => setIndicador(id)}
          >
            {nombre}
          </Button>
        ))}
      </div>
      <form
        aria-label="Filtros"
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setFiltro(borrador);
        }}
      >
        <label className="flex flex-col gap-1 text-sm">
          Desde
          <Input
            type="date"
            aria-label="Desde"
            value={borrador.desde ?? ''}
            onChange={(e) => campo('desde', e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Hasta
          <Input
            type="date"
            aria-label="Hasta"
            value={borrador.hasta ?? ''}
            onChange={(e) => campo('hasta', e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Categoría
          <select
            className={selector}
            aria-label="Categoría"
            value={borrador.categoria ?? ''}
            onChange={(e) => campo('categoria', e.target.value)}
          >
            <option value="">Todas</option>
            {CATEGORIAS.map((c) => (
              <option key={c} value={c}>
                {c === 'VALOR' ? 'De valor' : 'Administrativos'}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Agrupar por
          <select
            className={selector}
            aria-label="Agrupar por"
            value={borrador.agrupacion ?? 'mes'}
            onChange={(e) => campo('agrupacion', e.target.value)}
          >
            <option value="dia">Día</option>
            <option value="semana">Semana</option>
            <option value="mes">Mes</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Oficina
          <select
            className={selector}
            aria-label="Oficina"
            value={borrador.areaId ?? ''}
            onChange={(e) => campo('areaId', e.target.value)}
          >
            <option value="">Todas las que puedo ver</option>
            {oficinas.data?.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nombre}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit">Aplicar</Button>
        {puede('SIG', 'EXPORTAR') && (
          <Button
            variant="outline"
            onClick={() => window.open(rutaExportacionSig(indicador, filtro))}
          >
            Exportar CSV
          </Button>
        )}
      </form>

      {datos.isError && (
        <p role="alert" className="text-destructive">
          {datos.error.message}
        </p>
      )}
      {datos.data !== undefined && (
        <Card aria-label={`Indicador ${indicador}`}>
          <CardContent>
            <Datos valor={datos.data} />
          </CardContent>
        </Card>
      )}
    </section>
  );
}
