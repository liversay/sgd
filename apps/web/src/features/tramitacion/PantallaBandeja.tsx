import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { CategoriaDocumento } from '@sgd/shared';
import { Pagina } from '@/components/marco';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EstadoError, EstadosConsulta } from '@/components/ui/estados';
import { Pestanas } from '@/components/ui/navegacion';
import { ListaResumen, PanelDetalle } from '@/components/ui/paneles';
import { Tabla, Td, Th, ThOrdenable, useOrden } from '@/components/ui/tabla';
import { usePermiso } from '@/features/autorizacion/usePermiso';
import {
  documentoDeTramite,
  listarBandeja,
  type AccionTramite,
  type ElementoBandeja,
  type VistaBandeja,
} from '@/lib/tramitacion-api';
import { ETIQUETAS, PanelAccion } from './PanelAccion';

const SEMAFORO: Record<string, { texto: string; variante: 'success' | 'warning' | 'destructive' }> =
  {
    EN_TIEMPO: { texto: 'En tiempo', variante: 'success' },
    POR_VENCER: { texto: 'Por vencer', variante: 'warning' },
    VENCIDO: { texto: 'Vencido', variante: 'destructive' },
  };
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
const fecha = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString('es-PA', { timeZone: 'America/Panama', dateStyle: 'medium' })
    : '—';

/** Bandejas de lo que espera una acción del usuario y panel de acciones del documento (BR-35, BR-36, BR-41). */
export function PantallaBandeja() {
  const puede = usePermiso();
  const categorias = (['ADMINISTRATIVO', 'VALOR'] as CategoriaDocumento[]).filter((c) =>
    puede('TRAMITACION', 'VER', c),
  );
  const [categoria, setCategoria] = useState<CategoriaDocumento>(categorias[0] ?? 'ADMINISTRATIVO');
  const [vista, setVista] = useState<VistaBandeja>('propia');
  const [seleccionado, setSeleccionado] = useState<string | null>(null);
  const [accion, setAccion] = useState<AccionTramite | null>(null);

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
    'propia',
    ...(puede('REGISTRO', 'VER', categoria) ? (['devueltos'] as const) : []),
    ...(puede('TRAMITACION', 'REASIGNAR', categoria) ? (['oficina'] as const) : []),
  ];

  return (
    <Pagina
      titulo="Bandeja"
      descripcion="Los documentos que esperan una acción suya o de su oficina."
      migas={[
        { texto: 'Inicio', alIr: () => (window.location.hash = '#/inicio') },
        { texto: 'Bandeja' },
      ]}
    >
      <Pestanas
        etiqueta="Categoría de documentos"
        pestanas={categorias.map((c) => ({ id: c.toLowerCase(), etiqueta: NOMBRE_CATEGORIA[c] }))}
        activa={categoria.toLowerCase()}
        alCambiar={(id) => cambiar(id.toUpperCase() as CategoriaDocumento, 'propia')}
      >
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap gap-3" role="group" aria-label="Bandeja a consultar">
            {vistas.map((v) => (
              <Button
                key={v}
                variant={vista === v ? 'primary' : 'secondary'}
                aria-pressed={vista === v}
                onClick={() => cambiar(categoria, v)}
              >
                {VISTAS[v]}
              </Button>
            ))}
          </div>

          <EstadosConsulta
            consulta={lista}
            textoVacio="No hay documentos en esta bandeja."
            textoCarga="Cargando la bandeja…"
          >
            {(filas) => (
              <TablaBandeja
                filas={filas}
                alAbrir={(id) => {
                  setSeleccionado(id);
                  setAccion(null);
                }}
              />
            )}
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
                  ['Estado', detalle.data.estado],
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
              <p>{detalle.data.descripcion}</p>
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
            </PanelDetalle>
          )}
        </div>
      </Pestanas>
    </Pagina>
  );
}

function TablaBandeja({
  filas,
  alAbrir,
}: {
  filas: ElementoBandeja[];
  alAbrir: (id: string) => void;
}) {
  const {
    orden,
    alternar,
    filas: ordenadas,
  } = useOrden(filas, (f, k) =>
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
          <tr key={e.id}>
            <Td className="font-bold">{e.numero}</Td>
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
