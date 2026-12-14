import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { ESTADOS_DOCUMENTO, SEMAFOROS, type CategoriaDocumento } from '@sgd/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { usePermiso } from '@/features/autorizacion/usePermiso';
import {
  consultarDocumentos,
  lineaDeTiempo,
  rutaExportacion,
  seguimientoDe,
  type FilaConsulta,
  type FiltroConsulta,
} from '@/lib/consulta-api';

const selector =
  'border-input h-9 rounded-md border bg-transparent px-2 text-sm focus-visible:ring-ring/50 focus-visible:ring-[3px] outline-none';
const SEMAFORO: Record<string, string> = {
  EN_TIEMPO: 'En tiempo',
  POR_VENCER: 'Por vencer',
  VENCIDO: 'Vencido',
};
const ACCION: Record<string, string> = {
  REGISTRAR: 'Registrado',
  APROBAR: 'Aprobado',
  RECHAZAR: 'Rechazado',
  DEVOLVER: 'Devuelto',
  REENVIAR: 'Reenviado',
  REASIGNAR: 'Asignado',
  ARCHIVAR: 'Archivado',
  ANULAR: 'Anulado',
};
const fecha = (iso: string) =>
  new Date(iso).toLocaleString('es-PA', { timeZone: 'America/Panama' });
const titulo = (f: FilaConsulta) =>
  f.categoria === 'VALOR' ? (f.tercero?.razonSocial ?? '') : (f.asunto ?? '');

/** Consulta de documentos, seguimiento y línea de tiempo (docs/05 §5.2, §5.3 y §5.8; BR-39, BR-62). */
export function PantallaConsulta() {
  const puede = usePermiso();
  const categorias = (['ADMINISTRATIVO', 'VALOR'] as CategoriaDocumento[]).filter((c) =>
    puede('SEGUIMIENTO', 'VER', c),
  );
  const [categoria, setCategoria] = useState<CategoriaDocumento>(categorias[0] ?? 'ADMINISTRATIVO');
  const [borrador, setBorrador] = useState<FiltroConsulta>({});
  const [filtro, setFiltro] = useState<FiltroConsulta>({});
  const [pagina, setPagina] = useState(1);
  const [seleccionado, setSeleccionado] = useState<string | null>(null);

  const lista = useQuery({
    queryKey: ['consulta', categoria, filtro, pagina],
    queryFn: () => consultarDocumentos(categoria, filtro, pagina),
    retry: false,
  });
  const seguimiento = useQuery({
    queryKey: ['seguimiento', categoria, seleccionado],
    queryFn: () => seguimientoDe(categoria, seleccionado!),
    enabled: seleccionado !== null,
  });
  const linea = useQuery({
    queryKey: ['linea-tiempo', categoria, seleccionado],
    queryFn: () => lineaDeTiempo(categoria, seleccionado!),
    enabled: seleccionado !== null,
  });

  const buscar = (e: FormEvent) => {
    e.preventDefault();
    setFiltro(borrador);
    setPagina(1);
    setSeleccionado(null);
  };
  const cambiarCategoria = (c: CategoriaDocumento) => {
    setCategoria(c);
    setPagina(1);
    setSeleccionado(null);
  };
  const cambio = (campo: keyof FiltroConsulta, valor: string) =>
    setBorrador({ ...borrador, [campo]: valor });
  const paginacion = lista.data?.paginacion;
  const s = seguimiento.data;

  return (
    <section aria-labelledby="titulo-consulta" className="flex flex-col gap-4">
      <h2 id="titulo-consulta" className="text-xl font-semibold">
        Consulta de documentos
      </h2>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Categoría a consultar">
        {categorias.map((c) => (
          <Button
            key={c}
            variant={categoria === c ? 'default' : 'outline'}
            onClick={() => cambiarCategoria(c)}
          >
            {c === 'VALOR' ? 'De valor' : 'Administrativos'}
          </Button>
        ))}
      </div>

      <form onSubmit={buscar} aria-label="Filtros" className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm">
          Número
          <Input
            aria-label="Número"
            value={borrador.numero ?? ''}
            onChange={(e) => cambio('numero', e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Texto
          <Input
            aria-label="Texto"
            value={borrador.q ?? ''}
            onChange={(e) => cambio('q', e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Estado
          <select
            className={selector}
            aria-label="Estado"
            value={borrador.estado ?? ''}
            onChange={(e) => cambio('estado', e.target.value)}
          >
            <option value="">Todos</option>
            {ESTADOS_DOCUMENTO.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Semáforo
          <select
            className={selector}
            aria-label="Semáforo"
            value={borrador.semaforo ?? ''}
            onChange={(e) => cambio('semaforo', e.target.value)}
          >
            <option value="">Todos</option>
            {SEMAFOROS.map((x) => (
              <option key={x} value={x}>
                {SEMAFORO[x]}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit">Buscar</Button>
        {puede('SEGUIMIENTO', 'EXPORTAR', categoria) && (
          <Button variant="outline" onClick={() => window.open(rutaExportacion(categoria, filtro))}>
            Exportar CSV
          </Button>
        )}
      </form>

      {lista.isError && (
        <p role="alert" className="text-destructive">
          {lista.error.message}
        </p>
      )}
      {lista.data && lista.data.datos.length === 0 && (
        <p className="text-muted-foreground">No hay documentos que coincidan.</p>
      )}
      <ul className="flex flex-col gap-2">
        {lista.data?.datos.map((f) => (
          <li key={f.id}>
            <Card className="py-3">
              <CardContent className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-col">
                  <strong>{f.numero}</strong>
                  <span className="text-muted-foreground text-sm">
                    {f.tipo.nombre} · {titulo(f)} · {f.estado}
                    {f.areaActual ? ` · ${f.areaActual.nombre}` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {f.semaforo && (
                    <Badge variant={f.semaforo === 'VENCIDO' ? 'destructive' : 'secondary'}>
                      {SEMAFORO[f.semaforo]}
                    </Badge>
                  )}
                  <Button
                    variant="outline"
                    aria-label={`Ver seguimiento de ${f.numero}`}
                    onClick={() => setSeleccionado(f.id)}
                  >
                    Seguimiento
                  </Button>
                </div>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
      {paginacion && paginacion.totalPaginas > 1 && (
        <div className="flex items-center gap-2" role="navigation" aria-label="Páginas">
          <Button variant="outline" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>
            Anterior
          </Button>
          <span className="text-sm">
            Página {paginacion.pagina} de {paginacion.totalPaginas}
          </span>
          <Button
            variant="outline"
            disabled={pagina >= paginacion.totalPaginas}
            onClick={() => setPagina(pagina + 1)}
          >
            Siguiente
          </Button>
        </div>
      )}

      {seleccionado && seguimiento.isError && (
        <p role="alert" className="text-destructive">
          {seguimiento.error.message}
        </p>
      )}
      {seleccionado && s && (
        <Card aria-label={`Seguimiento de ${s.documento.numero}`}>
          <CardContent className="flex flex-col gap-3">
            <h3 className="font-semibold">{s.documento.numero}</h3>
            <p className="text-sm">
              {s.estado}
              {s.etapa ? ` · Etapa ${s.etapa.orden}: ${s.etapa.nombre}` : ''}
              {s.areaActual ? ` · ${s.areaActual.nombre}` : ''}
              {s.conElRegistrador ? ' · Con el registrador' : ''}
            </p>
            {s.responsables.length > 0 && (
              <p className="text-muted-foreground text-sm">
                Responde: {s.responsables.map((r) => r.nombreCompleto).join(', ')}
              </p>
            )}
            {s.tiempoEnOficina && (
              <p className="text-sm">
                {s.tiempoEnOficina.diasHabiles} de {s.tiempoEnOficina.plazoDias} días hábiles (
                {s.tiempoEnOficina.porcentaje} %)
                {s.semaforo ? ` · ${SEMAFORO[s.semaforo]}` : ''}
              </p>
            )}
            {s.recorrido.length > 0 && (
              <ol className="flex flex-wrap gap-2" aria-label="Recorrido por el flujo">
                {s.recorrido.map((e) => (
                  <li key={e.orden}>
                    <Badge variant={e.estado === 'actual' ? 'default' : 'secondary'}>
                      {e.orden}. {e.nombre} ({e.estado})
                    </Badge>
                  </li>
                ))}
              </ol>
            )}
            <h4 className="font-medium">Línea de tiempo</h4>
            <ol className="flex flex-col gap-1 text-sm" aria-label="Línea de tiempo">
              {linea.data?.map((x, i) => (
                <li key={`${x.ocurridoEn}-${i}`}>
                  {fecha(x.ocurridoEn)} · {ACCION[x.accion] ?? x.accion}
                  {x.expediente ? ` (${x.expediente.codigo}, ${x.expediente.relacion})` : ''}
                  {x.usuario ? ` · ${x.usuario.nombreCompleto}` : ''}
                  {x.etapa ? ` · Etapa ${x.etapa.orden}` : ''}
                  {x.motivo ? ` · ${x.motivo.descripcion}` : ''}
                  {x.comentario ? ` · «${x.comentario}»` : ''}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}
    </section>
  );
}
