import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import type { CategoriaDocumento } from '@sgd/shared';
import { useAccion, useFormulario } from '@/components/acciones';
import { Button } from '@/components/ui/button';
import { Campo, Casilla } from '@/components/ui/campo';
import { EstadoCarga, EstadoError } from '@/components/ui/estados';
import { Input, InputMonto, Select, Textarea } from '@/components/ui/input';
import { ListaResumen, Nota } from '@/components/ui/paneles';
import { ResumenErrores } from '@/components/ui/resumen-errores';
import {
  documentoCompleto,
  editarDocumento,
  esquemaFormulario,
  listarTercerosActivos,
  type DocumentoCompleto,
  type EsquemaFormulario,
} from '@/lib/documentos-api';
import { fechaHora, formatoMonto } from '@/lib/formato';
import { monto, requerido, type Regla } from '@/lib/validacion';
import { CampoExtra } from './CampoExtra';

const comoTexto = (v: unknown) =>
  Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? 'Sí' : 'No') : String(v ?? '—');

/**
 * Los datos de un documento y, si está devuelto y a cargo del usuario, su corrección
 * (docs/05 §4; BR-52). La API decide si se puede: aquí solo se ofrece lo que ella anuncia.
 */
export function DatosDocumento({ categoria, id }: { categoria: CategoriaDocumento; id: string }) {
  const [editando, setEditando] = useState(false);
  const documento = useQuery({
    queryKey: ['documento', categoria, id],
    queryFn: () => documentoCompleto(categoria, id),
    retry: false,
  });
  const tipoId = documento.data?.tipo?.id;
  // Da las etiquetas de los campos adicionales, también las de los que ya no se usan (BR-21).
  // Sin permiso para verlo se muestran sus claves.
  const esquema = useQuery({
    queryKey: ['registro', 'esquema', tipoId, id],
    queryFn: () => esquemaFormulario(tipoId!, id),
    enabled: tipoId !== undefined,
    retry: false,
  });

  if (documento.isPending) return <EstadoCarga texto="Cargando los datos del documento…" />;
  if (documento.isError) return <EstadoError mensaje={documento.error.message} />;
  const d = documento.data;
  const puedeEditar = d.accionesDisponibles?.includes('EDITAR');

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h4 className="text-base">Datos del documento</h4>
        {puedeEditar && !editando && (
          <Button variant="secondary" tamano="compacto" onClick={() => setEditando(true)}>
            Corregir datos
          </Button>
        )}
      </div>
      {editando && esquema.data ? (
        <FormularioCorreccion
          categoria={categoria}
          documento={d}
          esquema={esquema.data}
          alTerminar={() => setEditando(false)}
        />
      ) : (
        <>
          {editando && esquema.isError && (
            <EstadoError mensaje="No se pudo cargar el formulario para corregir este documento." />
          )}
          {editando && esquema.isPending && <EstadoCarga texto="Cargando el formulario…" />}
          {puedeEditar && !editando && (
            <Nota>El documento está devuelto: corrija los datos y luego reenvíelo.</Nota>
          )}
          <Resumen documento={d} esquema={esquema.data} />
        </>
      )}
    </div>
  );
}

function Resumen({
  documento: d,
  esquema,
}: {
  documento: DocumentoCompleto;
  esquema: EsquemaFormulario | undefined;
}) {
  const etiquetaDe = (clave: string) =>
    esquema?.camposAdicionales.find((c) => c.clave === clave)?.etiqueta ?? clave;
  const propios: [string, string][] =
    d.categoria === 'VALOR'
      ? [
          ['Subtipo', d.subtipo?.nombre ?? '—'],
          ['Proveedor o acreedor', d.tercero?.razonSocial ?? '—'],
          ['Monto', d.monto ? `B/. ${formatoMonto(d.monto)}` : '—'],
          ['Fecha de vencimiento', d.fechaVencimiento ?? '—'],
        ]
      : [
          ['De', d.remitente ?? '—'],
          ['Para', d.destinatario ?? '—'],
          ['Asunto', d.asunto ?? '—'],
        ];
  return (
    <ListaResumen
      filas={[
        ['Tipo', d.tipo?.nombre ?? '—'],
        ...propios,
        ['Descripción', d.descripcion],
        ...Object.entries(d.datosExtra ?? {}).map(
          ([k, v]) => [etiquetaDe(k), comoTexto(v)] as [string, string],
        ),
        ['Confidencial', d.confidencial ? 'Sí' : 'No'],
        ['Oficina de origen', d.areaOrigen?.nombre ?? '—'],
        [
          'Registrado',
          d.creadoEn ? `${fechaHora(d.creadoEn)} · ${d.creadoPor?.nombreCompleto ?? ''}` : '—',
        ],
        ['PDF de origen', d.pdfOrigenNombre ?? 'Registrado a mano'],
        [
          'Expedientes',
          d.expedientes?.length
            ? d.expedientes.map((e) => `${e.codigo} · ${e.titulo}`).join('; ')
            : 'Ninguno',
        ],
      ]}
    />
  );
}

function FormularioCorreccion({
  categoria,
  documento: d,
  esquema,
  alTerminar,
}: {
  categoria: CategoriaDocumento;
  documento: DocumentoCompleto;
  esquema: EsquemaFormulario;
  alTerminar: () => void;
}) {
  const cliente = useQueryClient();
  const formulario = useFormulario();
  const terceros = useQuery({
    queryKey: ['registro', 'terceros'],
    queryFn: listarTercerosActivos,
    enabled: categoria === 'VALOR',
    retry: false,
  });
  const [valores, setValores] = useState<Record<string, string>>((): Record<string, string> =>
    categoria === 'VALOR'
      ? {
          subtipoDocumentoId: d.subtipo?.id ?? '',
          terceroId: d.tercero?.id ?? '',
          monto: d.monto ?? '',
          fechaVencimiento: d.fechaVencimiento ?? '',
          descripcion: d.descripcion,
        }
      : {
          remitente: d.remitente ?? '',
          destinatario: d.destinatario ?? '',
          asunto: d.asunto ?? '',
          descripcion: d.descripcion,
        },
  );
  const [extra, setExtra] = useState<Record<string, unknown>>(d.datosExtra ?? {});
  const [confidencial, setConfidencial] = useState(d.confidencial);
  const exigida = esquema.tipo.confidencialPorDefecto;
  const poner = (clave: string, v: string) => setValores((a) => ({ ...a, [clave]: v }));

  const guardar = useAccion({
    fn: (cambios: Record<string, unknown>) =>
      editarDocumento(categoria, d.id, cambios, d.actualizadoEn),
    confirmacion: () => ({
      titulo: `¿Guardar las correcciones de ${d.numero}?`,
      mensaje: 'Los cambios quedan en la línea de tiempo. Para que vuelva a tramitarse, reenvíelo.',
      confirmar: 'Guardar correcciones',
    }),
    exito: () => `Se guardaron las correcciones de ${d.numero}.`,
    alExito: async () => {
      await Promise.all(
        ['documento', 'documento-tramite', 'bandeja', 'consulta', 'linea-tiempo'].map((k) =>
          cliente.invalidateQueries({ queryKey: [k] }),
        ),
      );
      alTerminar();
    },
  });

  const base = esquema.camposBase;
  // Los campos desactivados conservan su valor en la API: se muestran, no se editan (BR-21).
  const vigentes = esquema.camposAdicionales.filter((c) => !c.soloLectura);
  const historicos = esquema.camposAdicionales.filter((c) => c.soloLectura);
  function enviar(evento: FormEvent) {
    evento.preventDefault();
    const reglas: Record<string, Regla[]> = {};
    const actuales: Record<string, string> = {};
    for (const c of base) {
      const id = `corregir-${c.clave}`;
      actuales[id] = valores[c.clave] ?? '';
      reglas[id] = [
        ...(c.obligatorio ? [requerido(`Complete «${c.etiqueta}»`)] : []),
        ...(c.clave === 'monto'
          ? [monto(`«${c.etiqueta}» debe ser un número con hasta dos decimales`)]
          : []),
      ];
    }
    const faltan = Object.fromEntries(
      vigentes
        .filter((c) => {
          const v = extra[c.clave];
          return (
            c.obligatorio &&
            c.tipoDato !== 'booleano' &&
            (v === undefined || v === '' || (Array.isArray(v) && v.length === 0))
          );
        })
        .map((c) => [`extra-${c.clave}`, `Complete «${c.etiqueta}»`]),
    );
    if (!formulario.revisar(actuales, reglas, faltan)) return;

    const cambios: Record<string, unknown> = {
      descripcion: valores.descripcion,
      // Solo los campos vigentes del tipo: los desactivados conservan su valor en la API.
      datosExtra: Object.fromEntries(
        vigentes.filter((c) => extra[c.clave] !== undefined).map((c) => [c.clave, extra[c.clave]]),
      ),
      confidencial: exigida || confidencial,
    };
    if (categoria === 'VALOR') {
      cambios.subtipoDocumentoId = valores.subtipoDocumentoId;
      cambios.terceroId = valores.terceroId;
      cambios.monto = valores.monto;
      if (valores.fechaVencimiento) cambios.fechaVencimiento = valores.fechaVencimiento;
      else if (d.fechaVencimiento) cambios.fechaVencimiento = null;
    } else {
      cambios.remitente = valores.remitente;
      cambios.destinatario = valores.destinatario;
      cambios.asunto = valores.asunto;
    }
    void guardar.pedir(cambios);
  }

  return (
    <form
      onSubmit={enviar}
      noValidate
      aria-label={`Corregir ${d.numero}`}
      className="flex max-w-xl flex-col gap-4"
    >
      <ResumenErrores errores={formulario.errores} version={formulario.intento} />
      {base.map((c) => {
        const id = `corregir-${c.clave}`;
        const valor = valores[c.clave] ?? '';
        return (
          <Campo
            key={c.clave}
            id={id}
            etiqueta={c.etiqueta}
            opcional={!c.obligatorio}
            error={formulario.errores[id]}
          >
            {(p) =>
              c.clave === 'subtipoDocumentoId' ? (
                <Select {...p} value={valor} onChange={(e) => poner(c.clave, e.target.value)}>
                  <option value="">Elija un subtipo…</option>
                  {esquema.subtipos.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.codigo} · {x.nombre}
                    </option>
                  ))}
                </Select>
              ) : c.clave === 'terceroId' ? (
                <Select {...p} value={valor} onChange={(e) => poner(c.clave, e.target.value)}>
                  <option value="">Elija un proveedor o acreedor…</option>
                  {terceros.data?.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.identificacion} · {t.razonSocial}
                    </option>
                  ))}
                </Select>
              ) : c.tipoDato === 'texto_largo' ? (
                <Textarea {...p} value={valor} onChange={(e) => poner(c.clave, e.target.value)} />
              ) : c.clave === 'monto' ? (
                <InputMonto {...p} value={valor} onChange={(v) => poner(c.clave, v)} />
              ) : (
                <Input
                  {...p}
                  type={c.tipoDato === 'fecha' ? 'date' : 'text'}
                  inputMode={c.tipoDato === 'decimal' ? 'decimal' : undefined}
                  value={valor}
                  onChange={(e) => poner(c.clave, e.target.value)}
                />
              )
            }
          </Campo>
        );
      })}
      {vigentes.map((c) => (
        <CampoExtra
          key={c.id}
          campo={c}
          valor={extra[c.clave]}
          error={formulario.errores[`extra-${c.clave}`]}
          alCambiar={(v) => setExtra((a) => ({ ...a, [c.clave]: v }))}
        />
      ))}
      {historicos.length > 0 && (
        <section aria-labelledby="campos-historicos" className="flex flex-col gap-2">
          <h5 id="campos-historicos" className="text-sm font-semibold">
            Campos que el tipo ya no usa
          </h5>
          <Nota>Se conservan con el documento y no se pueden cambiar.</Nota>
          <ListaResumen filas={historicos.map((c) => [c.etiqueta, comoTexto(extra[c.clave])])} />
        </section>
      )}
      <Casilla
        checked={exigida || confidencial}
        disabled={exigida}
        onChange={(e) => setConfidencial(e.target.checked)}
        etiqueta={exigida ? 'Confidencial (lo exige el tipo)' : 'Confidencial'}
      />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={guardar.pendiente}>
          Guardar correcciones
        </Button>
        <Button variant="secondary" onClick={alTerminar}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
