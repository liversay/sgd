import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import type { CategoriaDocumento } from '@sgd/shared';
import { Pagina } from '@/components/marco';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Campo } from '@/components/ui/campo';
import { EstadoError, EstadoVacio, EstadosConsulta } from '@/components/ui/estados';
import { Input } from '@/components/ui/input';
import { Pestanas, Segmentos } from '@/components/ui/navegacion';
import { ListaResumen, PanelDetalle } from '@/components/ui/paneles';
import { Tabla, Td, Th, ThOrdenable, useOrden } from '@/components/ui/tabla';
import { DatosDocumento } from '@/features/documentos/DatosDocumento';
import { usePermiso } from '@/features/autorizacion/usePermiso';
import { SEMAFORO, estadoDe, fecha, irAInicio } from '@/lib/formato';
import {
  documentoDeTramite,
  listarBandeja,
  type AccionTramite,
  type ElementoBandeja,
  type VistaBandeja,
} from '@/lib/tramitacion-api';
import { ETIQUETAS, PanelAccion } from './PanelAccion';

const ACCIONES: AccionTramite[] = [
  'aprobar',
  'rechazar',
  'devolver',
  'reenviar',
  'reasignar',
  'archivar',
  'anular',
];
const CRITICAS: AccionTramite[] = ['rechazar', 'anular', 'archivar'];
const NOMBRE_CATEGORIA: Record<CategoriaDocumento, string> = {
  ADMINISTRATIVO: 'Administrativos',
  VALOR: 'De valor',
};
const VISTAS: Record<VistaBandeja, string> = {
  propia: 'Pendientes',
  devueltos: 'Devueltos a mi oficina',
  oficina: 'Mi oficina',
};

const titulo = (e: ElementoBandeja) =>
  e.categoria === 'VALOR' ? (e.tercero?.razonSocial ?? '') : (e.asunto ?? '');
/** Bandejas de lo que espera una acción del usuario y panel de acciones del documento (BR-35, BR-36, BR-41). */
export function PantallaBandeja() {
  const puede = usePermiso();
  const corrige = (c: CategoriaDocumento) =>
    puede('REGISTRO', 'VER', c) && puede('REGISTRO', 'EDITAR', c);
  const categorias = (['ADMINISTRATIVO', 'VALOR'] as CategoriaDocumento[]).filter(
    (c) => puede('TRAMITACION', 'VER', c) || corrige(c),
  );
  const vistaInicial = (c: CategoriaDocumento): VistaBandeja =>
    puede('TRAMITACION', 'VER', c) ? 'propia' : 'devueltos';
  const [categoria, setCategoria] = useState<CategoriaDocumento>(categorias[0] ?? 'ADMINISTRATIVO');
  // Sin elección de la persona, la vista la deciden sus permisos (que pueden llegar después).
  const [vistaElegida, setVista] = useState<VistaBandeja | null>(null);
  const vista = vistaElegida ?? vistaInicial(categoria);
  const [seleccionado, setSeleccionado] = useState<string | null>(null);
  const [accion, setAccion] = useState<AccionTramite | null>(null);
  const [numero, setNumero] = useState('');

  const lista = useQuery({
    queryKey: ['bandeja', categoria, vista],
    queryFn: () => listarBandeja(categoria, vista),
  });
  const detalle = useQuery({
    queryKey: ['documento-tramite', seleccionado],
    queryFn: () => documentoDeTramite(categoria, seleccionado!),
    enabled: seleccionado !== null,
  });

  const cambiar = (c: CategoriaDocumento, v: VistaBandeja) => {
    setCategoria(c);
    setVista(v);
    setSeleccionado(null);
    setAccion(null);
  };
  const vistas: VistaBandeja[] = [
    ...(puede('TRAMITACION', 'VER', categoria) ? (['propia'] as const) : []),
    ...(puede('REGISTRO', 'VER', categoria) ? (['devueltos'] as const) : []),
    ...(puede('TRAMITACION', 'REASIGNAR', categoria) ? (['oficina'] as const) : []),
  ];

  return (
    <Pagina
      titulo="Bandeja"
      descripcion="Los documentos que esperan una acción suya o de su oficina."
      migas={[{ texto: 'Inicio', alIr: irAInicio }, { texto: 'Bandeja' }]}
    >
      <Pestanas
        etiqueta="Categoría de documentos"
        pestanas={categorias.map((c) => ({ id: c.toLowerCase(), etiqueta: NOMBRE_CATEGORIA[c] }))}
        activa={categoria.toLowerCase()}
        alCambiar={(id) => {
          const c = id.toUpperCase() as CategoriaDocumento;
          cambiar(c, vistaInicial(c));
        }}
      >
        <div className="flex flex-col gap-5">
          <Segmentos
            etiqueta="Bandeja a consultar"
            opciones={vistas.map((v) => ({ id: v, etiqueta: VISTAS[v] }))}
            valor={vista}
            alCambiar={(v) => cambiar(categoria, v)}
          />

          <Campo id="buscar-numero" etiqueta="Buscar por número de documento" className="max-w-sm">
            {(p) => (
              <Input
                {...p}
                type="search"
                placeholder="Por ejemplo, SGD-2026-000109 o 109"
                value={numero}
                onChange={(e) => setNumero(e.target.value)}
              />
            )}
          </Campo>

          <EstadosConsulta
            consulta={lista}
            textoVacio="No hay documentos en esta bandeja."
            textoCarga="Cargando la bandeja…"
          >
            {(filas) => {
              const buscado = numero.trim().toLowerCase();
              const visibles = buscado
                ? filas.filter((f) => f.numero.toLowerCase().includes(buscado))
                : filas;
              return visibles.length === 0 ? (
                <EstadoVacio
                  texto={`Ningún documento de esta bandeja coincide con «${numero.trim()}».`}
                />
              ) : (
                <TablaBandeja
                  filas={visibles}
                  seleccionado={seleccionado}
                  alAbrir={(id) => {
                    setSeleccionado(id);
                    setAccion(null);
                  }}
                />
              );
            }}
          </EstadosConsulta>

          {seleccionado && detalle.isError && <EstadoError mensaje={detalle.error.message} />}
          {seleccionado && detalle.data && (
            <PanelDetalle
              titulo={detalle.data.numero}
              aria-label={`Documento ${detalle.data.numero}`}
              alCerrar={() => setSeleccionado(null)}
            >
              <ListaResumen
                filas={[
                  [
                    'Estado',
                    <Badge key="e" variant={estadoDe(detalle.data.estado).variante}>
                      {estadoDe(detalle.data.estado).texto}
                    </Badge>,
                  ],
                  [
                    'Etapa',
                    detalle.data.etapaActual
                      ? `Etapa ${detalle.data.etapaActual.orden}: ${detalle.data.etapaActual.nombre}`
                      : 'Con la oficina de origen',
                  ],
                  ['Oficina', detalle.data.areaActual?.nombre ?? '—'],
                  ['A cargo de', detalle.data.responsable?.nombreCompleto ?? 'Sin asignar'],
                  ['Vence', fecha(detalle.data.oficinaVenceEn)],
                ]}
              />
              {accion ? (
                <PanelAccion
                  categoria={categoria}
                  documentoId={seleccionado}
                  numero={detalle.data.numero}
                  accion={accion}
                  onCerrar={() => setAccion(null)}
                />
              ) : (
                <div className="flex flex-wrap gap-3" role="group" aria-label="Acciones">
                  {ACCIONES.filter((a) =>
                    detalle.data.accionesDisponibles.includes(a.toUpperCase()),
                  ).map((a) => (
                    <Button
                      key={a}
                      variant={CRITICAS.includes(a) ? 'warning' : 'primary'}
                      onClick={() => setAccion(a)}
                    >
                      {ETIQUETAS[a]}
                    </Button>
                  ))}
                  {detalle.data.accionesDisponibles.length === 0 && (
                    <p className="text-muted-foreground">
                      No tiene acciones disponibles sobre este documento.
                    </p>
                  )}
                </div>
              )}
              <DatosDocumento key={seleccionado} categoria={categoria} id={seleccionado} />
            </PanelDetalle>
          )}
        </div>
      </Pestanas>
    </Pagina>
  );
}

/** Lo más urgente primero: por fecha de vencimiento, y sin plazo al final. */
const porUrgencia = (filas: ElementoBandeja[]) =>
  [...filas].sort((a, b) =>
    a.oficinaVenceEn === b.oficinaVenceEn
      ? 0
      : !a.oficinaVenceEn
        ? 1
        : !b.oficinaVenceEn
          ? -1
          : a.oficinaVenceEn.localeCompare(b.oficinaVenceEn),
  );

function TablaBandeja({
  filas,
  seleccionado,
  alAbrir,
}: {
  filas: ElementoBandeja[];
  seleccionado: string | null;
  alAbrir: (id: string) => void;
}) {
  const {
    orden,
    alternar,
    filas: ordenadas,
  } = useOrden(
    useMemo(() => porUrgencia(filas), [filas]),
    (f, k) =>
      k === 'etapa'
        ? (f.etapaActual?.orden ?? 0)
        : k === 'asunto'
          ? titulo(f)
          : k === 'vence'
            ? f.oficinaVenceEn
            : f.numero,
  );
  return (
    <Tabla titulo="Documentos de la bandeja">
      <thead>
        <tr>
          <ThOrdenable clave="numero" orden={orden} alOrdenar={alternar}>
            Número
          </ThOrdenable>
          <Th>Tipo</Th>
          <ThOrdenable clave="asunto" orden={orden} alOrdenar={alternar}>
            Asunto o tercero
          </ThOrdenable>
          <ThOrdenable clave="etapa" orden={orden} alOrdenar={alternar}>
            Etapa
          </ThOrdenable>
          <ThOrdenable clave="vence" orden={orden} alOrdenar={alternar}>
            Plazo
          </ThOrdenable>
          <Th>
            <span className="sr-only">Acciones</span>
          </Th>
        </tr>
      </thead>
      <tbody>
        {ordenadas.map((e) => (
          <tr
            key={e.id}
            data-seleccionada={e.id === seleccionado || undefined}
            className={
              e.id === seleccionado
                ? 'bg-primary-suave'
                : e.semaforo === 'VENCIDO'
                  ? 'bg-destructive-suave/60'
                  : undefined
            }
          >
            <Td className="font-semibold whitespace-nowrap">{e.numero}</Td>
            <Td>{e.tipo.nombre}</Td>
            <Td>
              {titulo(e)}
              {e.responsable && (
                <span className="text-muted-foreground block text-sm">
                  A cargo de {e.responsable.nombreCompleto}
                </span>
              )}
            </Td>
            <Td>{e.etapaActual ? `Etapa ${e.etapaActual.orden}: ${e.etapaActual.nombre}` : '—'}</Td>
            <Td>
              {e.semaforo && (
                <Badge variant={SEMAFORO[e.semaforo]!.variante}>
                  {SEMAFORO[e.semaforo]!.texto}
                </Badge>
              )}
              <span className="text-muted-foreground block text-sm">{fecha(e.oficinaVenceEn)}</span>
            </Td>
            <Td>
              <Button
                variant="secondary"
                tamano="compacto"
                aria-label={`Abrir ${e.numero}`}
                onClick={() => alAbrir(e.id)}
              >
                Abrir
              </Button>
            </Td>
          </tr>
        ))}
      </tbody>
    </Tabla>
  );
}
