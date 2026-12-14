import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useInterfaz } from '@/components/interfaz';
import { Pagina, Seccion2 } from '@/components/marco';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Campo } from '@/components/ui/campo';
import { EstadoCarga, EstadoError, EstadoVacio, EstadosConsulta } from '@/components/ui/estados';
import { Input, Select } from '@/components/ui/input';
import { PanelDetalle } from '@/components/ui/paneles';
import { ResumenErrores, type Errores } from '@/components/ui/resumen-errores';
import { Tabla, Td, Th } from '@/components/ui/tabla';
import { EVENTOS_AUTOMATICOS, EVENTOS_BITACORA, eventoEs } from '@/lib/etiquetas';
import { fechaHora, irAInicio } from '@/lib/formato';
import { usePermiso } from '@/features/autorizacion/usePermiso';
import {
  consultarBitacora,
  eventoDeBitacora,
  listarProcesos,
  listarSellos,
  rutaDescargaSello,
  rutaExportacionBitacora,
  verificarBitacora,
  type FiltroBitacora,
  type Proceso,
} from '@/lib/auditoria-api';

const NOMBRE_PROCESO: Record<Proceso['nombre'], string> = {
  plazos: 'Recálculo de plazos y semáforos',
  sello: 'Sello diario de la bitácora',
};
const SITUACION: Record<
  Proceso['situacion'],
  { texto: string; variante: 'success' | 'secondary' | 'destructive' | 'warning' }
> = {
  OK: { texto: 'Al día', variante: 'success' },
  SIN_EJECUTAR: { texto: 'Sin ejecutar', variante: 'secondary' },
  FALLANDO: { texto: 'Con fallos', variante: 'destructive' },
  ATRASADO: { texto: 'Atrasado', variante: 'warning' },
};

/** Bitácora, sellos diarios y verificación de integridad (docs/05 §5.14 y §6.8; BR-70 a BR-75). */
export function PantallaAuditoria() {
  const puede = usePermiso();
  const { confirmar, avisar } = useInterfaz();
  const [borrador, setBorrador] = useState<FiltroBitacora>({});
  const [filtro, setFiltro] = useState<FiltroBitacora>({});
  const [errores, setErrores] = useState<Errores>({});
  const [intento, setIntento] = useState(0);
  const [seleccionado, setSeleccionado] = useState<number | null>(null);
  const [verAutomaticos, setVerAutomaticos] = useState(false);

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
  const procesos = useQuery({ queryKey: ['procesos'], queryFn: listarProcesos, retry: false });
  const verificar = useMutation({
    mutationFn: () => verificarBitacora(),
    onSuccess: (r) =>
      avisar(
        r.integra ? 'exito' : 'error',
        r.integra
          ? 'Se verificó la bitácora: la cadena está íntegra.'
          : 'La verificación encontró una alteración en la bitácora.',
      ),
    onError: (e) => avisar('error', e.message),
  });

  const buscar = (e: FormEvent) => {
    e.preventDefault();
    const d = borrador.ocurridoDesde ?? '';
    const h = borrador.ocurridoHasta ?? '';
    const encontrados: Errores =
      d && h && d > h
        ? { 'f-ocurridoHasta': 'La fecha «Hasta» no puede ser anterior a «Desde»' }
        : {};
    setErrores(encontrados);
    setIntento((n) => n + 1);
    if (Object.keys(encontrados).length > 0) return;
    setFiltro(borrador);
    setSeleccionado(null);
  };
  const lanzarVerificacion = async () => {
    const ok = await confirmar({
      titulo: '¿Verificar la integridad de la bitácora?',
      mensaje:
        'Se recalcula la cadena completa desde el primer evento. Puede tardar unos segundos y la verificación queda registrada.',
      confirmar: 'Verificar la bitácora',
    });
    if (ok) verificar.mutate();
  };
  const campo = (k: keyof FiltroBitacora, etiqueta: string, tipo = 'text') => (
    <Campo id={`f-${k}`} etiqueta={etiqueta} error={errores[`f-${k}`]}>
      {(p) => (
        <Input
          {...p}
          type={tipo}
          value={borrador[k] ?? ''}
          onChange={(e) => setBorrador({ ...borrador, [k]: e.target.value })}
        />
      )}
    </Campo>
  );
  const v = verificar.data;
  const todos = bitacora.data?.pages.flatMap((p) => p.datos) ?? [];
  // Los recálculos de plazo los hace el sistema solo: se ocultan salvo que se pidan o se filtre por ellos.
  const esAutomatico = (accion: string) => EVENTOS_AUTOMATICOS.includes(accion);
  const eventos =
    verAutomaticos || filtro.accion ? todos : todos.filter((e) => !esAutomatico(e.accion));
  const ocultos = todos.length - eventos.length;

  return (
    <Pagina
      titulo="Auditoría"
      descripcion="Cada acción del sistema queda en una bitácora de solo inserción, encadenada con hash."
      migas={[{ texto: 'Inicio', alIr: irAInicio }, { texto: 'Auditoría' }]}
    >
      {puede('AUDITORIA', 'VERIFICAR') && (
        <Seccion2 id="titulo-verificacion" titulo="Integridad de la bitácora">
          <div className="flex flex-wrap items-center gap-4">
            <Button disabled={verificar.isPending} onClick={() => void lanzarVerificacion()}>
              {verificar.isPending ? 'Verificando…' : 'Verificar integridad'}
            </Button>
            {v && (
              <Badge variant={v.integra ? 'success' : 'destructive'}>
                {v.integra ? 'Cadena íntegra' : 'Alteración detectada'}
              </Badge>
            )}
          </div>
          {v && (
            <p role="status">
              {v.eventosVerificados} eventos verificados en {v.duracionMs} ms
              {v.primerEventoInvalido
                ? `. Primer evento inválido: n.º ${v.primerEventoInvalido.id} (${v.primerEventoInvalido.accion})`
                : ''}
            </p>
          )}
        </Seccion2>
      )}

      <Seccion2
        id="titulo-procesos"
        titulo="Procesos automáticos"
        descripcion="Cómo les fue desde que se inició el servidor."
      >
        <EstadosConsulta
          consulta={procesos}
          textoVacio="El servidor no informa procesos."
          textoCarga="Cargando los procesos…"
        >
          {(filas) => (
            <ul className="flex flex-col" aria-label="Procesos automáticos">
              {filas.map((p) => (
                <li key={p.nombre} className="border-border flex flex-col gap-1 border-b py-2">
                  <span className="flex flex-wrap items-center gap-3">
                    <span className="font-medium">{NOMBRE_PROCESO[p.nombre]}</span>
                    <Badge variant={SITUACION[p.situacion].variante}>
                      {SITUACION[p.situacion].texto}
                    </Badge>
                  </span>
                  <span className="text-muted-foreground text-sm">
                    {p.ultimoExito
                      ? `Última ejecución correcta: ${fechaHora(p.ultimoExito)}`
                      : 'Todavía no hay una ejecución correcta'}{' '}
                    · cada {p.intervaloMinutos} min · {p.fallos} fallos en {p.ejecuciones}{' '}
                    ejecuciones
                  </span>
                  {p.situacion === 'FALLANDO' && p.ultimoFallo && (
                    <span className="text-destructive text-sm">
                      Último fallo: {fechaHora(p.ultimoFallo)} · {p.ultimoError}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </EstadosConsulta>
      </Seccion2>

      <Seccion2
        id="titulo-sellos"
        titulo="Sellos diarios"
        descripcion="Guarde un sello fuera del sistema para poder detectar una cadena recalculada."
      >
        <EstadosConsulta
          consulta={sellos}
          textoVacio="Todavía no hay sellos."
          textoCarga="Cargando los sellos…"
        >
          {(filas) => (
            <ul className="flex flex-col" aria-label="Sellos diarios">
              {filas.map((s) => (
                <li
                  key={s.id}
                  className="border-border flex flex-wrap items-center justify-between gap-3 border-b py-2"
                >
                  <span>
                    {fechaHora(s.generadoEn)} · hasta el evento {s.ultimoBitacoraId} ·{' '}
                    {s.notificados} avisados
                  </span>
                  {puede('AUDITORIA', 'VERIFICAR') && (
                    <Button
                      variant="secondary"
                      tamano="compacto"
                      onClick={() => window.open(rutaDescargaSello(s.id))}
                    >
                      Descargar sello {s.id}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </EstadosConsulta>
      </Seccion2>

      <Seccion2 id="titulo-eventos" titulo="Eventos">
        <ResumenErrores errores={errores} version={intento} />
        <form
          onSubmit={buscar}
          noValidate
          aria-label="Filtros"
          className="tarjeta grid grid-cols-1 items-end gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3"
        >
          <Campo id="f-accion" etiqueta="Acción">
            {(p) => (
              <Select
                {...p}
                value={borrador.accion ?? ''}
                onChange={(e) => setBorrador({ ...borrador, accion: e.target.value })}
              >
                <option value="">Todas</option>
                {Object.entries(EVENTOS_BITACORA)
                  .sort((a, b) => a[1].localeCompare(b[1], 'es'))
                  .map(([codigo, texto]) => (
                    <option key={codigo} value={codigo}>
                      {texto}
                    </option>
                  ))}
              </Select>
            )}
          </Campo>
          {campo('entidad', 'Entidad')}
          {campo('numeroDocumento', 'Número de documento')}
          {campo('ocurridoDesde', 'Desde', 'date')}
          {campo('ocurridoHasta', 'Hasta', 'date')}
          <div className="flex flex-wrap gap-3">
            <Button type="submit">Buscar</Button>
            {puede('AUDITORIA', 'EXPORTAR') && (
              <Button
                variant="secondary"
                onClick={() => window.open(rutaExportacionBitacora(filtro))}
              >
                Exportar CSV
              </Button>
            )}
          </div>
        </form>

        {bitacora.isPending && <EstadoCarga texto="Cargando la bitácora…" />}
        {bitacora.isError && (
          <EstadoError
            mensaje={bitacora.error.message}
            alReintentar={() => void bitacora.refetch()}
          />
        )}
        {bitacora.data && !filtro.accion && (
          <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm">
            <input
              type="checkbox"
              className="accent-primary size-[1.05rem]"
              checked={verAutomaticos}
              onChange={(e) => setVerAutomaticos(e.target.checked)}
            />
            Mostrar los recálculos automáticos de plazo
            {!verAutomaticos && ocultos > 0 && (
              <span className="text-muted-foreground">({ocultos} ocultos)</span>
            )}
          </label>
        )}
        {bitacora.data && eventos.length === 0 && (
          <EstadoVacio texto="No hay eventos que coincidan." />
        )}
        {eventos.length > 0 && (
          <Tabla titulo="Eventos de la bitácora">
            <thead>
              <tr>
                <Th>N.º</Th>
                <Th>Fecha y hora</Th>
                <Th>Acción</Th>
                <Th>Documento</Th>
                <Th>Usuario</Th>
                <Th>
                  <span className="sr-only">Acciones</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {eventos.map((e) => (
                <tr key={e.id}>
                  <Td>n.º {e.id}</Td>
                  <Td>{fechaHora(e.ocurridoEn)}</Td>
                  <Td>
                    <strong>{eventoEs(e.accion)}</strong>
                  </Td>
                  <Td>{e.documento?.numero ?? '—'}</Td>
                  <Td>{e.usuario?.nombreCompleto ?? 'Sistema'}</Td>
                  <Td>
                    <Button
                      variant="secondary"
                      tamano="compacto"
                      aria-label={`Detalle del evento ${e.id}`}
                      onClick={() => setSeleccionado(e.id)}
                    >
                      Detalle
                    </Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Tabla>
        )}
        {bitacora.hasNextPage && (
          <Button
            variant="secondary"
            className="self-start"
            disabled={bitacora.isFetchingNextPage}
            onClick={() => void bitacora.fetchNextPage()}
          >
            Cargar más
          </Button>
        )}

        {seleccionado && evento.isError && <EstadoError mensaje={evento.error.message} />}
        {seleccionado && evento.data && (
          <PanelDetalle
            key={evento.data.id}
            titulo={`Evento n.º ${evento.data.id}`}
            aria-label={`Evento ${evento.data.id}`}
            alCerrar={() => setSeleccionado(null)}
          >
            <p>
              Acción: {eventoEs(evento.data.accion)}{' '}
              <span className="text-muted-foreground">
                ({evento.data.accion} · {evento.data.entidad})
              </span>
            </p>
            <p className="break-all">Hash: {evento.data.hash}</p>
            <p>IP: {evento.data.ip ?? '—'}</p>
            <div className="grid gap-4 lg:grid-cols-2">
              {(['antes', 'despues'] as const).map((k) => (
                <div key={k}>
                  <h4 className="text-lg">{k === 'antes' ? 'Antes' : 'Después'}</h4>
                  <pre
                    className="bg-muted overflow-x-auto p-3 text-sm"
                    aria-label={k === 'antes' ? 'Antes' : 'Después'}
                  >
                    {JSON.stringify(evento.data[k] ?? null, null, 2)}
                  </pre>
                </div>
              ))}
            </div>
          </PanelDetalle>
        )}
      </Seccion2>
    </Pagina>
  );
}
