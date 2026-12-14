import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { usePermiso } from '@/features/autorizacion/usePermiso';
import {
  consultarBitacora,
  eventoDeBitacora,
  listarSellos,
  rutaDescargaSello,
  rutaExportacionBitacora,
  verificarBitacora,
  type FiltroBitacora,
} from '@/lib/auditoria-api';

const fecha = (iso: string) =>
  new Date(iso).toLocaleString('es-PA', { timeZone: 'America/Panama' });

/** Bitácora, sellos diarios y verificación de integridad (docs/05 §5.14 y §6.8; BR-70 a BR-75). */
export function PantallaAuditoria() {
  const puede = usePermiso();
  const [borrador, setBorrador] = useState<FiltroBitacora>({});
  const [filtro, setFiltro] = useState<FiltroBitacora>({});
  const [seleccionado, setSeleccionado] = useState<number | null>(null);

  const bitacora = useInfiniteQuery({
    queryKey: ['bitacora', filtro],
    queryFn: ({ pageParam }) => consultarBitacora(filtro, pageParam),
    initialPageParam: null as number | null,
    getNextPageParam: (ultima) => ultima.siguiente,
    retry: false,
  });
  const evento = useQuery({
    queryKey: ['bitacora-evento', seleccionado],
    queryFn: () => eventoDeBitacora(seleccionado!),
    enabled: seleccionado !== null,
  });
  const sellos = useQuery({ queryKey: ['sellos'], queryFn: listarSellos, retry: false });
  const verificar = useMutation({ mutationFn: () => verificarBitacora() });

  const buscar = (e: FormEvent) => {
    e.preventDefault();
    setFiltro(borrador);
    setSeleccionado(null);
  };
  const campo = (k: keyof FiltroBitacora, etiqueta: string, tipo = 'text') => (
    <label className="flex flex-col gap-1 text-sm">
      {etiqueta}
      <Input
        type={tipo}
        aria-label={etiqueta}
        value={borrador[k] ?? ''}
        onChange={(e) => setBorrador({ ...borrador, [k]: e.target.value })}
      />
    </label>
  );
  const v = verificar.data;
  const eventos = bitacora.data?.pages.flatMap((p) => p.datos) ?? [];

  return (
    <section aria-labelledby="titulo-auditoria" className="flex flex-col gap-4">
      <h2 id="titulo-auditoria" className="text-xl font-semibold">
        Auditoría
      </h2>

      {puede('AUDITORIA', 'VERIFICAR') && (
        <Card>
          <CardContent className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <Button disabled={verificar.isPending} onClick={() => verificar.mutate()}>
                Verificar integridad
              </Button>
              {v && (
                <Badge variant={v.integra ? 'secondary' : 'destructive'}>
                  {v.integra ? 'Cadena íntegra' : 'Alteración detectada'}
                </Badge>
              )}
            </div>
            {v && (
              <p className="text-sm" role="status">
                {v.eventosVerificados} eventos verificados en {v.duracionMs} ms
                {v.primerEventoInvalido
                  ? `. Primer evento inválido: n.º ${v.primerEventoInvalido.id} (${v.primerEventoInvalido.accion})`
                  : ''}
              </p>
            )}
            {verificar.isError && (
              <p role="alert" className="text-destructive text-sm">
                {verificar.error.message}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      <form onSubmit={buscar} aria-label="Filtros" className="flex flex-wrap items-end gap-2">
        {campo('accion', 'Acción')}
        {campo('entidad', 'Entidad')}
        {campo('numeroDocumento', 'Número de documento')}
        {campo('ocurridoDesde', 'Desde', 'date')}
        {campo('ocurridoHasta', 'Hasta', 'date')}
        <Button type="submit">Buscar</Button>
        {puede('AUDITORIA', 'EXPORTAR') && (
          <Button variant="outline" onClick={() => window.open(rutaExportacionBitacora(filtro))}>
            Exportar CSV
          </Button>
        )}
      </form>

      {bitacora.isError && (
        <p role="alert" className="text-destructive">
          {bitacora.error.message}
        </p>
      )}
      {bitacora.data && eventos.length === 0 && (
        <p className="text-muted-foreground">No hay eventos que coincidan.</p>
      )}
      <ul className="flex flex-col gap-1">
        {eventos.map((e) => (
          <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>
              n.º {e.id} · {fecha(e.ocurridoEn)} · <strong>{e.accion}</strong> · {e.entidad}
              {e.documento?.numero ? ` · ${e.documento.numero}` : ''}
              {e.usuario ? ` · ${e.usuario.nombreCompleto}` : ' · Sistema'}
            </span>
            <Button
              variant="outline"
              aria-label={`Ver el evento ${e.id}`}
              onClick={() => setSeleccionado(e.id)}
            >
              Detalle
            </Button>
          </li>
        ))}
      </ul>
      {bitacora.hasNextPage && (
        <Button
          variant="outline"
          disabled={bitacora.isFetchingNextPage}
          onClick={() => void bitacora.fetchNextPage()}
        >
          Cargar más
        </Button>
      )}

      {seleccionado && evento.data && (
        <Card aria-label={`Evento ${evento.data.id}`}>
          <CardContent className="flex flex-col gap-2 text-sm">
            <h3 className="font-semibold">Evento n.º {evento.data.id}</h3>
            <p>Hash: {evento.data.hash}</p>
            <p>IP: {evento.data.ip ?? '—'}</p>
            <pre className="overflow-x-auto" aria-label="Antes">
              {JSON.stringify(evento.data.antes ?? null, null, 2)}
            </pre>
            <pre className="overflow-x-auto" aria-label="Después">
              {JSON.stringify(evento.data.despues ?? null, null, 2)}
            </pre>
          </CardContent>
        </Card>
      )}

      <h3 className="font-semibold">Sellos diarios</h3>
      {sellos.isError && (
        <p role="alert" className="text-destructive text-sm">
          {sellos.error.message}
        </p>
      )}
      <ul className="flex flex-col gap-1 text-sm" aria-label="Sellos diarios">
        {sellos.data?.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {fecha(s.generadoEn)} · hasta el evento {s.ultimoBitacoraId} · {s.notificados}{' '}
              avisados
            </span>
            {puede('AUDITORIA', 'VERIFICAR') && (
              <Button variant="outline" onClick={() => window.open(rutaDescargaSello(s.id))}>
                Descargar sello {s.id}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
