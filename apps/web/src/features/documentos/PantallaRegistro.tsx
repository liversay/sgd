import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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

const selector =
  'border-input h-9 rounded-md border bg-transparent px-2 text-sm focus-visible:ring-ring/50 focus-visible:ring-[3px] outline-none';
const area =
  'border-input min-h-24 rounded-md border bg-transparent px-2 py-1 text-sm focus-visible:ring-ring/50 focus-visible:ring-[3px] outline-none';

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

  if (tipos.isPending) return <p role="status">Cargando tipos…</p>;
  if (tipos.isError) {
    return (
      <p role="alert" className="text-destructive">
        No se pudieron cargar los tipos.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">{TITULO[categoria]}</h2>
      <div className="flex flex-col gap-1">
        <Label htmlFor="tipo">Tipo</Label>
        <select
          id="tipo"
          className={selector}
          value={tipoId}
          onChange={(e) => setTipoId(e.target.value)}
        >
          <option value="">Elija un tipo…</option>
          {tipos.data.map((t) => (
            <option key={t.id} value={t.id}>
              {t.codigo} · {t.nombre}
            </option>
          ))}
        </select>
      </div>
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
    },
    onError: (e) => setError(e.message),
  });

  if (esquema.isPending) return <p role="status">Cargando formulario…</p>;
  if (esquema.isError) {
    return (
      <p role="alert" className="text-destructive">
        No se pudo cargar el formulario del tipo.
      </p>
    );
  }
  const { tipo, camposBase, camposAdicionales } = esquema.data;
  const exigida = tipo.confidencialPorDefecto;

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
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
      <Card>
        <CardContent className="flex flex-col gap-3">
          <p role="status">
            Documento registrado con el número <strong>{registrado}</strong>. Su trámite ya empezó.
          </p>
          {avisos.map((a) => (
            <p key={a} role="status" className="text-sm">
              {a}
            </p>
          ))}
          <Button onClick={alRegistrar}>Registrar otro</Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <form
      onSubmit={enviar}
      className="flex flex-col gap-4"
      aria-label={`Registro ${categoria === 'VALOR' ? 'de valor' : 'administrativo'}`}
    >
      {tipo.tieneReglasExtraccion && (
        <div className="flex flex-col gap-1">
          <Label htmlFor="pdf">Cargar un PDF para prellenar los datos (opcional)</Label>
          <Input
            id="pdf"
            type="file"
            accept="application/pdf"
            onChange={(e) => {
              const archivo = e.target.files?.[0];
              if (archivo) leer.mutate(archivo);
            }}
          />
          <p className="text-muted-foreground text-xs">
            El PDF solo se lee para extraer los datos; no se guarda.
          </p>
          {noEncontrados.length > 0 && (
            <p role="status" className="text-sm">
              No se encontró: {noEncontrados.join(', ')}. Complételo a mano.
            </p>
          )}
        </div>
      )}
      {avisos.map((a) => (
        <p key={a} role="status" className="text-sm font-medium">
          {a}
        </p>
      ))}

      {camposBase.map((c) => {
        const id = `base-${c.clave}`;
        const poner = (v: string) => setBase({ ...base, [c.clave]: v });
        const valor = base[c.clave] ?? '';
        let control;
        if (c.clave === 'subtipoDocumentoId') {
          control = (
            <select
              id={id}
              className={selector}
              required
              value={valor}
              onChange={(e) => poner(e.target.value)}
            >
              <option value="">Elija un subtipo…</option>
              {esquema.data.subtipos.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.codigo} · {x.nombre}
                </option>
              ))}
            </select>
          );
        } else if (c.clave === 'terceroId') {
          control = (
            <ProveedorAcreedor
              id={id}
              valor={valor}
              opciones={terceros.data ?? []}
              nuevo={terceroNuevo}
              puedeCrear={puedeCrearTercero}
              alElegir={poner}
              alCrear={setTerceroNuevo}
            />
          );
        } else if (c.tipoDato === 'texto_largo') {
          control = (
            <textarea
              id={id}
              className={area}
              required={c.obligatorio}
              value={valor}
              onChange={(e) => poner(e.target.value)}
            />
          );
        } else {
          control = (
            <Input
              id={id}
              type={c.tipoDato === 'fecha' ? 'date' : 'text'}
              inputMode={c.tipoDato === 'decimal' ? 'decimal' : undefined}
              required={c.obligatorio}
              value={valor}
              onChange={(e) => poner(e.target.value)}
            />
          );
        }
        return (
          <div key={c.clave} className="flex flex-col gap-1">
            <Label htmlFor={id}>{c.etiqueta}</Label>
            {control}
          </div>
        );
      })}

      {camposAdicionales.map((c) => (
        <CampoExtra
          key={c.id}
          campo={c}
          valor={extra[c.clave]}
          alCambiar={(v) => setExtra({ ...extra, [c.clave]: v })}
        />
      ))}

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={exigida || (confidencial ?? false)}
          disabled={exigida}
          onChange={(e) => setConfidencial(e.target.checked)}
        />
        Confidencial
        {exigida && <span className="text-muted-foreground">(lo exige el tipo)</span>}
      </label>

      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={registrar.isPending}>
        Registrar
      </Button>
    </form>
  );
}

/** Un campo adicional del tipo, según su tipo de dato (BR-18, BR-19). */
function CampoExtra({
  campo,
  valor,
  alCambiar,
}: {
  campo: CampoAdicional;
  valor: unknown;
  alCambiar: (v: unknown) => void;
}) {
  const id = `extra-${campo.clave}`;
  const texto = valor === undefined || valor === null ? '' : String(valor);
  let control;
  switch (campo.tipoDato) {
    case 'texto_largo':
      control = (
        <textarea
          id={id}
          className={area}
          required={campo.obligatorio}
          value={texto}
          onChange={(e) => alCambiar(e.target.value)}
        />
      );
      break;
    case 'numero':
    case 'decimal':
      control = (
        <Input
          id={id}
          type="number"
          step={campo.tipoDato === 'numero' ? 1 : 'any'}
          required={campo.obligatorio}
          value={texto}
          onChange={(e) => alCambiar(e.target.value === '' ? undefined : Number(e.target.value))}
        />
      );
      break;
    case 'fecha':
      control = (
        <Input
          id={id}
          type="date"
          required={campo.obligatorio}
          value={texto}
          onChange={(e) => alCambiar(e.target.value || undefined)}
        />
      );
      break;
    case 'booleano':
      control = (
        <input
          id={id}
          type="checkbox"
          checked={valor === true}
          onChange={(e) => alCambiar(e.target.checked)}
        />
      );
      break;
    case 'lista':
      control = (
        <select
          id={id}
          className={selector}
          required={campo.obligatorio}
          value={texto}
          onChange={(e) => alCambiar(e.target.value || undefined)}
        >
          <option value="">Elija…</option>
          {campo.opciones?.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.etiqueta}
            </option>
          ))}
        </select>
      );
      break;
    case 'lista_multiple': {
      const elegidos = Array.isArray(valor) ? (valor as string[]) : [];
      control = (
        <div id={id} className="flex flex-wrap gap-3">
          {campo.opciones?.map((o) => (
            <label key={o.valor} className="flex items-center gap-1 text-sm">
              <input
                type="checkbox"
                checked={elegidos.includes(o.valor)}
                onChange={(e) =>
                  alCambiar(
                    e.target.checked
                      ? [...elegidos, o.valor]
                      : elegidos.filter((x) => x !== o.valor),
                  )
                }
              />
              {o.etiqueta}
            </label>
          ))}
        </div>
      );
      break;
    }
    default:
      control = (
        <Input
          id={id}
          required={campo.obligatorio}
          value={texto}
          onChange={(e) => alCambiar(e.target.value)}
        />
      );
  }
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{campo.etiqueta}</Label>
      {control}
      {campo.ayuda && <p className="text-muted-foreground text-xs">{campo.ayuda}</p>}
    </div>
  );
}

/** El proveedor/acreedor: uno existente o, con permiso, uno nuevo que se crea al registrar (BR-17). */
function ProveedorAcreedor({
  id,
  valor,
  opciones,
  nuevo,
  puedeCrear,
  alElegir,
  alCrear,
}: {
  id: string;
  valor: string;
  opciones: { id: string; identificacion: string; razonSocial: string }[];
  nuevo: TerceroNuevo | null;
  puedeCrear: boolean;
  alElegir: (id: string) => void;
  alCrear: (t: TerceroNuevo | null) => void;
}) {
  if (nuevo) {
    const poner = (campo: keyof TerceroNuevo, v: string) => alCrear({ ...nuevo, [campo]: v });
    return (
      <div className="flex flex-col gap-2" role="group" aria-label="Tercero nuevo">
        <Input
          aria-label="Tipo de identificación"
          required
          value={nuevo.tipoIdentificacion}
          onChange={(e) => poner('tipoIdentificacion', e.target.value)}
        />
        <Input
          id={id}
          aria-label="Identificación"
          required
          value={nuevo.identificacion}
          onChange={(e) => poner('identificacion', e.target.value)}
        />
        <Input
          aria-label="Razón social"
          required
          value={nuevo.razonSocial}
          onChange={(e) => poner('razonSocial', e.target.value)}
        />
        <Button type="button" variant="outline" onClick={() => alCrear(null)}>
          Elegir uno existente
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <select
        id={id}
        className={selector}
        required
        value={valor}
        onChange={(e) => alElegir(e.target.value)}
      >
        <option value="">Elija un proveedor/acreedor…</option>
        {opciones.map((t) => (
          <option key={t.id} value={t.id}>
            {t.identificacion} · {t.razonSocial}
          </option>
        ))}
      </select>
      {puedeCrear && (
        <Button
          type="button"
          variant="outline"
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
