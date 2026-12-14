import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useAccion, useFormulario } from '@/components/acciones';
import { Button } from '@/components/ui/button';
import { Campo, Casilla } from '@/components/ui/campo';
import { EstadoCarga, EstadoError } from '@/components/ui/estados';
import { Input, Select } from '@/components/ui/input';
import { Nota } from '@/components/ui/paneles';
import { ResumenErrores, type Errores } from '@/components/ui/resumen-errores';
import { listarAreas } from '@/lib/administracion-api';
import { flujoVigente, publicarFlujo, type AdvertenciaFlujo, type Flujo } from '@/lib/flujos-api';
import { listarRoles } from '@/lib/seguridad-api';
import type { CategoriaDocumento } from '@sgd/shared';

type Fila = {
  nombre: string;
  areaId: string;
  rolId: string;
  requiereComentario: boolean;
  camposRequeridos: string;
  esAdicional: boolean;
  montoDesde: string;
};

const filaVacia = (): Fila => ({
  nombre: '',
  areaId: '',
  rolId: '',
  requiereComentario: false,
  camposRequeridos: '',
  esAdicional: false,
  montoDesde: '',
});

const filasDe = (f: Flujo): Fila[] =>
  f.etapas.map((e) => ({
    nombre: e.nombre,
    areaId: e.areaId,
    rolId: e.rolId,
    requiereComentario: e.requiereComentario,
    camposRequeridos: e.camposRequeridos.join(', '),
    esAdicional: e.esAdicional,
    montoDesde: f.umbrales.find((u) => u.etapaId === e.id)?.montoDesde ?? '',
  }));

/** Flujo vigente de un tipo y publicación de una versión nueva (BR-30, BR-31, BR-38, BR-43). */
export function SeccionFlujo({
  tipoId,
  categoria,
  puedeConfigurar,
}: {
  tipoId: string;
  categoria: CategoriaDocumento;
  puedeConfigurar: boolean;
}) {
  const cliente = useQueryClient();
  const clave = ['tipos', tipoId, 'flujo'];
  const vigente = useQuery({ queryKey: clave, queryFn: () => flujoVigente(tipoId) });
  const oficinas = useQuery({ queryKey: ['areas'], queryFn: listarAreas });
  const roles = useQuery({ queryKey: ['roles'], queryFn: listarRoles, enabled: puedeConfigurar });
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const formulario = useFormulario();
  const [avisos, setAvisos] = useState<AdvertenciaFlujo[] | null>(null);

  const publicar = useAccion({
    confirmacion: (f: Fila[]) => ({
      titulo: '¿Publicar esta versión del flujo?',
      mensaje: `Los documentos nuevos seguirán ${f.length === 1 ? 'esta etapa' : `estas ${f.length} etapas`}. Los que ya están en trámite conservan su versión.`,
      confirmar: 'Publicar el flujo',
    }),
    fn: (f: Fila[]) =>
      publicarFlujo(tipoId, {
        etapas: f.map((e, i) => ({
          orden: i + 1,
          nombre: e.nombre,
          areaId: e.areaId,
          rolId: e.rolId,
          requiereComentario: e.requiereComentario,
          camposRequeridos: e.camposRequeridos
            .split(',')
            .map((c) => c.trim())
            .filter(Boolean),
          esAdicional: e.esAdicional,
        })),
        umbrales: f
          .map((e, i) => ({ e, orden: i + 1 }))
          .filter(({ e }) => e.esAdicional)
          .map(({ e, orden }) => ({ montoDesde: e.montoDesde, etapaOrden: orden })),
      }),
    exito: () => 'Se publicó la versión nueva del flujo.',
    alExito: async (r) => {
      setAvisos(r.advertencias);
      setFilas(null);
      await cliente.invalidateQueries({ queryKey: clave });
    },
  });

  const nombreDe = (lista: { id: string; codigo: string }[] | undefined, id: string) =>
    lista?.find((x) => x.id === id)?.codigo ?? '—';

  function cambiar(i: number, cambios: Partial<Fila>) {
    setFilas((actuales) => actuales?.map((f, j) => (j === i ? { ...f, ...cambios } : f)) ?? null);
  }
  function mover(i: number, delta: number) {
    setFilas((actuales) => {
      if (!actuales || i + delta < 0 || i + delta >= actuales.length) return actuales;
      const copia = [...actuales];
      [copia[i], copia[i + delta]] = [copia[i + delta]!, copia[i]!];
      return copia;
    });
  }
  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!filas) return;
    const extra: Errores = {};
    filas.forEach((f, i) => {
      const n = i + 1;
      if (!f.nombre.trim()) extra[`etapa-${i}-nombre`] = `Escriba el nombre de la etapa ${n}`;
      if (!f.areaId) extra[`etapa-${i}-area`] = `Elija la oficina de la etapa ${n}`;
      if (!f.rolId) extra[`etapa-${i}-rol`] = `Elija el rol de la etapa ${n}`;
      if (f.esAdicional && !/^\d+(\.\d{1,2})?$/.test(f.montoDesde.trim()))
        extra[`etapa-${i}-monto`] = `Escriba el monto desde el que aplica la etapa ${n}`;
    });
    if (formulario.revisar({}, {}, extra)) void publicar.pedir(filas);
  }

  return (
    <section aria-labelledby="titulo-flujo" className="flex flex-col gap-3">
      <h4 id="titulo-flujo" className="text-xl">
        Flujo
      </h4>
      {vigente.isPending && <EstadoCarga texto="Cargando flujo…" />}
      {vigente.isError && <EstadoError mensaje="No se pudo cargar el flujo." />}
      {vigente.isSuccess && !vigente.data && (
        <p className="text-muted-foreground">
          Este tipo no tiene un flujo vigente: no se pueden registrar documentos.
        </p>
      )}
      {vigente.data && (
        <div className="border-border flex flex-col gap-3 border-2 p-4">
          <p>
            Versión vigente: <strong>{vigente.data.flujo.version}</strong>
          </p>
          <ol className="border-border flex flex-col border-l-4">
            {vigente.data.flujo.etapas.map((e) => (
              <li key={e.id} className="py-1 pl-3">
                {e.orden}. {e.nombre} · {nombreDe(oficinas.data, e.areaId)} ·{' '}
                {roles.data ? nombreDe(roles.data, e.rolId) : 'rol'}
                {e.requiereComentario && ' · exige comentario'}
                {e.esAdicional &&
                  ` · adicional desde B/. ${
                    vigente.data!.flujo.umbrales.find((u) => u.etapaId === e.id)?.montoDesde ?? ''
                  }`}
              </li>
            ))}
          </ol>
          {vigente.data.advertencias.map((a) => (
            <Nota key={`${a.codigo}-${a.etapaOrden}`}>
              <p role="status">Advertencia: {a.mensaje}</p>
            </Nota>
          ))}
        </div>
      )}
      {avisos?.map((a) => (
        <Nota key={`${a.codigo}-${a.etapaOrden}`}>
          <p role="status" className="font-bold">
            {a.mensaje}
          </p>
        </Nota>
      ))}
      {puedeConfigurar && !filas && (
        <Button
          variant="secondary"
          className="self-start"
          onClick={() => {
            formulario.limpiar();
            setFilas(vigente.data ? filasDe(vigente.data.flujo) : [filaVacia()]);
          }}
        >
          {vigente.data ? 'Publicar una versión nueva' : 'Configurar el flujo'}
        </Button>
      )}
      {filas && (
        <form
          onSubmit={enviar}
          noValidate
          className="flex flex-col gap-4"
          aria-label="Editor de flujo"
        >
          <ResumenErrores errores={formulario.errores} version={formulario.intento} />
          {filas.map((f, i) => (
            <fieldset key={i} className="border-border flex flex-col gap-4 border-2 p-4">
              <legend className="px-1 text-lg font-bold">Etapa {i + 1}</legend>
              <div className="grid gap-4 lg:grid-cols-3">
                <Campo
                  id={`etapa-${i}-nombre`}
                  etiqueta={`Nombre de la etapa ${i + 1}`}
                  error={formulario.errores[`etapa-${i}-nombre`]}
                >
                  {(p) => (
                    <Input
                      {...p}
                      value={f.nombre}
                      onChange={(e) => cambiar(i, { nombre: e.target.value })}
                    />
                  )}
                </Campo>
                <Campo
                  id={`etapa-${i}-area`}
                  etiqueta={`Oficina de la etapa ${i + 1}`}
                  error={formulario.errores[`etapa-${i}-area`]}
                >
                  {(p) => (
                    <Select
                      {...p}
                      value={f.areaId}
                      onChange={(e) => cambiar(i, { areaId: e.target.value })}
                    >
                      <option value="">Oficina…</option>
                      {oficinas.data?.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.codigo} · {o.nombre}
                        </option>
                      ))}
                    </Select>
                  )}
                </Campo>
                <Campo
                  id={`etapa-${i}-rol`}
                  etiqueta={`Rol de la etapa ${i + 1}`}
                  error={formulario.errores[`etapa-${i}-rol`]}
                >
                  {(p) => (
                    <Select
                      {...p}
                      value={f.rolId}
                      onChange={(e) => cambiar(i, { rolId: e.target.value })}
                    >
                      <option value="">Rol…</option>
                      {roles.data?.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.codigo}
                        </option>
                      ))}
                    </Select>
                  )}
                </Campo>
              </div>
              <div className="flex flex-wrap items-center gap-6">
                <Casilla
                  checked={f.requiereComentario}
                  onChange={(e) => cambiar(i, { requiereComentario: e.target.checked })}
                  etiqueta="Exige comentario"
                />
                {categoria === 'VALOR' && (
                  <Casilla
                    checked={f.esAdicional}
                    onChange={(e) => cambiar(i, { esAdicional: e.target.checked })}
                    etiqueta="Adicional por monto"
                  />
                )}
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                {f.esAdicional && (
                  <Campo
                    id={`etapa-${i}-monto`}
                    etiqueta={`Monto desde de la etapa ${i + 1}`}
                    ayuda="En balboas (B/.). La etapa aplica a partir de este monto."
                    error={formulario.errores[`etapa-${i}-monto`]}
                  >
                    {(p) => (
                      <Input
                        {...p}
                        inputMode="decimal"
                        value={f.montoDesde}
                        onChange={(e) => cambiar(i, { montoDesde: e.target.value })}
                      />
                    )}
                  </Campo>
                )}
                <Campo
                  id={`etapa-${i}-campos`}
                  etiqueta={`Campos requeridos de la etapa ${i + 1}`}
                  opcional
                  ayuda="Claves separadas por coma."
                >
                  {(p) => (
                    <Input
                      {...p}
                      value={f.camposRequeridos}
                      onChange={(e) => cambiar(i, { camposRequeridos: e.target.value })}
                    />
                  )}
                </Campo>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" tamano="compacto" onClick={() => mover(i, -1)}>
                  Subir
                </Button>
                <Button variant="secondary" tamano="compacto" onClick={() => mover(i, 1)}>
                  Bajar
                </Button>
                <Button
                  variant="warning"
                  tamano="compacto"
                  disabled={filas.length === 1}
                  onClick={() => setFilas(filas.filter((_, j) => j !== i))}
                >
                  Quitar
                </Button>
              </div>
            </fieldset>
          ))}
          <div className="flex flex-wrap gap-4">
            <Button variant="secondary" onClick={() => setFilas([...filas, filaVacia()])}>
              Agregar etapa
            </Button>
            <Button type="submit" disabled={publicar.pendiente}>
              Publicar versión
            </Button>
            <Button variant="secondary" onClick={() => setFilas(null)}>
              Cancelar
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
