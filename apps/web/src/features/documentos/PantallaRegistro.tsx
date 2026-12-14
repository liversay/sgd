import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useInterfaz } from '@/components/interfaz';
import { Button } from '@/components/ui/button';
import { Campo, Casilla, Grupo } from '@/components/ui/campo';
import { EstadoCarga, EstadoError, EstadoVacio } from '@/components/ui/estados';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Nota } from '@/components/ui/paneles';
import { ResumenErrores, type Errores } from '@/components/ui/resumen-errores';
import { Puede, SinAcceso } from '@/features/autorizacion/Puede';
import { usePermiso } from '@/features/autorizacion/usePermiso';
import type { CategoriaDocumento } from '@sgd/shared';
import {
  esquemaFormulario,
  extraerDePdf,
  listarTercerosActivos,
  listarTiposRegistro,
  registrarDocumento,
  type CampoAdicional,
  type EntradaRegistro,
  type PdfOrigen,
  type TerceroNuevo,
} from '@/lib/documentos-api';

type Valores = Record<string, string>;
type Extra = Record<string, unknown>;

const TITULO = {
  ADMINISTRATIVO: 'Registrar documento administrativo',
  VALOR: 'Registrar documento de valor',
} as const;

/** Registro de un documento, a mano o prellenado desde un PDF (docs/05 §6.1 y §6.2). */
export function PantallaRegistro({ categoria }: { categoria: CategoriaDocumento }) {
  return (
    <Puede modulo="REGISTRO" accion="CREAR" categoria={categoria} si={<SinAcceso />}>
      <Formulario categoria={categoria} />
    </Puede>
  );
}

function Formulario({ categoria }: { categoria: CategoriaDocumento }) {
  const tipos = useQuery({
    queryKey: ['registro', 'tipos', categoria],
    queryFn: () => listarTiposRegistro(categoria),
  });
  const [tipoId, setTipoId] = useState('');
  const [llave, setLlave] = useState(0);

  if (tipos.isPending) return <EstadoCarga texto="Cargando tipos…" />;
  if (tipos.isError) {
    return (
      <EstadoError
        mensaje="No se pudieron cargar los tipos."
        alReintentar={() => void tipos.refetch()}
      />
    );
  }
  if (tipos.data.length === 0) {
    return (
      <EstadoVacio texto="Todavía no hay tipos de documento activos en esta categoría. Pida al administrador que cree uno." />
    );
  }
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <h2 className="text-2xl">{TITULO[categoria]}</h2>
      <Campo
        id="tipo"
        etiqueta="Tipo"
        ayuda="Del tipo dependen los datos que se piden y el flujo que sigue."
      >
        {(p) => (
          <Select {...p} value={tipoId} onChange={(e) => setTipoId(e.target.value)}>
            <option value="">Elija un tipo…</option>
            {tipos.data.map((t) => (
              <option key={t.id} value={t.id}>
                {t.codigo} · {t.nombre}
              </option>
            ))}
          </Select>
        )}
      </Campo>
      {tipoId && (
        <DatosDelTipo
          key={`${tipoId}-${llave}`}
          categoria={categoria}
          tipoId={tipoId}
          alRegistrar={() => {
            setTipoId('');
            setLlave((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}

function DatosDelTipo({
  categoria,
  tipoId,
  alRegistrar,
}: {
  categoria: CategoriaDocumento;
  tipoId: string;
  alRegistrar: () => void;
}) {
  const puedeCrearTercero = usePermiso()('ADMINISTRACION', 'CREAR', 'VALOR');
  const terceros = useQuery({
    queryKey: ['registro', 'terceros'],
    queryFn: listarTercerosActivos,
    enabled: categoria === 'VALOR',
  });
  const [terceroNuevo, setTerceroNuevo] = useState<TerceroNuevo | null>(null);
  const esquema = useQuery({
    queryKey: ['registro', 'esquema', tipoId],
    queryFn: () => esquemaFormulario(tipoId),
  });
  const [base, setBase] = useState<Valores>({});
  const [extra, setExtra] = useState<Extra>({});
  const [confidencial, setConfidencial] = useState<boolean | null>(null);
  const [pdf, setPdf] = useState<PdfOrigen | null>(null);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [noEncontrados, setNoEncontrados] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [registrado, setRegistrado] = useState<string | null>(null);
  const [errores, setErrores] = useState<Errores>({});
  const [intento, setIntento] = useState(0);
  const { confirmar, avisar } = useInterfaz();

  const leer = useMutation({
    mutationFn: (archivo: File) => extraerDePdf(categoria, tipoId, archivo),
    onSuccess: (r) => {
      setError('');
      const { datosExtra, ...propios } = r.valores;
      setBase((v) => ({
        ...v,
        ...Object.fromEntries(Object.entries(propios).map(([k, valor]) => [k, String(valor)])),
      }));
      setExtra((v) => ({ ...v, ...datosExtra }));
      setPdf(r.pdfOrigen);
      setAvisos(r.advertencias);
      setNoEncontrados(r.camposNoEncontrados);
    },
    onError: (e) => setError(e.message),
  });
  const registrar = useMutation({
    mutationFn: (entrada: EntradaRegistro) => registrarDocumento(categoria, entrada),
    onSuccess: ({ documento, advertencias }) => {
      setError('');
      setAvisos(advertencias);
      setRegistrado(documento.numero);
      avisar('exito', `Se registró el documento ${documento.numero}.`);
    },
    onError: (e) => setError(e.message),
  });

  if (esquema.isPending) return <EstadoCarga texto="Cargando formulario…" />;
  if (esquema.isError) {
    return (
      <EstadoError
        mensaje="No se pudo cargar el formulario del tipo."
        alReintentar={() => void esquema.refetch()}
      />
    );
  }
  const { tipo, camposBase, camposAdicionales } = esquema.data;
  const exigida = tipo.confidencialPorDefecto;

  function revisar(): Errores {
    const e: Errores = {};
    const falta = (id: string, etiqueta: string) => {
      e[id] = `Complete «${etiqueta}»`;
    };
    for (const c of camposBase) {
      const id = `base-${c.clave}`;
      const v = (base[c.clave] ?? '').trim();
      if (c.clave === 'terceroId' && terceroNuevo) {
        if (!terceroNuevo.tipoIdentificacion.trim())
          falta('tercero-tipo', 'Tipo de identificación');
        if (!terceroNuevo.identificacion.trim()) falta(id, 'Identificación');
        if (!terceroNuevo.razonSocial.trim()) falta('tercero-razon', 'Razón social');
      } else if (c.obligatorio && !v) {
        falta(id, c.etiqueta);
      } else if (v && c.clave === 'monto' && !/^\d+(\.\d{1,2})?$/.test(v)) {
        e[id] =
          `«${c.etiqueta}» debe ser un número positivo con hasta dos decimales, por ejemplo 1500.00`;
      }
    }
    for (const c of camposAdicionales) {
      const v = extra[c.clave];
      const vacio = v === undefined || v === '' || (Array.isArray(v) && v.length === 0);
      if (c.obligatorio && c.tipoDato !== 'booleano' && vacio)
        falta(`extra-${c.clave}`, c.etiqueta);
    }
    return e;
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError('');
    const encontrados = revisar();
    setErrores(encontrados);
    setIntento((n) => n + 1);
    if (Object.keys(encontrados).length > 0) return;
    const propios =
      categoria === 'VALOR'
        ? {
            subtipoDocumentoId: base.subtipoDocumentoId ?? '',
            monto: base.monto ?? '',
            ...(terceroNuevo ? { tercero: terceroNuevo } : { terceroId: base.terceroId ?? '' }),
            ...(base.fechaVencimiento ? { fechaVencimiento: base.fechaVencimiento } : {}),
            descripcion: base.descripcion ?? '',
          }
        : {
            remitente: base.remitente ?? '',
            destinatario: base.destinatario ?? '',
            asunto: base.asunto ?? '',
            descripcion: base.descripcion ?? '',
          };
    const ok = await confirmar({
      titulo: '¿Registrar el documento?',
      mensaje: `Se asignará un número y empezará el trámite del tipo «${tipo.nombre}».`,
      confirmar: 'Registrar documento',
    });
    if (!ok) return;
    registrar.mutate({
      tipoDocumentoId: tipoId,
      ...propios,
      datosExtra: extra,
      confidencial: exigida || (confidencial ?? false),
      ...(pdf ? { pdfOrigen: pdf } : {}),
    });
  }

  if (registrado) {
    return (
      <div className="border-success flex flex-col items-start gap-3 border-[5px] p-5">
        <h3 className="text-2xl">Documento registrado</h3>
        <p role="status">
          Documento registrado con el número <strong>{registrado}</strong>. Su trámite ya empezó.
        </p>
        {avisos.map((a) => (
          <p key={a} role="status">
            {a}
          </p>
        ))}
        <div className="flex flex-wrap gap-4">
          <Button onClick={alRegistrar}>Registrar otro</Button>
          <a href="#/consulta" className="self-center">
            Ir a la consulta
          </a>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={enviar}
      noValidate
      className="flex flex-col gap-6"
      aria-label={`Registro ${categoria === 'VALOR' ? 'de valor' : 'administrativo'}`}
    >
      <ResumenErrores errores={errores} version={intento} />
      {tipo.tieneReglasExtraccion && (
        <div className="bg-muted flex flex-col gap-2 p-4">
          <Campo
            id="pdf"
            etiqueta="Cargar un PDF para prellenar los datos"
            opcional
            ayuda="El PDF solo se lee para extraer los datos; no se guarda."
          >
            {(p) => (
              <Input
                {...p}
                type="file"
                accept="application/pdf"
                onChange={(e) => {
                  const archivo = e.target.files?.[0];
                  if (archivo) leer.mutate(archivo);
                }}
              />
            )}
          </Campo>
          {leer.isPending && <EstadoCarga texto="Leyendo el PDF…" />}
          {noEncontrados.length > 0 && (
            <p role="status">No se encontró: {noEncontrados.join(', ')}. Complételo a mano.</p>
          )}
        </div>
      )}
      {avisos.map((a) => (
        <Nota key={a}>
          <p role="status" className="font-bold">
            {a}
          </p>
        </Nota>
      ))}

      {camposBase.map((c) => {
        const id = `base-${c.clave}`;
        const poner = (v: string) => setBase({ ...base, [c.clave]: v });
        const valor = base[c.clave] ?? '';
        if (c.clave === 'terceroId') {
          return (
            <ProveedorAcreedor
              key={c.clave}
              id={id}
              etiqueta={c.etiqueta}
              valor={valor}
              errores={errores}
              opciones={terceros.data ?? []}
              nuevo={terceroNuevo}
              puedeCrear={puedeCrearTercero}
              alElegir={poner}
              alCrear={setTerceroNuevo}
            />
          );
        }
        return (
          <Campo
            key={c.clave}
            id={id}
            etiqueta={c.etiqueta}
            opcional={!c.obligatorio}
            error={errores[id]}
          >
            {(p) =>
              c.clave === 'subtipoDocumentoId' ? (
                <Select {...p} value={valor} onChange={(e) => poner(e.target.value)}>
                  <option value="">Elija un subtipo…</option>
                  {esquema.data.subtipos.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.codigo} · {x.nombre}
                    </option>
                  ))}
                </Select>
              ) : c.tipoDato === 'texto_largo' ? (
                <Textarea {...p} value={valor} onChange={(e) => poner(e.target.value)} />
              ) : (
                <Input
                  {...p}
                  type={c.tipoDato === 'fecha' ? 'date' : 'text'}
                  inputMode={c.tipoDato === 'decimal' ? 'decimal' : undefined}
                  value={valor}
                  onChange={(e) => poner(e.target.value)}
                />
              )
            }
          </Campo>
        );
      })}

      {camposAdicionales.map((c) => (
        <CampoExtra
          key={c.id}
          campo={c}
          error={errores[`extra-${c.clave}`]}
          valor={extra[c.clave]}
          alCambiar={(v) => setExtra({ ...extra, [c.clave]: v })}
        />
      ))}

      <Casilla
        checked={exigida || (confidencial ?? false)}
        disabled={exigida}
        onChange={(e) => setConfidencial(e.target.checked)}
        etiqueta={
          <>
            Confidencial
            {exigida && <span className="text-muted-foreground"> (lo exige el tipo)</span>}
          </>
        }
      />

      {error && (
        <p role="alert" className="border-destructive border-[5px] p-4 font-bold">
          {error}
        </p>
      )}
      <Button type="submit" className="self-start" disabled={registrar.isPending}>
        {registrar.isPending ? 'Registrando…' : 'Registrar'}
      </Button>
    </form>
  );
}

/** Un campo adicional del tipo, según su tipo de dato (BR-18, BR-19). */
function CampoExtra({
  campo,
  valor,
  error,
  alCambiar,
}: {
  campo: CampoAdicional;
  valor: unknown;
  error?: string | undefined;
  alCambiar: (v: unknown) => void;
}) {
  const id = `extra-${campo.clave}`;
  const texto = valor === undefined || valor === null ? '' : String(valor);
  if (campo.tipoDato === 'booleano') {
    return (
      <Casilla
        id={id}
        checked={valor === true}
        onChange={(e) => alCambiar(e.target.checked)}
        etiqueta={campo.etiqueta}
      />
    );
  }
  if (campo.tipoDato === 'lista_multiple') {
    const elegidos = Array.isArray(valor) ? (valor as string[]) : [];
    return (
      <Grupo id={id} leyenda={campo.etiqueta} ayuda={campo.ayuda ?? undefined} error={error}>
        {campo.opciones?.map((o) => (
          <Casilla
            key={o.valor}
            checked={elegidos.includes(o.valor)}
            onChange={(e) =>
              alCambiar(
                e.target.checked ? [...elegidos, o.valor] : elegidos.filter((x) => x !== o.valor),
              )
            }
            etiqueta={o.etiqueta}
          />
        ))}
      </Grupo>
    );
  }
  return (
    <Campo
      id={id}
      etiqueta={campo.etiqueta}
      opcional={!campo.obligatorio}
      ayuda={campo.ayuda ?? undefined}
      error={error}
    >
      {(p) => {
        switch (campo.tipoDato) {
          case 'texto_largo':
            return <Textarea {...p} value={texto} onChange={(e) => alCambiar(e.target.value)} />;
          case 'numero':
          case 'decimal':
            return (
              <Input
                {...p}
                type="number"
                step={campo.tipoDato === 'numero' ? 1 : 'any'}
                value={texto}
                onChange={(e) =>
                  alCambiar(e.target.value === '' ? undefined : Number(e.target.value))
                }
              />
            );
          case 'fecha':
            return (
              <Input
                {...p}
                type="date"
                value={texto}
                onChange={(e) => alCambiar(e.target.value || undefined)}
              />
            );
          case 'lista':
            return (
              <Select {...p} value={texto} onChange={(e) => alCambiar(e.target.value || undefined)}>
                <option value="">Elija…</option>
                {campo.opciones?.map((o) => (
                  <option key={o.valor} value={o.valor}>
                    {o.etiqueta}
                  </option>
                ))}
              </Select>
            );
          default:
            return <Input {...p} value={texto} onChange={(e) => alCambiar(e.target.value)} />;
        }
      }}
    </Campo>
  );
}

/** El proveedor/acreedor: uno existente o, con permiso, uno nuevo que se crea al registrar (BR-17). */
function ProveedorAcreedor({
  id,
  etiqueta,
  valor,
  errores,
  opciones,
  nuevo,
  puedeCrear,
  alElegir,
  alCrear,
}: {
  id: string;
  etiqueta: string;
  valor: string;
  errores: Errores;
  opciones: { id: string; identificacion: string; razonSocial: string }[];
  nuevo: TerceroNuevo | null;
  puedeCrear: boolean;
  alElegir: (id: string) => void;
  alCrear: (t: TerceroNuevo | null) => void;
}) {
  if (nuevo) {
    const poner = (campo: keyof TerceroNuevo, v: string) => alCrear({ ...nuevo, [campo]: v });
    return (
      <fieldset
        className="border-border flex flex-col gap-4 border-2 p-4"
        aria-label="Tercero nuevo"
      >
        <legend className="px-1 font-bold">{etiqueta}: tercero nuevo</legend>
        <Campo id="tercero-tipo" etiqueta="Tipo de identificación" error={errores['tercero-tipo']}>
          {(p) => (
            <Input
              {...p}
              value={nuevo.tipoIdentificacion}
              onChange={(e) => poner('tipoIdentificacion', e.target.value)}
            />
          )}
        </Campo>
        <Campo id={id} etiqueta="Identificación" error={errores[id]}>
          {(p) => (
            <Input
              {...p}
              value={nuevo.identificacion}
              onChange={(e) => poner('identificacion', e.target.value)}
            />
          )}
        </Campo>
        <Campo id="tercero-razon" etiqueta="Razón social" error={errores['tercero-razon']}>
          {(p) => (
            <Input
              {...p}
              value={nuevo.razonSocial}
              onChange={(e) => poner('razonSocial', e.target.value)}
            />
          )}
        </Campo>
        <Button variant="secondary" className="self-start" onClick={() => alCrear(null)}>
          Elegir uno existente
        </Button>
      </fieldset>
    );
  }
  return (
    <div className="flex flex-col items-start gap-2">
      <Campo id={id} etiqueta={etiqueta} error={errores[id]} className="self-stretch">
        {(p) => (
          <Select {...p} value={valor} onChange={(e) => alElegir(e.target.value)}>
            <option value="">Elija un proveedor/acreedor…</option>
            {opciones.map((t) => (
              <option key={t.id} value={t.id}>
                {t.identificacion} · {t.razonSocial}
              </option>
            ))}
          </Select>
        )}
      </Campo>
      {puedeCrear && (
        <Button
          variant="secondary"
          onClick={() =>
            alCrear({ tipoIdentificacion: 'RUC', identificacion: '', razonSocial: '' })
          }
        >
          Crear tercero
        </Button>
      )}
    </div>
  );
}
