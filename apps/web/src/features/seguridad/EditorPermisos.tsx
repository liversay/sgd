import type { ClaseAlcance, PermisoEntrada } from '@sgd/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { listarTipos } from '@/lib/tipos-api';
import {
  catalogoDePermisos,
  guardarPermisos,
  permisosDeRol,
  type Catalogo,
  type PermisoDeRol,
} from '@/lib/seguridad-api';

type Alcance = 'todos' | 'ADMINISTRATIVO' | 'VALOR' | 'tipo';
const ETIQUETA: Record<Alcance, string> = {
  todos: 'Todos',
  ADMINISTRATIVO: 'Administrativos',
  VALOR: 'De valor',
  tipo: 'Un tipo',
};
const selector =
  'border-input h-9 rounded-md border bg-transparent px-2 text-sm focus-visible:ring-ring/50 focus-visible:ring-[3px] outline-none';

const alcanceDe = (p: Pick<PermisoEntrada, 'categoria' | 'tipoDocumentoId'>): Alcance =>
  p.tipoDocumentoId ? 'tipo' : (p.categoria ?? 'todos');
const clave = (p: PermisoEntrada) =>
  `${p.modulo}|${p.accion}|${p.categoria ?? ''}|${p.tipoDocumentoId ?? ''}`;

/** Alcances que admite `módulo · acción`. */
function alcancesAdmitidos(catalogo: Catalogo, modulo: string, accion: string): Alcance[] {
  const c = catalogo.combinaciones.find(
    (x) => x.modulo === modulo && x.acciones.includes(accion as never),
  );
  if (!c) return [];
  const clases: ClaseAlcance[] = [...c.alcances];
  const resultado: Alcance[] = [];
  if (clases.includes('todos')) resultado.push('todos');
  if (clases.includes('categoria')) {
    resultado.push(...((c.categorias ?? ['ADMINISTRATIVO', 'VALOR']) as Alcance[]));
  }
  if (clases.includes('tipo')) resultado.push('tipo');
  return resultado;
}

const oficinasAdmitidas = (catalogo: Catalogo, modulo: string, accion: string) =>
  catalogo.combinaciones.find((x) => x.modulo === modulo && x.acciones.includes(accion as never))
    ?.alcancesOficina ?? ['TODAS'];

/** Matriz de permisos de un rol (docs/06 §3, §5). Solo lectura sin `SEGURIDAD · CONFIGURAR`. */
export function EditorPermisos({
  rolId,
  puedeConfigurar,
}: {
  rolId: string;
  puedeConfigurar: boolean;
}) {
  const cliente = useQueryClient();
  const catalogo = useQuery({ queryKey: ['seguridad', 'catalogo'], queryFn: catalogoDePermisos });
  const guardados = useQuery({
    queryKey: ['seguridad', 'permisos', rolId],
    queryFn: () => permisosDeRol(rolId),
  });
  const [lista, setLista] = useState<PermisoEntrada[]>([]);
  const [nuevo, setNuevo] = useState<PermisoEntrada>({
    modulo: 'REGISTRO',
    accion: 'VER',
    alcanceOficina: 'TODAS',
  });
  const [alcanceNuevo, setAlcanceNuevo] = useState<Alcance>('todos');
  const [tipoNuevo, setTipoNuevo] = useState('');
  // Sin `TIPOS_CAMPOS · VER` la lista no carga: los permisos por tipo se muestran con su id.
  const tipos = useQuery({ queryKey: ['tipos'], queryFn: listarTipos, retry: false });
  const nombreDeTipo = (id: string) => {
    const t = tipos.data?.find((x) => x.id === id);
    return t ? t.codigo : id;
  };

  useEffect(() => {
    if (guardados.data) setLista(guardados.data.map(aEntrada));
  }, [guardados.data]);

  const guardar = useMutation({
    mutationFn: () => guardarPermisos(rolId, lista),
    onSuccess: (permisos) => {
      cliente.setQueryData(['seguridad', 'permisos', rolId], permisos);
      return cliente.invalidateQueries({ queryKey: ['sesion'] });
    },
  });

  if (catalogo.isPending || guardados.isPending) return <p role="status">Cargando permisos…</p>;
  if (catalogo.isError || guardados.isError) {
    return (
      <p role="alert" className="text-destructive">
        No se pudieron cargar los permisos.
      </p>
    );
  }

  const cat = catalogo.data;
  const modificado =
    JSON.stringify(lista.map(clave).sort()) !==
      JSON.stringify(guardados.data.map(aEntrada).map(clave).sort()) ||
    lista.some(
      (p) =>
        guardados.data.find((g) => clave(aEntrada(g)) === clave(p))?.alcanceOficina !==
        p.alcanceOficina,
    );
  const acciones = cat.combinaciones
    .filter((c) => c.modulo === nuevo.modulo)
    .flatMap((c) => [...c.acciones]);
  const alcancesNuevo = alcancesAdmitidos(cat, nuevo.modulo, nuevo.accion);
  const oficinasNuevo = oficinasAdmitidas(cat, nuevo.modulo, nuevo.accion);
  const modulos = [...new Set(cat.combinaciones.map((c) => c.modulo))];

  const cambiarModulo = (modulo: PermisoEntrada['modulo']) => {
    const accion = cat.combinaciones.find((c) => c.modulo === modulo)!.acciones[0]!;
    setNuevo({ modulo, accion, alcanceOficina: 'TODAS' });
    setAlcanceNuevo('todos');
    setTipoNuevo('');
  };
  const cambiarAccion = (accion: PermisoEntrada['accion']) => {
    setNuevo({ ...nuevo, accion, alcanceOficina: 'TODAS' });
    setAlcanceNuevo(
      alcancesAdmitidos(cat, nuevo.modulo, accion).includes(alcanceNuevo) ? alcanceNuevo : 'todos',
    );
  };
  const anadir = () => {
    if (alcanceNuevo === 'tipo' && !tipoNuevo) return;
    const permiso: PermisoEntrada = {
      ...nuevo,
      categoria: alcanceNuevo === 'todos' || alcanceNuevo === 'tipo' ? null : alcanceNuevo,
      tipoDocumentoId: alcanceNuevo === 'tipo' ? tipoNuevo : null,
    };
    if (lista.some((p) => clave(p) === clave(permiso))) return;
    setLista([...lista, permiso]);
  };
  const redundante = (p: PermisoEntrada) =>
    (p.categoria != null || p.tipoDocumentoId != null) &&
    lista.some(
      (q) =>
        q.modulo === p.modulo &&
        q.accion === p.accion &&
        q.categoria == null &&
        q.tipoDocumentoId == null,
    );

  return (
    <div className="flex flex-col gap-3">
      <table className="w-full text-left text-sm">
        <thead>
          <tr>
            <th scope="col">Módulo · acción</th>
            <th scope="col">Alcance</th>
            <th scope="col">Oficina</th>
            {puedeConfigurar && <th scope="col">Quitar</th>}
          </tr>
        </thead>
        <tbody>
          {lista.length === 0 && (
            <tr>
              <td colSpan={4}>Este rol no tiene permisos: todo está denegado.</td>
            </tr>
          )}
          {lista.map((p) => {
            const nombre = `${p.modulo} · ${p.accion}`;
            const oficinas = oficinasAdmitidas(cat, p.modulo, p.accion);
            return (
              <tr key={clave(p)}>
                <th scope="row" className="font-normal">
                  {nombre}
                </th>
                <td>
                  {p.tipoDocumentoId
                    ? `Tipo ${nombreDeTipo(p.tipoDocumentoId)}`
                    : ETIQUETA[alcanceDe(p)]}
                  {redundante(p) && <span className="text-muted-foreground"> (redundante)</span>}
                </td>
                <td>
                  {puedeConfigurar && oficinas.length > 1 ? (
                    <select
                      aria-label={`Oficina de ${nombre}`}
                      className={selector}
                      value={p.alcanceOficina}
                      onChange={(e) =>
                        setLista(
                          lista.map((q) =>
                            q === p
                              ? { ...q, alcanceOficina: e.target.value as 'TODAS' | 'PROPIA' }
                              : q,
                          ),
                        )
                      }
                    >
                      <option value="TODAS">Todas las oficinas</option>
                      <option value="PROPIA">Solo la propia</option>
                    </select>
                  ) : p.alcanceOficina === 'PROPIA' ? (
                    'Solo la propia'
                  ) : (
                    'Todas las oficinas'
                  )}
                </td>
                {puedeConfigurar && (
                  <td>
                    <Button
                      variant="outline"
                      onClick={() => setLista(lista.filter((q) => q !== p))}
                    >
                      Quitar <span className="sr-only">{nombre}</span>
                    </Button>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>

      {puedeConfigurar && (
        <>
          <fieldset className="flex flex-wrap items-end gap-3">
            <legend className="mb-1 text-sm font-medium">Añadir permiso</legend>
            <div className="flex flex-col gap-1">
              <Label htmlFor="nuevo-modulo">Módulo</Label>
              <select
                id="nuevo-modulo"
                className={selector}
                value={nuevo.modulo}
                onChange={(e) => cambiarModulo(e.target.value as never)}
              >
                {modulos.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="nuevo-accion">Acción</Label>
              <select
                id="nuevo-accion"
                className={selector}
                value={nuevo.accion}
                onChange={(e) => cambiarAccion(e.target.value as never)}
              >
                {acciones.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="nuevo-alcance">Alcance</Label>
              <select
                id="nuevo-alcance"
                className={selector}
                value={alcanceNuevo}
                onChange={(e) => setAlcanceNuevo(e.target.value as Alcance)}
              >
                {alcancesNuevo.map((a) => (
                  <option key={a} value={a}>
                    {ETIQUETA[a]}
                  </option>
                ))}
              </select>
            </div>
            {alcanceNuevo === 'tipo' && (
              <div className="flex flex-col gap-1">
                <Label htmlFor="nuevo-tipo">Tipo de documento</Label>
                <select
                  id="nuevo-tipo"
                  className={selector}
                  value={tipoNuevo}
                  onChange={(e) => setTipoNuevo(e.target.value)}
                >
                  <option value="">Elija un tipo…</option>
                  {(tipos.data ?? []).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.codigo} · {t.nombre}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="flex flex-col gap-1">
              <Label htmlFor="nuevo-oficina">Oficina</Label>
              <select
                id="nuevo-oficina"
                className={selector}
                value={nuevo.alcanceOficina}
                onChange={(e) =>
                  setNuevo({ ...nuevo, alcanceOficina: e.target.value as 'TODAS' | 'PROPIA' })
                }
              >
                {oficinasNuevo.map((o) => (
                  <option key={o} value={o}>
                    {o === 'TODAS' ? 'Todas las oficinas' : 'Solo la propia'}
                  </option>
                ))}
              </select>
            </div>
            <Button variant="outline" onClick={anadir}>
              Añadir
            </Button>
          </fieldset>
          <div className="flex items-center gap-3">
            <Button disabled={!modificado || guardar.isPending} onClick={() => guardar.mutate()}>
              Guardar permisos
            </Button>
            {guardar.isSuccess && !modificado && <span role="status">Permisos guardados.</span>}
            {guardar.isError && (
              <span role="alert" className="text-destructive text-sm">
                {guardar.error.message}
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function aEntrada(p: PermisoDeRol): PermisoEntrada {
  return {
    modulo: p.modulo,
    accion: p.accion,
    categoria: p.categoria,
    tipoDocumentoId: p.tipoDocumentoId,
    alcanceOficina: p.alcanceOficina,
  };
}
