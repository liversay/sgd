import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { usePermiso } from '@/features/autorizacion/usePermiso';
import { consultarDocumentos, type FilaConsulta } from '@/lib/consulta-api';
import {
  RELACIONES_EXPEDIENTE,
  cambiarVinculo,
  crearExpediente,
  detalleExpediente,
  editarExpediente,
  listarExpedientes,
  rutaExportacionExpedientes,
  vincularDocumento,
  type RelacionExpediente,
} from '@/lib/expedientes-api';

const selector =
  'border-input h-9 rounded-md border bg-transparent px-2 text-sm focus-visible:ring-ring/50 focus-visible:ring-[3px] outline-none';
const RELACION: Record<RelacionExpediente, string> = {
  PRINCIPAL: 'Principal',
  ANEXO: 'Anexo',
  RESPUESTA: 'Respuesta',
  REFERENCIA: 'Referencia',
};

/** Búsqueda de un documento por número para vincularlo (BR-62: solo se ofrecen los que se pueden ver). */
async function buscarDocumentos(numero: string): Promise<FilaConsulta[]> {
  const resultados = await Promise.allSettled(
    (['ADMINISTRATIVO', 'VALOR'] as const).map((c) => consultarDocumentos(c, { numero }, 1)),
  );
  return resultados.flatMap((r) => (r.status === 'fulfilled' ? r.value.datos : []));
}

function Vincular({ expedienteId, alVincular }: { expedienteId: string; alVincular: () => void }) {
  const [numero, setNumero] = useState('');
  const [buscado, setBuscado] = useState('');
  const [relacion, setRelacion] = useState<RelacionExpediente>('ANEXO');
  const candidatos = useQuery({
    queryKey: ['expediente-candidatos', buscado],
    queryFn: () => buscarDocumentos(buscado),
    enabled: buscado !== '',
  });
  const vincular = useMutation({
    mutationFn: (documentoId: string) => vincularDocumento(expedienteId, documentoId, relacion),
    onSuccess: alVincular,
  });
  return (
    <div className="flex flex-col gap-2">
      <form
        className="flex flex-wrap items-end gap-2"
        aria-label="Vincular documento"
        onSubmit={(e) => {
          e.preventDefault();
          setBuscado(numero.trim());
        }}
      >
        <label className="flex flex-col gap-1 text-sm">
          Número del documento
          <Input
            aria-label="Número del documento"
            value={numero}
            onChange={(e) => setNumero(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Relación
          <select
            className={selector}
            aria-label="Relación"
            value={relacion}
            onChange={(e) => setRelacion(e.target.value as RelacionExpediente)}
          >
            {RELACIONES_EXPEDIENTE.map((r) => (
              <option key={r} value={r}>
                {RELACION[r]}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" variant="outline">
          Buscar
        </Button>
      </form>
      {candidatos.data?.length === 0 && (
        <p className="text-muted-foreground text-sm">No se encontró ningún documento.</p>
      )}
      <ul className="flex flex-col gap-1">
        {candidatos.data?.map((d) => (
          <li key={d.id} className="flex items-center justify-between gap-2 text-sm">
            <span>
              {d.numero} · {d.tipo.nombre}
            </span>
            <Button
              variant="outline"
              aria-label={`Vincular ${d.numero}`}
              disabled={vincular.isPending}
              onClick={() => vincular.mutate(d.id)}
            >
              Vincular
            </Button>
          </li>
        ))}
      </ul>
      {vincular.isError && (
        <p role="alert" className="text-destructive text-sm">
          {vincular.error.message}
        </p>
      )}
    </div>
  );
}

function Detalle({ id }: { id: string }) {
  const puede = usePermiso();
  const cliente = useQueryClient();
  const detalle = useQuery({ queryKey: ['expediente', id], queryFn: () => detalleExpediente(id) });
  const refrescar = () => cliente.invalidateQueries({ queryKey: ['expediente', id] });
  const desvincular = useMutation({
    mutationFn: (v: { documentoId: string; activo: boolean }) =>
      cambiarVinculo(id, v.documentoId, { activo: v.activo }),
    onSuccess: refrescar,
  });
  const estado = useMutation({
    mutationFn: (activo: boolean) => editarExpediente(id, { activo }),
    onSuccess: async () => {
      await refrescar();
      await cliente.invalidateQueries({ queryKey: ['expedientes'] });
    },
  });
  const d = detalle.data;
  if (detalle.isError) {
    return (
      <p role="alert" className="text-destructive">
        {detalle.error.message}
      </p>
    );
  }
  if (!d) return null;
  const edita = puede('EXPEDIENTES', 'EDITAR');
  return (
    <Card aria-label={`Expediente ${d.codigo}`}>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">
            {d.codigo} · {d.titulo}
          </h3>
          <div className="flex items-center gap-2">
            <Badge variant={d.activo ? 'secondary' : 'destructive'}>
              {d.activo ? 'Activo' : 'Inactivo'}
            </Badge>
            {edita && (
              <Button variant="outline" onClick={() => estado.mutate(!d.activo)}>
                {d.activo ? 'Desactivar' : 'Activar'}
              </Button>
            )}
          </div>
        </div>
        {d.descripcion && <p className="text-sm">{d.descripcion}</p>}
        <ul className="flex flex-col gap-1" aria-label="Documentos del expediente">
          {d.documentos.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className={x.activo ? '' : 'text-muted-foreground line-through'}>
                {x.numero} · {x.tipo.nombre} · {RELACION[x.relacion]}
                {x.activo ? '' : ' (desvinculado)'}
              </span>
              {edita && d.activo && (
                <Button
                  variant="outline"
                  aria-label={`${x.activo ? 'Desvincular' : 'Reactivar'} ${x.numero}`}
                  onClick={() => desvincular.mutate({ documentoId: x.id, activo: !x.activo })}
                >
                  {x.activo ? 'Desvincular' : 'Reactivar'}
                </Button>
              )}
            </li>
          ))}
        </ul>
        {d.documentosOcultos > 0 && (
          <p className="text-muted-foreground text-sm">
            Hay {d.documentosOcultos} documento(s) que no tiene permiso para ver.
          </p>
        )}
        {(desvincular.isError || estado.isError) && (
          <p role="alert" className="text-destructive text-sm">
            {(desvincular.error ?? estado.error)?.message}
          </p>
        )}
        {edita && d.activo && <Vincular expedienteId={id} alVincular={refrescar} />}
      </CardContent>
    </Card>
  );
}

/** Expedientes: agrupan documentos con una relación (docs/05 §5.14; BR-50, BR-62, BR-65). */
export function PantallaExpedientes() {
  const puede = usePermiso();
  const cliente = useQueryClient();
  const [borrador, setBorrador] = useState('');
  const [q, setQ] = useState('');
  const [pagina, setPagina] = useState(1);
  const [seleccionado, setSeleccionado] = useState<string | null>(null);
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');

  const lista = useQuery({
    queryKey: ['expedientes', q, pagina],
    queryFn: () => listarExpedientes({ q }, pagina),
    retry: false,
  });
  const crear = useMutation({
    mutationFn: () => crearExpediente({ titulo, ...(descripcion.trim() ? { descripcion } : {}) }),
    onSuccess: async (e) => {
      setTitulo('');
      setDescripcion('');
      setSeleccionado(e.id);
      await cliente.invalidateQueries({ queryKey: ['expedientes'] });
    },
  });
  const onCrear = (e: FormEvent) => {
    e.preventDefault();
    crear.mutate();
  };
  const paginas = lista.data?.paginacion.totalPaginas ?? 1;

  return (
    <section aria-labelledby="titulo-expedientes" className="flex flex-col gap-4">
      <h2 id="titulo-expedientes" className="text-xl font-semibold">
        Expedientes
      </h2>
      {puede('EXPEDIENTES', 'CREAR') && (
        <form
          onSubmit={onCrear}
          aria-label="Nuevo expediente"
          className="flex flex-wrap items-end gap-2"
        >
          <label className="flex flex-col gap-1 text-sm">
            Título
            <Input
              aria-label="Título"
              required
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Descripción
            <Input
              aria-label="Descripción"
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
            />
          </label>
          <Button type="submit" disabled={crear.isPending}>
            Crear expediente
          </Button>
          {crear.isError && (
            <p role="alert" className="text-destructive text-sm">
              {crear.error.message}
            </p>
          )}
        </form>
      )}
      <form
        aria-label="Buscar expedientes"
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setQ(borrador);
          setPagina(1);
        }}
      >
        <label className="flex flex-col gap-1 text-sm">
          Buscar
          <Input
            aria-label="Buscar"
            value={borrador}
            onChange={(e) => setBorrador(e.target.value)}
          />
        </label>
        <Button type="submit" variant="outline">
          Buscar
        </Button>
        {puede('EXPEDIENTES', 'EXPORTAR') && (
          <Button variant="outline" onClick={() => window.open(rutaExportacionExpedientes({ q }))}>
            Exportar CSV
          </Button>
        )}
      </form>
      {lista.isError && (
        <p role="alert" className="text-destructive">
          {lista.error.message}
        </p>
      )}
      {lista.data?.datos.length === 0 && (
        <p className="text-muted-foreground">No hay expedientes.</p>
      )}
      <ul className="flex flex-col gap-2">
        {lista.data?.datos.map((e) => (
          <li key={e.id}>
            <Card className="py-3">
              <CardContent className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>{e.codigo}</strong> · {e.titulo}
                  {e.activo ? '' : ' (inactivo)'}
                </span>
                <Button
                  variant="outline"
                  aria-label={`Abrir ${e.codigo}`}
                  onClick={() => setSeleccionado(e.id)}
                >
                  Abrir
                </Button>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
      {paginas > 1 && (
        <div className="flex items-center gap-2">
          <Button variant="outline" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>
            Anterior
          </Button>
          <span className="text-sm">
            Página {pagina} de {paginas}
          </span>
          <Button
            variant="outline"
            disabled={pagina >= paginas}
            onClick={() => setPagina(pagina + 1)}
          >
            Siguiente
          </Button>
        </div>
      )}
      {seleccionado && <Detalle id={seleccionado} />}
    </section>
  );
}
