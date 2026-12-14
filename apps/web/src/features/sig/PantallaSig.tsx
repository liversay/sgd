import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { CATEGORIAS } from '@sgd/shared';
import { Pagina } from '@/components/marco';
import { Button } from '@/components/ui/button';
import { Segmentos } from '@/components/ui/navegacion';
import { Campo } from '@/components/ui/campo';
import { EstadosConsulta } from '@/components/ui/estados';
import { Input, Select } from '@/components/ui/input';
import { TarjetaResumen } from '@/components/ui/paneles';
import { ResumenErrores, type Errores } from '@/components/ui/resumen-errores';
import { Tabla, Td, Th } from '@/components/ui/tabla';
import { usePermiso } from '@/features/autorizacion/usePermiso';
import { irAInicio } from '@/lib/formato';
import {
  INDICADORES_SIG,
  consultarIndicador,
  oficinasSig,
  rutaExportacionSig,
  type FiltroSig,
  type IndicadorSig,
} from '@/lib/sig-api';
import { GraficosIndicador } from './GraficosIndicador';

const separar = (clave: string) => {
  const t = clave.replace(
    /([a-z])([A-Z])/g,
    (_, a: string, b: string) => `${a} ${b.toLowerCase()}`,
  );
  return (t.charAt(0).toUpperCase() + t.slice(1)).replace(/\bPAB\b/, 'B/.');
};
/** Tildes y unidades de los nombres de campo que llegan de la API (solo cambia lo que se muestra). */
const PALABRAS: [RegExp, string][] = [
  [/\bdias\b/, 'días'],
  [/\bhabiles\b/, 'hábiles'],
  [/\btramite\b/, 'trámite'],
  [/\bresolucion\b/, 'resolución'],
];
const nombreCampo = (clave: string) =>
  PALABRAS.reduce((t, [re, c]) => t.replace(re, c), separar(clave).toLowerCase())
    .replace(/^./, (c) => c.toUpperCase())
    .replace(/\bb\/\./, 'B/.');
const numero = new Intl.NumberFormat('es-PA', { maximumFractionDigits: 1 });
const dinero = new Intl.NumberFormat('es-PA', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
/** Un valor suelto con su unidad: porcentajes, balboas y días según el nombre del campo. */
const valorCampo = (clave: string, v: unknown): string => {
  // La API entrega los decimales como texto («485986.91»): se leen como número para darles formato.
  const n = typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v;
  if (typeof n !== 'number') return texto(v);
  const k = clave.toLowerCase();
  if (/monto/.test(k)) return `B/. ${dinero.format(n)}`;
  if (/tasa|cumplimiento|meta|porcentaje/.test(k)) return `${numero.format(n)} %`;
  if (/dias|días/.test(k)) return `${numero.format(n)} días`;
  return numero.format(n);
};
const texto = (v: unknown): string =>
  v === null || v === undefined ? '—' : typeof v === 'boolean' ? (v ? 'Sí' : 'No') : String(v);

/** Muestra el valor de un indicador: escalares como tarjetas, listas como tablas. */
function Datos({ valor, nombre }: { valor: unknown; nombre?: string }) {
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
      <Tabla titulo={nombre ?? 'Datos del indicador'}>
        <thead>
          <tr>
            {columnas.map((c) => (
              <Th key={c}>{separar(c)}</Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {valor.map((f, i) => (
            <tr key={i}>
              {columnas.map((c) => {
                const celda = (f as Record<string, unknown>)[c];
                return (
                  <Td key={c}>
                    {typeof celda === 'object' && celda !== null ? (
                      <Datos valor={celda} />
                    ) : (
                      texto(celda)
                    )}
                  </Td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </Tabla>
    );
  }
  if (typeof valor === 'object' && valor !== null) {
    const entradas = Object.entries(valor);
    const simples = entradas.filter(([, v]) => typeof v !== 'object' || v === null);
    const compuestas = entradas.filter(([, v]) => typeof v === 'object' && v !== null);
    return (
      <div className="flex flex-col gap-3">
        {simples.length > 0 && (
          <dl className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-4">
            {simples.map(([k, v]) => (
              <TarjetaResumen key={k} etiqueta={nombreCampo(k)} valor={valorCampo(k, v)} />
            ))}
          </dl>
        )}
        {compuestas.map(([k, v]) => (
          <div key={k} className="flex flex-col gap-1">
            <h3 className="text-xl">{separar(k)}</h3>
            <Datos valor={v} nombre={separar(k)} />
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
  const [errores, setErrores] = useState<Errores>({});
  const [intento, setIntento] = useState(0);

  const datos = useQuery({
    queryKey: ['sig', indicador, filtro],
    queryFn: () => consultarIndicador(indicador, filtro),
    retry: false,
  });
  const oficinas = useQuery({ queryKey: ['sig-oficinas'], queryFn: oficinasSig, retry: false });
  const campo = (k: keyof FiltroSig, valor: string) => setBorrador({ ...borrador, [k]: valor });
  const actual = INDICADORES_SIG.find(([id]) => id === indicador)![1];

  return (
    <Pagina
      titulo="Indicadores"
      descripcion="Volumen, tiempos y cumplimiento de plazos. Son de solo lectura."
      migas={[{ texto: 'Inicio', alIr: irAInicio }, { texto: 'Indicadores' }]}
    >
      <Segmentos
        etiqueta="Indicador"
        opciones={INDICADORES_SIG.map(([id, nombre]) => ({ id, etiqueta: nombre }))}
        valor={indicador}
        alCambiar={setIndicador}
      />
      <ResumenErrores errores={errores} version={intento} />
      <form
        aria-label="Filtros"
        noValidate
        className="tarjeta grid grid-cols-1 items-end gap-4 p-5 sm:grid-cols-3 lg:grid-cols-5"
        onSubmit={(e) => {
          e.preventDefault();
          const { desde, hasta } = borrador;
          const encontrados: Errores =
            desde && hasta && desde > hasta
              ? { 'sig-hasta': 'La fecha «Hasta» no puede ser anterior a «Desde»' }
              : {};
          setErrores(encontrados);
          setIntento((n) => n + 1);
          if (Object.keys(encontrados).length === 0) setFiltro(borrador);
        }}
      >
        <Campo id="sig-desde" etiqueta="Desde">
          {(p) => (
            <Input
              {...p}
              type="date"
              value={borrador.desde ?? ''}
              onChange={(e) => campo('desde', e.target.value)}
            />
          )}
        </Campo>
        <Campo id="sig-hasta" etiqueta="Hasta" error={errores['sig-hasta']}>
          {(p) => (
            <Input
              {...p}
              type="date"
              value={borrador.hasta ?? ''}
              onChange={(e) => campo('hasta', e.target.value)}
            />
          )}
        </Campo>
        <Campo id="sig-categoria" etiqueta="Categoría">
          {(p) => (
            <Select
              {...p}
              value={borrador.categoria ?? ''}
              onChange={(e) => campo('categoria', e.target.value)}
            >
              <option value="">Todas</option>
              {CATEGORIAS.map((c) => (
                <option key={c} value={c}>
                  {c === 'VALOR' ? 'De valor' : 'Administrativos'}
                </option>
              ))}
            </Select>
          )}
        </Campo>
        <Campo id="sig-clase" etiqueta="Clase de valor">
          {(p) => (
            <Select
              {...p}
              value={borrador.claseValor ?? ''}
              onChange={(e) => campo('claseValor', e.target.value)}
            >
              <option value="">Todas</option>
              <option value="ORDEN_COMPRA">Órdenes de compra</option>
              <option value="COBRO">Cobros</option>
              <option value="CONTRATO">Contratos</option>
              <option value="OTRO">Otros</option>
            </Select>
          )}
        </Campo>
        <Campo id="sig-agrupacion" etiqueta="Agrupar por">
          {(p) => (
            <Select
              {...p}
              value={borrador.agrupacion ?? 'mes'}
              onChange={(e) => campo('agrupacion', e.target.value)}
            >
              <option value="dia">Día</option>
              <option value="semana">Semana</option>
              <option value="mes">Mes</option>
            </Select>
          )}
        </Campo>
        <Campo id="sig-oficina" etiqueta="Oficina">
          {(p) => (
            <Select
              {...p}
              value={borrador.areaId ?? ''}
              onChange={(e) => campo('areaId', e.target.value)}
            >
              <option value="">Todas las que puedo ver</option>
              {oficinas.data?.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.nombre}
                </option>
              ))}
            </Select>
          )}
        </Campo>
        <div className="flex flex-wrap gap-3 sm:col-span-3 lg:col-span-5">
          <Button type="submit">Aplicar filtros</Button>
          {puede('SIG', 'EXPORTAR') && (
            <Button
              variant="secondary"
              onClick={() => window.open(rutaExportacionSig(indicador, filtro))}
            >
              Exportar CSV
            </Button>
          )}
        </div>
      </form>

      <section aria-label={`Indicador ${indicador}`} className="flex flex-col gap-4">
        <h2 className="text-lg">{actual}</h2>
        <EstadosConsulta
          consulta={datos}
          vacio={() => false}
          textoVacio="Sin datos."
          textoCarga="Calculando el indicador…"
        >
          {(d) => (
            <>
              <GraficosIndicador indicador={indicador} datos={d} />
              <Datos valor={d} nombre={actual} />
            </>
          )}
        </EstadosConsulta>
      </section>
    </Pagina>
  );
}
