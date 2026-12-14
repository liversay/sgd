import type { ClaseAlcance, PermisoEntrada } from '@sgd/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useAccion } from '@/components/acciones';
import { Button } from '@/components/ui/button';
import { Campo } from '@/components/ui/campo';
import { EstadoCarga, EstadoError } from '@/components/ui/estados';
import { Select } from '@/components/ui/input';
import { Tabla, Td, Th } from '@/components/ui/tabla';
import { accionPermisoEs, moduloEs, permisoEs } from '@/lib/etiquetas';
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
  versionRol,
  puedeConfigurar,
}: {
  rolId: string;
  /** `actualizadoEn` del rol: sus permisos son parte del rol (docs/05 §1). */
  versionRol: string;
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

  const [guardado, setGuardado] = useState(false);
  const guardar = useAccion({
    fn: () => guardarPermisos(rolId, lista, versionRol),
    confirmacion: () => ({
      titulo: '¿Guardar los permisos del rol?',
      mensaje: `El rol quedará con ${lista.length} permiso(s). Se aplica de inmediato a quienes lo tienen.`,
      confirmar: 'Guardar permisos',
    }),
    exito: () => 'Se guardaron los permisos del rol.',
    alExito: (permisos) => {
      setGuardado(true);
      cliente.setQueryData(['seguridad', 'permisos', rolId], permisos);
      // Guardar los permisos sube la versión del rol.
      return Promise.all([
        cliente.invalidateQueries({ queryKey: ['seguridad', 'roles'] }),
        cliente.invalidateQueries({ queryKey: ['sesion'] }),
      ]);
    },
  });

  if (catalogo.isPending || guardados.isPending) return <EstadoCarga texto="Cargando permisos…" />;
  if (catalogo.isError || guardados.isError) {
    return <EstadoError mensaje="No se pudieron cargar los permisos." />;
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
    <div className="flex flex-col gap-4">
      <Tabla titulo="Permisos del rol">
        <thead>
          <tr>
            <Th>Permiso</Th>
            <Th>Alcance</Th>
            <Th>Oficina</Th>
            {puedeConfigurar && <Th>Quitar</Th>}
          </tr>
        </thead>
        <tbody>
          {lista.length === 0 && (
            <tr>
              <Td colSpan={4}>Este rol no tiene permisos: todo está denegado.</Td>
            </tr>
          )}
          {[...lista]
            .sort(
              (a, b) =>
                modulos.indexOf(a.modulo) - modulos.indexOf(b.modulo) ||
                a.accion.localeCompare(b.accion),
            )
            .map((p) => {
              const nombre = permisoEs(p.modulo, p.accion);
              const oficinas = oficinasAdmitidas(cat, p.modulo, p.accion);
              return (
                <tr key={clave(p)}>
                  <th
                    scope="row"
                    className="border-border border-b px-3 py-2.5 align-top font-semibold"
                  >
                    {nombre}
                  </th>
                  <Td>
                    {p.tipoDocumentoId
                      ? `Tipo ${nombreDeTipo(p.tipoDocumentoId)}`
                      : ETIQUETA[alcanceDe(p)]}
                    {redundante(p) && <span className="text-muted-foreground"> (redundante)</span>}
                  </Td>
                  <Td>
                    {puedeConfigurar && oficinas.length > 1 ? (
                      <Select
                        aria-label={`Oficina de ${nombre}`}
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
                      </Select>
                    ) : p.alcanceOficina === 'PROPIA' ? (
                      'Solo la propia'
                    ) : (
                      'Todas las oficinas'
                    )}
                  </Td>
                  {puedeConfigurar && (
                    <Td>
                      <Button
                        variant="secondary"
                        tamano="compacto"
                        onClick={() => setLista(lista.filter((q) => q !== p))}
                      >
                        Quitar <span className="sr-only">{nombre}</span>
                      </Button>
                    </Td>
                  )}
                </tr>
              );
            })}
        </tbody>
      </Tabla>

      {puedeConfigurar && (
        <>
          <section aria-labelledby="titulo-anadir" className="tarjeta flex flex-col gap-4 p-5">
            <h3 id="titulo-anadir" className="text-base font-semibold">
              Añadir permiso
            </h3>
            <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Campo id="nuevo-modulo" etiqueta="Módulo">
                {(p) => (
                  <Select
                    {...p}
                    value={nuevo.modulo}
                    onChange={(e) => cambiarModulo(e.target.value as never)}
                  >
                    {modulos.map((m) => (
                      <option key={m} value={m}>
                        {moduloEs(m)}
                      </option>
                    ))}
                  </Select>
                )}
              </Campo>
              <Campo id="nuevo-accion" etiqueta="Acción">
                {(p) => (
                  <Select
                    {...p}
                    value={nuevo.accion}
                    onChange={(e) => cambiarAccion(e.target.value as never)}
                  >
                    {acciones.map((a) => (
                      <option key={a} value={a}>
                        {accionPermisoEs(a)}
                      </option>
                    ))}
                  </Select>
                )}
              </Campo>
              <Campo id="nuevo-alcance" etiqueta="Alcance">
                {(p) => (
                  <Select
                    {...p}
                    value={alcanceNuevo}
                    onChange={(e) => setAlcanceNuevo(e.target.value as Alcance)}
                  >
                    {alcancesNuevo.map((a) => (
                      <option key={a} value={a}>
                        {ETIQUETA[a]}
                      </option>
                    ))}
                  </Select>
                )}
              </Campo>
              {alcanceNuevo === 'tipo' && (
                <Campo id="nuevo-tipo" etiqueta="Tipo de documento">
                  {(p) => (
                    <Select {...p} value={tipoNuevo} onChange={(e) => setTipoNuevo(e.target.value)}>
                      <option value="">Elija un tipo…</option>
                      {(tipos.data ?? []).map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.codigo} · {t.nombre}
                        </option>
                      ))}
                    </Select>
                  )}
                </Campo>
              )}
              <Campo id="nuevo-oficina" etiqueta="Oficina">
                {(p) => (
                  <Select
                    {...p}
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
                  </Select>
                )}
              </Campo>
              <div>
                <Button variant="secondary" onClick={anadir}>
                  Añadir
                </Button>
              </div>
            </div>
          </section>
          <div className="flex flex-wrap items-center gap-4">
            <Button
              disabled={!modificado || guardar.pendiente}
              onClick={() => void guardar.pedir(undefined)}
            >
              Guardar permisos
            </Button>
            {guardado && !modificado && <span role="status">Permisos guardados.</span>}
            {modificado && <span className="text-muted-foreground">Hay cambios sin guardar.</span>}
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
