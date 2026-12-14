import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { CategoriaDocumento } from '@sgd/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { usePermiso } from '@/features/autorizacion/usePermiso';
import {
  documentoDeTramite,
  listarBandeja,
  type AccionTramite,
  type ElementoBandeja,
  type VistaBandeja,
} from '@/lib/tramitacion-api';
import { ETIQUETAS, PanelAccion } from './PanelAccion';

const SEMAFORO: Record<string, string> = {
  EN_TIEMPO: 'En tiempo',
  POR_VENCER: 'Por vencer',
  VENCIDO: 'Vencido',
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

const titulo = (e: ElementoBandeja) =>
  e.categoria === 'VALOR' ? (e.tercero?.razonSocial ?? '') : (e.asunto ?? '');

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

  return (
    <section aria-labelledby="titulo-bandeja" className="flex flex-col gap-4">
      <h2 id="titulo-bandeja" className="text-xl font-semibold">
        Bandeja
      </h2>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Bandeja a consultar">
        {categorias.map((c) => (
          <Button
            key={c}
            variant={categoria === c ? 'default' : 'outline'}
            onClick={() => cambiar(c, 'propia')}
          >
            {c === 'VALOR' ? 'De valor' : 'Administrativos'}
          </Button>
        ))}
        <Button
          variant={vista === 'propia' ? 'default' : 'outline'}
          onClick={() => cambiar(categoria, 'propia')}
        >
          Pendientes
        </Button>
        {puede('REGISTRO', 'VER', categoria) && (
          <Button
            variant={vista === 'devueltos' ? 'default' : 'outline'}
            onClick={() => cambiar(categoria, 'devueltos')}
          >
            Devueltos a mi oficina
          </Button>
        )}
        {puede('TRAMITACION', 'REASIGNAR', categoria) && (
          <Button
            variant={vista === 'oficina' ? 'default' : 'outline'}
            onClick={() => cambiar(categoria, 'oficina')}
          >
            Mi oficina
          </Button>
        )}
      </div>

      {lista.isError && (
        <p role="alert" className="text-destructive">
          {lista.error.message}
        </p>
      )}
      {lista.data && lista.data.length === 0 && (
        <p className="text-muted-foreground">No hay documentos en esta bandeja.</p>
      )}
      <ul className="flex flex-col gap-2">
        {lista.data?.map((e) => (
          <li key={e.id}>
            <Card className="py-3">
              <CardContent className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-col">
                  <strong>{e.numero}</strong>
                  <span className="text-muted-foreground text-sm">
                    {e.tipo.nombre} · {titulo(e)}
                    {e.etapaActual
                      ? ` · Etapa ${e.etapaActual.orden}: ${e.etapaActual.nombre}`
                      : ''}
                    {e.responsable ? ` · A cargo de ${e.responsable.nombreCompleto}` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {e.semaforo && (
                    <Badge variant={e.semaforo === 'VENCIDO' ? 'destructive' : 'secondary'}>
                      {SEMAFORO[e.semaforo]}
                    </Badge>
                  )}
                  <Button
                    variant="outline"
                    aria-label={`Abrir ${e.numero}`}
                    onClick={() => {
                      setSeleccionado(e.id);
                      setAccion(null);
                    }}
                  >
                    Abrir
                  </Button>
                </div>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>

      {seleccionado && detalle.data && (
        <Card aria-label={`Documento ${detalle.data.numero}`}>
          <CardContent className="flex flex-col gap-3">
            <h3 className="font-semibold">{detalle.data.numero}</h3>
            <p className="text-sm">{detalle.data.descripcion}</p>
            <p className="text-muted-foreground text-sm">
              Estado: {detalle.data.estado}
              {detalle.data.etapaActual
                ? ` · Etapa ${detalle.data.etapaActual.orden}: ${detalle.data.etapaActual.nombre}`
                : ''}
              {detalle.data.areaActual ? ` · ${detalle.data.areaActual.nombre}` : ''}
            </p>
            {accion ? (
              <PanelAccion
                categoria={categoria}
                documentoId={seleccionado}
                accion={accion}
                onCerrar={() => setAccion(null)}
              />
            ) : (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Acciones">
                {ACCIONES.filter((a) =>
                  detalle.data.accionesDisponibles.includes(a.toUpperCase()),
                ).map((a) => (
                  <Button key={a} onClick={() => setAccion(a)}>
                    {ETIQUETAS[a]}
                  </Button>
                ))}
                {detalle.data.accionesDisponibles.length === 0 && (
                  <p className="text-muted-foreground text-sm">
                    No tiene acciones disponibles sobre este documento.
                  </p>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </section>
  );
}
