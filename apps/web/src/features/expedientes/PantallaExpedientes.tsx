import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { EdicionDeRegistro } from '@/components/edicion';
import { useInterfaz } from '@/components/interfaz';
import { Pagina, Seccion2 } from '@/components/marco';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Campo } from '@/components/ui/campo';
import { EstadoCarga, EstadoError, EstadosConsulta } from '@/components/ui/estados';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Paginacion } from '@/components/ui/navegacion';
import { Nota, PanelDetalle } from '@/components/ui/paneles';
import { ResumenErrores, type Errores } from '@/components/ui/resumen-errores';
import { Tabla, Td, Th, ThOrdenable, useOrden } from '@/components/ui/tabla';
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
  type Expediente,
  type RelacionExpediente,
} from '@/lib/expedientes-api';
import { fecha, irAInicio } from '@/lib/formato';
import { maximo, requerido, validar } from '@/lib/validacion';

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

function Vincular({
  expedienteId,
  codigo,
  alVincular,
}: {
  expedienteId: string;
  codigo: string;
  alVincular: () => Promise<unknown>;
}) {
  const { confirmar, avisar } = useInterfaz();
  const [numero, setNumero] = useState('');
  const [buscado, setBuscado] = useState('');
  const [relacion, setRelacion] = useState<RelacionExpediente>('ANEXO');
  const [errores, setErrores] = useState<Errores>({});
  const [intento, setIntento] = useState(0);
  const candidatos = useQuery({
    queryKey: ['expediente-candidatos', buscado],
    queryFn: () => buscarDocumentos(buscado),
    enabled: buscado !== '',
  });
  const vincular = useMutation({
    mutationFn: (d: FilaConsulta) => vincularDocumento(expedienteId, d.id, relacion),
    onSuccess: async (_, d) => {
      avisar('exito', `Se vinculó ${d.numero} al expediente ${codigo}.`);
      await alVincular();
    },
    onError: (e) => avisar('error', e.message),
  });
  const pedir = async (d: FilaConsulta) => {
    const ok = await confirmar({
      titulo: `¿Vincular ${d.numero} a ${codigo}?`,
      mensaje: `Quedará como «${RELACION[relacion]}». Podrá desvincularlo después.`,
      confirmar: 'Vincular documento',
    });
    if (ok) vincular.mutate(d);
  };
  return (
    <div className="flex flex-col gap-4">
      <h4 className="text-lg">Vincular un documento</h4>
      <ResumenErrores errores={errores} version={intento} />
      <form
        noValidate
        className="flex flex-wrap items-end gap-4"
        aria-label="Vincular documento"
        onSubmit={(e) => {
          e.preventDefault();
          const encontrados = validar(
            { 'vinculo-numero': numero },
            { 'vinculo-numero': [requerido('Escriba el número del documento que busca')] },
          );
          setErrores(encontrados);
          setIntento((n) => n + 1);
          if (Object.keys(encontrados).length === 0) setBuscado(numero.trim());
        }}
      >
        <Campo
          id="vinculo-numero"
          etiqueta="Número del documento"
          error={errores['vinculo-numero']}
        >
          {(p) => <Input {...p} value={numero} onChange={(e) => setNumero(e.target.value)} />}
        </Campo>
        <Campo id="vinculo-relacion" etiqueta="Relación">
          {(p) => (
            <Select
              {...p}
              value={relacion}
              onChange={(e) => setRelacion(e.target.value as RelacionExpediente)}
            >
              {RELACIONES_EXPEDIENTE.map((r) => (
                <option key={r} value={r}>
                  {RELACION[r]}
                </option>
              ))}
            </Select>
          )}
        </Campo>
        <Button type="submit" variant="secondary">
          Buscar
        </Button>
      </form>
      {candidatos.isFetching && <EstadoCarga texto="Buscando documentos…" />}
      {candidatos.data?.length === 0 && (
        <p className="text-muted-foreground">No se encontró ningún documento.</p>
      )}
      <ul className="flex flex-col">
        {candidatos.data?.map((d) => (
          <li
            key={d.id}
            className="border-border flex items-center justify-between gap-3 border-b py-2"
          >
            <span>
              {d.numero} · {d.tipo.nombre}
            </span>
            <Button
              variant="secondary"
              tamano="compacto"
              aria-label={`Vincular ${d.numero}`}
              disabled={vincular.isPending}
              onClick={() => void pedir(d)}
            >
              Vincular
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Detalle({ id, alCerrar }: { id: string; alCerrar: () => void }) {
  const puede = usePermiso();
  const { confirmar, avisar } = useInterfaz();
  const cliente = useQueryClient();
  const detalle = useQuery({ queryKey: ['expediente', id], queryFn: () => detalleExpediente(id) });
  const refrescar = () => cliente.invalidateQueries({ queryKey: ['expediente', id] });
  // La versión del expediente cubre también sus vínculos (docs/05 §1).
  const version = () => detalle.data?.actualizadoEn ?? '';
  const [editando, setEditando] = useState(false);
  const vinculo = useMutation({
    mutationFn: (v: { documentoId: string; numero: string; activo: boolean }) =>
      cambiarVinculo(id, v.documentoId, { activo: v.activo }, version()),
    onSuccess: async (_, v) => {
      avisar(
        'exito',
        v.activo ? `Se reactivó el vínculo de ${v.numero}.` : `Se desvinculó ${v.numero}.`,
      );
      await refrescar();
    },
    onError: (e) => avisar('error', e.message),
  });
  const estado = useMutation({
    mutationFn: (activo: boolean) => editarExpediente(id, { activo }, version()),
    onSuccess: async (_, activo) => {
      avisar('exito', activo ? 'Se activó el expediente.' : 'Se desactivó el expediente.');
      await refrescar();
      await cliente.invalidateQueries({ queryKey: ['expedientes'] });
    },
    onError: (e) => avisar('error', e.message),
  });

  if (detalle.isPending) return <EstadoCarga texto="Cargando el expediente…" />;
  if (detalle.isError) return <EstadoError mensaje={detalle.error.message} />;
  const d = detalle.data;
  const edita = puede('EXPEDIENTES', 'EDITAR');

  const cambiarEstado = async () => {
    const ok = await confirmar({
      titulo: d.activo ? `¿Desactivar ${d.codigo}?` : `¿Activar ${d.codigo}?`,
      mensaje: d.activo
        ? 'No podrá vincular documentos nuevos mientras esté inactivo. No se borra nada.'
        : 'Volverá a admitir documentos.',
      confirmar: d.activo ? 'Desactivar expediente' : 'Activar expediente',
      peligro: d.activo,
    });
    if (ok) estado.mutate(!d.activo);
  };
  const cambiarDocumento = async (documentoId: string, numero: string, activo: boolean) => {
    const ok = await confirmar({
      titulo: activo ? `¿Reactivar el vínculo de ${numero}?` : `¿Desvincular ${numero}?`,
      mensaje: activo
        ? 'El documento volverá a formar parte del expediente.'
        : 'El documento dejará de formar parte del expediente. El vínculo queda en el historial.',
      confirmar: activo ? 'Reactivar vínculo' : 'Desvincular documento',
      peligro: !activo,
    });
    if (ok) vinculo.mutate({ documentoId, numero, activo });
  };

  return (
    <PanelDetalle
      titulo={`${d.codigo} · ${d.titulo}`}
      aria-label={`Expediente ${d.codigo}`}
      alCerrar={alCerrar}
    >
      <div className="flex flex-wrap items-center gap-3">
        <Badge variant={d.activo ? 'success' : 'secondary'}>
          {d.activo ? 'Activo' : 'Inactivo'}
        </Badge>
        {edita && !editando && (
          <Button variant="secondary" tamano="compacto" onClick={() => setEditando(true)}>
            Editar datos
          </Button>
        )}
        {edita && (
          <Button
            variant={d.activo ? 'warning' : 'secondary'}
            tamano="compacto"
            onClick={() => void cambiarEstado()}
          >
            {d.activo ? 'Desactivar' : 'Activar'}
          </Button>
        )}
      </div>
      {d.descripcion && <p>{d.descripcion}</p>}
      {editando && (
        <EdicionDeRegistro
          nombre={d.codigo}
          campos={[
            { clave: 'titulo', etiqueta: 'Título', obligatorio: true, maximo: 200 },
            { clave: 'descripcion', etiqueta: 'Descripción', tipo: 'texto_largo', maximo: 2000 },
          ]}
          inicial={{ titulo: d.titulo, descripcion: d.descripcion ?? '' }}
          guardar={(c) => editarExpediente(id, c, d.actualizadoEn)}
          alGuardar={async () => {
            await refrescar();
            await cliente.invalidateQueries({ queryKey: ['expedientes'] });
          }}
          alCerrar={() => setEditando(false)}
        />
      )}
      {d.documentos.length === 0 ? (
        <p className="text-muted-foreground">Este expediente no tiene documentos.</p>
      ) : (
        <Tabla titulo="Documentos del expediente">
          <thead>
            <tr>
              <Th>Número</Th>
              <Th>Tipo</Th>
              <Th>Relación</Th>
              <Th>Vínculo</Th>
              <Th>
                <span className="sr-only">Acciones</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {d.documentos.map((x) => (
              <tr key={x.id}>
                <Td className="font-semibold">{x.numero}</Td>
                <Td>{x.tipo.nombre}</Td>
                <Td>{RELACION[x.relacion]}</Td>
                <Td>
                  <Badge variant={x.activo ? 'success' : 'secondary'}>
                    {x.activo ? 'Vigente' : 'Desvinculado'}
                  </Badge>
                </Td>
                <Td>
                  {edita && d.activo && (
                    <Button
                      variant={x.activo ? 'warning' : 'secondary'}
                      tamano="compacto"
                      aria-label={`${x.activo ? 'Desvincular' : 'Reactivar'} ${x.numero}`}
                      onClick={() => void cambiarDocumento(x.id, x.numero, !x.activo)}
                    >
                      {x.activo ? 'Desvincular' : 'Reactivar'}
                    </Button>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Tabla>
      )}
      {d.documentosOcultos > 0 && (
        <Nota>Hay {d.documentosOcultos} documento(s) que no tiene permiso para ver.</Nota>
      )}
      {edita && d.activo && <Vincular expedienteId={id} codigo={d.codigo} alVincular={refrescar} />}
    </PanelDetalle>
  );
}

function NuevoExpediente({ alCrear }: { alCrear: (id: string) => void }) {
  const { confirmar, avisar } = useInterfaz();
  const cliente = useQueryClient();
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [errores, setErrores] = useState<Errores>({});
  const [intento, setIntento] = useState(0);
  const crear = useMutation({
    mutationFn: () =>
      crearExpediente({ titulo: titulo.trim(), ...(descripcion.trim() ? { descripcion } : {}) }),
    onSuccess: async (e) => {
      setTitulo('');
      setDescripcion('');
      avisar('exito', `Se creó el expediente ${e.codigo}.`);
      alCrear(e.id);
      await cliente.invalidateQueries({ queryKey: ['expedientes'] });
    },
    onError: (e) => avisar('error', e.message),
  });
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const encontrados = validar(
      { 'exp-titulo': titulo, 'exp-descripcion': descripcion },
      {
        'exp-titulo': [
          requerido('Escriba el título del expediente'),
          maximo(200, 'El título no puede pasar de 200 caracteres'),
        ],
        'exp-descripcion': [maximo(2000, 'La descripción no puede pasar de 2000 caracteres')],
      },
    );
    setErrores(encontrados);
    setIntento((n) => n + 1);
    if (Object.keys(encontrados).length > 0) return;
    const ok = await confirmar({
      titulo: '¿Crear el expediente?',
      mensaje: `Se creará «${titulo.trim()}» con un código asignado por el sistema.`,
      confirmar: 'Crear expediente',
    });
    if (ok) crear.mutate();
  };
  return (
    <Seccion2 id="titulo-nuevo-expediente" titulo="Nuevo expediente">
      <ResumenErrores errores={errores} version={intento} />
      <form
        onSubmit={enviar}
        noValidate
        aria-label="Nuevo expediente"
        className="flex max-w-xl flex-col gap-5"
      >
        <Campo id="exp-titulo" etiqueta="Título" error={errores['exp-titulo']}>
          {(p) => <Input {...p} value={titulo} onChange={(e) => setTitulo(e.target.value)} />}
        </Campo>
        <Campo
          id="exp-descripcion"
          etiqueta="Descripción"
          opcional
          error={errores['exp-descripcion']}
        >
          {(p) => (
            <Textarea
              {...p}
              rows={3}
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
            />
          )}
        </Campo>
        <Button type="submit" className="self-start" disabled={crear.isPending}>
          Crear expediente
        </Button>
      </form>
    </Seccion2>
  );
}

function TablaExpedientes({
  filas,
  alAbrir,
}: {
  filas: Expediente[];
  alAbrir: (id: string) => void;
}) {
  const {
    orden,
    alternar,
    filas: ordenadas,
  } = useOrden(filas, (e, k) =>
    k === 'titulo' ? e.titulo : k === 'creado' ? e.creadoEn : e.codigo,
  );
  return (
    <Tabla titulo="Lista de expedientes">
      <thead>
        <tr>
          <ThOrdenable clave="codigo" orden={orden} alOrdenar={alternar}>
            Código
          </ThOrdenable>
          <ThOrdenable clave="titulo" orden={orden} alOrdenar={alternar}>
            Título
          </ThOrdenable>
          <Th>Estado</Th>
          <ThOrdenable clave="creado" orden={orden} alOrdenar={alternar}>
            Creado
          </ThOrdenable>
          <Th>
            <span className="sr-only">Acciones</span>
          </Th>
        </tr>
      </thead>
      <tbody>
        {ordenadas.map((e) => (
          <tr key={e.id}>
            <Td className="font-semibold">{e.codigo}</Td>
            <Td>{e.titulo}</Td>
            <Td>
              <Badge variant={e.activo ? 'success' : 'secondary'}>
                {e.activo ? 'Activo' : 'Inactivo'}
              </Badge>
            </Td>
            <Td>{fecha(e.creadoEn)}</Td>
            <Td>
              <Button
                variant="secondary"
                tamano="compacto"
                aria-label={`Abrir ${e.codigo}`}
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

/** Expedientes: agrupan documentos con una relación (docs/05 §5.14; BR-50, BR-62, BR-65). */
export function PantallaExpedientes() {
  const puede = usePermiso();
  const [borrador, setBorrador] = useState('');
  const [q, setQ] = useState('');
  const [pagina, setPagina] = useState(1);
  const [seleccionado, setSeleccionado] = useState<string | null>(null);

  const lista = useQuery({
    queryKey: ['expedientes', q, pagina],
    queryFn: () => listarExpedientes({ q }, pagina),
    retry: false,
  });

  return (
    <Pagina
      titulo="Expedientes"
      descripcion="Agrupe documentos relacionados bajo un mismo expediente."
      migas={[{ texto: 'Inicio', alIr: irAInicio }, { texto: 'Expedientes' }]}
    >
      {puede('EXPEDIENTES', 'CREAR') && <NuevoExpediente alCrear={setSeleccionado} />}
      <Seccion2 id="titulo-lista-expedientes" titulo="Todos los expedientes">
        <form
          aria-label="Buscar expedientes"
          noValidate
          className="tarjeta flex flex-wrap items-end gap-4 p-5"
          onSubmit={(e) => {
            e.preventDefault();
            setQ(borrador);
            setPagina(1);
          }}
        >
          <Campo id="exp-buscar" etiqueta="Buscar" className="min-w-72">
            {(p) => <Input {...p} value={borrador} onChange={(e) => setBorrador(e.target.value)} />}
          </Campo>
          <Button type="submit">Buscar</Button>
          {puede('EXPEDIENTES', 'EXPORTAR') && (
            <Button
              variant="secondary"
              onClick={() => window.open(rutaExportacionExpedientes({ q }))}
            >
              Exportar CSV
            </Button>
          )}
        </form>
        <EstadosConsulta
          consulta={lista}
          vacio={(d) => d.datos.length === 0}
          textoVacio="No hay expedientes."
          textoCarga="Cargando expedientes…"
        >
          {(d) => (
            <>
              <TablaExpedientes filas={d.datos} alAbrir={setSeleccionado} />
              <Paginacion
                pagina={pagina}
                totalPaginas={d.paginacion.totalPaginas}
                alCambiar={setPagina}
              />
            </>
          )}
        </EstadosConsulta>
      </Seccion2>
      {seleccionado && (
        <Detalle key={seleccionado} id={seleccionado} alCerrar={() => setSeleccionado(null)} />
      )}
    </Pagina>
  );
}
