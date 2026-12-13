import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Puede, SinAcceso } from '@/features/autorizacion/Puede';
import {
  esquemaFormulario,
  extraerDePdf,
  listarTiposRegistro,
  registrarAdministrativo,
  type CampoAdicional,
  type PdfOrigen,
} from '@/lib/documentos-api';

const selector =
  'border-input h-9 rounded-md border bg-transparent px-2 text-sm focus-visible:ring-ring/50 focus-visible:ring-[3px] outline-none';
const area =
  'border-input min-h-24 rounded-md border bg-transparent px-2 py-1 text-sm focus-visible:ring-ring/50 focus-visible:ring-[3px] outline-none';

type Valores = Record<string, string>;
type Extra = Record<string, unknown>;

/** Registro de un documento administrativo, a mano o prellenado desde un PDF (docs/05 §6.1). */
export function PantallaRegistroAdministrativo() {
  return (
    <Puede modulo="REGISTRO" accion="CREAR" categoria="ADMINISTRATIVO" si={<SinAcceso />}>
      <Formulario />
    </Puede>
  );
}

function Formulario() {
  const tipos = useQuery({
    queryKey: ['registro', 'tipos', 'ADMINISTRATIVO'],
    queryFn: () => listarTiposRegistro('ADMINISTRATIVO'),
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
      <h2 className="text-xl font-semibold">Registrar documento administrativo</h2>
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

function DatosDelTipo({ tipoId, alRegistrar }: { tipoId: string; alRegistrar: () => void }) {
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
    mutationFn: (archivo: File) => extraerDePdf(tipoId, archivo),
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
    mutationFn: registrarAdministrativo,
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
    registrar.mutate({
      tipoDocumentoId: tipoId,
      remitente: base.remitente ?? '',
      destinatario: base.destinatario ?? '',
      asunto: base.asunto ?? '',
      descripcion: base.descripcion ?? '',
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
    <form onSubmit={enviar} className="flex flex-col gap-4" aria-label="Registro administrativo">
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

      {camposBase.map((c) => (
        <div key={c.clave} className="flex flex-col gap-1">
          <Label htmlFor={`base-${c.clave}`}>{c.etiqueta}</Label>
          {c.tipoDato === 'texto_largo' ? (
            <textarea
              id={`base-${c.clave}`}
              className={area}
              required={c.obligatorio}
              value={base[c.clave] ?? ''}
              onChange={(e) => setBase({ ...base, [c.clave]: e.target.value })}
            />
          ) : (
            <Input
              id={`base-${c.clave}`}
              required={c.obligatorio}
              value={base[c.clave] ?? ''}
              onChange={(e) => setBase({ ...base, [c.clave]: e.target.value })}
            />
          )}
        </div>
      ))}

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
