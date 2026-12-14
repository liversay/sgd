import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import {
  CLASES_VALOR,
  ESTADOS_DOCUMENTO,
  SEMAFOROS,
  type CategoriaDocumento,
  type ClaseValor,
} from '@sgd/shared';
import { Pagina } from '@/components/marco';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Campo } from '@/components/ui/campo';
import { EstadoCarga, EstadoError, EstadoVacio, EstadosConsulta } from '@/components/ui/estados';
import { Input, Select } from '@/components/ui/input';
import { Paginacion, Pestanas } from '@/components/ui/navegacion';
import { ListaResumen, PanelDetalle } from '@/components/ui/paneles';
import { ResumenErrores, type Errores } from '@/components/ui/resumen-errores';
import { Tabla, Td, Th, ThOrdenable, useOrden } from '@/components/ui/tabla';
import { DatosDocumento } from '@/features/documentos/DatosDocumento';
import { usePermiso } from '@/features/autorizacion/usePermiso';
import {
  ORDENES,
  consultarDocumentos,
  filtroPara,
  lineaDeTiempo,
  rutaExportacion,
  seguimientoDe,
  type FilaConsulta,
  type FiltroConsulta,
} from '@/lib/consulta-api';
import { SEMAFORO, estadoDe, fecha, fechaHora, irAInicio } from '@/lib/formato';
import { maximo, patron, validar } from '@/lib/validacion';

const NOMBRE_CATEGORIA: Record<CategoriaDocumento, string> = {
  ADMINISTRATIVO: 'Administrativos',
  VALOR: 'De valor',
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
const CLASE_VALOR: Record<ClaseValor, string> = {
  ORDEN_COMPRA: 'Órdenes de compra',
  COBRO: 'Cobros',
  CONTRATO: 'Contratos',
  OTRO: 'Otros',
};
/** El orden no es un criterio: solo cambia cómo vienen los resultados. */
const hayCriterio = (f: FiltroConsulta) =>
  [
    f.numero,
    f.q,
    f.estado,
    f.semaforo,
    f.claseValor,
    f.fechaVencimientoDesde,
    f.fechaVencimientoHasta,
  ].some((v) => (v ?? '').trim() !== '');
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
  const [errores, setErrores] = useState<Errores>({});
  const [intento, setIntento] = useState(0);
  const [pagina, setPagina] = useState(1);
  const [seleccionado, setSeleccionado] = useState<string | null>(null);

  // No se lista todo por omisión: la consulta solo corre con al menos un criterio de búsqueda.
  const buscando = hayCriterio(filtro);
  const lista = useQuery({
    queryKey: ['consulta', categoria, filtro, pagina],
    queryFn: () => consultarDocumentos(categoria, filtro, pagina),
    enabled: buscando,
    retry: false,
  });

  const buscar = (e: FormEvent) => {
    e.preventDefault();
    const encontrados: Errores = validar(
      { 'filtro-numero': borrador.numero ?? '', 'filtro-texto': borrador.q ?? '' },
      {
        'filtro-numero': [
          patron(/^[A-Za-z0-9-]*$/, 'El número solo lleva letras, dígitos y guiones'),
        ],
        'filtro-texto': [maximo(200, 'El texto de búsqueda no puede pasar de 200 caracteres')],
      },
    );
    const desde = borrador.fechaVencimientoDesde;
    const hasta = borrador.fechaVencimientoHasta;
    if (desde && hasta && desde > hasta) {
      encontrados['filtro-vence-hasta'] = '«Vence hasta» no puede ser anterior a «Vence desde»';
    }
    if (Object.keys(encontrados).length === 0 && !hayCriterio(borrador)) {
      encontrados['filtro-numero'] =
        categoria === 'VALOR'
          ? 'Indique al menos un criterio: número, texto, estado, semáforo, clase o vencimiento'
          : 'Indique al menos un criterio: número, texto, estado o semáforo';
    }
    setErrores(encontrados);
    setIntento((n) => n + 1);
    if (Object.keys(encontrados).length > 0) return;
    setFiltro(borrador);
    setPagina(1);
    setSeleccionado(null);
  };
  const cambiarCategoria = (c: CategoriaDocumento) => {
    setCategoria(c);
    setBorrador(filtroPara(borrador, c));
    setFiltro(filtroPara(filtro, c));
    setPagina(1);
    setSeleccionado(null);
  };
  const cambio = (campo: keyof FiltroConsulta, valor: string) =>
    setBorrador({ ...borrador, [campo]: valor });
  // El orden se aplica en el acto si ya hay resultados; si no, con la próxima búsqueda.
  const ordenar = (orden: string) => {
    setBorrador({ ...borrador, orden });
    if (buscando) {
      setFiltro({ ...filtro, orden });
      setPagina(1);
    }
  };
  const limpiar = () => {
    setBorrador({});
    setFiltro({});
    setErrores({});
    setPagina(1);
    setSeleccionado(null);
  };

  return (
    <Pagina
      titulo="Consulta de documentos"
      descripcion="Busque un documento, vea dónde está, quién responde y cuánto plazo le queda."
      migas={[{ texto: 'Inicio', alIr: irAInicio }, { texto: 'Consulta' }]}
    >
      <Pestanas
        etiqueta="Categoría a consultar"
        pestanas={categorias.map((c) => ({ id: c.toLowerCase(), etiqueta: NOMBRE_CATEGORIA[c] }))}
        activa={categoria.toLowerCase()}
        alCambiar={(id) => cambiarCategoria(id.toUpperCase() as CategoriaDocumento)}
      >
        <div className="flex flex-col gap-5">
          <ResumenErrores errores={errores} version={intento} />
          <form
            onSubmit={buscar}
            noValidate
            aria-label="Filtros"
            className="tarjeta grid grid-cols-1 items-end gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4"
          >
            <Campo id="filtro-numero" etiqueta="Número" error={errores['filtro-numero']}>
              {(p) => (
                <Input
                  {...p}
                  value={borrador.numero ?? ''}
                  onChange={(e) => cambio('numero', e.target.value)}
                />
              )}
            </Campo>
            <Campo id="filtro-texto" etiqueta="Texto" error={errores['filtro-texto']}>
              {(p) => (
                <Input
                  {...p}
                  value={borrador.q ?? ''}
                  onChange={(e) => cambio('q', e.target.value)}
                />
              )}
            </Campo>
            <Campo id="filtro-estado" etiqueta="Estado">
              {(p) => (
                <Select
                  {...p}
                  value={borrador.estado ?? ''}
                  onChange={(e) => cambio('estado', e.target.value)}
                >
                  <option value="">Todos</option>
                  {ESTADOS_DOCUMENTO.map((x) => (
                    <option key={x} value={x}>
                      {estadoDe(x).texto}
                    </option>
                  ))}
                </Select>
              )}
            </Campo>
            <Campo id="filtro-semaforo" etiqueta="Semáforo">
              {(p) => (
                <Select
                  {...p}
                  value={borrador.semaforo ?? ''}
                  onChange={(e) => cambio('semaforo', e.target.value)}
                >
                  <option value="">Todos</option>
                  {SEMAFOROS.map((x) => (
                    <option key={x} value={x}>
                      {SEMAFORO[x]!.texto}
                    </option>
                  ))}
                </Select>
              )}
            </Campo>
            {categoria === 'VALOR' && (
              <>
                <Campo id="filtro-clase" etiqueta="Clase de valor">
                  {(p) => (
                    <Select
                      {...p}
                      value={borrador.claseValor ?? ''}
                      onChange={(e) => cambio('claseValor', e.target.value)}
                    >
                      <option value="">Todas</option>
                      {CLASES_VALOR.map((x) => (
                        <option key={x} value={x}>
                          {CLASE_VALOR[x]}
                        </option>
                      ))}
                    </Select>
                  )}
                </Campo>
                <Campo id="filtro-vence-desde" etiqueta="Vence desde">
                  {(p) => (
                    <Input
                      {...p}
                      type="date"
                      value={borrador.fechaVencimientoDesde ?? ''}
                      onChange={(e) => cambio('fechaVencimientoDesde', e.target.value)}
                    />
                  )}
                </Campo>
                <Campo
                  id="filtro-vence-hasta"
                  etiqueta="Vence hasta"
                  error={errores['filtro-vence-hasta']}
                >
                  {(p) => (
                    <Input
                      {...p}
                      type="date"
                      value={borrador.fechaVencimientoHasta ?? ''}
                      onChange={(e) => cambio('fechaVencimientoHasta', e.target.value)}
                    />
                  )}
                </Campo>
              </>
            )}
            <Campo id="filtro-orden" etiqueta="Ordenar por">
              {(p) => (
                <Select
                  {...p}
                  value={borrador.orden ?? ''}
                  onChange={(e) => ordenar(e.target.value)}
                >
                  {ORDENES[categoria].map((o) => (
                    <option key={o.valor} value={o.valor}>
                      {o.texto}
                    </option>
                  ))}
                </Select>
              )}
            </Campo>
            <div className="flex flex-wrap gap-3 lg:col-span-4">
              <Button type="submit">Buscar</Button>
              <Button variant="secondary" onClick={limpiar}>
                Limpiar filtros
              </Button>
              {puede('SEGUIMIENTO', 'EXPORTAR', categoria) && (
                <Button
                  variant="secondary"
                  disabled={!buscando}
                  onClick={() => window.open(rutaExportacion(categoria, filtro))}
                >
                  Exportar CSV
                </Button>
              )}
            </div>
          </form>

          {!buscando && (
            <EstadoVacio texto="Indique un criterio y pulse «Buscar» para ver los documentos que coinciden." />
          )}
          {buscando && (
            <EstadosConsulta
              consulta={lista}
              vacio={(d) => d.datos.length === 0}
              textoVacio="No hay documentos que coincidan."
              textoCarga="Buscando documentos…"
            >
              {(d) => (
                <>
                  <p aria-live="polite" className="text-muted-foreground">
                    {d.paginacion.total} documento(s) encontrados.
                  </p>
                  {/* Otro orden del servidor deja sin efecto el que se eligió en un encabezado. */}
                  <TablaResultados
                    key={filtro.orden ?? ''}
                    filas={d.datos}
                    alAbrir={setSeleccionado}
                  />
                  <Paginacion
                    pagina={d.paginacion.pagina}
                    totalPaginas={d.paginacion.totalPaginas}
                    alCambiar={setPagina}
                  />
                </>
              )}
            </EstadosConsulta>
          )}

          {seleccionado && (
            <Seguimiento
              key={seleccionado}
              categoria={categoria}
              id={seleccionado}
              alCerrar={() => setSeleccionado(null)}
            />
          )}
        </div>
      </Pestanas>
    </Pagina>
  );
}

function TablaResultados({
  filas,
  alAbrir,
}: {
  filas: FilaConsulta[];
  alAbrir: (id: string) => void;
}) {
  const {
    orden,
    alternar,
    filas: ordenadas,
  } = useOrden(filas, (f, k) =>
    k === 'asunto'
      ? titulo(f)
      : k === 'vence'
        ? f.oficinaVenceEn
        : k === 'estado'
          ? f.estado
          : f.numero,
  );
  return (
    <Tabla titulo="Documentos encontrados">
      <thead>
        <tr>
          <ThOrdenable clave="numero" orden={orden} alOrdenar={alternar}>
            Número
          </ThOrdenable>
          <Th>Tipo</Th>
          <ThOrdenable clave="asunto" orden={orden} alOrdenar={alternar}>
            Asunto o tercero
          </ThOrdenable>
          <ThOrdenable clave="estado" orden={orden} alOrdenar={alternar}>
            Estado
          </ThOrdenable>
          <Th>Oficina</Th>
          <ThOrdenable clave="vence" orden={orden} alOrdenar={alternar}>
            Plazo
          </ThOrdenable>
          <Th>
            <span className="sr-only">Acciones</span>
          </Th>
        </tr>
      </thead>
      <tbody>
        {ordenadas.map((f) => (
          <tr key={f.id} className="cursor-pointer" onClick={() => alAbrir(f.id)}>
            <Td className="font-semibold whitespace-nowrap">{f.numero}</Td>
            <Td>{f.tipo.nombre}</Td>
            <Td>{titulo(f)}</Td>
            <Td>
              <Badge variant={estadoDe(f.estado).variante}>{estadoDe(f.estado).texto}</Badge>
            </Td>
            <Td>{f.areaActual?.nombre ?? '—'}</Td>
            <Td>
              {f.semaforo && (
                <Badge variant={SEMAFORO[f.semaforo]!.variante}>
                  {SEMAFORO[f.semaforo]!.texto}
                </Badge>
              )}
              <span className="text-muted-foreground block text-sm">{fecha(f.oficinaVenceEn)}</span>
            </Td>
            <Td>
              <Button
                variant="secondary"
                tamano="compacto"
                aria-label={`Seguimiento de ${f.numero}`}
                onClick={(e) => {
                  e.stopPropagation();
                  alAbrir(f.id);
                }}
              >
                Seguimiento
              </Button>
            </Td>
          </tr>
        ))}
      </tbody>
    </Tabla>
  );
}

function Seguimiento({
  categoria,
  id,
  alCerrar,
}: {
  categoria: CategoriaDocumento;
  id: string;
  alCerrar: () => void;
}) {
  const seguimiento = useQuery({
    queryKey: ['seguimiento', categoria, id],
    queryFn: () => seguimientoDe(categoria, id),
    retry: false,
  });
  const linea = useQuery({
    queryKey: ['linea-tiempo', categoria, id],
    queryFn: () => lineaDeTiempo(categoria, id),
    retry: false,
  });

  if (seguimiento.isPending) return <EstadoCarga texto="Cargando el seguimiento…" />;
  if (seguimiento.isError) return <EstadoError mensaje={seguimiento.error.message} />;
  const s = seguimiento.data;
  return (
    <PanelDetalle
      titulo={s.documento.numero}
      aria-label={`Seguimiento de ${s.documento.numero}`}
      alCerrar={alCerrar}
    >
      <ListaResumen
        filas={[
          [
            'Estado',
            <Badge key="e" variant={estadoDe(s.estado).variante}>
              {estadoDe(s.estado).texto}
            </Badge>,
          ],
          [
            'Etapa',
            s.etapa
              ? `Etapa ${s.etapa.orden}: ${s.etapa.nombre}`
              : s.conElRegistrador
                ? 'Con el registrador'
                : '—',
          ],
          ['Oficina', s.areaActual?.nombre ?? '—'],
          ['Vence', fecha(s.oficinaVenceEn)],
        ]}
      />
      {s.responsables.length > 0 && (
        <p>Responde: {s.responsables.map((r) => r.nombreCompleto).join(', ')}</p>
      )}
      {s.tiempoEnOficina && (
        <div className="flex flex-wrap items-center gap-3">
          <p>
            {s.tiempoEnOficina.diasHabiles} de {s.tiempoEnOficina.plazoDias} días hábiles (
            {s.tiempoEnOficina.porcentaje} %)
          </p>
          {s.semaforo && (
            <Badge variant={SEMAFORO[s.semaforo]!.variante}>{SEMAFORO[s.semaforo]!.texto}</Badge>
          )}
        </div>
      )}
      {s.recorrido.length > 0 && (
        <div className="flex flex-col gap-2">
          <h4 className="text-lg">Recorrido por el flujo</h4>
          <ol className="flex flex-wrap gap-2" aria-label="Recorrido por el flujo">
            {s.recorrido.map((e) => (
              <li key={e.orden}>
                <Badge
                  variant={
                    e.estado === 'actual'
                      ? 'default'
                      : e.estado === 'completada'
                        ? 'success'
                        : 'secondary'
                  }
                >
                  {e.orden}. {e.nombre} ({e.estado})
                </Badge>
              </li>
            ))}
          </ol>
        </div>
      )}
      <DatosDocumento categoria={categoria} id={id} />
      <h4 className="text-base">Línea de tiempo</h4>
      {linea.isPending && <EstadoCarga texto="Cargando la línea de tiempo…" />}
      {linea.isError && <EstadoError mensaje={linea.error.message} />}
      <ol className="border-border flex flex-col border-l-2" aria-label="Línea de tiempo">
        {linea.data?.map((x, i) => (
          <li key={`${x.ocurridoEn}-${i}`} className="py-2 pl-4">
            <span className="text-muted-foreground block text-sm">{fechaHora(x.ocurridoEn)}</span>
            {ACCION[x.accion] ?? x.accion}
            {x.expediente ? ` (${x.expediente.codigo}, ${x.expediente.relacion})` : ''}
            {x.usuario ? ` · ${x.usuario.nombreCompleto}` : ''}
            {x.etapa ? ` · Etapa ${x.etapa.orden}` : ''}
            {x.motivo ? ` · ${x.motivo.descripcion}` : ''}
            {x.comentario ? ` · «${x.comentario}»` : ''}
          </li>
        ))}
      </ol>
    </PanelDetalle>
  );
}
